import "server-only";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/ivr/db";
import { callEvents, integrations, smartfloAgents } from "@/db/ivr-schema";
import { isActiveHubUser, listCallers, listIvrAgents, personById, saveProfile } from "@/lib/ivr/host-adapter";
import { env } from "@/lib/ivr/env";
import { normalizePhone } from "@/lib/ivr/phone";
import { getAutoSyncConfig, lineKey } from "@/lib/ivr/settings";
import { getSmartflo } from "./index";
import { ingestCalls } from "./ingest";
import { normalizeWebhook, webhookEvent } from "./normalize";
import { SmartfloRateLimitError, type SfCall, type SfLiveCall } from "./types";
import { pauseSmartflo, smartfloPausedUntil } from "./live";

/** Make sure the organisation connection row exists (mock mode has no credentials to store). */
export async function ensureOrgIntegration() {
  const [row] = await db
    .select()
    .from(integrations)
    .where(and(eq(integrations.provider, "smartflo_org"), isNull(integrations.userId)))
    .limit(1);
  if (row) return row;
  if (env.smartfloMode !== "mock") return null;
  const [created] = await db
    .insert(integrations)
    .values({ provider: "smartflo_org", status: "connected", meta: { mock: true } })
    .returning();
  return created;
}

async function touchOrg(patch: { lastSyncAt?: Date; lastError?: string | null; status?: string }) {
  const row = await ensureOrgIntegration();
  if (!row) return;
  await db.update(integrations).set({ ...patch, updatedAt: new Date() }).where(eq(integrations.id, row.id));
}

/**
 * Pull the Smartflo agent list (one request) and keep ONLY the Membership agents. The account is shared with other departments,
 * so an agent is stored when it is already known, or matches an IVR-CRM agent (phone, linked id, or a login email only that agent has),
 * or is the one named in `match` (a phone, extension or name typed by the Support Admin). Everyone else is ignored, never stored.
 * Then each kept agent is mapped to an IVR-CRM agent where that is unambiguous.
 */
export async function syncAgents(opts: { match?: string } = {}): Promise<{ agents: number; mapped: number; ignored: number; added: number }> {
  const sf = await getSmartflo();
  const found = await sf.listAgents();
  const now = new Date();
  const [known, crmUsers] = await Promise.all([
    db.select({ id: smartfloAgents.id }).from(smartfloAgents),
    listIvrAgents(),
  ]);
  const knownIds = new Set(known.map((k) => k.id));
  const foundEmails = new Map<string, number>();
  for (const a of found) {
    const e = a.loginId?.toLowerCase();
    if (e) foundEmails.set(e, (foundEmails.get(e) ?? 0) + 1);
  }
  const wanted = opts.match?.trim().toLowerCase() ?? "";
  const wantedDigits = wanted.replace(/\D/g, "");
  const isMembership = (a: (typeof found)[number]) => {
    if (knownIds.has(a.id)) return true;
    const aNum = normalizePhone(a.number);
    const crmHit = crmUsers.some(
      (u) =>
        u.smartfloAgentId === a.id ||
        (aNum && normalizePhone(u.phone) === aNum) ||
        (a.loginId && foundEmails.get(a.loginId.toLowerCase()) === 1 && u.email.toLowerCase() === a.loginId.toLowerCase()),
    );
    if (crmHit) return true;
    if (!wanted) return false;
    return (
      a.id.toLowerCase() === wanted ||
      a.name.toLowerCase() === wanted ||
      (wantedDigits.length >= 3 && [a.extension, a.number].some((n) => (n ?? "").replace(/\D/g, "").endsWith(wantedDigits)))
    );
  };
  const keep = found.filter(isMembership);
  const added = keep.filter((a) => !knownIds.has(a.id)).length;
  if (keep.length) {
    await db
      .insert(smartfloAgents)
      .values(keep.map((a) => ({ id: a.id, name: a.name, number: a.number, extension: a.extension, email: a.loginId, updatedAt: now })))
      .onConflictDoUpdate({
        target: smartfloAgents.id,
        set: {
          name: sql`excluded.name`,
          number: sql`excluded.number`,
          extension: sql`excluded.extension`,
          email: sql`excluded.email`,
          updatedAt: now,
        },
      });
  }
  const ignored = found.length - keep.length;
  const [allAgents, allUsers] = await Promise.all([db.select().from(smartfloAgents), listIvrAgents()]);
  const emailCount = new Map<string, number>();
  for (const a of allAgents) {
    const e = a.email?.toLowerCase();
    if (e) emailCount.set(e, (emailCount.get(e) ?? 0) + 1);
  }
  let mapped = 0;
  for (const a of allAgents) {
    if (a.mappedUserId) {
      mapped++;
      continue;
    }
    const aNum = normalizePhone(a.number);
    const candidates = allUsers.filter(
      (u) =>
        u.smartfloAgentId === a.id ||
        (aNum && normalizePhone(u.phone) === aNum) ||
        // email only when exactly one agent carries it (several agents can share a login email)
        (a.email && emailCount.get(a.email.toLowerCase()) === 1 && u.email.toLowerCase() === a.email.toLowerCase()),
    );
    const taken = new Set(allAgents.filter((x) => x.mappedUserId).map((x) => x.mappedUserId));
    const free = candidates.filter((u) => !taken.has(u.id));
    if (free.length === 1) {
      await db.update(smartfloAgents).set({ mappedUserId: free[0].id }).where(eq(smartfloAgents.id, a.id));
      if (!free[0].smartfloAgentId) await saveProfile(free[0].id, { smartfloAgentId: a.id });
      mapped++;
    }
  }
  return { agents: allAgents.length, mapped, ignored, added };
}

/**
 * "Add an agent" on Integrations: the Support Admin picks any active hub user (they need not have IVR-CRM yet; they need it to open
 * their own queue and calls), and this finds THAT person's agent in Smartflo
 * (one request for the agent list), keeps it and links it to them. An agent counts as theirs when its phone is their phone, its extension
 * is their softphone extension, or its login email is their email and no other Smartflo agent shares it; failing all of those, when its
 * name is exactly their name. Nothing is guessed: no match, or more than one, is an error that says what to do.
 */
export async function linkSmartfloAgentForUser(userId: string): Promise<{ agentId: string; agentName: string; how: string }> {
  if (!(await isActiveHubUser(userId))) throw new Error("That person is not an active hub user.");
  const person = await personById(userId);
  if (!person) throw new Error("That person was not found.");
  const sf = await getSmartflo();
  const found = await sf.listAgents();
  const taken = new Map((await db.select({ id: smartfloAgents.id, mapped: smartfloAgents.mappedUserId }).from(smartfloAgents)).map((a) => [a.id, a.mapped]));
  const free = found.filter((a) => !taken.get(a.id) || taken.get(a.id) === userId);
  const digits = (n: string | null | undefined) => (n ?? "").replace(/\D/g, "");
  const phone = normalizePhone(person.phone);
  const ext = digits(person.softphoneExtension);
  const email = person.email.toLowerCase();
  const loginCount = new Map<string, number>();
  for (const a of found) if (a.loginId) loginCount.set(a.loginId.toLowerCase(), (loginCount.get(a.loginId.toLowerCase()) ?? 0) + 1);
  const why = (a: (typeof found)[number]) =>
    phone && normalizePhone(a.number) === phone ? "phone"
      : ext.length >= 3 && digits(a.extension) === ext ? "softphone extension"
        : a.loginId && a.loginId.toLowerCase() === email && loginCount.get(email) === 1 ? "email" : null;
  let hits = free.filter((a) => why(a)).map((a) => ({ a, how: why(a)! }));
  if (!hits.length) hits = free.filter((a) => a.name.trim().toLowerCase() === person.name.trim().toLowerCase()).map((a) => ({ a, how: "name" }));
  if (!hits.length) {
    const linkedElsewhere = found.some((a) => taken.get(a.id) && taken.get(a.id) !== userId && phone && normalizePhone(a.number) === phone);
    throw new Error(linkedElsewhere
      ? `The Smartflo agent with ${person.name}'s phone is already linked to someone else. Change it under Agents.`
      : `No Smartflo agent matches ${person.name} (by phone, softphone extension, email or exact name). Put their Smartflo phone or extension on the Agents page, then add them again.`);
  }
  if (hits.length > 1) throw new Error(`More than one Smartflo agent matches ${person.name} (${hits.map((h) => h.a.name).join(", ")}). Link the right one under Agents.`);
  const { a, how } = hits[0];
  const now = new Date();
  await db
    .insert(smartfloAgents)
    .values({ id: a.id, name: a.name, number: a.number, extension: a.extension, email: a.loginId, mappedUserId: userId, updatedAt: now })
    .onConflictDoUpdate({ target: smartfloAgents.id, set: { name: a.name, number: a.number, extension: a.extension, email: a.loginId, mappedUserId: userId, updatedAt: now } });
  // One person, one Smartflo agent: any other agent linked to them is let go.
  await db.update(smartfloAgents).set({ mappedUserId: null }).where(and(eq(smartfloAgents.mappedUserId, userId), sql`${smartfloAgents.id} <> ${a.id}`));
  await saveProfile(userId, { smartfloAgentId: a.id });
  return { agentId: a.id, agentName: a.name, how };
}

/** Drop stored agents that are not linked to an IVR-CRM agent (other departments' agents). Calls and members are untouched. */
export async function removeUnlinkedAgents(): Promise<number> {
  const gone = await db.delete(smartfloAgents).where(isNull(smartfloAgents.mappedUserId)).returning({ id: smartfloAgents.id });
  return gone.length;
}

async function currentAgentCounts(): Promise<{ agents: number; mapped: number }> {
  const rows = await db.select({ mapped: smartfloAgents.mappedUserId }).from(smartfloAgents);
  return { agents: rows.length, mapped: rows.filter((r) => r.mapped).length };
}

export async function syncCalls(range: { from: Date; to: Date }, opts: { deadline?: number } = {}) {
  const sf = await getSmartflo();
  const list = await sf.listCalls(range, opts);
  return { fetched: list.length, ...(await ingestCalls(list, "sync")) };
}

// ---- Rate limiting ----------------------------------------------------------------------------------------------------------
// Smartflo answers 429 when asked too often (the account is shared with other departments, who use the same API). A 429 that could not
// be waited out pauses every sync, on every instance, until the time it gave: kept on the integration row as rateLimitedUntil.

const CHUNK_PAUSE_MS = 5_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function pausedUntil(meta: Record<string, unknown> | null | undefined): Date | null {
  const v = typeof meta?.rateLimitedUntil === "string" ? new Date(meta.rateLimitedUntil) : null;
  return v && !Number.isNaN(v.getTime()) && v.getTime() > Date.now() ? v : null;
}

async function saveRateLimit(orgId: string, e: SmartfloRateLimitError) {
  pauseSmartflo(e.retryAt);
  await db
    .update(integrations)
    .set({
      lastError: e.message,
      status: "error",
      updatedAt: new Date(),
      meta: sql`${integrations.meta} || ${JSON.stringify({ syncLockUntil: null, rateLimitedUntil: e.retryAt.toISOString() })}::jsonb`,
    })
    .where(eq(integrations.id, orgId));
  console.warn(`[ivr sync] ${e.message}`);
}

const isoMin = (ms: number) => new Date(ms).toISOString().slice(0, 16) + "Z";

/** One line per piece in the function logs (Vercel → Logs, search "[ivr sync]"). */
function logPiece(kind: string, from: number, to: number, records: number, kept: number, skipped: number) {
  console.log(`[ivr sync] ${kind} piece ${isoMin(from)} → ${isoMin(to)}: ${records} records from Smartflo, ${kept} kept for Membership, ${skipped} other departments`);
}

export type ProbePiece = {
  from: string;
  to: string;
  records: number;
  inbound: number;
  outbound: number;
  /** The most frequent agents and Membership-relevant numbers in the piece, to see whose calls Smartflo returned. */
  agents: Record<string, number>;
  dids: Record<string, number>;
  error?: string;
};

const top = (m: Map<string, number>, n = 8) => Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n));

/**
 * Diagnostic: what Smartflo returns for one IST day, in the same 2-hour pieces the sync uses. Reads only: nothing is stored and the
 * cursor does not move. Stops at the first error (a 429 pauses the sync as usual).
 */
export async function probeDay(day: string): Promise<{ day: string; pieces: ProbePiece[]; total: number }> {
  const org = await ensureOrgIntegration();
  const paused = pausedUntil(org?.meta);
  if (paused) throw new Error(`Smartflo rate limit: paused until ${paused.toISOString()}`);
  const start = Date.parse(`${day}T00:00:00+05:30`);
  if (Number.isNaN(start)) throw new Error("day must be YYYY-MM-DD");
  const deadline = Date.now() + 240_000;
  const sf = await getSmartflo();
  const pieces: ProbePiece[] = [];
  for (let from = start; from < start + 24 * 3600_000; from += MAX_WINDOW_MS) {
    const to = from + MAX_WINDOW_MS;
    const piece: ProbePiece = { from: new Date(from).toISOString(), to: new Date(to).toISOString(), records: 0, inbound: 0, outbound: 0, agents: {}, dids: {} };
    pieces.push(piece);
    try {
      const list = await sf.listCalls({ from: new Date(from), to: new Date(to) }, { deadline });
      const agents = new Map<string, number>();
      const dids = new Map<string, number>();
      for (const c of list) {
        if (c.direction === "inbound") piece.inbound++;
        else piece.outbound++;
        const a = c.agentName ?? c.agentNumber ?? "(no agent)";
        agents.set(a, (agents.get(a) ?? 0) + 1);
        if (c.didNumber) dids.set(c.didNumber, (dids.get(c.didNumber) ?? 0) + 1);
      }
      piece.records = list.length;
      piece.agents = top(agents);
      piece.dids = top(dids);
      logPiece("probe", from, to, list.length, 0, 0);
    } catch (e) {
      if (e instanceof SmartfloRateLimitError && org) await saveRateLimit(org.id, e);
      piece.error = e instanceof Error ? e.message : String(e);
      break;
    }
    await sleep(CHUNK_PAUSE_MS);
  }
  return { day, pieces, total: pieces.reduce((n, p) => n + p.records, 0) };
}

/**
 * Sync now, Backfill and the daily reconcile. None of them fetches on its own any more: each moves the sync's start point back to
 * `hours` ago (rewindTo, never forward: the earliest rewind wins) and then starts ONE incremental run under the shared sync lock. That
 * run, and the 5-minute runs after it, walk forward from there in 2-hour pieces, saving their place after each piece, so a long backfill
 * finishes over several runs instead of being cut off, and it can never run alongside another sync. When a sync already holds the lock
 * this run is skipped; the running one (or the next) picks the rewind up.
 * The agent list is NOT fetched here once Membership agents are linked: it rarely changes and it is a whole-account request.
 */
export async function runSync(opts: { hours?: number; budgetMs?: number } = {}): Promise<SyncRunResult> {
  const hours = opts.hours ?? 48;
  const org = await ensureOrgIntegration();
  const paused = pausedUntil(org?.meta);
  if (paused) return { ok: false, error: `Smartflo rate limit: paused until ${paused.toISOString()}` };
  if (!org) return { ok: false, error: "Smartflo is not connected yet." };
  try {
    const linked = await db.select({ id: smartfloAgents.id }).from(smartfloAgents).where(isNotNull(smartfloAgents.mappedUserId)).limit(1);
    const agents = linked.length
      ? await currentAgentCounts()
      : await syncAgents();
    const target = new Date(Date.now() - hours * 3600_000).toISOString();
    await db
      .update(integrations)
      .set({
        meta: sql`${integrations.meta} || jsonb_build_object('rewindTo', to_jsonb(least(coalesce((${integrations.meta}->>'rewindTo')::timestamptz, ${target}::timestamptz), ${target}::timestamptz)))`,
      })
      .where(eq(integrations.id, org.id));
    console.log(`[ivr sync] rewind to ${target} (${hours} h) requested`);

    const t = await runIncrementalSync({ force: true, budgetMs: opts.budgetMs });
    const none = { fetched: 0, upserted: 0, newLeads: 0, skipped: 0 };
    if (!t.ran) {
      if (t.reason === "busy") return { ok: true, agents, calls: none, complete: false, alreadyRunning: true };
      if (t.reason === "rate_limited") return { ok: false, error: `Smartflo rate limit: paused until ${t.retryAt}` };
      return { ok: false, error: t.reason === "not_connected" ? "Smartflo is not connected yet." : `Sync did not run (${t.reason}).` };
    }
    if (!t.ok) return { ok: false, error: t.error };
    return {
      ok: true,
      agents,
      calls: { fetched: t.fetched, upserted: t.upserted, newLeads: t.newLeads, skipped: t.skipped },
      complete: !t.behindUntil,
      behindUntil: t.behindUntil,
      catchUpFrom: t.catchUpFrom,
    };
  } catch (e) {
    console.error(`[ivr sync] reconcile failed: ${e instanceof Error ? e.message : String(e)}`);
    const message = e instanceof Error ? e.message : "Sync failed";
    await touchOrg({ lastError: message, status: "error" });
    return { ok: false, error: message };
  }
}

export type SyncRunResult =
  | {
      ok: true;
      agents: { agents: number; mapped: number };
      calls: { fetched: number; upserted: number; newLeads: number; skipped: number };
      /** False while the sync is still working through older calls (it continues every 5 minutes). */
      complete: boolean;
      /** Calls are fetched up to here so far, and the catch-up began here. */
      behindUntil?: string;
      catchUpFrom?: string;
      /** Another sync held the lock; it (or the next run) takes the backfill over. */
      alreadyRunning?: boolean;
    }
  | { ok: false; error: string };

// ---- Automatic incremental sync ------------------------------------------------------------------------------------------
// Each run asks Smartflo for calls since the last saved cursor (minus an overlap, because a call shows up in the records after it ends
// and may still be updating, e.g. its recording), in pieces of at most MAX_WINDOW_MS with a pause between them, saving the cursor after
// each piece. A long gap is caught up over several runs; a run never asks for more than fits in its time.

const OVERLAP_MS = 45 * 60_000;
const FIRST_RUN_HOURS = 48;
/** A run's own time limit, inside the route's maxDuration (300 s), so it always saves before the platform would stop it. */
const RUN_BUDGET_MS = 240_000;
const LOCK_MS = 6 * 60_000;
/**
 * The most one request window asks Smartflo for. The account is shared with other departments, so a long window is thousands of calls
 * and many pages; 2 hours keeps each piece to a few requests.
 */
const MAX_WINDOW_MS = 2 * 3600_000;

export type TickResult =
  | {
      ran: true;
      ok: true;
      fetched: number;
      upserted: number;
      newLeads: number;
      skipped: number;
      lastSyncAt: string;
      /** Still catching up: calls are fetched up to here so far, and the catch-up (a backfill or a long gap) began at catchUpFrom. */
      behindUntil?: string;
      catchUpFrom?: string;
    }
  | { ran: true; ok: false; error: string; lastSyncAt: string | null; retryAt?: string }
  | {
      ran: false;
      reason: "disabled" | "after_hours" | "fresh" | "busy" | "not_connected";
      lastSyncAt: string | null;
      /** Read from the row (absent on the no-database fast path): the catch-up another run is working through, or null when none. */
      progress?: { behindUntil: string; catchUpFrom: string } | null;
    }
  | { ran: false; reason: "rate_limited"; retryAt: string; lastSyncAt: string | null };

// Calls already handled by this server instance, so the overlap window is not re-processed every run. Calls that belong to
// other departments are included: they are fetched every time but cheap to skip. A cold instance simply processes them once.
const seen = globalThis as unknown as { __seenCalls?: Map<string, string>; __lastTickAt?: number; __gapMs?: number; __lastSyncAt?: string };
const signature = (c: SfCall) => `${c.status}|${c.endedAt?.getTime() ?? ""}|${c.durationSec}|${c.answeredSec}|${c.recordingUrl ?? ""}`;

function onlyChanged(list: SfCall[]): SfCall[] {
  const cache = (seen.__seenCalls ??= new Map());
  return list.filter((c) => cache.get(c.callId) !== signature(c));
}

function remember(list: SfCall[]) {
  const cache = (seen.__seenCalls ??= new Map());
  for (const c of list) cache.set(c.callId, signature(c));
  if (cache.size > 5000) for (const k of [...cache.keys()].slice(0, cache.size - 3000)) cache.delete(k);
}

const istHour = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).getUTCHours();

/**
 * Cheap, safe to call as often as you like (every open browser tab does): it returns at once when a run started recently (the minimum
 * gap, 5 minutes by default, counts from the last ATTEMPT, so failures do not retry every minute), when another instance is already
 * syncing, while Smartflo has rate-limited us, or outside working hours. `force` skips the gap and working-hours checks, never the
 * rate-limit pause.
 */
export async function runIncrementalSync(opts: { force?: boolean; budgetMs?: number } = {}): Promise<TickResult> {
  // No database round trip at all when this instance has just run (the common case with many tabs open).
  if (!opts.force && seen.__lastTickAt && Date.now() - seen.__lastTickAt < (seen.__gapMs ?? 300_000)) {
    return { ran: false, reason: "fresh", lastSyncAt: seen.__lastSyncAt ?? null };
  }
  const cfg = await getAutoSyncConfig();
  seen.__gapMs = cfg.minGapSec * 1000;
  const org = await ensureOrgIntegration();
  const lastSyncAt = org?.lastSyncAt?.toISOString() ?? null;
  if (!org || (env.smartfloMode === "live" && !org.encryptedSecret)) return { ran: false, reason: "not_connected", lastSyncAt };
  const paused = pausedUntil(org.meta);
  if (paused) {
    pauseSmartflo(paused);
    return { ran: false, reason: "rate_limited", retryAt: paused.toISOString(), lastSyncAt };
  }
  if (!opts.force) {
    if (!cfg.enabled) return { ran: false, reason: "disabled", lastSyncAt };
    const h = istHour(new Date());
    if (h < cfg.startHour || h >= cfg.endHour) return { ran: false, reason: "after_hours", lastSyncAt };
  }

  // Take the lease and enforce the minimum gap in ONE statement, so tabs and schedulers running at once cannot sync twice.
  const startedAt = new Date();
  const patch = JSON.stringify({ syncLockUntil: new Date(startedAt.getTime() + LOCK_MS).toISOString(), lastAttemptAt: startedAt.toISOString() });
  const lastRun = sql`coalesce((${integrations.meta}->>'lastAttemptAt')::timestamptz, ${integrations.lastSyncAt})`;
  const gap = opts.force ? sql`true` : sql`(${lastRun} is null or ${lastRun} < now() - make_interval(secs => ${cfg.minGapSec}))`;
  const claimed = await db
    .update(integrations)
    .set({ meta: sql`${integrations.meta} || ${patch}::jsonb` })
    .where(
      and(
        eq(integrations.id, org.id),
        sql`((${integrations.meta}->>'syncLockUntil') is null or (${integrations.meta}->>'syncLockUntil')::timestamptz < now())`,
        gap,
      ),
    )
    .returning({ id: integrations.id, meta: integrations.meta });
  if (!claimed.length) {
    const fresh = opts.force ? "busy" : "fresh";
    const m = (org.meta ?? {}) as Record<string, unknown>;
    const progress =
      typeof m.catchUpFrom === "string" && typeof m.syncCursor === "string" ? { behindUntil: m.syncCursor, catchUpFrom: m.catchUpFrom } : null;
    return { ran: false, reason: fresh, lastSyncAt, progress };
  }
  seen.__lastTickAt = Date.now();
  const deadline = startedAt.getTime() + Math.min(opts.budgetMs ?? RUN_BUDGET_MS, RUN_BUDGET_MS);
  // The row as it was when the lock was taken: a rewind (Sync now / Backfill / the daily reconcile) saved just before counts.
  const meta = (claimed[0].meta ?? {}) as Record<string, unknown>;
  const parseTime = (v: unknown) => {
    const t = typeof v === "string" ? Date.parse(v) : NaN;
    return Number.isNaN(t) ? null : t;
  };
  const rewindRaw = typeof meta.rewindTo === "string" ? meta.rewindTo : null;
  const rewindTo = parseTime(rewindRaw);

  // `consumed` is the rewind this run took over: it is removed only if nobody asked for another one meanwhile.
  const saveProgress = (cursor: Date, extra: Record<string, unknown>) => {
    const done = new Date();
    seen.__lastSyncAt = done.toISOString();
    return db
      .update(integrations)
      .set({
        lastSyncAt: done,
        lastError: null,
        status: "connected",
        updatedAt: done,
        meta: sql`(${integrations.meta} || ${JSON.stringify({ syncCursor: cursor.toISOString(), rateLimitedUntil: null, ...extra })}::jsonb) - (case when ${integrations.meta}->>'rewindTo' = ${rewindRaw}::text then 'rewindTo' else '' end)`,
      })
      .where(eq(integrations.id, org.id));
  };

  const totals = { fetched: 0, upserted: 0, newLeads: 0, skipped: 0 };
  let saved = false;
  try {
    const sf = await getSmartflo();
    const cursor = parseTime(meta.syncCursor);
    let base = cursor !== null ? cursor - OVERLAP_MS : startedAt.getTime() - FIRST_RUN_HOURS * 3600_000;
    if (rewindTo !== null && rewindTo < base) base = rewindTo;
    let from = Math.max(base, startedAt.getTime() - 90 * 24 * 3600_000);
    const latest = startedAt.getTime() + 3600_000;
    // Where this catch-up began, for "day 11 of 26": kept across runs, earlier when a rewind reaches further back.
    const knownStart = parseTime(meta.catchUpFrom);
    const catchUpFrom = latest - from > MAX_WINDOW_MS ? Math.min(knownStart ?? from, from) : knownStart;
    let behind = true;
    for (let piece = 0; ; piece++) {
      // Each piece needs time for a few pages; stop early rather than be cut off mid-piece.
      if (piece > 0 && Date.now() > deadline - 60_000) break;
      const to = Math.min(latest, from + MAX_WINDOW_MS);
      const list = await sf.listCalls({ from: new Date(from), to: new Date(to) }, { deadline });
      const res = await ingestCalls(onlyChanged(list), "sync");
      logPiece("incremental", from, to, list.length, res.upserted, res.skipped);
      remember(list);
      totals.fetched += list.length;
      totals.upserted += res.upserted;
      totals.newLeads += res.newLeads;
      totals.skipped += res.skipped;
      behind = to < latest;
      // The cursor is where the next piece starts: the piece's end, or the start of this run once caught up (the overlap re-reads it).
      await saveProgress(behind ? new Date(to) : startedAt, {
        catchUpFrom: behind && catchUpFrom !== null ? new Date(catchUpFrom).toISOString() : null,
      });
      console.log(`[ivr sync] cursor now ${(behind ? new Date(to) : startedAt).toISOString()}${behind ? " (still catching up)" : " (caught up)"}`);
      saved = true;
      if (!behind) break;
      from = to;
      await sleep(CHUNK_PAUSE_MS);
    }
    const done = new Date();
    await release(org.id, {
      lastTick: { at: done.toISOString(), ...totals, ms: done.getTime() - startedAt.getTime(), behind },
    });
    return {
      ran: true,
      ok: true,
      ...totals,
      lastSyncAt: done.toISOString(),
      ...(behind
        ? { behindUntil: new Date(from).toISOString(), ...(catchUpFrom !== null ? { catchUpFrom: new Date(catchUpFrom).toISOString() } : {}) }
        : {}),
    };
  } catch (e) {
    // Pieces already done stay saved; the next run starts after the last one.
    console.error(`[ivr sync] incremental run failed after ${totals.fetched} records: ${e instanceof Error ? e.message : String(e)}`);
    if (e instanceof SmartfloRateLimitError) {
      await saveRateLimit(org.id, e);
      return { ran: true, ok: false, error: e.message, retryAt: e.retryAt.toISOString(), lastSyncAt: saved ? seen.__lastSyncAt ?? lastSyncAt : lastSyncAt };
    }
    const message = e instanceof Error ? e.message : "Sync failed";
    await release(org.id);
    await touchOrg({ lastError: message, status: "error" });
    return { ran: true, ok: false, error: message, lastSyncAt };
  }
}

function release(orgId: string, extra: Record<string, unknown> = {}) {
  return db
    .update(integrations)
    .set({ meta: sql`${integrations.meta} || ${JSON.stringify({ syncLockUntil: null, ...extra })}::jsonb` })
    .where(eq(integrations.id, orgId));
}

/** Store a webhook payload untouched, then merge it into calls when it carries call data. */
export async function processWebhook(payload: Record<string, unknown>) {
  const trigger = webhookEvent(payload);
  const callId = String(payload.call_id ?? payload.$call_id ?? "") || null;
  const [ev] = await db.insert(callEvents).values({ trigger, callId, payload }).returning({ id: callEvents.id });
  try {
    const call = normalizeWebhook(payload);
    if (call) await ingestCalls([call], "webhook");
    await db.update(callEvents).set({ processedAt: new Date() }).where(eq(callEvents.id, ev.id));
  } catch (e) {
    await db
      .update(callEvents)
      .set({ error: e instanceof Error ? e.message : "processing failed" })
      .where(eq(callEvents.id, ev.id));
    throw e;
  }
}

// One shared fetch every few seconds serves all open dashboards.
const live = globalThis as unknown as { __live?: { at: number; data: SfLiveCall[]; pending?: Promise<SfLiveCall[]> } };
const LIVE_TTL_MS = 15_000;
const LIVE_WAIT_MS = 1200;

/** Last known live calls with no network call at all. Page renders use this so they never wait on Smartflo. */
export function cachedLiveCalls(): SfLiveCall[] {
  return live.__live?.data ?? [];
}

export async function getLiveCalls(): Promise<SfLiveCall[]> {
  const c = live.__live;
  if (c && Date.now() - c.at < LIVE_TTL_MS) return c.data;
  // While Smartflo is rate-limiting us, show the last known live calls and ask it nothing.
  if (smartfloPausedUntil()) return c?.data ?? [];
  // "Active calls" is a nice-to-have: never hold a page up for Smartflo. Wait briefly, then fall back to the last known value.
  const soon = (p: Promise<SfLiveCall[]>) =>
    Promise.race([p, new Promise<SfLiveCall[]>((resolve) => setTimeout(() => resolve(live.__live?.data ?? []), LIVE_WAIT_MS))]);
  if (c?.pending) return soon(c.pending);
  const pending = (async () => {
    try {
      const all = await (await getSmartflo()).liveCalls();
      // Only calls on Membership agents' phones (agents linked to IVR-CRM agents); the account is shared with other departments.
      const [mappedAgents, crmUsers] = await Promise.all([
        db.select({ number: smartfloAgents.number, ext: smartfloAgents.extension }).from(smartfloAgents).where(isNotNull(smartfloAgents.mappedUserId)),
        listCallers().then((ps) => ps.map((p) => ({ phone: p.phone, ext: p.softphoneExtension }))),
      ]);
      const mine = new Set(
        [...mappedAgents.flatMap((a) => [lineKey(a.number), lineKey(a.ext)]), ...crmUsers.flatMap((u) => [lineKey(u.phone), lineKey(u.ext)])].filter(Boolean),
      );
      const data = all.filter((l) => mine.has(lineKey(l.agentNumber)));
      live.__live = { at: Date.now(), data };
      return data;
    } catch {
      return live.__live?.data ?? [];
    }
  })();
  live.__live = { at: c?.at ?? 0, data: c?.data ?? [], pending };
  return soon(pending);
}

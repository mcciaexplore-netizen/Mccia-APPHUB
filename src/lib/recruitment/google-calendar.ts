import "server-only";
import { randomUUID } from "node:crypto";

/**
 * Google Calendar, for interviews (through Google's REST API; no SDK). When it is connected, scheduling an interview creates an event on
 * the MCCIA calendar with the interviewer, the candidate and the person who scheduled it as guests, and Google emails them its invitation
 * (sendUpdates=all). For a "Google Meet" interview the event also gets a Meet link. Cancelling deletes the event, and Google tells the
 * guests. Set up once (docs/google-calendar-setup.md):
 *
 *   GOOGLE_CALENDAR_CLIENT_ID, GOOGLE_CALENDAR_CLIENT_SECRET   an OAuth client of a Google Cloud project with the Calendar API on
 *   GOOGLE_CALENDAR_REFRESH_TOKEN                              of the Google account whose calendar holds the interviews
 *   GOOGLE_CALENDAR_ID                                         optional; default "primary" (that account's own calendar)
 *
 * Without them the module works as before: HR pastes a meeting link, and the emails carry a calendar file (ics.ts) instead.
 */

const env = (k: string) => (process.env[k] ?? "").trim();
export const googleCalendarConfigured = () => !!(env("GOOGLE_CALENDAR_CLIENT_ID") && env("GOOGLE_CALENDAR_CLIENT_SECRET") && env("GOOGLE_CALENDAR_REFRESH_TOKEN"));
const calendarId = () => env("GOOGLE_CALENDAR_ID") || "primary";

export class GoogleCalendarError extends Error {}

/** A short-lived access token from the refresh token, kept until a minute before it expires. */
const cache = globalThis as unknown as { __recGoogleToken?: { token: string; until: number } };
async function accessToken(): Promise<string> {
  const c = cache.__recGoogleToken;
  if (c && c.until > Date.now() + 60_000) return c.token;
  let res: Response;
  try {
    res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env("GOOGLE_CALENDAR_CLIENT_ID"), client_secret: env("GOOGLE_CALENDAR_CLIENT_SECRET"),
        refresh_token: env("GOOGLE_CALENDAR_REFRESH_TOKEN"), grant_type: "refresh_token",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new GoogleCalendarError("Google Calendar could not be reached. Try again, or choose another meeting type.");
  }
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) {
    console.error(`[recruitment] Google token refused: ${j.error ?? res.status} ${j.error_description ?? ""}`);
    throw new GoogleCalendarError(j.error === "invalid_grant"
      ? "Google Calendar's sign-in has expired or was revoked. A new refresh token is needed (docs/google-calendar-setup.md)."
      : "Google Calendar refused the sign-in. Check the GOOGLE_CALENDAR_* settings.");
  }
  cache.__recGoogleToken = { token: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T | null> {
  const token = await accessToken();
  let res: Response;
  try {
    res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId())}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new GoogleCalendarError("Google Calendar could not be reached. Try again, or choose another meeting type.");
  }
  if (res.status === 204 || res.status === 410) return null; // deleted (or already gone)
  const j = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!res.ok) {
    console.error(`[recruitment] Google Calendar ${method} ${path.split("?")[0]} failed: ${res.status} ${j?.error?.message ?? ""}`);
    throw new GoogleCalendarError(res.status === 404 ? `The Google calendar "${calendarId()}" was not found (GOOGLE_CALENDAR_ID).` : `Google Calendar refused the event (${res.status}).`);
  }
  return j;
}

type GEvent = {
  id: string; htmlLink?: string; hangoutLink?: string; iCalUID?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[]; createRequest?: { status?: { statusCode?: string } } };
};

const meetOf = (e: GEvent | null) => e?.hangoutLink ?? e?.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri ?? null;

/**
 * Creates the interview's event (and its Meet link when `meet`). Google sends the guests its invitation. Returns the event's id, page,
 * calendar UID and Meet link; a Meet link Google is still making is asked for again once, a few seconds later.
 */
export async function createInterviewEvent(e: {
  summary: string; description: string; start: Date; durationMinutes: number; location: string | null; guests: string[]; meet: boolean;
}): Promise<{ id: string; htmlLink: string | null; iCalUID: string | null; meetLink: string | null }> {
  const end = new Date(e.start.getTime() + e.durationMinutes * 60_000);
  const created = await call<GEvent>("POST", `/events?conferenceDataVersion=1&sendUpdates=all`, {
    summary: e.summary,
    description: e.description,
    start: { dateTime: e.start.toISOString(), timeZone: "Asia/Kolkata" },
    end: { dateTime: end.toISOString(), timeZone: "Asia/Kolkata" },
    ...(e.location ? { location: e.location } : {}),
    attendees: [...new Set(e.guests.filter(Boolean).map((g) => g.toLowerCase()))].map((email) => ({ email })),
    reminders: { useDefault: false, overrides: [{ method: "email", minutes: 24 * 60 }, { method: "popup", minutes: 30 }] },
    ...(e.meet ? { conferenceData: { createRequest: { requestId: randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
  });
  if (!created) throw new GoogleCalendarError("Google Calendar did not return the event.");
  let meetLink = meetOf(created);
  if (e.meet && !meetLink) {
    await new Promise((r) => setTimeout(r, 2500));
    meetLink = meetOf(await call<GEvent>("GET", `/events/${encodeURIComponent(created.id)}`));
  }
  if (e.meet && !meetLink) console.warn("[recruitment] Google Calendar made the event but no Meet link yet");
  return { id: created.id, htmlLink: created.htmlLink ?? null, iCalUID: created.iCalUID ?? null, meetLink };
}

/** Deletes an interview's event; Google tells the guests it was cancelled. An event already gone is fine. */
export async function deleteInterviewEvent(id: string): Promise<void> {
  await call("DELETE", `/events/${encodeURIComponent(id)}?sendUpdates=all`);
}

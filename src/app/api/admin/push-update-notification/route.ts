import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { rowsOf } from "@/lib/recruitment/db";
import { assertHeadAdmin } from "@/lib/permissions";
import { notify } from "@/lib/attendance/notice";
import { vapidPublicKey } from "@/lib/attendance/push";

export const dynamic = "force-dynamic";

/**
 * One-time announcement of the new MCCIA Attendance System logo, to everyone who turned phone notifications on (att_push_subscriptions).
 * Support Admin only, POST only. Each person gets the notice once: it goes to the hub bell with a fixed dedupe key, and people who already
 * have it are skipped, so pressing it twice sends nothing new.
 *
 * A push carries no message (src/lib/attendance/push.ts): the phone wakes up, fetches the person's newest Attendance notice (this one) and
 * shows it with the new logo as its icon (public/attendance-sw.js).
 *
 *   curl -X POST https://<app hub>/api/admin/push-update-notification   (signed in as the Support Admin)
 */
const KEY = "apphub-update-attendance-logo-2026-12";
const NOTICE = { title: "MCCIA AppHub Updated", body: "New look! Open the app to see the latest updates.", link: "/attendance" };

export async function POST() {
  try {
    await assertHeadAdmin();
  } catch {
    return NextResponse.json({ error: "Support Admin only." }, { status: 403 });
  }
  if (!vapidPublicKey()) return NextResponse.json({ error: "Phone notifications are not set up (ATT_VAPID_PUBLIC_KEY / ATT_VAPID_PRIVATE_KEY)." }, { status: 400 });
  const people = rowsOf<{ userId: string }>(await db.execute(sql`
    select distinct s.user_id as "userId" from att_push_subscriptions s join users u on u.id = s.user_id
    where u.is_active and u.status = 'approved'
      and not exists (select 1 from hub_notifications n where n.user_id = s.user_id and n.dedupe_key = ${`att:${KEY}`})`));
  await notify(people.map((p) => ({ userId: p.userId, key: KEY, ...NOTICE })));
  return NextResponse.json({ ok: true, people: people.length, note: people.length ? "Sent to every browser these people turned notifications on in." : "Everyone with notifications on already has this notice." });
}

export function GET() {
  return NextResponse.json({ error: "Use POST." }, { status: 405, headers: { allow: "POST" } });
}

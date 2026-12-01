import "server-only";
import { calendar, type calendar_v3 } from "@googleapis/calendar";
import { JWT } from "google-auth-library";

/**
 * Google Calendar, for interviews, signed in as a Google Cloud service account (it does not expire, unlike a person's sign-in). When it is
 * connected, scheduling an interview creates an event on the MCCIA calendar; cancelling deletes it. Set up once
 * (docs/google-calendar-setup.md):
 *
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL         the service account's email (...@....iam.gserviceaccount.com)
 *   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY   its private key (the "private_key" of its JSON key file; "\n" in it are turned into line breaks)
 *   GOOGLE_CALENDAR_ID                   the calendar the events go on, shared with the service account ("Make changes to events").
 *                                        A service account has no calendar of its own worth using, so set this.
 *   GOOGLE_CALENDAR_IMPERSONATE          optional: a Google Workspace user the service account acts as (needs domain-wide delegation, set up
 *                                        by the Workspace admin). Only then do events get guests (Google emails them its invitation):
 *                                        Google refuses guests to a service account acting as itself. Google Meet links are asked for
 *                                        either way; if Google refuses one, HR is told and nothing is saved.
 *
 * Without the first two the module works as before: HR pastes a meeting link, and our emails carry a calendar file (ics.ts) instead.
 */

const env = (k: string) => (process.env[k] ?? "").trim();
const privateKey = () => env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY").replace(/\\n/g, "\n");
export const googleCalendarConfigured = () => !!(env("GOOGLE_SERVICE_ACCOUNT_EMAIL") && privateKey());
/** Google Meet links: asked for whenever the service account is configured. */
export const googleCanInvite = () => googleCalendarConfigured();
/** Guests (and Google's invitation emails): only when acting as a Workspace user (domain-wide delegation). */
export const googleInvitesGuests = () => googleCalendarConfigured() && !!env("GOOGLE_CALENDAR_IMPERSONATE");
const calendarId = () => env("GOOGLE_CALENDAR_ID") || "primary";

export class GoogleCalendarError extends Error {}

/** The Calendar API client, signed in with the service account's key (the library fetches and renews its tokens itself). */
const cached = globalThis as unknown as { __recGoogleCalendar?: calendar_v3.Calendar };
function client(): calendar_v3.Calendar {
  if (!cached.__recGoogleCalendar) {
    const auth = new JWT({
      email: env("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
      key: privateKey(),
      scopes: ["https://www.googleapis.com/auth/calendar"],
      ...(env("GOOGLE_CALENDAR_IMPERSONATE") ? { subject: env("GOOGLE_CALENDAR_IMPERSONATE") } : {}),
    });
    cached.__recGoogleCalendar = calendar({ version: "v3", auth });
  }
  return cached.__recGoogleCalendar;
}

/** Turns a Google failure into a message for HR (the details go to the server log). */
function explain(e: unknown, what: string): GoogleCalendarError {
  const err = e as { code?: number | string; status?: number; message?: string; response?: { status?: number; data?: { error?: string | { message?: string }; error_description?: string } } };
  const status = Number(err.response?.status ?? err.status ?? err.code) || 0;
  const data = err.response?.data;
  const detail = typeof data?.error === "string" ? `${data.error} ${data.error_description ?? ""}` : (data?.error?.message ?? err.message ?? "");
  console.error(`[recruitment] Google Calendar ${what} failed: ${status || "network"} ${detail}`.trim());
  if (/invalid_grant|invalid_client|unauthorized_client|DECODER|PEM|private key/i.test(detail)) {
    return new GoogleCalendarError(/unauthorized_client/i.test(detail)
      ? "Google refused to let the service account act as GOOGLE_CALENDAR_IMPERSONATE (domain-wide delegation is not set up for it)."
      : "Google refused the service account's sign-in. Check GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.");
  }
  if (status === 404) return new GoogleCalendarError(`The Google calendar "${calendarId()}" was not found, or it is not shared with the service account (GOOGLE_CALENDAR_ID).`);
  if (status === 403) {
    return new GoogleCalendarError(/attendee|Domain-Wide/i.test(detail)
      ? "Google does not let the service account invite guests. Set GOOGLE_CALENDAR_IMPERSONATE (domain-wide delegation), or schedule without Google Meet."
      : "The service account may not change that calendar: share it with the service account (\"Make changes to events\"), and make sure the Calendar API is on.");
  }
  if (status === 400 && /conference/i.test(detail)) {
    return new GoogleCalendarError("Google would not create a Meet link on this calendar for the service account. Choose \"Other link\" (a link from meet.google.com/new) or \"In person\".");
  }
  if (!status) return new GoogleCalendarError("Google Calendar could not be reached. Try again, or choose another meeting type.");
  return new GoogleCalendarError(`Google Calendar refused the event (${status}).`);
}

type GEvent = {
  id?: string | null; htmlLink?: string; hangoutLink?: string; iCalUID?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[]; createRequest?: { status?: { statusCode?: string } } };
};

const meetOf = (e: GEvent | null) => e?.hangoutLink ?? e?.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri ?? null;

/**
 * Creates the interview's event, and its Meet link when `meet`. Guests (and Google's invitation emails) only when acting as a Workspace
 * user (googleInvitesGuests); our own emails, with the Meet link, reach everyone either way. A Meet link Google is still making is asked
 * for again once; if none comes, the event is deleted and HR is told, so no interview is saved without a link to join.
 */
export async function createInterviewEvent(e: {
  summary: string; description: string; start: Date; durationMinutes: number; location: string | null; guests: string[]; meet: boolean;
}): Promise<{ id: string; htmlLink: string | null; iCalUID: string | null; meetLink: string | null }> {
  const end = new Date(e.start.getTime() + e.durationMinutes * 60_000);
  const invite = googleInvitesGuests();
  let created: GEvent;
  try {
    const res = await client().events.insert({
      calendarId: calendarId(),
      conferenceDataVersion: e.meet ? 1 : 0,
      sendUpdates: invite ? "all" : "none",
      requestBody: {
        summary: e.summary,
        description: e.description,
        start: { dateTime: e.start.toISOString(), timeZone: "Asia/Kolkata" },
        end: { dateTime: end.toISOString(), timeZone: "Asia/Kolkata" },
        ...(e.location ? { location: e.location } : {}),
        ...(invite ? { attendees: [...new Set(e.guests.filter(Boolean).map((g) => g.toLowerCase()))].map((email) => ({ email })) } : {}),
        reminders: { useDefault: false, overrides: [{ method: "email", minutes: 24 * 60 }, { method: "popup", minutes: 30 }] },
        ...(e.meet ? { conferenceData: { createRequest: { requestId: `mccia-${Date.now()}-${Math.random().toString(36).slice(2)}`, conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
      },
    });
    created = res.data as GEvent;
  } catch (err) {
    throw explain(err, "create");
  }
  if (!created?.id) throw new GoogleCalendarError("Google Calendar did not return the event.");
  let meetLink = meetOf(created);
  if (e.meet && !meetLink) {
    await new Promise((r) => setTimeout(r, 2500));
    try {
      meetLink = meetOf((await client().events.get({ calendarId: calendarId(), eventId: created.id })).data as GEvent);
    } catch {
      // the event exists; the link can be seen on it later
    }
    if (!meetLink) {
      console.warn("[recruitment] Google Calendar made the event but no Meet link; deleting it");
      await client().events.delete({ calendarId: calendarId(), eventId: created.id, sendUpdates: "none" }).catch(() => {});
      throw new GoogleCalendarError("Google made the event but no Meet link. Try again, or choose \"Other link\" (a link from meet.google.com/new).");
    }
  }
  return { id: created.id, htmlLink: created.htmlLink ?? null, iCalUID: created.iCalUID ?? null, meetLink };
}

/** Deletes an interview's event (guests are told when acting as a Workspace user). An event already gone is fine. */
export async function deleteInterviewEvent(id: string): Promise<void> {
  try {
    await client().events.delete({ calendarId: calendarId(), eventId: id, sendUpdates: googleInvitesGuests() ? "all" : "none" });
  } catch (err) {
    const status = Number((err as { response?: { status?: number }; code?: number }).response?.status ?? (err as { code?: number }).code);
    if (status === 404 || status === 410) return;
    throw explain(err, "delete");
  }
}

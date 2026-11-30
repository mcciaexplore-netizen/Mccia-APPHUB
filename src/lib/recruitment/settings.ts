import "server-only";
import { sql } from "drizzle-orm";
import { db, rowsOf } from "./db";

/**
 * Recruitment settings (rec_settings, key → JSON): the round names offered when scheduling, and the five candidate emails. An email
 * template is a subject and a body with {placeholders}: {candidate}, {job}, {department}, {date}, {time}, {round}, {location}, {link},
 * {salary}, {joining}, {expires}. A placeholder with no value for that email is left out.
 */

export const EMAIL_KEYS = ["application_received", "shortlisted", "interview_scheduled", "offer_sent", "rejected"] as const;
export type EmailKey = (typeof EMAIL_KEYS)[number];
export type EmailTemplate = { subject: string; body: string };

export const EMAIL_LABEL: Record<EmailKey, string> = {
  application_received: "Application received",
  shortlisted: "Shortlisted",
  interview_scheduled: "Interview scheduled",
  offer_sent: "Offer sent",
  rejected: "Rejected",
};

export const DEFAULT_EMAILS: Record<EmailKey, EmailTemplate> = {
  application_received: {
    subject: "We received your application for {job}",
    body: "Dear {candidate},\n\nThank you for applying to MCCIA for the position of {job} ({department}). We will review your application and contact you within 5-7 business days.\n\nRegards,\nMCCIA Recruitment",
  },
  shortlisted: {
    subject: "Your application for {job}: shortlisted",
    body: "Dear {candidate},\n\nGood news: you have been shortlisted for the position of {job} at MCCIA. We will contact you shortly about the next steps.\n\nRegards,\nMCCIA Recruitment",
  },
  interview_scheduled: {
    subject: "Interview for {job} on {date}",
    body: "Dear {candidate},\n\nYour {round} for the position of {job} at MCCIA is scheduled on {date} at {time} (India time).\nWhere: {location}\n{link}\n\nPlease reply to this email if you need to change the time.\n\nRegards,\nMCCIA Recruitment",
  },
  offer_sent: {
    subject: "Offer of employment: {job} at MCCIA",
    body: "Dear {candidate},\n\nWe are pleased to offer you the position of {job} in {department} at MCCIA, at ₹{salary} per annum, joining on {joining}.\n\nYour offer letter and the buttons to accept or decline are here (the offer is open until {expires}):\n{link}\n\nRegards,\nMCCIA Recruitment",
  },
  rejected: {
    subject: "Your application for {job}",
    body: "Dear {candidate},\n\nThank you for your interest in the position of {job} at MCCIA. After careful consideration we will not be moving forward with your application at this time. We wish you the best.\n\nRegards,\nMCCIA Recruitment",
  },
};

export const DEFAULT_ROUND_NAMES = ["HR Round", "Technical Round", "Director Round"];

async function read<T>(key: string): Promise<T | null> {
  const [r] = rowsOf<{ value: T }>(await db.execute(sql`select value from rec_settings where key = ${key}`));
  return r?.value ?? null;
}
async function write(key: string, value: unknown): Promise<void> {
  await db.execute(sql`insert into rec_settings (key, value) values (${key}, ${JSON.stringify(value)}::jsonb)
    on conflict (key) do update set value = excluded.value, updated_at = now()`);
}

export async function getRoundNames(): Promise<string[]> {
  const v = await read<string[]>("round_names");
  return Array.isArray(v) && v.length ? v : DEFAULT_ROUND_NAMES;
}
export const saveRoundNames = (names: string[]) => write("round_names", names);

export async function getEmailTemplates(): Promise<Record<EmailKey, EmailTemplate>> {
  const v = (await read<Partial<Record<EmailKey, EmailTemplate>>>("email_templates")) ?? {};
  return Object.fromEntries(EMAIL_KEYS.map((k) => [k, v[k]?.subject && v[k]?.body ? v[k] : DEFAULT_EMAILS[k]])) as Record<EmailKey, EmailTemplate>;
}
export const saveEmailTemplates = (t: Record<EmailKey, EmailTemplate>) => write("email_templates", t);

/** Fills a template's {placeholders}; a line that is only an empty placeholder is dropped. */
export function fill(text: string, values: Record<string, string | null | undefined>): string {
  return text
    .split("\n")
    .map((line) => {
      const empty = /^\s*\{(\w+)\}\s*$/.exec(line);
      if (empty && !values[empty[1]]) return null;
      return line.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");
    })
    .filter((l): l is string => l !== null)
    .join("\n");
}

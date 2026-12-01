import { escapeHtml } from "@/lib/mail";

/**
 * MCCIA's email layout for Recruitment (candidates and staff alike): the logo on top, the message, a footer. Built from the same plain text
 * the templates are written in, so every email also goes with a plain-text version:
 *   - a blank line starts a new paragraph;
 *   - lines starting with "• " (or "- ") become a list;
 *   - a line that is exactly [[button]] becomes a button to `button.url` (in the plain text: "label: url"); [[button:join]],
 *     [[button:calendar]] and so on become the buttons of `buttons` with that key (a line whose button is missing is left out);
 *   - web addresses become links.
 * Table-based with inline styles, which is what email programs (Outlook, Gmail) render reliably.
 */

const NAVY = "#2a6b7c";

const linkify = (escaped: string) => escaped.replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" style="color:${NAVY}">${u}</a>`);

export type EmailButton = { label: string; url: string; tone?: "green" | "navy" };

export function renderEmail(text: string, opts: { logoUrl: string | null; button?: EmailButton | null; buttons?: Record<string, EmailButton | null>; footer?: string }): { html: string; text: string } {
  const pick = (key: string | undefined): EmailButton | null => (key ? (opts.buttons?.[key] ?? null) : (opts.button ?? Object.values(opts.buttons ?? {}).find(Boolean) ?? null));
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/).map((b) => b.split("\n"));
  const parts: string[] = [];
  for (const lines of blocks) {
    let para: string[] = [];
    let list: string[] = [];
    const flushPara = () => { if (para.length) parts.push(`<p style="margin:0 0 14px;line-height:1.6">${para.map((l) => linkify(escapeHtml(l))).join("<br>")}</p>`); para = []; };
    const flushList = () => { if (list.length) parts.push(`<ul style="margin:0 0 14px;padding-left:22px;line-height:1.7">${list.map((l) => `<li>${linkify(escapeHtml(l))}</li>`).join("")}</ul>`); list = []; };
    for (const raw of lines) {
      const line = raw.trimEnd();
      const tag = /^\s*\[\[button(?::(\w+))?\]\]\s*$/.exec(line);
      if (tag) {
        flushPara(); flushList();
        const b = pick(tag[1]);
        if (b) {
          const bg = b.tone === "green" ? "#16a34a" : NAVY;
          parts.push(`<p style="margin:6px 0 16px"><a href="${escapeHtml(b.url)}" style="display:inline-block;background:${bg};color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 24px;border-radius:8px">${escapeHtml(b.label)}</a></p>`);
        }
        continue;
      }
      const bullet = /^\s*[•\-]\s+(.*)$/.exec(line);
      if (bullet) { flushPara(); list.push(bullet[1]); } else if (line.trim()) { flushList(); para.push(line); }
    }
    flushPara(); flushList();
  }
  const header = opts.logoUrl
    ? `<img src="${escapeHtml(opts.logoUrl)}" alt="MCCIA" width="150" style="display:block;height:auto;border:0">`
    : `<span style="font-size:22px;font-weight:bold;color:${NAVY}">MCCIA</span>`;
  const footer = opts.footer ?? "Mahratta Chamber of Commerce, Industries and Agriculture · Pune, Maharashtra";
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f1f5f9">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px">
<tr><td style="padding:22px 28px;border-bottom:3px solid ${NAVY}">${header}</td></tr>
<tr><td style="padding:26px 28px 12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#0f172a">${parts.join("\n")}</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748b">${escapeHtml(footer)}</td></tr>
</table></td></tr></table></body></html>`;
  const plain = text
    .replace(/^[ \t]*\[\[button(?::(\w+))?\]\][ \t]*$/gm, (_, key: string | undefined) => { const b = pick(key); return b ? `${b.label}: ${b.url}` : ""; })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { html, text: `${plain}\n\n--\n${footer}\n` };
}

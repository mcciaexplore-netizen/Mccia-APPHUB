import { escapeHtml } from "@/lib/mail";

/**
 * MCCIA's email layout for Recruitment (candidates and staff alike): the logo on top, the message, a footer. Built from the same plain text
 * the templates are written in, so every email also goes with a plain-text version:
 *   - a blank line starts a new paragraph;
 *   - lines starting with "• " (or "- ") become a list;
 *   - a line that is exactly [[button]] becomes a button to `button.url` (in the plain text: "label: url");
 *   - web addresses become links.
 * Table-based with inline styles, which is what email programs (Outlook, Gmail) render reliably.
 */

const NAVY = "#2a6b7c";

const linkify = (escaped: string) => escaped.replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" style="color:${NAVY}">${u}</a>`);

export function renderEmail(text: string, opts: { logoUrl: string | null; button?: { label: string; url: string } | null; footer?: string }): { html: string; text: string } {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/).map((b) => b.split("\n"));
  const parts: string[] = [];
  for (const lines of blocks) {
    let para: string[] = [];
    let list: string[] = [];
    const flushPara = () => { if (para.length) parts.push(`<p style="margin:0 0 14px;line-height:1.6">${para.map((l) => linkify(escapeHtml(l))).join("<br>")}</p>`); para = []; };
    const flushList = () => { if (list.length) parts.push(`<ul style="margin:0 0 14px;padding-left:22px;line-height:1.7">${list.map((l) => `<li>${linkify(escapeHtml(l))}</li>`).join("")}</ul>`); list = []; };
    for (const raw of lines) {
      const line = raw.trimEnd();
      if (line.trim() === "[[button]]") {
        flushPara(); flushList();
        if (opts.button) {
          parts.push(`<p style="margin:6px 0 20px"><a href="${escapeHtml(opts.button.url)}" style="display:inline-block;background:${NAVY};color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px">${escapeHtml(opts.button.label)}</a></p>`);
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
  const plain = text.replace(/^\s*\[\[button\]\]\s*$/m, opts.button ? `${opts.button.label}: ${opts.button.url}` : "").replace(/\n{3,}/g, "\n\n").trim();
  return { html, text: `${plain}\n\n--\n${footer}\n` };
}

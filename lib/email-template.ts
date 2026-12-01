// Designed HTML emails (1 Dec 2026, owner: "emails are very simple, no design"). One layout for
// every email we send: a slim header, a heading, a personal line (client emails, written by the
// AI when it is available), the message, an optional quote (the client's own note), one button,
// and a footer. Table layout + inline styles, because email apps ignore <style> and flexbox.
// Every value is escaped here; callers pass plain text. The plain text version stays in `body`.

/** The owner's palette (app/globals.css): slate for the button, soft blue and pink accents. */
const COLOURS = {
  page: "#f4f5f8",
  card: "#ffffff",
  text: "#1f2633",
  muted: "#5d6677",
  line: "#e3e6ec",
  button: "#56657e",
  accent: "#93b5c6",
  quote: "#eef4f7",
  personal: "#fbf7f8",
  personalLine: "#e4d8dc",
};

export type EmailDesign = {
  /** Shown as the big heading (usually the subject). */
  heading: string;
  /** One warm sentence for this person, set apart under the heading. Optional. */
  personal?: string | null;
  /** The message, one paragraph per entry; "" entries are skipped. */
  lines: string[];
  /** A quoted note, for example the client's own words. Optional. */
  quote?: { label: string; text: string } | null;
  button?: { label: string; url: string } | null;
  /** Small text under the button (for example "This link works once."). */
  smallPrint?: string | null;
  /** Who the email is from, in the header and the footer. */
  from?: string;
  /** Hidden first line many email apps show in the inbox list. */
  preheader?: string;
};

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Only http(s) links become buttons; anything else is dropped (never a javascript: link). */
function safeUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function renderEmailHtml(design: EmailDesign): string {
  const c = COLOURS;
  const from = escapeHtml(design.from ?? "Your content team");
  const font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
  const paragraphs = design.lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p style="margin:0 0 14px;${font}font-size:15px;line-height:24px;color:${c.text};">${escapeHtml(line)}</p>`)
    .join("");
  const personal = design.personal?.trim()
    ? `<tr><td style="padding:0 32px 18px;"><div style="background:${c.personal};border-left:3px solid ${c.personalLine};border-radius:8px;padding:12px 16px;${font}font-size:15px;line-height:23px;color:${c.text};font-style:italic;">${escapeHtml(design.personal.trim())}</div></td></tr>`
    : "";
  const quote = design.quote?.text.trim()
    ? `<tr><td style="padding:0 32px 18px;"><div style="background:${c.quote};border-left:3px solid ${c.accent};border-radius:8px;padding:12px 16px;"><p style="margin:0 0 4px;${font}font-size:12px;line-height:16px;color:${c.muted};text-transform:uppercase;letter-spacing:.06em;">${escapeHtml(design.quote.label)}</p><p style="margin:0;${font}font-size:15px;line-height:23px;color:${c.text};">${escapeHtml(design.quote.text.trim())}</p></div></td></tr>`
    : "";
  const url = design.button ? safeUrl(design.button.url) : null;
  const button =
    design.button && url
      ? `<tr><td style="padding:6px 32px 8px;"><a href="${escapeHtml(url)}" style="display:inline-block;background:${c.button};color:#ffffff;${font}font-size:15px;font-weight:600;line-height:20px;text-decoration:none;padding:12px 22px;border-radius:10px;">${escapeHtml(design.button.label)}</a></td></tr>
<tr><td style="padding:6px 32px 0;${font}font-size:12px;line-height:18px;color:${c.muted};">Button not working? Open this link: <a href="${escapeHtml(url)}" style="color:${c.button};word-break:break-all;">${escapeHtml(url)}</a></td></tr>`
      : "";
  const small = design.smallPrint ? `<tr><td style="padding:10px 32px 0;${font}font-size:12px;line-height:18px;color:${c.muted};">${escapeHtml(design.smallPrint)}</td></tr>` : "";
  const preheader = design.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(design.preheader)}</div>` : "";

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(design.heading)}</title></head>
<body style="margin:0;padding:0;background:${c.page};">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c.page};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${c.card};border:1px solid ${c.line};border-radius:16px;overflow:hidden;">
<tr><td style="background:${c.button};height:6px;line-height:6px;font-size:0;">&nbsp;</td></tr>
<tr><td style="padding:22px 32px 6px;${font}font-size:12px;line-height:16px;color:${c.muted};letter-spacing:.08em;text-transform:uppercase;font-weight:600;">${from}</td></tr>
<tr><td style="padding:4px 32px 18px;${font}font-size:22px;line-height:30px;font-weight:700;color:${c.text};">${escapeHtml(design.heading)}</td></tr>
${personal}
<tr><td style="padding:0 32px 4px;">${paragraphs}</td></tr>
${quote}
${button}
${small}
<tr><td style="padding:28px 32px 24px;"><div style="border-top:1px solid ${c.line};padding-top:14px;${font}font-size:12px;line-height:18px;color:${c.muted};">${from} · You get this email because you work with us on your videos.</div></td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

/** A thin notice bar on top of the HTML in test mode (lib/resend.ts routeEmail). */
export function testBannerHtml(html: string, meantFor: string): string {
  const bar = `<div style="background:#fff4d6;color:#5c4400;font-family:Arial,sans-serif;font-size:13px;padding:8px 12px;text-align:center;">Test mode: this email was meant for ${escapeHtml(meantFor)}.</div>`;
  return html.includes("<body") ? html.replace(/<body([^>]*)>/, `<body$1>${bar}`) : bar + html;
}

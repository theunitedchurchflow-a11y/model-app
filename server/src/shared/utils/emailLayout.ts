/** Everything typed by a person goes through this, so nobody can put links or markup of their own into an email. */
export const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** One line without control characters, so that a name cannot add headers to an email. */
export const oneLine = (text: string): string => text.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim();

interface EmailContent {
  heading: string;
  paragraphs: string[];
  button: { label: string; url: string };
  /** Why the reader got this email. */
  footer: string;
}

/** The same content as HTML and as plain text. Styles are inline, because mail programs drop everything else. */
export function emailLayout({ heading, paragraphs, button, footer }: EmailContent): { html: string; text: string } {
  const url = escapeHtml(button.url);
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RelateDB</title></head>
<body style="margin:0;padding:0;background:#f4f5f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e2e5e8;border-radius:12px">
<tr><td style="padding:24px 32px 0;font-size:16px;font-weight:600;color:#14181c">RelateDB</td></tr>
<tr><td style="padding:20px 32px 28px">
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.35;color:#14181c">${escapeHtml(heading)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4b545d">${escapeHtml(p)}</p>`).join("\n")}
<p style="margin:22px 0"><a href="${url}" style="display:inline-block;padding:11px 22px;border-radius:8px;background:#14181c;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${escapeHtml(button.label)}</a></p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#6b747d">Or open this link:<br><a href="${url}" style="color:#0b6e63;word-break:break-all">${url}</a></p>
</td></tr>
<tr><td style="padding:16px 32px 22px;border-top:1px solid #e2e5e8;font-size:12px;line-height:1.6;color:#6b747d">${escapeHtml(footer)}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
  return { html, text: [heading, ...paragraphs, `${button.label}: ${button.url}`, footer].join("\n\n") };
}

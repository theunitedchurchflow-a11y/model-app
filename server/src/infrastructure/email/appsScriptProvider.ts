import { SEND_TIMEOUT_MS, type EmailMessage, type EmailProvider, type EmailSender } from "./emailProvider";

export interface AppsScriptConfig {
  url?: string | undefined;
  /** A shared secret that the script compares with its `MAIL_TOKEN` property. */
  token?: string | undefined;
}

/**
 * A Google Apps Script web app that calls `MailApp.sendEmail`. It uses HTTPS, which no host blocks.
 * Emails come from the Google account that owns the script. Only the name shown can be chosen.
 */
export class AppsScriptProvider implements EmailProvider {
  readonly name = "apps_script" as const;

  constructor(private readonly config: AppsScriptConfig) {}

  get configured(): boolean {
    return Boolean(this.config.url);
  }

  async send(message: EmailMessage, sender: EmailSender): Promise<void> {
    if (!this.config.url) throw new Error("Apps Script is not configured");
    // Google answers with a redirect to the real response, which fetch follows.
    const res = await fetch(this.config.url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        to: message.to,
        subject: message.subject,
        htmlBody: message.html,
        body: message.text,
        name: sender.name,
        ...(sender.replyTo ? { replyTo: sender.replyTo } : {}),
        ...(this.config.token ? { token: this.config.token } : {}),
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Apps Script answered HTTP ${res.status}. Deploy it with "Execute as: Me" and "Who has access: Anyone"`);
    // A failure inside the script also arrives as 200, with the reason in the body.
    const reply = parseReply(text);
    if (reply.status !== "success" && reply.status !== "ok") throw new Error(`Apps Script: ${reply.message ?? "unknown error"}`);
  }
}

function parseReply(text: string): { status?: string; message?: string } {
  try {
    return JSON.parse(text) as { status?: string; message?: string };
  } catch {
    throw new Error('Apps Script did not answer with JSON. Use the address that ends in /exec, deployed with access for "Anyone"');
  }
}

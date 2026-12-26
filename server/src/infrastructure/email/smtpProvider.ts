import nodemailer, { type Transporter } from "nodemailer";
import { SEND_TIMEOUT_MS, type EmailMessage, type EmailProvider, type EmailSender } from "./emailProvider";

export interface SmtpConfig {
  host?: string | undefined;
  port: number;
  secure: boolean;
  user?: string | undefined;
  pass?: string | undefined;
  /** The address emails come from. */
  from?: string | undefined;
}

/** Any SMTP account, such as Gmail with an app password. Render's free plan blocks the SMTP ports. */
export class SmtpProvider implements EmailProvider {
  readonly name = "smtp" as const;
  private transporter: Transporter | null = null;

  constructor(private readonly config: SmtpConfig) {}

  get configured(): boolean {
    return Boolean(this.config.host && this.config.from);
  }

  async send(message: EmailMessage, sender: EmailSender): Promise<void> {
    const { host, port, secure, user, pass, from } = this.config;
    if (!host || !from) throw new Error("SMTP is not configured");
    this.transporter ??= nodemailer.createTransport({
      host,
      port,
      secure,
      ...(user ? { auth: { user, pass: pass ?? "" } } : {}),
      connectionTimeout: SEND_TIMEOUT_MS,
      greetingTimeout: SEND_TIMEOUT_MS,
      socketTimeout: SEND_TIMEOUT_MS,
    });
    await this.transporter.sendMail({
      from: { name: sender.name, address: from },
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      ...(sender.replyTo ? { replyTo: sender.replyTo } : {}),
    });
  }
}

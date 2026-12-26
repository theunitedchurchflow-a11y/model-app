export type EmailProviderName = "smtp" | "apps_script";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  /** For mail programs that do not show HTML. */
  text: string;
}

export interface EmailSender {
  name: string;
  replyTo?: string | undefined;
}

/** One way of getting an email out. Only the mailer uses these. */
export interface EmailProvider {
  readonly name: EmailProviderName;
  /** Whether the environment holds everything it needs. */
  readonly configured: boolean;
  /** Throws when the email did not go out. */
  send(message: EmailMessage, sender: EmailSender): Promise<void>;
}

/** Someone waits for the answer, and a second provider may still have to try. */
export const SEND_TIMEOUT_MS = 12_000;

import { env } from "../../config/env";
import { logger } from "../logger/logger";
import { AppsScriptProvider } from "./appsScriptProvider";
import type { EmailMessage, EmailProvider, EmailProviderName, EmailSender } from "./emailProvider";
import { SmtpProvider } from "./smtpProvider";

export interface MailerSettings {
  provider: EmailProviderName | "none";
  /** Whether the other provider is tried when the chosen one fails. */
  fallback: boolean;
  sender: EmailSender;
}

/** The only way to send email. `EMAIL_PROVIDER` chooses how, and nothing is sent while it is `none`. */
export class Mailer {
  static Instance = new Mailer([new SmtpProvider(env.email.smtp), new AppsScriptProvider(env.email.appsScript)], env.email);

  constructor(
    private readonly providers: EmailProvider[],
    private readonly settings: MailerSettings,
  ) {}

  /** The chosen provider, then the other one if that is allowed and set up. */
  private order(): EmailProvider[] {
    const { provider, fallback } = this.settings;
    if (provider === "none") return [];
    return this.providers
      .filter((p) => p.configured && (fallback || p.name === provider))
      .sort((a, b) => Number(b.name === provider) - Number(a.name === provider));
  }

  /** Whether there is any way to send. */
  get ready(): boolean {
    return this.order().length > 0;
  }

  /** Whether the email went out. Never throws, because what it tells about has already happened. */
  async trySend(message: EmailMessage): Promise<boolean> {
    if (!this.ready) logger.warn({ provider: this.settings.provider }, "email could not be sent: email is not set up");
    for (const provider of this.order()) {
      try {
        await provider.send(message, this.settings.sender);
        return true;
      } catch (err) {
        logger.error({ provider: provider.name, reason: err instanceof Error ? err.message : String(err) }, "email could not be sent");
      }
    }
    return false;
  }
}

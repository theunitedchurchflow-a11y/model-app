import { assertCan } from "../../../config/permissions";
import { logger } from "../../../infrastructure/logger/logger";
import { AppError } from "../../../shared/errors/AppError";
import type { Actor } from "../../../shared/http/request";
import type { Paginated } from "../../../shared/pagination/paginate";
import { noCreditsError } from "../domain/aiErrors";
import type { AiCharge, AiCreditCharger } from "../domain/credits";
import type { AiFeature } from "../domain/features";
import type { CreditAccountDTO, CreditEntryDTO, CreditSummaryDTO } from "../dto/ai.dto";
import { AiCreditRepository } from "../repositories/aiCredit.repository";
import type { AccountsQuery, GrantInput } from "../validators/aiCredits.schema";

/** Balances of model tokens, spent only on the app's shared key and only while metering is on. */
export class AiCreditService implements AiCreditCharger {
  static Instance = new AiCreditService();
  constructor(private readonly credits: Omit<AiCreditRepository, never> = AiCreditRepository.Instance) {}

  async charge(actor: Actor, feature: AiFeature): Promise<AiCharge | null> {
    if (!(await this.credits.isMetered())) return null;
    if ((await this.credits.balanceOf(actor.id)) <= 0) throw noCreditsError();
    let settled: Promise<number> | undefined;
    return {
      settle: (tokens) =>
        // Once only: a second call gets the first one's answer.
        (settled ??= this.credits.spend(actor.id, tokens, feature).catch((err: unknown) => {
          logger.error({ err, userId: actor.id, tokens }, "ai tokens could not be charged");
          return 0;
        })),
    };
  }

  async statusFor(actor: Actor): Promise<{ balance: number } | null> {
    return (await this.credits.isMetered()) ? { balance: await this.credits.balanceOf(actor.id) } : null;
  }

  async mine(actor: Actor): Promise<{ metered: boolean; balance: number }> {
    const [metered, balance] = await Promise.all([this.credits.isMetered(), this.credits.balanceOf(actor.id)]);
    return { metered, balance };
  }

  history(actor: Actor, page: number, limit: number): Promise<Paginated<CreditEntryDTO>> {
    return this.credits.historyOf(actor.id, page, limit);
  }

  /** A dry run only counts, so that the person can be told what will go. */
  async clearHistory(actor: Actor, dryRun: boolean): Promise<{ count: number }> {
    return { count: await (dryRun ? this.credits.countHistory(actor.id) : this.credits.hideHistory(actor.id)) };
  }

  accounts(actor: Actor, { page, limit, search }: AccountsQuery): Promise<Paginated<CreditAccountDTO>> {
    assertCan(actor, "ai.managecredits");
    return this.credits.listAccounts(page, limit, search);
  }

  async summary(actor: Actor): Promise<CreditSummaryDTO> {
    assertCan(actor, "ai.managecredits");
    const [metered, totals] = await Promise.all([this.credits.isMetered(), this.credits.summary()]);
    return { metered, ...totals };
  }

  /** A negative amount takes tokens back. */
  async grant(actor: Actor, { userId, amount, note }: GrantInput): Promise<{ userId: string; balance: number }> {
    assertCan(actor, "ai.managecredits");
    if (!(await this.credits.userExists(userId))) throw AppError.notFound("That account no longer exists");
    const balance = await this.credits.adjust(userId, amount, note || null, actor.id);
    if (balance === null) {
      const message = "That would take their balance below zero.";
      throw AppError.unprocessable(message, [{ field: "amount", message }]);
    }
    logger.info({ audit: "ai_credits.granted", actorId: actor.id, userId, amount, balance }, "ai tokens granted");
    return { userId, balance };
  }

  async setMetering(actor: Actor, metered: boolean): Promise<{ metered: boolean }> {
    assertCan(actor, "ai.managecredits");
    await this.credits.setMetered(metered, actor.id);
    logger.info({ audit: "ai_credits.metering", actorId: actor.id, metered }, "ai metering changed");
    return { metered };
  }
}

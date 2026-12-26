import { IsNull } from "typeorm";
import { AppDataSource } from "../../../infrastructure/database/dataSource";
import type { Paginated } from "../../../shared/pagination/paginate";
import { BaseRepository, likePattern, runInTransaction, type Tx } from "../../../shared/repositories/baseRepository";
import { User } from "../../auth/entities/user.entity";
import type { CreditAccountDTO, CreditEntryDTO, CreditSummaryDTO } from "../dto/ai.dto";
import { AiCreditAccount } from "../entities/aiCreditAccount.entity";
import { AiCreditTransaction } from "../entities/aiCreditTransaction.entity";
import { AiSettings } from "../entities/aiSettings.entity";

/** Every change to a balance and its ledger row share one transaction, so a balance never moves without a record. */
export class AiCreditRepository extends BaseRepository<AiCreditTransaction> {
  static Instance = new AiCreditRepository();
  private constructor() {
    super(AiCreditTransaction);
  }

  async isMetered(): Promise<boolean> {
    return (await AppDataSource.getRepository(AiSettings).findOneBy({ id: 1 }))?.metered ?? true;
  }

  async setMetered(metered: boolean, updatedById: string): Promise<void> {
    await AppDataSource.getRepository(AiSettings).upsert({ id: 1, metered, updatedById }, ["id"]);
  }

  async balanceOf(userId: string): Promise<number> {
    return Number((await AppDataSource.getRepository(AiCreditAccount).findOneBy({ userId }))?.balance ?? 0);
  }

  /** Takes up to `tokens` and stops at zero. The row lock makes simultaneous requests take turns. */
  spend(userId: string, tokens: number, feature: string): Promise<number> {
    return runInTransaction(async (tx) => {
      const account = await tx.getRepository(AiCreditAccount).findOne({ where: { userId }, lock: { mode: "pessimistic_write" } });
      const before = Number(account?.balance ?? 0);
      const taken = Math.min(Math.max(0, Math.floor(tokens)), before);
      if (taken === 0) return 0;
      await tx.getRepository(AiCreditAccount).update({ userId }, { balance: String(before - taken) });
      await this.addEntry(tx, { userId, type: "usage", amount: String(-taken), balanceAfter: String(before - taken), feature });
      return taken;
    });
  }

  /** Returns the new balance, or null when it would fall below zero, in which case nothing is written. */
  adjust(userId: string, amount: number, note: string | null, actorId: string): Promise<number | null> {
    return runInTransaction(async (tx) => {
      await tx.createQueryBuilder().insert().into(AiCreditAccount).values({ userId, balance: "0" }).orIgnore().execute();
      const result = await tx
        .createQueryBuilder()
        .update(AiCreditAccount)
        .set({ balance: () => "balance + :amount", updatedAt: () => "now()" })
        .where("user_id = :userId AND balance + :amount >= 0", { userId, amount })
        .returning("balance")
        .execute();
      const row = (result.raw as { balance: string }[])[0];
      if (!row) return null;
      await this.addEntry(tx, { userId, type: amount > 0 ? "grant" : "adjustment", amount: String(amount), balanceAfter: row.balance, note, actorId });
      return Number(row.balance);
    });
  }

  /** Index: ai_credit_transactions(user_id, created_at). */
  async historyOf(userId: string, page: number, limit: number): Promise<Paginated<CreditEntryDTO>> {
    const qb = this.repo()
      .createQueryBuilder("t")
      .where("t.userId = :userId AND t.hiddenAt IS NULL", { userId })
      .orderBy("t.createdAt", "DESC")
      .addOrderBy("t.id");
    const { data, meta } = await this.paginate(qb, page, limit);
    return {
      meta,
      data: data.map(({ id, type, amount, balanceAfter, feature, note, createdAt }) => ({
        id,
        type,
        amount: Number(amount),
        balanceAfter: Number(balanceAfter),
        feature,
        note,
        createdAt,
      })),
    };
  }

  countHistory(userId: string): Promise<number> {
    return this.repo().countBy({ userId, hiddenAt: IsNull() });
  }

  /** Hides the entries from their owner. The ledger and the balance stay as they are. */
  async hideHistory(userId: string): Promise<number> {
    return (await this.repo().update({ userId, hiddenAt: IsNull() }, { hiddenAt: new Date() })).affected ?? 0;
  }

  async userExists(userId: string): Promise<boolean> {
    return AppDataSource.getRepository(User).existsBy({ id: userId });
  }

  async listAccounts(page: number, limit: number, search?: string): Promise<Paginated<CreditAccountDTO>> {
    const qb = AppDataSource.getRepository(User).createQueryBuilder("u").select(["u.id", "u.name", "u.email"]).orderBy("u.name").addOrderBy("u.id");
    if (search) qb.where("(u.name ILIKE :term OR u.email ILIKE :term)", { term: likePattern(search) });
    const { data, meta } = await this.paginate(qb, page, limit);
    const accounts = data.length
      ? await AppDataSource.getRepository(AiCreditAccount)
          .createQueryBuilder("a")
          .where("a.userId IN (:...ids)", { ids: data.map((u) => u.id) })
          .getMany()
      : [];
    const balances = new Map(accounts.map((a) => [a.userId, Number(a.balance)]));
    return { meta, data: data.map((u) => ({ userId: u.id, name: u.name, email: u.email, balance: balances.get(u.id) ?? 0 })) };
  }

  /** Index: ai_credit_transactions(created_at). */
  async summary(): Promise<Omit<CreditSummaryDTO, "metered">> {
    const [left, moved] = await Promise.all([
      AppDataSource.getRepository(AiCreditAccount).createQueryBuilder("a").select("COALESCE(SUM(a.balance), 0)", "total").getRawOne<{ total: string }>(),
      this.repo()
        .createQueryBuilder("t")
        .select("COALESCE(SUM(-t.amount) FILTER (WHERE t.type = 'usage'), 0)", "used")
        .addSelect("COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'grant'), 0)", "given")
        .where("t.createdAt >= date_trunc('month', now())")
        .getRawOne<{ used: string; given: string }>(),
    ]);
    return { totalBalance: Number(left?.total ?? 0), usedThisMonth: Number(moved?.used ?? 0), givenThisMonth: Number(moved?.given ?? 0) };
  }

  private async addEntry(tx: Tx, entry: Partial<AiCreditTransaction>): Promise<void> {
    await this.repo(tx).insert(entry);
  }
}

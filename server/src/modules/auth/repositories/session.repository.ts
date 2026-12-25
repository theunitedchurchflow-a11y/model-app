import { LessThan, Not } from "typeorm";
import { BaseRepository, type Tx } from "../../../shared/repositories/baseRepository";
import type { UserDTO } from "../dto/auth.dto";
import { Session } from "../entities/session.entity";
import { User } from "../entities/user.entity";

export class SessionRepository extends BaseRepository<Session> {
  static Instance = new SessionRepository();
  private constructor() {
    super(Session);
  }

  async createSession(userId: string, tokenHash: string, expiresAt: Date, tx?: Tx): Promise<void> {
    await this.repo(tx).insert({ userId, tokenHash, expiresAt });
  }

  /** Unique index: sessions(token_hash). */
  async findUser(tokenHash: string): Promise<UserDTO | null> {
    const row = await this.repo()
      .createQueryBuilder("s")
      .innerJoin(User, "u", "u.id = s.userId AND u.deletedAt IS NULL")
      .select(["u.id AS id", "u.email AS email", "u.name AS name"])
      .where("s.tokenHash = :tokenHash AND s.expiresAt > now()", { tokenHash })
      .getRawOne<UserDTO>();
    return row ?? null;
  }

  async endSession(tokenHash: string): Promise<void> {
    await this.repo().delete({ tokenHash });
  }

  async endOtherSessions(userId: string, keepTokenHash: string, tx: Tx): Promise<void> {
    await this.repo(tx).delete({ userId, tokenHash: Not(keepTokenHash) });
  }

  async purgeExpired(userId: string): Promise<void> {
    await this.repo().delete({ userId, expiresAt: LessThan(new Date()) });
  }
}

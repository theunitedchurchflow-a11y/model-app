import { BaseRepository, type Tx } from "../../../shared/repositories/baseRepository";
import type { AccountRow, UserWithHash } from "../dto/auth.dto";
import { User } from "../entities/user.entity";

type Person = Pick<User, "id" | "email" | "name">;

export class UserRepository extends BaseRepository<User> {
  static Instance = new UserRepository();
  private constructor() {
    super(User);
  }

  findByEmailWithHash(email: string): Promise<UserWithHash | null> {
    return this.repo().findOne({
      where: { email },
      select: { id: true, email: true, name: true, isAdmin: true, passwordHash: true },
    }) as Promise<UserWithHash | null>;
  }

  findByEmail(email: string): Promise<Person | null> {
    return this.repo().findOne({ where: { email }, select: { id: true, email: true, name: true } });
  }

  findPerson(id: string): Promise<Person | null> {
    return this.repo().findOne({ where: { id }, select: { id: true, email: true, name: true } });
  }

  findByIdWithHash(id: string): Promise<UserWithHash | null> {
    return this.repo().findOne({
      where: { id },
      select: { id: true, email: true, name: true, isAdmin: true, passwordHash: true },
    }) as Promise<UserWithHash | null>;
  }

  async createUser(data: Pick<UserWithHash, "email" | "name" | "passwordHash">, tx: Tx): Promise<AccountRow> {
    const { id, email, name } = await this.repo(tx).save(this.repo(tx).create(data));
    return { id, email, name, isAdmin: false };
  }

  /** False when nobody has this email. */
  async setAdmin(email: string, isAdmin: boolean): Promise<boolean> {
    return ((await this.repo().update({ email }, { isAdmin })).affected ?? 0) > 0;
  }

  async setPasswordHash(id: string, passwordHash: string, tx: Tx): Promise<void> {
    await this.repo(tx).update({ id }, { passwordHash });
  }
}

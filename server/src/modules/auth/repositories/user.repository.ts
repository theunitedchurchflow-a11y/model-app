import { BaseRepository, type Tx } from "../../../shared/repositories/baseRepository";
import type { UserDTO, UserWithHash } from "../dto/auth.dto";
import { User } from "../entities/user.entity";

export class UserRepository extends BaseRepository<User> {
  static Instance = new UserRepository();
  private constructor() {
    super(User);
  }

  findByEmailWithHash(email: string): Promise<UserWithHash | null> {
    return this.repo().findOne({ where: { email }, select: { id: true, email: true, name: true, passwordHash: true } }) as Promise<UserWithHash | null>;
  }

  findByIdWithHash(id: string): Promise<UserWithHash | null> {
    return this.repo().findOne({ where: { id }, select: { id: true, email: true, name: true, passwordHash: true } }) as Promise<UserWithHash | null>;
  }

  async createUser(data: Omit<UserWithHash, "id">, tx: Tx): Promise<UserDTO> {
    const { id, email, name } = await this.repo(tx).save(this.repo(tx).create(data));
    return { id, email, name };
  }

  async setPasswordHash(id: string, passwordHash: string, tx: Tx): Promise<void> {
    await this.repo(tx).update({ id }, { passwordHash });
  }
}

import { AUTH } from "../../../config/constants";
import { permissionsOf } from "../../../config/permissions";
import { AppError } from "../../../shared/errors/AppError";
import type { Actor } from "../../../shared/http/request";
import { runInTransaction, type Tx } from "../../../shared/repositories/baseRepository";
import { hashPassword, verifyAgainstDecoy, verifyPassword } from "../domain/password";
import { hashToken, newSessionToken } from "../domain/sessionToken";
import type { AccountRow, SessionDTO, UserDTO } from "../dto/auth.dto";
import { SessionRepository } from "../repositories/session.repository";
import { UserRepository } from "../repositories/user.repository";
import type { ChangePasswordInput, LoginInput, RegisterInput } from "../validators/auth.schema";

const toUserDTO = ({ id, email, name, isAdmin }: AccountRow): UserDTO => ({ id, email, name, permissions: permissionsOf(isAdmin) });

export class AuthService {
  static Instance = new AuthService();
  private constructor(
    private readonly users = UserRepository.Instance,
    private readonly sessions = SessionRepository.Instance,
  ) {}

  async register({ name, email, password }: RegisterInput): Promise<SessionDTO> {
    const taken = AppError.conflict("An account with this email already exists. Sign in instead.", [{ field: "email", message: "Already registered" }]);
    if (await this.users.findByEmailWithHash(email)) throw taken;
    const passwordHash = await hashPassword(password);
    try {
      return await runInTransaction(async (tx) => this.openSession(await this.users.createUser({ name, email, passwordHash }, tx), tx));
    } catch (err) {
      // Two sign-ups raced; the unique index decided.
      if ((err as { driverError?: { code?: string } }).driverError?.code === "23505") throw taken;
      throw err;
    }
  }

  async login({ email, password }: LoginInput): Promise<SessionDTO> {
    const user = await this.users.findByEmailWithHash(email);
    const ok = user ? await verifyPassword(password, user.passwordHash) : await verifyAgainstDecoy(password);
    if (!user || !ok) throw AppError.unauthorised("Email or password is incorrect");
    await this.sessions.purgeExpired(user.id);
    return this.openSession(user);
  }

  /** Resolves a bearer token to its user, or null when it is unknown or expired. */
  async resolve(token: string): Promise<UserDTO | null> {
    const user = await this.sessions.findUser(hashToken(token));
    return user && toUserDTO(user);
  }

  logout(token: string): Promise<void> {
    return this.sessions.endSession(hashToken(token));
  }

  /** Signs out every other device: a changed password should end sessions someone else may hold. */
  async changePassword(actor: Actor, token: string, { currentPassword, newPassword }: ChangePasswordInput): Promise<void> {
    const user = await this.users.findByIdWithHash(actor.id);
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      throw AppError.unprocessable("Your current password is incorrect", [{ field: "currentPassword", message: "Incorrect password" }]);
    }
    const passwordHash = await hashPassword(newPassword);
    await runInTransaction(async (tx) => {
      await this.users.setPasswordHash(user.id, passwordHash, tx);
      await this.sessions.endOtherSessions(user.id, hashToken(token), tx);
    });
  }

  private async openSession(user: AccountRow, tx?: Tx): Promise<SessionDTO> {
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + AUTH.sessionDays * 86_400_000);
    await this.sessions.createSession(user.id, hashToken(token), expiresAt, tx);
    return { token, expiresAt, user: toUserDTO(user) };
  }
}

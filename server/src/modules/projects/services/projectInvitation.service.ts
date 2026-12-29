import { INVITATION_DAYS } from "../../../config/constants";
import { env } from "../../../config/env";
import { Mailer } from "../../../infrastructure/email/mailer";
import { AppError } from "../../../shared/errors/AppError";
import type { Actor } from "../../../shared/http/request";
import { runInTransaction, type Tx } from "../../../shared/repositories/baseRepository";
import { hashToken, newSessionToken } from "../../auth/domain/sessionToken";
import { UserRepository } from "../../auth/repositories/user.repository";
import { invitationEmail } from "../domain/invitationEmail";
import type { MemberRole } from "../domain/roles";
import type { FoundInvitation, InvitationPreviewDTO } from "../dto/projectInvitation.dto";
import { ProjectRepository } from "../repositories/project.repository";
import { ProjectInvitationRepository } from "../repositories/projectInvitation.repository";
import { ProjectMemberRepository } from "../repositories/projectMember.repository";

const GONE = "This invitation has expired or was withdrawn. Ask for a new one.";

interface NewInvitation {
  project: { id: string; name: string };
  email: string;
  role: MemberRole;
}

/**
 * Invitations for people without an account. Emails are not verified at sign-up, so an address alone gives no access.
 * The secret link does, because it was sent to that address.
 */
export class ProjectInvitationService {
  static Instance = new ProjectInvitationService();
  constructor(
    private readonly invitations: Pick<ProjectInvitationRepository, "invite" | "findByToken" | "markAccepted"> = ProjectInvitationRepository.Instance,
    private readonly members: Pick<ProjectMemberRepository, "add"> = ProjectMemberRepository.Instance,
    private readonly projects: Pick<ProjectRepository, "accessOf"> = ProjectRepository.Instance,
    private readonly users: Pick<UserRepository, "findByEmail"> = UserRepository.Instance,
    private readonly mailer: Pick<Mailer, "trySend"> = Mailer.Instance,
    private readonly inTransaction: <T>(work: (tx: Tx) => Promise<T>) => Promise<T> = runInTransaction,
  ) {}

  /** The link is returned only when the email did not go out, so that it can be passed on by hand. */
  async invite(actor: Actor, { project, email, role }: NewInvitation): Promise<{ emailed: boolean; link: string | null }> {
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + INVITATION_DAYS * 86_400_000);
    await this.invitations.invite({ projectId: project.id, email, role, tokenHash: hashToken(token), invitedById: actor.id, expiresAt });
    const link = `${env.appUrl}/invite/${token}`;
    const emailed = await this.mailer.trySend(invitationEmail({ to: email, from: actor, projectName: project.name, role, link }));
    return { emailed, link: emailed ? null : link };
  }

  async preview(token: string): Promise<InvitationPreviewDTO> {
    const { email, projectName, inviterName } = await this.found(token);
    return { email, projectName, inviterName, hasAccount: (await this.users.findByEmail(email)) !== null };
  }

  /** Gives access and says which project it is. Opening the link again leads to the same project, as long as the access lasts. */
  async accept(actor: Actor, token: string): Promise<{ projectId: string }> {
    const invitation = await this.found(token);
    const { id, projectId, email, role, invitedById, acceptedAt } = invitation;
    if (email !== actor.email) throw new AppError(`This invitation is for ${email}. Sign in with that address to accept it.`, 403);
    if (!acceptedAt) {
      await this.inTransaction(async (tx) => {
        if (await this.invitations.markAccepted(id, tx)) await this.members.add(projectId, actor.id, role, invitedById, tx);
      });
    }
    if (!(await this.projects.accessOf(projectId, actor.id))) throw AppError.notFound(GONE);
    return { projectId };
  }

  private async found(token: string): Promise<FoundInvitation> {
    const invitation = await this.invitations.findByToken(hashToken(token));
    if (!invitation) throw AppError.notFound(GONE);
    return invitation;
  }
}

import { PROJECT_LIMITS } from "../../../config/constants";
import { env } from "../../../config/env";
import { Mailer } from "../../../infrastructure/email/mailer";
import { AppError } from "../../../shared/errors/AppError";
import type { Actor } from "../../../shared/http/request";
import { UserRepository } from "../../auth/repositories/user.repository";
import { canManage, type MemberRole } from "../domain/roles";
import { sharedProjectEmail } from "../domain/sharedProjectEmail";
import type { AddedMemberDTO, ProjectMemberDTO } from "../dto/projectMember.dto";
import { ProjectRepository } from "../repositories/project.repository";
import { ProjectMemberRepository } from "../repositories/projectMember.repository";
import type { AddMemberInput } from "../validators/projectMember.schema";

const atEmail = (message: string) => AppError.unprocessable(message, [{ field: "body.email", message }]);

export class ProjectMemberService {
  static Instance = new ProjectMemberService();
  private constructor(
    private readonly projects = ProjectRepository.Instance,
    private readonly members = ProjectMemberRepository.Instance,
    private readonly users = UserRepository.Instance,
    private readonly mailer = Mailer.Instance,
  ) {}

  /** The owner first, then everyone else in the order they were added. */
  async list(actor: Actor, projectId: string): Promise<ProjectMemberDTO[]> {
    const { ownerId } = await this.accessOf(actor, projectId);
    const [owner, members] = await Promise.all([this.users.findPerson(ownerId), this.members.listOf(projectId)]);
    return [...(owner ? [{ userId: owner.id, name: owner.name, email: owner.email, role: "owner" as const }] : []), ...members];
  }

  /** Only for people who already have an account: addresses are not verified here, so an invitation could reach the wrong person. */
  async add(actor: Actor, projectId: string, { email, role }: AddMemberInput): Promise<AddedMemberDTO> {
    const { ownerId, name } = await this.managed(actor, projectId);
    const [person, count] = await Promise.all([this.users.findByEmail(email), this.members.countOf(projectId)]);
    if (!person) throw atEmail("No account uses this email. Ask them to sign up first, then add them.");
    if (person.id === ownerId) throw atEmail(`${person.name} owns this project`);
    if (count >= PROJECT_LIMITS.members) throw AppError.unprocessable(`A project can be shared with ${PROJECT_LIMITS.members} people at most`);
    if (!(await this.members.add(projectId, person.id, role, actor.id))) throw atEmail(`${person.name} already has access`);
    const message = sharedProjectEmail({ to: person, from: actor, project: { id: projectId, name }, role, appUrl: env.appUrl });
    return { userId: person.id, name: person.name, email: person.email, role, emailed: await this.mailer.trySend(message) };
  }

  async changeRole(actor: Actor, projectId: string, userId: string, role: MemberRole): Promise<void> {
    await this.managed(actor, projectId);
    if (!(await this.members.changeRole(projectId, userId, role))) throw AppError.notFound("This person has no access to change");
  }

  /** Anyone may leave. Taking someone else out needs the right to manage. */
  async remove(actor: Actor, projectId: string, userId: string): Promise<void> {
    if (userId !== actor.id) await this.managed(actor, projectId);
    if (!(await this.members.remove(projectId, userId))) throw AppError.notFound("This person has no access to remove");
  }

  private async accessOf(actor: Actor, projectId: string) {
    const access = await this.projects.accessOf(projectId, actor.id);
    if (!access) throw AppError.notFound("This project does not exist, or it has not been shared with you");
    return access;
  }

  private async managed(actor: Actor, projectId: string) {
    const access = await this.accessOf(actor, projectId);
    if (!canManage(access.role)) throw new AppError("Only the owner, or someone who can manage this project, can change who has access", 403);
    return access;
  }
}

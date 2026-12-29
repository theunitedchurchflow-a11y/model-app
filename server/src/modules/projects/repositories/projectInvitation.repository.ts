import { IsNull, MoreThan, Not } from "typeorm";
import { BaseRepository, type Tx } from "../../../shared/repositories/baseRepository";
import { User } from "../../auth/entities/user.entity";
import type { FoundInvitation, ProjectInvitationDTO } from "../dto/projectInvitation.dto";
import { Project } from "../entities/project.entity";
import { ProjectInvitation } from "../entities/projectInvitation.entity";

type NewInvitation = Pick<ProjectInvitation, "projectId" | "email" | "role" | "tokenHash" | "invitedById" | "expiresAt">;

export class ProjectInvitationRepository extends BaseRepository<ProjectInvitation> {
  static Instance = new ProjectInvitationRepository();
  private constructor() {
    super(ProjectInvitation);
  }

  /** Inviting the same address again replaces the earlier invitation, whose link then stops working. */
  async invite(invitation: NewInvitation): Promise<void> {
    await this.repo().upsert({ ...invitation, acceptedAt: null }, ["projectId", "email"]);
  }

  /** Those still waiting for an answer. Unique index: project_invitations(project_id, email). */
  pendingOf(projectId: string): Promise<ProjectInvitationDTO[]> {
    return this.repo().find({
      where: { projectId, acceptedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      select: { id: true, email: true, role: true, expiresAt: true },
      order: { createdAt: "ASC" },
    });
  }

  /** How many places are held for people other than this one. */
  countPending(projectId: string, exceptEmail: string): Promise<number> {
    return this.repo().countBy({ projectId, acceptedAt: IsNull(), expiresAt: MoreThan(new Date()), email: Not(exceptEmail) });
  }

  /** Null when it expired, was withdrawn, or its project is gone. Unique index: project_invitations(token_hash). */
  async findByToken(tokenHash: string): Promise<FoundInvitation | null> {
    const row = await this.repo()
      .createQueryBuilder("i")
      .innerJoin(Project, "p", "p.id = i.projectId AND p.deletedAt IS NULL")
      .leftJoin(User, "u", "u.id = i.invitedById")
      .select([
        "i.id AS id",
        'i.projectId AS "projectId"',
        "i.email AS email",
        "i.role AS role",
        'i.invitedById AS "invitedById"',
        'i.acceptedAt AS "acceptedAt"',
        'p.name AS "projectName"',
        'u.name AS "inviterName"',
      ])
      .where("i.tokenHash = :tokenHash AND (i.acceptedAt IS NOT NULL OR i.expiresAt > now())", { tokenHash })
      .getRawOne<FoundInvitation>();
    return row ?? null;
  }

  /** False when it was used or withdrawn in the meantime. */
  async markAccepted(id: string, tx: Tx): Promise<boolean> {
    return ((await this.repo(tx).update({ id, acceptedAt: IsNull() }, { acceptedAt: new Date() })).affected ?? 0) > 0;
  }

  async withdraw(projectId: string, id: string): Promise<boolean> {
    return ((await this.repo().delete({ projectId, id, acceptedAt: IsNull() })).affected ?? 0) > 0;
  }

  /** For someone who got access in another way. */
  async withdrawEmail(projectId: string, email: string): Promise<void> {
    await this.repo().delete({ projectId, email, acceptedAt: IsNull() });
  }
}

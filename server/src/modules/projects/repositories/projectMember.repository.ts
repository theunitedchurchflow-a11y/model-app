import { BaseRepository, type Tx } from "../../../shared/repositories/baseRepository";
import { User } from "../../auth/entities/user.entity";
import type { MemberRole } from "../domain/roles";
import type { ProjectMemberDTO, SharedProject } from "../dto/projectMember.dto";
import { Project } from "../entities/project.entity";
import { ProjectMember } from "../entities/projectMember.entity";

export class ProjectMemberRepository extends BaseRepository<ProjectMember> {
  static Instance = new ProjectMemberRepository();
  private constructor() {
    super(ProjectMember);
  }

  /** Primary key: project_members(project_id, user_id). Everyone but the owner, in the order they were added. */
  listOf(projectId: string): Promise<ProjectMemberDTO[]> {
    return this.repo()
      .createQueryBuilder("m")
      .innerJoin(User, "u", "u.id = m.userId AND u.deletedAt IS NULL")
      .select(['u.id AS "userId"', "u.name AS name", "u.email AS email", "m.role AS role"])
      .where("m.projectId = :projectId", { projectId })
      .orderBy("m.createdAt", "ASC")
      .getRawMany<ProjectMemberDTO>();
  }

  /** For these projects, what this person may do and who owns them. Their own projects are left out. */
  sharedWith(userId: string, projectIds: string[]): Promise<SharedProject[]> {
    return this.repo()
      .createQueryBuilder("m")
      .innerJoin(Project, "p", "p.id = m.projectId")
      .innerJoin(User, "o", "o.id = p.userId")
      .select(['m.projectId AS "projectId"', "m.role AS role", 'o.name AS "ownerName"'])
      .where("m.userId = :userId AND m.projectId IN (:...projectIds)", { userId, projectIds })
      .getRawMany<SharedProject>();
  }

  countOf(projectId: string): Promise<number> {
    return this.repo().countBy({ projectId });
  }

  /** False when this person was already added. */
  async add(projectId: string, userId: string, role: MemberRole, addedById: string | null, tx?: Tx): Promise<boolean> {
    const result = await this.repo(tx).createQueryBuilder().insert().values({ projectId, userId, role, addedById }).orIgnore().returning("user_id").execute();
    return (result.raw as unknown[]).length > 0;
  }

  async changeRole(projectId: string, userId: string, role: MemberRole): Promise<boolean> {
    return ((await this.repo().update({ projectId, userId }, { role })).affected ?? 0) > 0;
  }

  async remove(projectId: string, userId: string): Promise<boolean> {
    return ((await this.repo().delete({ projectId, userId })).affected ?? 0) > 0;
  }
}

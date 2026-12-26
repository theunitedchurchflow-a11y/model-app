import type { Paginated } from "../../../shared/pagination/paginate";
import { BaseRepository, likePattern } from "../../../shared/repositories/baseRepository";
import { User } from "../../auth/entities/user.entity";
import { EDITING_ROLES, type MemberRole, type ProjectRole } from "../domain/roles";
import type { ProjectSavedDTO } from "../dto/project.dto";
import { Project } from "../entities/project.entity";
import { ProjectMember } from "../entities/projectMember.entity";

type ProjectData = Pick<Project, "name" | "description" | "doc" | "entityCount" | "relationshipCount">;

export class ProjectRepository extends BaseRepository<Project> {
  static Instance = new ProjectRepository();
  private constructor() {
    super(Project);
  }

  /** `schema.table` of the people projects are shared with. */
  private get members(): string {
    return this.repo().manager.connection.getMetadata(ProjectMember).tablePath;
  }

  /**
   * Their own projects and those shared with them. Leaves out `doc`, which can be large.
   * Indexes: projects(user_id, updated_at), project_members(user_id).
   */
  listForUser(userId: string, page: number, limit: number, search?: string): Promise<Paginated<Project>> {
    const qb = this.repo()
      .createQueryBuilder("p")
      .select(["p.id", "p.userId", "p.name", "p.description", "p.entityCount", "p.relationshipCount", "p.createdAt", "p.updatedAt"])
      .where(`(p.userId = :userId OR p.id IN (SELECT project_id FROM ${this.members} WHERE user_id = :userId))`, { userId })
      .orderBy("p.updatedAt", "DESC")
      .addOrderBy("p.id", "DESC");
    if (search) qb.andWhere("p.name ILIKE :term", { term: likePattern(search) });
    return this.paginate(qb, page, limit);
  }

  /** Null when it does not exist or this person has no access. The two look the same from outside. */
  async findForUser(id: string, userId: string): Promise<{ project: Project; role: ProjectRole; ownerName: string } | null> {
    const { entities, raw } = await this.repo()
      .createQueryBuilder("p")
      .innerJoin(User, "o", "o.id = p.userId")
      .leftJoin(ProjectMember, "m", "m.projectId = p.id AND m.userId = :userId", { userId })
      .addSelect("m.role", "member_role")
      .addSelect("o.name", "owner_name")
      .where("p.id = :id AND (p.userId = :userId OR m.userId IS NOT NULL)", { id })
      .getRawAndEntities<{ member_role: MemberRole | null; owner_name: string }>();
    const [project, row] = [entities[0], raw[0]];
    if (!project || !row) return null;
    return { project, role: project.userId === userId ? "owner" : (row.member_role ?? "viewer"), ownerName: row.owner_name };
  }

  /** The same check without the model itself, for what is asked often. */
  async accessOf(id: string, userId: string): Promise<{ ownerId: string; name: string; role: ProjectRole; revision: number } | null> {
    const row = await this.repo()
      .createQueryBuilder("p")
      .leftJoin(ProjectMember, "m", "m.projectId = p.id AND m.userId = :userId", { userId })
      .select(['p.userId AS "ownerId"', "p.name AS name", "p.revision AS revision", "m.role AS role"])
      .where("p.id = :id AND (p.userId = :userId OR m.userId IS NOT NULL)", { id })
      .getRawOne<{ ownerId: string; name: string; revision: number; role: MemberRole | null }>();
    return row ? { ...row, role: row.ownerId === userId ? "owner" : (row.role ?? "viewer") } : null;
  }

  createProject(userId: string, data: ProjectData): Promise<Project> {
    return this.repo().save(this.repo().create({ ...data, userId }));
  }

  /** One atomic statement: it matches nothing when a newer revision was already saved, or when this person may not edit. */
  async saveRevision(id: string, userId: string, revision: number, data: ProjectData): Promise<ProjectSavedDTO | null> {
    const result = await this.repo()
      .createQueryBuilder()
      .update()
      .set({ ...data, revision: () => "revision + 1", updatedAt: () => "now()" } as never)
      .where("id = :id AND revision = :revision AND deleted_at IS NULL", { id, revision })
      .andWhere(`(user_id = :userId OR id IN (SELECT project_id FROM ${this.members} WHERE user_id = :userId AND role IN (:...roles)))`, {
        userId,
        roles: EDITING_ROLES,
      })
      .returning(["revision", "updatedAt"])
      .execute();
    const row = (result.raw as { revision: number; updated_at: Date }[])[0];
    return row ? { id, revision: row.revision, updatedAt: row.updated_at } : null;
  }

  async retire(id: string, userId: string): Promise<boolean> {
    const result = await this.repo().softDelete({ id, userId });
    return (result.affected ?? 0) > 0;
  }
}

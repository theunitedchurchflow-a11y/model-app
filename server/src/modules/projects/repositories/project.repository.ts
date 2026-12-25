import type { Paginated } from "../../../shared/pagination/paginate";
import { BaseRepository, likePattern } from "../../../shared/repositories/baseRepository";
import type { ProjectListItemDTO, ProjectRecord, ProjectSavedDTO } from "../dto/project.dto";
import { Project } from "../entities/project.entity";

type ProjectData = Pick<Project, "name" | "description" | "doc" | "entityCount" | "relationshipCount">;

export class ProjectRepository extends BaseRepository<Project> {
  static Instance = new ProjectRepository();
  private constructor() {
    super(Project);
  }

  /** Index: projects(user_id, updated_at). Leaves out `doc`, which can be large. */
  listForUser(userId: string, page: number, limit: number, search?: string): Promise<Paginated<ProjectListItemDTO>> {
    const qb = this.repo()
      .createQueryBuilder("p")
      .select(["p.id", "p.name", "p.description", "p.entityCount", "p.relationshipCount", "p.createdAt", "p.updatedAt"])
      .where("p.userId = :userId", { userId })
      .orderBy("p.updatedAt", "DESC")
      .addOrderBy("p.id", "DESC");
    if (search) qb.andWhere("p.name ILIKE :term", { term: likePattern(search) });
    return this.paginate(qb, page, limit);
  }

  findForUser(id: string, userId: string): Promise<ProjectRecord | null> {
    return this.repo().findOne({ where: { id, userId } });
  }

  createProject(userId: string, data: ProjectData): Promise<ProjectRecord> {
    return this.repo().save(this.repo().create({ ...data, userId }));
  }

  /** One atomic statement: it matches nothing when another tab has already saved a newer revision. */
  async saveRevision(id: string, userId: string, revision: number, data: ProjectData): Promise<ProjectSavedDTO | null> {
    const result = await this.repo()
      .createQueryBuilder()
      .update()
      .set({ ...data, revision: () => "revision + 1", updatedAt: () => "now()" } as never)
      .where("id = :id AND user_id = :userId AND revision = :revision AND deleted_at IS NULL", { id, userId, revision })
      .returning(["revision", "updated_at"])
      .execute();
    const row = (result.raw as { revision: number; updated_at: Date }[])[0];
    return row ? { id, revision: row.revision, updatedAt: row.updated_at } : null;
  }

  async retire(id: string, userId: string): Promise<boolean> {
    const result = await this.repo().softDelete({ id, userId });
    return (result.affected ?? 0) > 0;
  }
}

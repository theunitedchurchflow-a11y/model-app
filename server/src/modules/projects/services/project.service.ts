import { AppError } from "../../../shared/errors/AppError";
import type { Actor } from "../../../shared/http/request";
import type { Paginated } from "../../../shared/pagination/paginate";
import { canEdit, type ProjectRole } from "../domain/roles";
import type { ProjectDoc, ProjectListItemDTO, ProjectRecord, ProjectSavedDTO } from "../dto/project.dto";
import type { ProjectAccessDTO } from "../dto/projectMember.dto";
import type { Project } from "../entities/project.entity";
import { ProjectRepository } from "../repositories/project.repository";
import { ProjectMemberRepository } from "../repositories/projectMember.repository";
import type { CreateProjectInput, ListProjectsQuery, SaveProjectInput } from "../validators/project.schema";

const NOT_FOUND = "This project does not exist, or it has not been shared with you";

const counts = (doc: ProjectDoc) => ({ entityCount: doc.entities.length, relationshipCount: doc.relationships.length });

const summary = (p: Project, role: ProjectRole, ownerName: string): ProjectListItemDTO => ({
  id: p.id,
  name: p.name,
  description: p.description,
  entityCount: p.entityCount,
  relationshipCount: p.relationshipCount,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
  role,
  ownerName,
});
const record = (p: Project, role: ProjectRole, ownerName: string): ProjectRecord => ({ ...summary(p, role, ownerName), doc: p.doc, revision: p.revision });

export class ProjectService {
  static Instance = new ProjectService();
  private constructor(
    private readonly projects = ProjectRepository.Instance,
    private readonly members = ProjectMemberRepository.Instance,
  ) {}

  async list(actor: Actor, query: ListProjectsQuery): Promise<Paginated<ProjectListItemDTO>> {
    const { data, meta } = await this.projects.listForUser(actor.id, query.page, query.limit, query.search);
    const others = data.filter((p) => p.userId !== actor.id).map((p) => p.id);
    const shared = new Map(others.length > 0 ? (await this.members.sharedWith(actor.id, others)).map((s) => [s.projectId, s]) : []);
    return {
      meta,
      data: data.flatMap((p) => {
        if (p.userId === actor.id) return [summary(p, "owner", actor.name)];
        const s = shared.get(p.id); // missing when access was taken away between the two queries
        return s ? [summary(p, s.role, s.ownerName)] : [];
      }),
    };
  }

  async detail(actor: Actor, id: string): Promise<ProjectRecord> {
    const found = await this.projects.findForUser(id, actor.id);
    if (!found) throw AppError.notFound(NOT_FOUND);
    return record(found.project, found.role, found.ownerName);
  }

  /** Asked every few seconds by an open project, to notice what others saved. */
  async access(actor: Actor, id: string): Promise<ProjectAccessDTO> {
    const access = await this.projects.accessOf(id, actor.id);
    if (!access) throw AppError.notFound(NOT_FOUND);
    return { role: access.role, revision: access.revision };
  }

  async create(actor: Actor, input: CreateProjectInput): Promise<ProjectRecord> {
    return record(await this.projects.createProject(actor.id, { ...input, ...counts(input.doc) }), "owner", actor.name);
  }

  async save(actor: Actor, id: string, { revision, ...data }: SaveProjectInput): Promise<ProjectSavedDTO> {
    const saved = await this.projects.saveRevision(id, actor.id, revision, { ...data, ...counts(data.doc) });
    if (saved) return saved;
    const { role } = await this.access(actor, id); // 404 when it is gone
    if (!canEdit(role)) throw new AppError("You can view this project, but not change it", 403);
    throw AppError.conflict("This project was changed somewhere else. Reload it to get the latest version.");
  }

  async duplicate(actor: Actor, id: string): Promise<ProjectRecord> {
    const { name, description, doc } = await this.detail(actor, id);
    return this.create(actor, { name: `${name.slice(0, 113)} (copy)`, description, doc });
  }

  /** Only for the owner. */
  async remove(actor: Actor, id: string): Promise<void> {
    if (await this.projects.retire(id, actor.id)) return;
    await this.access(actor, id);
    throw new AppError("Only the owner can delete this project", 403);
  }
}

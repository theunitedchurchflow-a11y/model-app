import { AppError } from "../../../shared/errors/AppError";
import type { Actor } from "../../../shared/http/request";
import type { Paginated } from "../../../shared/pagination/paginate";
import type { ProjectDoc, ProjectListItemDTO, ProjectRecord, ProjectSavedDTO } from "../dto/project.dto";
import { ProjectRepository } from "../repositories/project.repository";
import type { CreateProjectInput, ListProjectsQuery, SaveProjectInput } from "../validators/project.schema";

const counts = (doc: ProjectDoc) => ({ entityCount: doc.entities.length, relationshipCount: doc.relationships.length });

export class ProjectService {
  static Instance = new ProjectService();
  private constructor(private readonly projects = ProjectRepository.Instance) {}

  list(actor: Actor, query: ListProjectsQuery): Promise<Paginated<ProjectListItemDTO>> {
    return this.projects.listForUser(actor.id, query.page, query.limit, query.search);
  }

  async detail(actor: Actor, id: string): Promise<ProjectRecord> {
    const project = await this.projects.findForUser(id, actor.id);
    if (!project) throw AppError.notFound("This project does not exist, or it belongs to another account");
    return project;
  }

  create(actor: Actor, input: CreateProjectInput): Promise<ProjectRecord> {
    return this.projects.createProject(actor.id, { ...input, ...counts(input.doc) });
  }

  async save(actor: Actor, id: string, { revision, ...data }: SaveProjectInput): Promise<ProjectSavedDTO> {
    const saved = await this.projects.saveRevision(id, actor.id, revision, { ...data, ...counts(data.doc) });
    if (saved) return saved;
    await this.detail(actor, id); // 404 when it is gone; otherwise the revision was stale
    throw AppError.conflict("This project was changed in another tab. Reload it to get the latest version.");
  }

  async duplicate(actor: Actor, id: string): Promise<ProjectRecord> {
    const { name, description, doc } = await this.detail(actor, id);
    return this.create(actor, { name: `${name.slice(0, 113)} (copy)`, description, doc });
  }

  async remove(actor: Actor, id: string): Promise<void> {
    if (!(await this.projects.retire(id, actor.id))) throw AppError.notFound("Project not found");
  }
}

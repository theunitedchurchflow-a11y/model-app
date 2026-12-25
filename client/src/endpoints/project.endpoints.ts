import type { ProjectDoc } from "../engine/types"
import { wrapCall } from "../transport/http"
import type { Project, ProjectSummary, SavedProject } from "../types/domain.types"

export interface ProjectFilters {
  page: number
  limit: number
  search?: string
}
export interface ProjectContent {
  name: string
  description: string
  doc: ProjectDoc
}

export const ProjectEndpoints = {
  fetchAll: (filters: ProjectFilters) => wrapCall<ProjectSummary[]>("GET", "/projects", filters),
  fetchById: (id: string) => wrapCall<Project>("GET", `/projects/${id}`),
  create: (input: ProjectContent) => wrapCall<Project>("POST", "/projects", input),
  save: (id: string, input: ProjectContent & { revision: number }) => wrapCall<SavedProject>("PUT", `/projects/${id}`, input),
  duplicate: (id: string) => wrapCall<Project>("POST", `/projects/${id}/duplicate`),
  remove: (id: string) => wrapCall<null>("DELETE", `/projects/${id}`),
}

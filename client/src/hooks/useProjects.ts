import { ProjectEndpoints, type ProjectContent } from "../endpoints/project.endpoints"
import { savesSettled } from "./useAutosave"
import { useApiMutation, useApiQuery, usePaginatedQuery } from "./useApi"

export const useProjects = (search: string) =>
  usePaginatedQuery(["projects", search], (page) => ProjectEndpoints.fetchAll({ page, limit: 12, ...(search ? { search } : {}) }))

/** Always fetched afresh: the open project then lives in the workspace store, not in this cache. */
export const useProject = (id: string) =>
  useApiQuery(
    ["project", id],
    async () => {
      await savesSettled()
      return ProjectEndpoints.fetchById(id)
    },
    { enabled: Boolean(id), staleTime: 0, refetchOnMount: "always" },
  )

export const useCreateProject = () => useApiMutation((input: ProjectContent) => ProjectEndpoints.create(input), { invalidate: [["projects"]] })
export const useDuplicateProject = () =>
  useApiMutation((id: string) => ProjectEndpoints.duplicate(id), { success: "Project duplicated", invalidate: [["projects"]] })
export const useDeleteProject = () => useApiMutation((id: string) => ProjectEndpoints.remove(id), { success: "Project deleted", invalidate: [["projects"]] })

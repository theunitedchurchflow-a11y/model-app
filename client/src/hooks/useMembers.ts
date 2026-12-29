import { useNavigate } from "react-router-dom"
import { ProjectEndpoints } from "../endpoints/project.endpoints"
import type { MemberRole } from "../types/domain.types"
import { useApiMutation, useApiQuery } from "./useApi"
import { pendingKey } from "./useInvitations"

const keyOf = (projectId: string) => ["project-members", projectId]

export const useMembers = (projectId: string) => useApiQuery(keyOf(projectId), () => ProjectEndpoints.members(projectId), { staleTime: 0 })

export const useAddMember = (projectId: string) =>
  useApiMutation((input: { email: string; role: MemberRole }) => ProjectEndpoints.addMember(projectId, input), {
    invalidate: [keyOf(projectId), pendingKey(projectId)],
    silentError: true,
  })

export const useChangeMember = (projectId: string) =>
  useApiMutation((input: { userId: string; role: MemberRole }) => ProjectEndpoints.changeMember(projectId, input.userId, input.role), {
    success: "Access changed",
    invalidate: [keyOf(projectId)],
  })

export const useRemoveMember = (projectId: string) =>
  useApiMutation((userId: string) => ProjectEndpoints.removeMember(projectId, userId), { success: "Person removed", invalidate: [keyOf(projectId)] })

/** Gives up one's own access to a project of someone else. */
export function useLeaveProject() {
  const navigate = useNavigate()
  return useApiMutation((input: { projectId: string; userId: string }) => ProjectEndpoints.removeMember(input.projectId, input.userId), {
    success: "You left the project",
    invalidate: [["projects"]],
    onSuccess: () => void navigate("/"),
  })
}

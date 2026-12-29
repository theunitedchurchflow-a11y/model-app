import { useNavigate } from "react-router-dom"
import { InvitationEndpoints } from "../endpoints/invitation.endpoints"
import { useApiMutation, useApiQuery } from "./useApi"

export const pendingKey = (projectId: string) => ["project-invitations", projectId]

/** What an invitation link is about, readable without an account. */
export const useInvitation = (token: string) => useApiQuery(["invitation", token], () => InvitationEndpoints.preview(token), { refetchOnWindowFocus: false })

/** Gives access and opens the project. */
export function useAcceptInvitation() {
  const navigate = useNavigate()
  return useApiMutation((token: string) => InvitationEndpoints.accept(token), {
    silentError: true,
    invalidate: [["projects"]],
    onSuccess: ({ projectId }) => void navigate(`/project/${projectId}`, { replace: true }),
  })
}

/** People who were invited and have not signed up yet. Only for those who may manage the project. */
export const usePendingInvitations = (projectId: string, enabled: boolean) =>
  useApiQuery(pendingKey(projectId), () => InvitationEndpoints.pending(projectId), { staleTime: 0, enabled })

export const useWithdrawInvitation = (projectId: string) =>
  useApiMutation((id: string) => InvitationEndpoints.withdraw(projectId, id), { success: "Invitation withdrawn", invalidate: [pendingKey(projectId)] })

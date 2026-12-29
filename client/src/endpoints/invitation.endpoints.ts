import { wrapCall } from "../transport/http"
import type { InvitationPreview, ProjectInvitation } from "../types/domain.types"

export const InvitationEndpoints = {
  preview: (token: string) => wrapCall<InvitationPreview>("POST", "/invitations/preview", { token }),
  accept: (token: string) => wrapCall<{ projectId: string }>("POST", "/invitations/accept", { token }),
  pending: (projectId: string) => wrapCall<ProjectInvitation[]>("GET", `/projects/${projectId}/invitations`),
  withdraw: (projectId: string, id: string) => wrapCall<null>("DELETE", `/projects/${projectId}/invitations/${id}`),
}

import type { MemberRole, ProjectRole } from "../types/domain.types"

export const ROLE_LABEL: Record<ProjectRole, string> = { owner: "Owner", manager: "Can manage", editor: "Can edit", viewer: "Can view" }

/** From the least to the most. */
export const MEMBER_ROLES: readonly { value: MemberRole; about: string }[] = [
  { value: "viewer", about: "Read only. They can look around, export, and make a copy of their own." },
  { value: "editor", about: "Read and write. They can change models, relationships, sample data and notes." },
  { value: "manager", about: "Read and write, and they can add, change and remove people." },
]

export const canManage = (role: ProjectRole): boolean => role === "owner" || role === "manager"

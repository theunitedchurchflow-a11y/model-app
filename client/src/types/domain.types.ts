import type { ProjectDoc } from "../engine/types"

export type Permission = "ai.use" | "ai.ownkey" | "ai.managekeys" | "ai.managecredits"
export interface User {
  id: string
  email: string
  name: string
  permissions: Permission[]
}
export interface Session {
  token: string
  expiresAt: string
  user: User
}
/** Someone a project was shared with. Each level includes the one before it. */
export type MemberRole = "viewer" | "editor" | "manager"
/** The owner created the project. Only they can delete it. */
export type ProjectRole = MemberRole | "owner"
export interface ProjectMember {
  userId: string
  name: string
  email: string
  role: ProjectRole
}
/** What came of sharing a project with an address. */
export interface AddedPerson {
  /** Null for someone without an account, who was invited instead of added. */
  name: string | null
  email: string
  role: MemberRole
  /** Whether an email telling them about it went out. */
  emailed: boolean
  /** Their personal link, when an invitation could not be emailed. */
  link: string | null
}
/** Someone who was invited and has not signed up yet. */
export interface ProjectInvitation {
  id: string
  email: string
  role: MemberRole
  expiresAt: string
}
export interface InvitationPreview {
  email: string
  projectName: string
  inviterName: string | null
  hasAccount: boolean
}
/** What the sign-in and sign-up pages are given by an invitation link. */
export interface InvitedState {
  from: string
  invited?: { email: string; projectName: string }
}
/** What this person may do, and which save is the newest. */
export interface ProjectAccess {
  role: ProjectRole
  revision: number
}
export interface ProjectSummary {
  id: string
  name: string
  description: string
  entityCount: number
  relationshipCount: number
  createdAt: string
  updatedAt: string
  role: ProjectRole
  ownerName: string
}
export interface Project extends ProjectSummary {
  doc: ProjectDoc
  revision: number
}
export interface SavedProject {
  id: string
  revision: number
  updatedAt: string
}
export interface LessonProgress {
  lessonId: string
  exerciseDone: boolean
  quizScore: number | null
  quizTotal: number | null
  completedAt: string | null
}

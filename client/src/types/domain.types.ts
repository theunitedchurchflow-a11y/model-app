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
export interface ProjectSummary {
  id: string
  name: string
  description: string
  entityCount: number
  relationshipCount: number
  createdAt: string
  updatedAt: string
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

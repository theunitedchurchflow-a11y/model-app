import type { ProjectDoc } from "../engine/types"

export interface User {
  id: string
  email: string
  name: string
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
export type AiTopic = "relationship" | "model" | "lesson"
export interface AiMessage {
  role: "user" | "assistant"
  content: string
}

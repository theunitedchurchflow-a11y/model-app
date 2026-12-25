import { wrapCall } from "../transport/http"
import type { LessonProgress } from "../types/domain.types"

export interface ProgressInput {
  exerciseDone: boolean
  quizScore: number | null
  quizTotal: number | null
  completed: boolean
}

export const ProgressEndpoints = {
  fetchAll: () => wrapCall<LessonProgress[]>("GET", "/progress"),
  save: (lessonId: string, input: ProgressInput) => wrapCall<LessonProgress>("PUT", `/progress/${lessonId}`, input),
}

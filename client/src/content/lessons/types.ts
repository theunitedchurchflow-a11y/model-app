import type { CodeTarget } from "../../engine/codegen"
import type { ProjectDoc } from "../../engine/types"

/** Text uses the notation of `RichText`: `**bold**`, `` `code` ``, `[[glossary-key|shown text]]`. */
export type LessonSection =
  | { kind: "text"; title?: string; body: string[] }
  | { kind: "example"; title: string; body: string[] }
  | { kind: "diagram"; model: () => ProjectDoc; caption: string; height?: number }
  | { kind: "data"; model: () => ProjectDoc; caption: string }
  | { kind: "query"; model: () => ProjectDoc; caption: string }
  | { kind: "code"; model: () => ProjectDoc; target: CodeTarget; file: string; caption: string }
  | { kind: "steps"; model: () => ProjectDoc; caption: string }

export interface LessonExercise {
  /** `data` works on records, `model` on models and relationships. */
  mode: "data" | "model"
  task: string
  hint: string
  start: () => ProjectDoc
  /** Judged from the result, so any route to it counts. */
  done: (doc: ProjectDoc) => boolean
  success: string
}

export interface QuizQuestion {
  question: string
  options: string[]
  answer: number
  why: string
}

export interface Lesson {
  id: string
  title: string
  summary: string
  minutes: number
  sections: LessonSection[]
  exercise: LessonExercise
  quiz: QuizQuestion[]
}

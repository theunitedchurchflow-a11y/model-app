import type { LessonProgress } from "../../types/domain.types"
import type { Lesson } from "./types"
import { LESSONS } from "./index"

export type LessonState = "done" | "started" | "new"

export const stateOf = (progress: LessonProgress | undefined): LessonState => (progress?.completedAt ? "done" : progress ? "started" : "new")

/** The first lesson that is not finished, in teaching order. Null when all are. */
export const nextLesson = (byLesson: Map<string, LessonProgress>): Lesson | null => LESSONS.find((l) => !byLesson.get(l.id)?.completedAt) ?? null

export const countDone = (byLesson: Map<string, LessonProgress>): number => LESSONS.filter((l) => byLesson.get(l.id)?.completedAt).length

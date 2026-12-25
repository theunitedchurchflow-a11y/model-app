import { FOUNDATIONS } from "./foundations"
import { PRACTICE } from "./practice"
import { RELATIONSHIPS } from "./relationships"
import type { Lesson } from "./types"

export type { Lesson } from "./types"

export const CHAPTERS: { title: string; about: string; lessons: Lesson[] }[] = [
  { title: "Foundations", about: "What is stored, and how one row points to another.", lessons: FOUNDATIONS },
  { title: "Kinds of relationship", about: "Each one drawn, stored and followed.", lessons: RELATIONSHIPS },
  { title: "In practice", about: "What changes when real code and real data arrive.", lessons: PRACTICE },
]
export const LESSONS: Lesson[] = CHAPTERS.flatMap((c) => c.lessons)

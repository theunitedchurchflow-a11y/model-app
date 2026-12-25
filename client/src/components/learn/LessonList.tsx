import { Check, Circle, CircleDot } from "lucide-react"
import { NavLink } from "react-router-dom"
import { CHAPTERS } from "../../content/lessons"
import { stateOf } from "../../content/lessons/progress"
import type { LessonProgress } from "../../types/domain.types"
import { cn } from "../../utils/cn"

export function LessonMark({ progress }: { progress: LessonProgress | undefined }) {
  const state = stateOf(progress)
  if (state === "done")
    return (
      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ok-soft text-ok">
        <Check className="size-3.5" aria-label="Finished" />
      </span>
    )
  return state === "started" ? (
    <CircleDot className="size-5 shrink-0 text-rel" strokeWidth={1.5} aria-label="Started" />
  ) : (
    <Circle className="size-5 shrink-0 text-line-strong" strokeWidth={1.5} aria-label="Not started" />
  )
}

/** The table of contents beside a lesson. */
export function LessonList({ byLesson }: { byLesson: Map<string, LessonProgress> }) {
  return (
    <nav aria-label="Lessons" className="space-y-5">
      {CHAPTERS.map((c) => (
        <div key={c.title}>
          <p className="mb-1 px-2 text-[13px] font-semibold text-fg-muted">{c.title}</p>
          {c.lessons.map((l) => (
            <NavLink
              key={l.id}
              to={`/learn/${l.id}`}
              data-cy={`toc-${l.id}`}
              className={({ isActive }) => cn("flex items-start gap-2 rounded-md px-2 py-1 hover:bg-hover", isActive && "bg-hover font-medium")}
            >
              <LessonMark progress={byLesson.get(l.id)} />
              <span className="min-w-0">{l.title}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}

import { Link } from "react-router-dom"
import { LESSONS } from "../../content/lessons"
import { countDone, nextLesson } from "../../content/lessons/progress"
import type { LessonProgress } from "../../types/domain.types"
import { cn } from "../../utils/cn"
import { buttonClass } from "../shared/Button"

/** One segment per lesson, so the bar shows which ones are left and not just how many. */
export function ProgressCard({ byLesson, className }: { byLesson: Map<string, LessonProgress>; className?: string }) {
  const done = countDone(byLesson)
  const next = nextLesson(byLesson)
  return (
    <div className={cn("w-full max-w-sm space-y-3 rounded-xl border bg-surface p-4", className)}>
      <p className="tabular font-medium">
        {done} of {LESSONS.length} lessons finished
      </p>
      <div role="img" aria-label={`${done} of ${LESSONS.length} lessons finished`} className="flex gap-1">
        {LESSONS.map((l) => (
          <span key={l.id} title={l.title} className={cn("h-1.5 flex-1 rounded-full bg-hover", byLesson.get(l.id)?.completedAt && "bg-rel-line")} />
        ))}
      </div>
      {next ? (
        <Link to={`/learn/${next.id}`} data-cy="continue-learning" className={buttonClass("primary", "sm", "w-full")}>
          <span className="truncate">
            {done === 0 && byLesson.size === 0 ? "Start" : "Continue"}: {next.title}
          </span>
        </Link>
      ) : (
        <p className="text-fg-muted">You have finished every lesson. Open one again whenever you like.</p>
      )}
    </div>
  )
}

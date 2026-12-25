import { Clock } from "lucide-react"
import { Link } from "react-router-dom"
import { LessonMark } from "../../components/learn/LessonList"
import { ProgressCard } from "../../components/learn/ProgressCard"
import { Notice } from "../../components/shared/Display"
import { CHAPTERS } from "../../content/lessons"
import { useProgress } from "../../hooks/useProgress"

export default function LearnPage() {
  const { byLesson, error } = useProgress()
  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-xl">
          <h1 className="text-2xl font-semibold tracking-tight">Learn relationships</h1>
          <p className="mt-1.5 text-fg-muted">
            Fifteen short lessons, from “what is a table” to deleting safely. Each has a live model to try, one exercise and a few questions. Take them in
            order, or jump to what you need.
          </p>
        </div>
        <ProgressCard byLesson={byLesson} />
      </header>
      {error && <Notice tone="warn">Your progress could not be loaded, but every lesson still works. {error}</Notice>}
      {CHAPTERS.map((c) => (
        <section key={c.title}>
          <h2 className="text-lg font-semibold tracking-tight">{c.title}</h2>
          <p className="mb-3 text-fg-muted">{c.about}</p>
          <ol className="divide-y overflow-hidden rounded-xl border bg-surface">
            {c.lessons.map((l) => (
              <li key={l.id}>
                <Link to={`/learn/${l.id}`} data-cy={`lesson-${l.id}`} className="flex items-center gap-3.5 px-4 py-3 hover:bg-subtle">
                  <LessonMark progress={byLesson.get(l.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{l.title}</span>
                    <span className="block text-fg-muted">{l.summary}</span>
                  </span>
                  <span className="tabular flex shrink-0 items-center gap-1.5 text-[13px] text-fg-faint">
                    <Clock className="size-3.5" aria-hidden />
                    {l.minutes} min
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}

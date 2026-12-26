import { ArrowLeft, ArrowRight, CircleCheck, Clock } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef } from "react"
import { Link, useParams } from "react-router-dom"
import { Exercise } from "../../components/learn/Exercise"
import { LessonList } from "../../components/learn/LessonList"
import { Quiz } from "../../components/learn/Quiz"
import { Section } from "../../components/learn/Section"
import { buttonClass } from "../../components/shared/Button"
import { EmptyState } from "../../components/shared/States"
import { AskTutor } from "../../components/teach/AskTutor"
import { LESSONS, type Lesson } from "../../content/lessons"
import { useAiStatus } from "../../hooks/useAi"
import { useProgress } from "../../hooks/useProgress"

export default function LessonPage() {
  const { lessonId } = useParams()
  const index = LESSONS.findIndex((l) => l.id === lessonId)
  const lesson = LESSONS[index]
  if (!lesson)
    return (
      <EmptyState
        title="There is no such lesson"
        action={
          <Link to="/learn" data-cy="all-lessons" className={buttonClass("primary")}>
            See all lessons
          </Link>
        }
      />
    )
  return <LessonView key={lesson.id} lesson={lesson} index={index} />
}

function LessonView({ lesson, index }: { lesson: Lesson; index: number }) {
  const { byLesson, save } = useProgress()
  const ai = useAiStatus("tutor")
  const saved = byLesson.get(lesson.id)
  const top = useRef<HTMLHeadingElement>(null)
  // What this visit has achieved, so that two quick results cannot overwrite each other.
  const earned = useRef<{ exerciseDone: boolean; quizScore: number | null }>({ exerciseDone: false, quizScore: null })
  const { run } = save

  useEffect(() => {
    window.scrollTo(0, 0)
    top.current?.focus({ preventScroll: true })
  }, [])

  const store = useCallback(
    (patch: Partial<{ exerciseDone: boolean; quizScore: number }>) => {
      earned.current = { ...earned.current, ...patch }
      const exerciseDone = earned.current.exerciseDone || (saved?.exerciseDone ?? false)
      const quizScore = earned.current.quizScore ?? saved?.quizScore ?? null
      run({
        lessonId: lesson.id,
        exerciseDone,
        quizScore,
        quizTotal: quizScore === null ? null : lesson.quiz.length,
        completed: exerciseDone && quizScore !== null,
      })
    },
    [run, saved, lesson],
  )
  const solved = useCallback(() => store({ exerciseDone: true }), [store])
  const facts = useMemo(
    () => `Lesson: ${lesson.title}\n${lesson.sections.flatMap((s) => (s.kind === "text" || s.kind === "example" ? s.body : [s.caption])).join("\n")}`,
    [lesson],
  )
  const [previous, next] = [LESSONS[index - 1], LESSONS[index + 1]]

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-12 xl:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="scroll-slim sticky top-22 -ml-2 max-h-[calc(100dvh-7rem)] self-start overflow-y-auto max-xl:hidden">
        <LessonList byLesson={byLesson} />
      </aside>
      <article className="mx-auto w-full max-w-4xl space-y-9">
        <header>
          <Link to="/learn" data-cy="lesson-all" className="text-fg-muted hover:text-fg hover:underline xl:hidden">
            All lessons
          </Link>
          <h1 ref={top} tabIndex={-1} className="mt-1 text-3xl font-semibold tracking-tight outline-none">
            {lesson.title}
          </h1>
          <p className="mt-1.5 text-lg text-fg-muted">{lesson.summary}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-fg-muted">
            <span className="tabular">
              Lesson {index + 1} of {LESSONS.length}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden />
              About {lesson.minutes} minutes
            </span>
            {saved?.completedAt && (
              <span className="flex items-center gap-1.5 text-ok">
                <CircleCheck className="size-3.5" aria-hidden />
                Finished
              </span>
            )}
          </p>
        </header>
        {lesson.sections.map((s, i) => (
          <Section key={i} section={s} />
        ))}
        <Exercise lessonId={lesson.id} exercise={lesson.exercise} solvedBefore={saved?.exerciseDone ?? false} onSolved={solved} />
        <Quiz
          questions={lesson.quiz}
          best={saved?.quizScore != null && saved.quizTotal != null ? { score: saved.quizScore, total: saved.quizTotal } : null}
          onFinished={(quizScore) => store({ quizScore })}
        />
        {ai.data?.available && (
          <section aria-label="Ask the tutor">
            <h2 className="mb-2 text-lg font-semibold tracking-tight">Still unsure?</h2>
            <AskTutor
              className="max-h-[480px] rounded-lg border bg-surface"
              topic="lesson"
              facts={facts}
              suggestions={["Explain this lesson in one short paragraph", "Give me another everyday example"]}
            />
          </section>
        )}
        <nav aria-label="Next and previous lesson" className="flex flex-wrap justify-between gap-3 border-t pt-6">
          {previous ? (
            <Link to={`/learn/${previous.id}`} data-cy="lesson-previous" className={buttonClass("ghost")}>
              <ArrowLeft className="size-4" aria-hidden />
              {previous.title}
            </Link>
          ) : (
            <span />
          )}
          <Link to={next ? `/learn/${next.id}` : "/learn"} data-cy="lesson-next" className={buttonClass(saved?.completedAt ? "primary" : "secondary")}>
            {next ? next.title : "Back to all lessons"}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </nav>
      </article>
    </div>
  )
}

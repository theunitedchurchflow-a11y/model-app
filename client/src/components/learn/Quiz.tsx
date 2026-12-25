import { Check, X } from "lucide-react"
import { useState } from "react"
import type { QuizQuestion } from "../../content/lessons/types"
import { cn } from "../../utils/cn"
import { Button } from "../shared/Button"

interface QuizProps {
  questions: QuizQuestion[]
  best: { score: number; total: number } | null
  /** Called once every question has been answered correctly. The score counts first tries. */
  onFinished: (score: number) => void
}

/** Answers are explained at once, and a wrong one can be tried again. Mount with a `key` per lesson. */
export function Quiz({ questions, best, onFinished }: QuizProps) {
  const [tries, setTries] = useState<number[][]>(() => questions.map(() => []))
  const solved = (i: number, all = tries) => all[i].includes(questions[i].answer)
  const score = (all: number[][]) => questions.filter((q, i) => all[i][0] === q.answer).length
  const finished = questions.every((_, i) => solved(i))

  const choose = (question: number, option: number) => {
    const next = tries.map((t, i) => (i === question ? [...t, option] : t))
    setTries(next)
    if (questions.every((_, i) => solved(i, next))) onFinished(score(next))
  }
  return (
    <section aria-label="Knowledge check" className="space-y-6">
      <header>
        <h2 className="text-lg font-semibold tracking-tight">Check yourself</h2>
        <p className="text-fg-muted">
          {best ? `Last time you got ${best.score} of ${best.total} right first time.` : "A wrong answer costs nothing. You see why, and can try again."}
        </p>
      </header>
      {questions.map((q, i) => {
        const last = tries[i].at(-1)
        return (
          <fieldset key={q.question} data-cy={`question-${i}`}>
            <legend className="mb-2 text-[15.5px] font-medium">
              {i + 1}. {q.question}
            </legend>
            <div className="grid gap-1.5">
              {q.options.map((option, o) => {
                const tried = tries[i].includes(o)
                const right = tried && o === q.answer
                return (
                  <button
                    key={option}
                    type="button"
                    data-cy={`option-${i}-${o}`}
                    disabled={tried || solved(i)}
                    onClick={() => choose(i, o)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg border bg-surface px-3.5 py-2 text-left transition-colors enabled:hover:border-line-strong enabled:hover:bg-subtle",
                      right && "border-ok bg-ok-soft",
                      tried && !right && "border-danger bg-danger-soft",
                      solved(i) && !tried && "opacity-55",
                    )}
                  >
                    <span className="min-w-0 flex-1">{option}</span>
                    {right && <Check className="size-4 text-ok" aria-label="Right" />}
                    {tried && !right && <X className="size-4 text-danger" aria-label="Wrong" />}
                  </button>
                )
              })}
            </div>
            <p aria-live="polite" className={cn("mt-2 text-fg-muted", last === undefined && "sr-only")}>
              {last === undefined ? "" : last === q.answer ? q.why : "Not quite. Try another answer."}
            </p>
          </fieldset>
        )
      })}
      {finished && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-ok-soft px-4 py-3">
          <p role="status" data-cy="quiz-result" className="flex-1 font-medium">
            {score(tries)} of {questions.length} right first time.
          </p>
          <Button size="sm" data-cy="quiz-again" onClick={() => setTries(questions.map(() => []))}>
            Do it again
          </Button>
        </div>
      )}
    </section>
  )
}

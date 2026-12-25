import { ArrowLeft, ArrowRight } from "lucide-react"
import { AnimatePresence, motion } from "framer-motion"
import { useMemo, useState } from "react"
import { teachSteps } from "../../engine/teach/steps"
import type { ProjectDoc } from "../../engine/types"
import { cn } from "../../utils/cn"
import { Button } from "../shared/Button"
import { RichText } from "../shared/RichText"
import { StepVisual, type OpenView } from "./StepVisual"

/** The nine steps about one relationship, told with its own names and rows. Mount with a `key` per relationship. */
export function TeachPanel({ doc, relationshipId, onOpen }: { doc: ProjectDoc; relationshipId: string; onOpen?: OpenView }) {
  const steps = useMemo(() => teachSteps(doc, relationshipId), [doc, relationshipId])
  const [index, setIndex] = useState(0)
  const at = Math.min(index, steps.length - 1)
  const step = steps[at]
  if (!step) return <p className="p-4 text-fg-muted">This relationship has lost its foreign key column. Open Details to choose another, or see Issues.</p>
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <nav aria-label="Steps" className="flex gap-1 px-4 pt-4">
        {steps.map((s, i) => (
          <button
            key={s.id}
            type="button"
            data-cy={`step-${s.id}`}
            aria-label={`Step ${i + 1}: ${s.title}`}
            aria-current={i === at ? "step" : undefined}
            title={s.title}
            onClick={() => setIndex(i)}
            className="group flex h-4 flex-1 items-center"
          >
            <span className={cn("h-1 w-full rounded-full transition-colors", i <= at ? "bg-rel-line" : "bg-line group-hover:bg-line-strong")} />
          </button>
        ))}
      </nav>
      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">
        <AnimatePresence mode="wait" initial={false}>
          <motion.article
            key={step.id}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="space-y-3"
          >
            <p className="tabular text-[13px] text-fg-muted">
              {at + 1} of {steps.length}
            </p>
            <h3 className="!mt-0.5 text-base font-semibold">{step.title}</h3>
            {step.body.map((p) => (
              <p key={p}>
                <RichText text={p} />
              </p>
            ))}
            {step.points && (
              <ul className="space-y-2.5">
                {step.points.map((p) => (
                  <li key={p} className="border-l-2 border-warn pl-3">
                    <RichText text={p} />
                  </li>
                ))}
              </ul>
            )}
            {step.visual && <StepVisual doc={doc} relationshipId={relationshipId} kind={step.visual} onOpen={onOpen} />}
          </motion.article>
        </AnimatePresence>
      </div>
      <footer className="flex items-center justify-between gap-2 border-t px-4 py-2.5">
        <Button size="sm" variant="ghost" data-cy="step-back" disabled={at === 0} icon={<ArrowLeft className="size-4" />} onClick={() => setIndex(at - 1)}>
          Back
        </Button>
        {at < steps.length - 1 ? (
          <Button size="sm" variant="primary" data-cy="step-next" onClick={() => setIndex(at + 1)}>
            Next
            <ArrowRight className="size-4" aria-hidden />
          </Button>
        ) : (
          steps.length > 1 && (
            <Button size="sm" data-cy="step-restart" onClick={() => setIndex(0)}>
              Start again
            </Button>
          )
        )}
      </footer>
    </div>
  )
}

import { Sparkles } from "lucide-react"
import { useMemo } from "react"
import { factsAbout } from "../../engine/teach/steps"
import type { Issue } from "../../engine/validate"
import { useDesignReview } from "../../hooks/useAi"
import { useWorkspace } from "../../stores/workspace.store"
import type { DesignReview as Review } from "../../types/ai.types"
import { tokens } from "../../utils/numbers"
import { AiGate } from "../ai/AiGate"
import { Button } from "../shared/Button"
import { Badge, Notice } from "../shared/Display"

const KIND: Record<Review["findings"][number]["kind"], string> = {
  missing_table: "Missing table",
  relationship: "Relationship",
  repeated_data: "Repeated data",
  missing_column: "Missing column",
  naming: "Naming",
  rule: "Rule",
  other: "Design",
}
/** `factsAbout` cuts off here. Reviewing part of a model would invent problems. */
const MAX_FACTS = 20_000

/** Advice on what rules cannot judge. It sits apart from the issues, which are certain. */
export function DesignReview({ issues }: { issues: Issue[] }) {
  return (
    <section className="space-y-3 border-t pt-6" data-cy="design-review">
      <header>
        <h2 className="text-base font-semibold">Design review</h2>
        <p className="text-fg-muted">
          The issues above come from fixed rules. An AI can also comment on whether the design suits its purpose. It can be wrong, and it changes nothing.
        </p>
      </header>
      <AiGate feature="design_review">
        <ReviewBody issues={issues} />
      </AiGate>
    </section>
  )
}

function ReviewBody({ issues }: { issues: Issue[] }) {
  const { projectId, name, description, doc, select, setView } = useWorkspace()
  const { saved, ask } = useDesignReview(projectId)
  const facts = useMemo(() => factsAbout(doc, null), [doc])
  const tooLarge = facts.length >= MAX_FACTS
  const review = saved?.review
  const send = () =>
    ask.run({
      name,
      notes: description,
      facts,
      tables: doc.entities.map((e) => ({ name: e.name, columns: e.attributes.map((a) => a.name) })),
      alreadyFound: issues.slice(0, 40).map((i) => `${i.title}: ${i.suggestion}`.slice(0, 400)),
    })
  const show = (table: string) => {
    const entity = doc.entities.find((e) => e.name === table)
    if (!entity) return
    select({ kind: "entity", id: entity.id })
    setView("diagram")
  }
  return (
    <div className="space-y-3" aria-live="polite">
      <div className="flex flex-wrap items-center gap-3">
        <Button data-cy="review-ask" icon={<Sparkles className="size-4" />} loading={ask.loading} disabled={tooLarge} onClick={send}>
          {review ? "Review again" : "Review my design"}
        </Button>
        {ask.loading && <span className="text-fg-muted">Reading your model. This can take a minute.</span>}
        {tooLarge && <span className="text-fg-muted">This model is too large to review as a whole.</span>}
      </div>
      {!review && !description && !tooLarge && (
        <p className="text-[13px] text-fg-muted">A project description in Details, saying what the app is for, makes the review much better.</p>
      )}
      {ask.error && (
        <Notice tone="danger">
          <span role="alert">{ask.error}</span>
        </Notice>
      )}
      {review && !ask.loading && (
        <>
          {saved.facts !== facts && <Notice tone="warn">You have changed the model since this review.</Notice>}
          <p>{review.overall}</p>
          {review.strengths.length > 0 && <Points title="Done well" items={review.strengths} />}
          {review.findings.length === 0 && <p className="text-fg-muted">Nothing stood out as worth changing.</p>}
          {review.findings.map((f, i) => (
            <article key={`${i}-${f.title}`} data-cy="review-finding" className="rounded-lg border bg-surface p-3.5">
              <p className="mb-1 flex flex-wrap gap-1.5">
                <Badge>{KIND[f.kind]}</Badge>
                {f.table && <Badge mono>{f.column ? `${f.table}.${f.column}` : f.table}</Badge>}
                {f.certainty === "worth_checking" && <Badge>Depends on your app</Badge>}
              </p>
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-1 text-fg-muted">{f.explanation}</p>
              {f.suggestion && <p className="mt-1.5">{f.suggestion}</p>}
              {f.table && doc.entities.some((e) => e.name === f.table) && (
                <Button size="sm" variant="ghost" className="mt-2" data-cy="review-show" onClick={() => show(f.table ?? "")}>
                  Show in diagram
                </Button>
              )}
            </article>
          ))}
          {review.questions.length > 0 && <Points title="Worth asking yourself" items={review.questions} />}
          <p className="text-[13px] text-fg-faint">
            Written by {review.model}
            {review.creditsCharged > 0 && `, ${tokens(review.creditsCharged)}`}
          </p>
        </>
      )}
    </div>
  )
}

const Points = ({ title, items }: { title: string; items: string[] }) => (
  <div>
    <h3 className="font-semibold">{title}</h3>
    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-fg-muted">
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  </div>
)

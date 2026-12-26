import { MousePointerClick, X } from "lucide-react"
import { useMemo, useState } from "react"
import { rowById, rowLabel, type RowRef } from "../../engine/linking"
import { entityById } from "../../engine/model"
import { explainRow } from "../../engine/teach/explainRow"
import type { ProjectDoc } from "../../engine/types"
import { cn } from "../../utils/cn"
import { IconButton } from "../shared/Button"
import { RichText } from "../shared/RichText"
import { SqlBlock } from "../shared/SqlBlock"

/** Says in words how the database gets from the chosen record to the ones that lit up. */
interface ExplainPanelProps {
  doc: ProjectDoc
  active: RowRef | null
  only?: Set<string> | undefined
  readOnly: boolean
  onClear: () => void
}

export function ExplainPanel({ doc, active, only, readOnly, onClear }: ExplainPanelProps) {
  const stories = useMemo(() => (active ? explainRow(doc, active, only) : []), [doc, active, only])
  const [index, setIndex] = useState(0)
  const entity = entityById(doc, active?.entityId)
  if (!active || !entity)
    return (
      <p className="flex items-center gap-2 px-4 py-3 text-fg-muted">
        <MousePointerClick className="size-4 shrink-0" aria-hidden />
        Click a record to see what it is connected to.{!readOnly && " Double-click a value to change it."}
      </p>
    )
  const story = stories[Math.min(index, stories.length - 1)]
  return (
    <div className="px-4 py-3" aria-live="polite" data-cy="explain-panel">
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 shrink-0 py-1 font-semibold">{rowLabel(entity, rowById(doc, active.entityId, active.rowId))}</h3>
        <div className="scroll-slim flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {stories.map((s, i) => (
            <button
              key={`${s.relationshipId}${s.title}`}
              type="button"
              data-cy={`story-${i}`}
              aria-pressed={s === story}
              onClick={() => setIndex(i)}
              className={cn(
                "shrink-0 rounded-md px-2 py-1 text-[13px] font-medium text-fg-muted hover:text-fg",
                s === story && "bg-rel-soft text-rel hover:text-rel",
              )}
            >
              {s.title}
            </button>
          ))}
        </div>
        <IconButton label="Stop following" data-cy="explain-close" className="size-7" onClick={onClear}>
          <X />
        </IconButton>
      </div>
      {story ? (
        <div className="mt-2 grid items-start gap-x-6 gap-y-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <ol className="space-y-1.5">
            {story.steps.map((step, i) => (
              <li key={step} className="flex gap-2.5">
                <span className="tabular w-4 shrink-0 text-right text-fg-faint">{i + 1}</span>
                <span className="min-w-0">
                  <RichText text={step} />
                </span>
              </li>
            ))}
          </ol>
          {story.sql && <SqlBlock sql={story.sql} />}
        </div>
      ) : (
        <p className="mt-1 text-fg-muted">No relationship uses this table yet, so the record stands alone.</p>
      )}
    </div>
  )
}

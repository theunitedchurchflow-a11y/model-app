import { whenWords, type Asked } from "../../engine/flow"
import { cn } from "../../utils/cn"

interface ConditionTabsProps {
  queries: Asked[]
  chosen: number
  onChange: (index: number) => void
}

/** One line of code can ask several questions, or a different one each time. This chooses which one is shown. */
export function ConditionTabs({ queries, chosen, onChange }: ConditionTabsProps) {
  if (queries.length < 2) return null
  return (
    <fieldset className="space-y-1">
      <legend className="mb-1 text-[13px] text-fg-muted">This asks {queries.length} questions, or one of them. Choose which to look at.</legend>
      {queries.map((q, i) => (
        <button
          key={i}
          type="button"
          data-cy={`query-choice-${i}`}
          aria-pressed={chosen === i}
          onClick={() => onChange(i)}
          className={cn("block w-full rounded-md border px-2.5 py-1.5 text-left text-[13px] hover:bg-hover", chosen === i && "border-line-strong bg-subtle")}
        >
          <span className={cn(chosen === i && "font-medium")}>{q.say}</span>
          {q.when && <span className="block text-fg-muted">{whenWords(q.when)}</span>}
        </button>
      ))}
    </fieldset>
  )
}

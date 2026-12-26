import { useMemo, useState } from "react"
import { explain, type Part } from "../../engine/flow"
import { cn } from "../../utils/cn"
import { CodeText } from "./parts"

/** Code whose parts say what they mean when they are clicked. Give it a `key` of the code, so that it starts again for other code. */
export function ExplainedCode({ code }: { code: string }) {
  const parts = useMemo(() => explain(code), [code])
  const known = parts.flatMap((p, i) => (p.say ? [i] : []))
  const [chosen, setChosen] = useState<number | null>(null)
  const [all, setAll] = useState(false)
  const said = chosen === null ? undefined : parts[chosen]
  // The same word is explained once.
  const different = parts.filter((p, i) => p.say && parts.findIndex((o) => o.say === p.say && o.term === p.term) === i)
  return (
    <div className="space-y-2">
      <CodeText className="max-h-80 overflow-y-auto">
        {parts.map((p, i) =>
          p.say ? (
            <button
              key={i}
              type="button"
              data-cy={`code-part-${i}`}
              aria-pressed={chosen === i}
              title={p.say}
              onClick={() => setChosen(chosen === i ? null : i)}
              className={cn(
                "max-w-full whitespace-pre-wrap break-words rounded-sm text-left underline decoration-line-strong decoration-dotted underline-offset-4 hover:bg-hover hover:decoration-fg",
                chosen === i && "bg-rel-soft text-rel decoration-solid decoration-rel hover:bg-rel-soft",
              )}
            >
              {p.text}
            </button>
          ) : (
            p.text
          ),
        )}
      </CodeText>
      {known.length > 0 && (
        <>
          <div aria-live="polite" className="rounded-lg bg-subtle px-3 py-2">
            {said ? <Meaning part={said} /> : <p className="text-fg-muted">Click any underlined part to see what it means.</p>}
          </div>
          <button
            type="button"
            data-cy="explain-all"
            aria-expanded={all}
            className="text-[13px] font-medium text-link hover:underline"
            onClick={() => setAll(!all)}
          >
            {all ? "Hide the list" : `Explain all ${different.length} parts`}
          </button>
          {all && (
            <ol className="space-y-2.5 border-l pl-3">
              {different.map((p, i) => (
                <li key={i}>
                  <Meaning part={p} />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  )
}

const Meaning = ({ part }: { part: Part }) => (
  <>
    <code className="block break-words font-mono text-[12.5px] font-medium text-rel">{part.text.trim()}</code>
    <p className="mt-0.5">{part.say}</p>
  </>
)

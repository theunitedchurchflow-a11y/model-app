import { useState } from "react"
import { betterFacts, layersOf, type Asked, type RepositoryMethod } from "../../engine/flow"
import { useFlow } from "../../stores/flow.store"
import { useWorkspace } from "../../stores/workspace.store"
import { cn } from "../../utils/cn"
import { compact, count } from "../../utils/numbers"
import { Badge } from "../shared/Display"
import { SqlBlock } from "../shared/SqlBlock"
import { ConditionTabs } from "./ConditionTabs"
import { Heading } from "./parts"
import { WorkMeter } from "./WorkMeter"

/** What a repository method does to the rows of a table, layer by layer, and how that grows. */
export function RepositoryView({ method }: { method: RepositoryMethod }) {
  const queries = method.queries.filter((q) => q.kind === "read")
  // The one that there is something to say about comes first.
  const [chosen, setChosen] = useState(() =>
    Math.max(
      0,
      queries.findIndex((q) => q.findings.length > 0),
    ),
  )
  const { map, openFlow } = useFlow()
  const query = queries[chosen] ?? queries[0]
  if (!query) return null
  const users = method.usedBy.flatMap((id) => map?.flows.find((f) => f.id === id) ?? [])
  return (
    <div className="space-y-6 px-4 pb-10">
      <ConditionTabs queries={queries} chosen={chosen} onChange={setChosen} />
      <p className="text-base">{query.say}</p>
      <section className="space-y-2">
        <Heading>What happens to the rows</Heading>
        <Layers query={query} />
      </section>
      <section className="space-y-2">
        <Heading>How much work that is</Heading>
        <WorkMeter facts={query.facts} better={betterFacts(query.facts, query.findings)} />
      </section>
      <section className="space-y-2">
        <Heading>What the database is asked, more or less</Heading>
        <SqlBlock sql={query.sql} />
      </section>
      <section className="space-y-2">
        <Heading>Used by</Heading>
        {users.length === 0 ? (
          <p className="text-fg-muted">No request was found that uses it. It may be old code that can go, or it is used by another part of the project.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {users.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  data-cy={`used-by-${f.id}`}
                  className="rounded-md border bg-surface px-2 py-1 text-[13px] font-medium hover:bg-hover"
                  onClick={() =>
                    openFlow(f.id, f.steps.find((s) => s.repository?.name === method.repository && s.repository.method === method.method)?.id ?? null)
                  }
                >
                  {f.title}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/** A funnel: each part of the query keeps fewer rows, or brings more along. */
export function Layers({ query }: { query: Asked }) {
  const rows = useFlow((s) => s.rows)
  const hasModel = useWorkspace((s) => s.doc.entities.some((e) => e.name === query.entity))
  const layers = layersOf(query, query.facts, query.entity, rows)
  // A layer that keeps the same number says so by being as wide as the one before it.
  const widths = layers.reduce<number[]>(
    (all, l) => [...all, l.rows === null ? (all.at(-1) ?? 100) : Math.max(8, (Math.log10(l.rows + 1) / Math.log10(rows + 1)) * 100)],
    [],
  )
  return (
    <ol className="space-y-1.5">
      {layers.map((l, i) => (
        <li key={i} className="rounded-lg border bg-surface p-2.5">
          <div className="flex items-start gap-3">
            <code className="line-clamp-3 min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[12.5px]">{l.code}</code>
            {i === 0 && hasModel && <Badge>in your diagram</Badge>}
            {l.rows !== null && (
              <span className="tabular shrink-0 text-[13px] font-medium" title="An estimate">
                {l.rows < 10_000 ? count(l.rows) : compact(l.rows)} {l.rows === 1 ? "row" : "rows"}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[13px] text-fg-muted">{l.say}</p>
          <span aria-hidden className="mt-1.5 flex h-1.5 justify-center rounded-full bg-subtle">
            <span
              className={cn("rounded-full transition-[width] duration-300", l.rows === null ? "bg-line-strong" : "bg-rel-line")}
              style={{ width: `${widths[i]}%` }}
            />
          </span>
        </li>
      ))}
    </ol>
  )
}

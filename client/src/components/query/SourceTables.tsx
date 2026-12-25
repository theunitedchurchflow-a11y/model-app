import { rowLabel, showCell } from "../../engine/linking"
import { foreignKeysOf, primaryKey } from "../../engine/model"
import type { QueryResult } from "../../engine/query"
import type { Entity, ProjectDoc, SampleRow } from "../../engine/types"
import { cn } from "../../utils/cn"

/** The tables that go in. Rows that end up in no result are crossed out, which is what tells the join types apart. */
export function SourceTables({ doc, result, hovered }: { doc: ProjectDoc; result: QueryResult; hovered: number | null }) {
  const sources = hovered === null ? null : (result.rows[hovered]?.sources ?? null)
  return (
    <div>
      <h3 className="mb-2 text-[13px] font-semibold">Tables involved</h3>
      <div className="flex flex-wrap items-start gap-3">
        {result.tables.map((t) => (
          <div key={t.alias} className="min-w-44 flex-1 overflow-hidden rounded-lg border bg-surface">
            <p className="flex items-baseline justify-between gap-2 border-b px-3 py-1.5">
              <b className="truncate font-semibold">{t.entity.name}</b>
              <span className="shrink-0 text-xs text-fg-muted">{t.role}</span>
            </p>
            <ul className="scroll-slim max-h-60 overflow-y-auto py-1 text-[13px]">
              {(doc.records[t.entity.id] ?? []).map((row) => {
                const unused = result.unmatched[t.alias]?.includes(row.id)
                const lit = sources?.[t.alias] === row.id
                return (
                  <li
                    key={row.id}
                    title={unused ? "Not in the result" : undefined}
                    className={cn(
                      "flex justify-between gap-3 px-3 py-0.5 transition-colors",
                      lit && "bg-rel-soft font-medium",
                      sources && !lit && "opacity-40",
                      unused && "text-fg-faint line-through",
                    )}
                  >
                    <span className="truncate">{rowLabel(t.entity, row)}</span>
                    <span className="shrink-0 font-mono text-xs leading-5">{keys(doc, t.entity, row)}</span>
                    {unused && <span className="sr-only">not in the result</span>}
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

/** The values the join compares. */
function keys(doc: ProjectDoc, entity: Entity, row: SampleRow): string {
  const fks = new Set(foreignKeysOf(doc, entity.id).flatMap((r) => r.columns.map((c) => c.fk)))
  const own = primaryKey(entity).filter((a) => !fks.has(a.id))
  const shown = (v: unknown) => (typeof v === "string" && v.length > 10 ? `…${v.slice(-4)}` : showCell(v as never))
  return [...own, ...entity.attributes.filter((a) => fks.has(a.id))].map((a) => shown(row.values[a.id])).join(" · ")
}

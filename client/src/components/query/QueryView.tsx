import { ArrowLeftRight } from "lucide-react"
import { useMemo, useState } from "react"
import { rowLabel } from "../../engine/linking"
import { entityIdsOf, titleOf, TYPE_SHORT, relationshipType } from "../../engine/model"
import { runQuery, type QueryKind } from "../../engine/query"
import type { ProjectDoc } from "../../engine/types"
import { cn } from "../../utils/cn"
import { Button } from "../shared/Button"
import { Select } from "../shared/Field"
import { Tabs, type TabItem } from "../shared/Navigation"
import { SqlBlock } from "../shared/SqlBlock"
import { EmptyState } from "../shared/States"
import { ResultTable } from "./ResultTable"
import { SourceTables } from "./SourceTables"

const KINDS: TabItem<QueryKind>[] = [
  { value: "inner", label: "INNER JOIN" },
  { value: "left", label: "LEFT JOIN" },
  { value: "right", label: "RIGHT JOIN" },
  { value: "related", label: "One record" },
  { value: "eager", label: "Eager loading" },
]

const MEANING: Record<QueryKind, string> = {
  inner: "Only rows that have a match on both sides.",
  left: "Every row of the first table, with NULL where nothing matches.",
  right: "Every row of the last table, with NULL where nothing matches.",
  related: "The relatives of a single record.",
  eager: "Everything together: each record with its relatives already attached, the way an ORM returns them.",
}

interface QueryViewProps {
  doc: ProjectDoc
  relationshipId: string | null
  onRelationship: (id: string) => void
  className?: string
  /** Hides the relationship picker, for lessons about one relationship. */
  fixed?: boolean
  /** Limits the choice to the relationships of these models. */
  among?: ReadonlySet<string> | null
}

export function QueryView({ doc, relationshipId, onRelationship, className, fixed = false, among = null }: QueryViewProps) {
  const [kind, setKind] = useState<QueryKind>("inner")
  const [swapped, setSwapped] = useState(false)
  const [rowId, setRowId] = useState<string | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const choices = among ? doc.relationships.filter((r) => r.id === relationshipId || entityIdsOf(r).some((e) => among.has(e))) : doc.relationships
  const id = choices.some((r) => r.id === relationshipId) ? relationshipId : (choices[0]?.id ?? null)
  const result = useMemo(() => (id ? runQuery(doc, { relationshipId: id, kind, swapped, ...(rowId ? { rowId } : {}) }) : null), [doc, id, kind, swapped, rowId])
  // Knowing the first table is needed even when it has no rows and the query cannot run.
  const start = useMemo(() => (id ? runQuery(doc, { relationshipId: id, kind: "inner", swapped })?.tables[0]?.entity : undefined), [doc, id, swapped])
  const startRows = start ? (doc.records[start.id] ?? []) : []

  if (!id && doc.relationships.length > 0)
    return (
      <EmptyState className={cn("justify-center", className)} title="Nothing to join here">
        The models you searched for are not connected to any other.
      </EmptyState>
    )
  if (!id)
    return (
      <EmptyState className={cn("justify-center", className)} title="Nothing to join yet">
        Connect two models first. A JOIN follows a relationship from one table to the other.
      </EmptyState>
    )
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex flex-wrap items-center gap-2 border-b bg-surface px-3 py-2">
        {!fixed && (
          <Select
            aria-label="Relationship"
            data-cy="query-relationship"
            wrapperClassName="w-60"
            className="h-8"
            value={id}
            onChange={(e) => onRelationship(e.target.value)}
          >
            {choices.map((r) => (
              <option key={r.id} value={r.id}>
                {titleOf(doc, r)} ({TYPE_SHORT[relationshipType(r)]})
              </option>
            ))}
          </Select>
        )}
        <Tabs look="segment" label="Kind of query" name="query" items={KINDS} value={kind} onChange={setKind} />
        <Button
          size="sm"
          variant="ghost"
          data-cy="query-swap"
          icon={<ArrowLeftRight className="size-4" />}
          onClick={() => {
            setSwapped(!swapped)
            setRowId(null)
          }}
        >
          Start from the other side
        </Button>
      </div>
      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <section className="min-w-0 space-y-4">
            <p className="text-base font-medium">{MEANING[kind]}</p>
            {kind === "related" && start && startRows.length > 0 && (
              <label className="flex items-center gap-2 text-[13px] font-medium">
                {start.name}
                <Select data-cy="query-record" wrapperClassName="flex-1" value={rowId ?? startRows[0].id} onChange={(e) => setRowId(e.target.value)}>
                  {startRows.map((r) => (
                    <option key={r.id} value={r.id}>
                      {rowLabel(start, r)}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            {result?.statements.map((s, i) => (
              <div key={s.sql} className="space-y-1.5">
                {result.statements.length > 1 && (
                  <p className="text-[13px] text-fg-muted">
                    <b className="text-fg">Query {i + 1}.</b> {s.note}
                  </p>
                )}
                <SqlBlock sql={s.sql} />
              </div>
            ))}
            {result && (
              <>
                <div>
                  <h3 className="mb-1.5 text-[13px] font-semibold">Matching columns</h3>
                  <ul className="space-y-1 font-mono text-[13px]">
                    {result.matches.map((m) => (
                      <li key={m.from + m.to}>
                        <span className="text-rel">{m.from}</span> = <span className="text-rel">{m.to}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="mb-1.5 text-[13px] font-semibold">What the database does</h3>
                  <ol className="space-y-1.5">
                    {result.steps.map((step, i) => (
                      <li key={step} className="flex gap-2.5">
                        <span className="tabular w-4 shrink-0 text-right text-fg-faint">{i + 1}</span>
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              </>
            )}
          </section>
          <section className="min-w-0 space-y-6">
            {result && Object.values(doc.records).some((rows) => rows.length > 0) ? (
              <>
                <SourceTables doc={doc} result={result} hovered={hovered} />
                <ResultTable result={result} hovered={hovered} onHover={setHovered} />
              </>
            ) : (
              <EmptyState title="No records to query">Add sample records in the Data view, and the result of this query appears here.</EmptyState>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

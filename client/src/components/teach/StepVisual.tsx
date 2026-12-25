import { ArrowRight, KeyRound, Link2 } from "lucide-react"
import { useMemo } from "react"
import { generateCode } from "../../engine/codegen"
import { simulateDelete } from "../../engine/deletion"
import { linksOf, physicalIds, rowById, rowLabel, showCell, type RowRef } from "../../engine/linking"
import { entityById, foreignKeys, isRequired, resolveColumns } from "../../engine/model"
import { human, pascal, plural } from "../../engine/naming"
import { runQuery } from "../../engine/query"
import type { StepVisual as Visual } from "../../engine/teach/steps"
import type { ProjectDoc } from "../../engine/types"
import { Button } from "../shared/Button"
import { SqlBlock } from "../shared/SqlBlock"

export type OpenView = (view: "data" | "query" | "code", row?: RowRef) => void

interface StepVisualProps {
  doc: ProjectDoc
  relationshipId: string
  kind: Exclude<Visual, null>
  /** Opens the full view this picture is a small part of. Absent in lessons that have only one view. */
  onOpen?: OpenView | undefined
}

export function StepVisual({ doc, relationshipId, kind, onOpen }: StepVisualProps) {
  const links = useMemo(() => {
    const ids = physicalIds(doc, relationshipId)
    return foreignKeys(doc).filter((r) => ids.includes(r.id) && resolveColumns(doc, r))
  }, [doc, relationshipId])
  if (links.length === 0) return null
  const props = { doc, relationshipId, onOpen }
  switch (kind) {
    case "structure":
      return (
        <div className="space-y-3">
          {links.map((r) => (
            <Structure key={r.id} doc={doc} id={r.id} />
          ))}
        </div>
      )
    case "records":
      return <Records {...props} id={links[0].id} />
    case "query":
      return <Query {...props} />
    case "delete":
      return <Deletion {...props} id={links[0].id} />
    case "code":
      return <Snippet {...props} id={links[0].id} />
  }
}

const linkOf = (doc: ProjectDoc, id: string) => {
  const r = foreignKeys(doc).find((x) => x.id === id)!
  return { r, ...resolveColumns(doc, r)! }
}

/** The two columns that matter, side by side. */
function Structure({ doc, id }: { doc: ProjectDoc; id: string }) {
  const { r, principal, dependent, pairs } = linkOf(doc, id)
  return (
    <figure className="rounded-lg border">
      <div className="flex items-stretch gap-2 p-3">
        <Card name={dependent.name} columns={pairs.map((p) => p.fk.name)} foreign />
        <span className="flex shrink-0 flex-col items-center justify-end pb-1.5 text-rel">
          <ArrowRight className="size-5" aria-label="points to" />
        </span>
        <Card name={principal.name} columns={pairs.map((p) => p.pk.name)} />
      </div>
      <figcaption className="border-t px-3 py-2 text-[13px] text-fg-muted">
        {isRequired(doc, r) ? "Required" : "Optional"}: the foreign key {isRequired(doc, r) ? "must hold a value" : "may be empty"}.
      </figcaption>
    </figure>
  )
}

const Card = ({ name, columns, foreign = false }: { name: string; columns: string[]; foreign?: boolean }) => (
  <div className="min-w-0 flex-1">
    <p className="truncate text-[13px] font-semibold">{name}</p>
    {columns.map((c) => (
      <p
        key={c}
        className={`mt-1 flex items-center gap-1.5 rounded px-1.5 py-1 font-mono text-xs font-medium ${foreign ? "bg-rel-soft text-rel" : "bg-key-soft text-key"}`}
      >
        {foreign ? <Link2 className="size-3 shrink-0" aria-label="Foreign key" /> : <KeyRound className="size-3 shrink-0" aria-label="Primary key" />}
        <span className="truncate" title={c}>
          {c}
        </span>
      </p>
    ))}
  </div>
)

function Records({ doc, id, onOpen }: { doc: ProjectDoc; id: string; onOpen?: OpenView | undefined }) {
  const { r, principal, dependent, pairs } = linkOf(doc, id)
  const links = linksOf(doc, r).slice(0, 4)
  if (links.length === 0)
    return onOpen ? (
      <OpenButton name="data" onClick={() => onOpen("data")}>
        Add sample records
      </OpenButton>
    ) : null
  return (
    <div className="space-y-2.5">
      <ul className="divide-y rounded-lg border">
        {links.map((l) => {
          const child = rowById(doc, dependent.id, l.dependentRowId)!
          const value = pairs.map((p) => showCell(child.values[p.fk.id])).join(", ")
          return (
            <li key={l.dependentRowId} className="flex items-center gap-2 px-3 py-1.5">
              <span className="min-w-0 flex-1 truncate">{rowLabel(dependent, child)}</span>
              <span className="max-w-20 shrink-0 truncate rounded bg-rel-soft px-1.5 font-mono text-xs leading-5 text-rel">{value}</span>
              <span className="text-fg-faint">=</span>
              <span className="max-w-20 shrink-0 truncate rounded bg-key-soft px-1.5 font-mono text-xs leading-5 text-key">{value}</span>
              <span className="min-w-0 flex-1 truncate">{rowLabel(principal, rowById(doc, principal.id, l.principalRowId))}</span>
            </li>
          )
        })}
      </ul>
      {onOpen && (
        <OpenButton name="data" onClick={() => onOpen("data", { entityId: principal.id, rowId: links[0].principalRowId })}>
          Follow it in the data
        </OpenButton>
      )}
    </div>
  )
}

function Query({ doc, relationshipId, onOpen }: Omit<StepVisualProps, "kind">) {
  const result = runQuery(doc, { relationshipId, kind: "inner" })
  if (!result) return null
  return (
    <div className="space-y-2.5">
      <SqlBlock sql={result.statements[0].sql} />
      {onOpen && (
        <OpenButton name="query" onClick={() => onOpen("query")}>
          Run it on the sample data
        </OpenButton>
      )}
    </div>
  )
}

function Deletion({ doc, id, onOpen }: { doc: ProjectDoc; id: string; onOpen?: OpenView | undefined }) {
  const { r, principal } = linkOf(doc, id)
  const target = linksOf(doc, r)[0]
  if (!target) return null
  const result = simulateDelete(doc, { entityId: principal.id, rowId: target.principalRowId })
  const count = (steps: { entityId: string }[]) =>
    [...new Set(steps.map((s) => s.entityId))]
      .map((entityId) => {
        const n = steps.filter((s) => s.entityId === entityId).length
        const word = entityById(doc, entityId)?.name ?? ""
        return `${n} ${human(n === 1 ? word : plural(word))}`
      })
      .join(", ")
  const name = rowLabel(principal, rowById(doc, principal.id, target.principalRowId))
  const others = result.deleted.slice(1)
  return (
    <div className="space-y-2.5">
      <p className="rounded-lg bg-subtle px-3 py-2.5">
        Try it with <b className="font-semibold">{name}</b>:{" "}
        {result.blocked
          ? `refused, because ${count(result.blockers)} still ${result.blockers.length === 1 ? "points" : "point"} to it.`
          : others.length + result.emptied.length === 0
            ? "only this record goes."
            : [others.length > 0 ? `${count(others)} deleted with it` : "", result.emptied.length > 0 ? `${count(result.emptied)} left without a link` : ""]
                .filter(Boolean)
                .join(", and ") + "."}
      </p>
      {onOpen && (
        <OpenButton name="data" onClick={() => onOpen("data", { entityId: principal.id, rowId: target.principalRowId })}>
          Open the data to delete it
        </OpenButton>
      )}
    </div>
  )
}

/** Only the lines about this foreign key, from the class that holds it. */
function Snippet({ doc, relationshipId, id, onOpen }: { doc: ProjectDoc; relationshipId: string; id: string; onOpen?: OpenView | undefined }) {
  const { dependent } = linkOf(doc, id)
  const file = generateCode(doc, "efcore", relationshipId).find((f) => f.name === `${pascal(dependent.name)}.cs`)
  const start = file?.lines.findIndex((l) => l.note?.startsWith("Foreign key")) ?? -1
  if (!file || start < 0) return null
  const lines = file.lines.filter((l) => l.note && /^(Foreign key|Says which|Pairs this|Navigation property|Collection navigation)/.test(l.note))
  return (
    <div className="space-y-2.5">
      <pre className="scroll-slim overflow-x-auto rounded-lg border bg-subtle p-3 font-mono text-[12px] leading-relaxed">
        <code>{lines.map((l) => l.text.trim()).join("\n")}</code>
      </pre>
      {onOpen && (
        <OpenButton name="code" onClick={() => onOpen("code")}>
          See all the code
        </OpenButton>
      )}
    </div>
  )
}

const OpenButton = ({ name, onClick, children }: { name: string; onClick: () => void; children: string }) => (
  <Button size="sm" data-cy={`open-${name}`} onClick={onClick}>
    {children}
    <ArrowRight className="size-3.5" aria-hidden />
  </Button>
)

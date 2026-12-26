import { Bug, Eraser, RotateCcw, Sprout } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useToast } from "../../contexts/ToastContext"
import { traceRow, type RowRef } from "../../engine/linking"
import { dependencyOrder, entityById } from "../../engine/model"
import { setCell, setRows } from "../../engine/operations"
import { checkAllRecords } from "../../engine/recordCheck"
import { generateRecords, makeRow } from "../../engine/sampleData"
import type { Cell, ProjectDoc } from "../../engine/types"
import { cn } from "../../utils/cn"
import { Button } from "../shared/Button"
import { Menu } from "../shared/Menu"
import { DeletePreview } from "./DeletePreview"
import { ExplainPanel } from "./ExplainPanel"
import { LinkOverlay } from "./LinkOverlay"
import { mistakesFor } from "./mistakes"
import { RecordTable } from "./RecordTable"

interface DataPlaygroundProps {
  doc: ProjectDoc
  onChange: (change: (doc: ProjectDoc) => ProjectDoc, key?: string) => void
  active: RowRef | null
  onActive: (ref: RowRef | null) => void
  /** Limits the tables shown, in this order. */
  entityIds?: string[] | undefined
  /** Limits the links followed. */
  relationshipIds?: Set<string> | undefined
  /** The model that was chosen in the list. Its table is scrolled to. */
  focusId?: string | null
  /** What Reset goes back to. Without it, fresh sample data is generated. */
  onReset?: () => void
  /** For someone who may follow records but not change them. */
  readOnly?: boolean
  toolbar?: ReactNode
  className?: string
}

const NONE = new Set<string>()

export function DataPlayground({
  doc,
  onChange,
  active,
  onActive,
  entityIds,
  relationshipIds,
  focusId = null,
  onReset,
  readOnly = false,
  toolbar,
  className,
}: DataPlaygroundProps) {
  const { notify } = useToast()
  const stage = useRef<HTMLDivElement>(null)
  const [deleting, setDeleting] = useState<RowRef | null>(null)
  const tables = useMemo(() => (entityIds ? entityIds.flatMap((id) => entityById(doc, id) ?? []) : dependencyOrder(doc).order), [doc, entityIds])
  const problems = useMemo(() => checkAllRecords(doc), [doc])
  const trace = useMemo(() => (active ? traceRow(doc, active, relationshipIds) : null), [doc, active, relationshipIds])
  const columns = useMemo(() => (trace ? new Set(trace.links.flatMap((l) => [...l.fkIds, ...l.pkIds])) : NONE), [trace])
  const mistakes = useMemo(
    () =>
      mistakesFor(
        doc,
        tables.map((t) => t.id),
      ),
    [doc, tables],
  )
  useEffect(() => {
    if (focusId) stage.current?.querySelector(`[data-table="${CSS.escape(focusId)}"]`)?.scrollIntoView({ block: "start", inline: "start" })
  }, [focusId])
  // The buttons change the records of every table, also of those that are not shown.
  const empty = doc.entities.every((e) => (doc.records[e.id] ?? []).length === 0)

  const add = useCallback(
    (entityId: string) => {
      const entity = doc.entities.find((e) => e.id === entityId)!
      const row = makeRow(doc, entity)
      if (!row) return notify(`Add a record to the tables that ${entity.name} points to first. Its foreign key needs something to reference.`, "info")
      onChange((d) => setRows(d, entityId, [...(d.records[entityId] ?? []), row]))
      onActive({ entityId, rowId: row.id })
    },
    [doc, onChange, onActive, notify],
  )
  const setValue = useCallback(
    (entityId: string, rowId: string, attributeId: string, value: Cell) => onChange((d) => setCell(d, entityId, rowId, attributeId, value)),
    [onChange],
  )
  const reset = () => {
    onActive(null)
    if (onReset) return onReset()
    const next = generateRecords(doc, Math.floor(Math.random() * 1e6))
    const unfilled = doc.entities.filter((t) => (next.records[t.id] ?? []).length === 0)
    if (unfilled.length > 0)
      notify(
        `${unfilled.map((t) => t.name).join(" and ")} could not be filled: they require each other, so neither can have a first record. Make one of the links optional.`,
        "info",
      )
    onChange((d) => ({ ...d, records: next.records }))
  }

  return (
    <div className={cn("flex min-h-0 min-w-0 flex-col", className)}>
      {(!readOnly || toolbar) && (
        <div className="flex flex-wrap items-center gap-1.5 border-b bg-surface px-3 py-2">
          {toolbar}
          {!readOnly && (
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {mistakes.length > 0 && (
                <Menu
                  heading="Each one breaks a rule. Undo or reset to repair it."
                  trigger={
                    <Button size="sm" data-cy="try-mistake" icon={<Bug className="size-4" />}>
                      Try a mistake
                    </Button>
                  }
                  items={mistakes.map((m) => ({
                    name: `mistake-${m.id}`,
                    label: m.label,
                    onSelect: () => {
                      onActive(null)
                      onChange(m.apply)
                    },
                  }))}
                />
              )}
              {!onReset && !empty && (
                <Button
                  size="sm"
                  variant="ghost"
                  data-cy="clear-records"
                  icon={<Eraser className="size-4" />}
                  onClick={() => onChange((d) => ({ ...d, records: {} }))}
                >
                  Clear
                </Button>
              )}
              <Button
                size="sm"
                data-cy="reset-records"
                icon={empty && !onReset ? <Sprout className="size-4" /> : <RotateCcw className="size-4" />}
                onClick={reset}
              >
                {onReset ? "Reset" : empty ? "Generate sample data" : "New sample data"}
              </Button>
            </div>
          )}
        </div>
      )}
      <div className="scroll-slim min-h-0 flex-1 overflow-auto bg-canvas">
        <div ref={stage} className="relative flex w-max min-w-full max-w-none flex-wrap items-start gap-x-16 gap-y-8 p-6 sm:max-w-full sm:pl-10">
          {tables.map((entity) => (
            <RecordTable
              key={entity.id}
              doc={doc}
              entity={entity}
              problems={problems.get(entity.id) ?? []}
              active={active}
              linkedRows={trace?.rows ?? null}
              linkedColumns={columns}
              onActive={onActive}
              onAdd={add}
              onDelete={setDeleting}
              onCell={setValue}
              readOnly={readOnly}
            />
          ))}
          <LinkOverlay container={stage} links={trace?.links ?? []} watch={doc} />
        </div>
      </div>
      <div className="scroll-slim max-h-[45%] shrink-0 overflow-y-auto border-t bg-surface">
        <ExplainPanel
          key={active ? `${active.entityId}/${active.rowId}` : "none"}
          doc={doc}
          active={active}
          only={relationshipIds}
          readOnly={readOnly}
          onClear={() => onActive(null)}
        />
      </div>
      <DeletePreview
        doc={doc}
        target={deleting}
        onClose={() => setDeleting(null)}
        onDelete={(after) => {
          setDeleting(null)
          onActive(null)
          onChange(() => after)
        }}
      />
    </div>
  )
}

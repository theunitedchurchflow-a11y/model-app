import { Plus, Trash2, TriangleAlert } from "lucide-react"
import { memo, useMemo, useState } from "react"
import { rowKey, showCell, type RowRef } from "../../engine/linking"
import { foreignKeysOf, isJunction } from "../../engine/model"
import type { RecordProblem } from "../../engine/recordCheck"
import type { Attribute, Cell, Entity, ProjectDoc, SampleRow } from "../../engine/types"
import { cn } from "../../utils/cn"
import { KeyIcons } from "../canvas/ModelNode"
import { Button, IconButton } from "../shared/Button"
import { Badge } from "../shared/Display"
import { CellEditor } from "./CellEditor"
import { cellId } from "./LinkOverlay"

interface RecordTableProps {
  doc: ProjectDoc
  entity: Entity
  problems: RecordProblem[]
  active: RowRef | null
  /** Rows linked to the active one, as `entity/row`. Null when nothing is active. */
  linkedRows: Set<string> | null
  /** Columns the links run through, for the rows that are lit. */
  linkedColumns: Set<string>
  onActive: (ref: RowRef | null) => void
  onAdd: (entityId: string) => void
  onDelete: (ref: RowRef) => void
  onCell: (entityId: string, rowId: string, attributeId: string, value: Cell) => void
  readOnly: boolean
}

export const RecordTable = memo(function RecordTable({
  doc,
  entity,
  problems,
  active,
  linkedRows,
  linkedColumns,
  onActive,
  onAdd,
  onDelete,
  onCell,
  readOnly,
}: RecordTableProps) {
  const rows = doc.records[entity.id] ?? []
  const targets = useMemo(
    () =>
      new Map(
        foreignKeysOf(doc, entity.id).flatMap((r) =>
          r.columns.map((c): [string, { entityId: string; attributeId: string }] => [c.fk, { entityId: r.principalId, attributeId: c.pk }]),
        ),
      ),
    [doc, entity.id],
  )
  return (
    <section
      data-cy={`table-${entity.name}`}
      data-table={entity.id}
      aria-label={`${entity.name} records`}
      className="scroll-m-6 w-max max-w-none rounded-lg border bg-surface shadow-card"
    >
      <header className="flex h-10 items-center gap-2 border-b pl-3 pr-1.5">
        <h3 className="font-semibold">{entity.name}</h3>
        {isJunction(doc, entity.id) && <Badge>junction</Badge>}
        <span className="tabular text-[13px] text-fg-faint">{rows.length}</span>
        {!readOnly && (
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto h-7"
            icon={<Plus className="size-3.5" />}
            data-cy={`add-record-${entity.name}`}
            onClick={() => onAdd(entity.id)}
          >
            Add
          </Button>
        )}
      </header>
      <table className="w-full border-separate border-spacing-0 font-mono text-[12.5px]">
        <thead>
          <tr>
            {entity.attributes.map((a) => (
              <th key={a.id} scope="col" className="whitespace-nowrap border-b px-3 py-1.5 text-left font-medium text-fg-muted">
                <span className="flex items-center gap-1.5">
                  {a.name}
                  {(a.isPrimaryKey || targets.has(a.id)) && <KeyIcons isPrimary={a.isPrimaryKey} isForeign={targets.has(a.id)} />}
                </span>
              </th>
            ))}
            <th className="w-9 border-b">
              <span className="sr-only">Delete</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <RecordRow
              key={row.id}
              doc={doc}
              entity={entity}
              row={row}
              targets={targets}
              problems={problems.filter((p) => p.rowId === row.id)}
              state={
                active?.entityId === entity.id && active.rowId === row.id
                  ? "active"
                  : linkedRows === null
                    ? "idle"
                    : linkedRows.has(rowKey(entity.id, row.id))
                      ? "linked"
                      : "dimmed"
              }
              linkedColumns={linkedColumns}
              onActive={onActive}
              onDelete={onDelete}
              onCell={onCell}
              readOnly={readOnly}
            />
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="px-3 py-4 text-[13px] text-fg-muted">{readOnly ? "No records." : "No records yet. Choose Add to create one."}</p>}
    </section>
  )
})

interface RecordRowProps extends Pick<RecordTableProps, "doc" | "entity" | "problems" | "linkedColumns" | "onActive" | "onDelete" | "onCell" | "readOnly"> {
  row: SampleRow
  targets: Map<string, { entityId: string; attributeId: string }>
  state: "active" | "linked" | "dimmed" | "idle"
}

function RecordRow({ doc, entity, row, targets, problems, state, linkedColumns, onActive, onDelete, onCell, readOnly }: RecordRowProps) {
  const [editing, setEditing] = useState<string | null>(null)
  const ref = { entityId: entity.id, rowId: row.id }
  const lit = state === "active" || state === "linked"
  const cellTone = (a: Attribute) =>
    lit && linkedColumns.has(a.id) ? (targets.has(a.id) ? "bg-rel-soft font-medium text-rel" : "bg-key-soft font-medium text-key") : lit ? "bg-subtle" : ""
  return (
    <>
      <tr
        data-cy={`row-${entity.name}-${row.id}`}
        aria-selected={state === "active"}
        className={cn("group/row cursor-pointer transition-opacity", state === "dimmed" && "opacity-35", state === "idle" && "hover:bg-subtle")}
        onClick={() => editing === null && onActive(state === "active" ? null : ref)}
      >
        {entity.attributes.map((a, i) => {
          const problem = problems.find((p) => p.attributeIds.includes(a.id))
          const value = row.values[a.id]
          return (
            <td
              key={a.id}
              data-cell={cellId(entity.id, row.id, a.id)}
              className={cn(
                "max-w-60 whitespace-nowrap px-3 py-1",
                cellTone(a),
                problem && "bg-danger-soft text-danger",
                state === "active" && i === 0 && "shadow-[inset_3px_0_0_var(--fg)]",
              )}
            >
              {editing === a.id ? (
                <CellEditor
                  doc={doc}
                  attribute={a}
                  value={value}
                  target={targets.get(a.id) ?? null}
                  onCancel={() => setEditing(null)}
                  onSave={(next) => {
                    setEditing(null)
                    if (next !== (value ?? null)) onCell(entity.id, row.id, a.id, next)
                  }}
                />
              ) : (
                <button
                  type="button"
                  data-cy={`cell-${entity.name}-${a.name}`}
                  title={readOnly ? undefined : "Double-click to edit"}
                  aria-label={`${a.name}: ${showCell(value)}. Press ${readOnly ? "" : "Enter to edit, "}Space to follow this record.`}
                  className={cn(
                    "block max-w-full touch-manipulation truncate rounded text-left",
                    (value === null || value === undefined) && "italic text-fg-faint",
                  )}
                  onDoubleClick={() => !readOnly && setEditing(a.id)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || readOnly) return
                    e.preventDefault()
                    setEditing(a.id)
                  }}
                >
                  {showCell(value) || "\u00a0"}
                </button>
              )}
            </td>
          )
        })}
        <td className={cn("px-1", lit && "bg-subtle")}>
          {!readOnly && (
            <IconButton
              label="Delete record"
              data-cy={`delete-record-${entity.name}`}
              className={cn("size-6 opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100", state === "active" && "opacity-100")}
              onClick={(e) => {
                e.stopPropagation()
                onDelete(ref)
              }}
            >
              <Trash2 className="!size-3.5" />
            </IconButton>
          )}
        </td>
      </tr>
      {problems.map((p) => (
        <tr key={`${p.code}-${p.attributeIds.join()}`}>
          <td colSpan={entity.attributes.length + 1} className="max-w-0 bg-danger-soft px-3 py-1 font-sans text-[13px] text-danger">
            <span className="flex gap-1.5">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span className="whitespace-normal">{p.message}</span>
            </span>
          </td>
        </tr>
      ))}
    </>
  )
}

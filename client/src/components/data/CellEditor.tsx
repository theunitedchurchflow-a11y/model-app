import { useEffect, useRef, useState } from "react"
import { parseCell } from "../../engine/cells"
import { rowLabel, showCell } from "../../engine/linking"
import { entityById } from "../../engine/model"
import type { Attribute, Cell, ProjectDoc } from "../../engine/types"

interface CellEditorProps {
  doc: ProjectDoc
  attribute: Attribute
  value: Cell | undefined
  /** For a foreign key: the table and column it points to. */
  target: { entityId: string; attributeId: string } | null
  onSave: (value: Cell) => void
  onCancel: () => void
}

const CLASS = "h-7 w-full min-w-28 rounded border border-link bg-surface px-1.5 font-mono text-[12.5px] outline-none ring-1 ring-link"
const MISSING = "\u0000missing"

/** Foreign keys are chosen from the rows that exist, plus one choice that does not, to see what goes wrong. */
export function CellEditor({ doc, attribute, value, target, onSave, onCancel }: CellEditorProps) {
  const [text, setText] = useState(value === null || value === undefined ? "" : String(value))
  const done = useRef(false)
  const field = useRef<HTMLInputElement & HTMLSelectElement>(null)
  useEffect(() => field.current?.focus(), [])
  const finish = (act: () => void) => {
    if (done.current) return
    done.current = true
    act()
  }
  const label = `${attribute.name} value`
  const parent = target ? entityById(doc, target.entityId) : undefined

  if (target && parent) {
    const rows = doc.records[parent.id] ?? []
    const known = rows.some((r) => r.values[target.attributeId] === value)
    return (
      <select
        ref={field}
        data-cy="cell-select"
        aria-label={label}
        className={CLASS}
        value={known ? String(value) : value === null || value === undefined ? "" : MISSING}
        onBlur={() => finish(onCancel)}
        onKeyDown={(e) => e.key === "Escape" && finish(onCancel)}
        onChange={(e) =>
          finish(() =>
            onSave(
              e.target.value === MISSING
                ? missingKey(attribute)
                : e.target.value === ""
                  ? null
                  : (rows.find((r) => String(r.values[target.attributeId]) === e.target.value)?.values[target.attributeId] ?? null),
            ),
          )
        }
      >
        <option value="">NULL (no {parent.name})</option>
        {rows.map((r) => (
          <option key={r.id} value={String(r.values[target.attributeId])}>
            {showCell(r.values[target.attributeId])}: {rowLabel(parent, r)}
          </option>
        ))}
        <option value={MISSING}>{showCell(known || value === null || value === undefined ? missingKey(attribute) : value)}: does not exist</option>
      </select>
    )
  }
  const save = () => finish(() => onSave(parseCell(attribute, text)))
  return (
    <input
      ref={field}
      data-cy="cell-input"
      aria-label={label}
      className={CLASS}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === "Enter") save()
        if (e.key === "Escape") finish(onCancel)
      }}
    />
  )
}

/** A value of the right type that no row has. */
export const missingKey = (a: Attribute): Cell =>
  a.type === "uuid" ? "ffffffff-0000-4000-8000-ffffffffffff" : ["int", "bigint", "decimal", "float"].includes(a.type) ? 999 : "missing"

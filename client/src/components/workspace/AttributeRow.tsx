import { ArrowDown, ArrowUp, Ellipsis, KeyRound, Trash2 } from "lucide-react"
import { memo, type ReactNode } from "react"
import { moveAttribute, removeAttribute, updateAttribute } from "../../engine/operations"
import { DATA_TYPES, type Attribute, type DataType } from "../../engine/types"
import { useWorkspace } from "../../stores/workspace.store"
import { cn } from "../../utils/cn"
import { Input, Select } from "../shared/Field"
import { Menu } from "../shared/Menu"
import { Tip } from "../shared/Tip"

interface AttributeRowProps {
  entityId: string
  attribute: Attribute
  /** The model this column points to, when it is a foreign key. */
  pointsTo: string | null
  first: boolean
  last: boolean
  autoFocus: boolean
  canEdit: boolean
  onEnter: () => void
}

export const AttributeRow = memo(function AttributeRow({ entityId, attribute: a, pointsTo, first, last, autoFocus, canEdit, onEnter }: AttributeRowProps) {
  const edit = useWorkspace((s) => s.edit)
  const patch = (change: Partial<Attribute>, key?: string) => edit((d) => updateAttribute(d, entityId, a.id, change), key)
  const lengthOf = (text: string) => {
    const n = Number(text)
    return Number.isInteger(n) && n > 0 && n <= 65_535 ? n : undefined
  }
  return (
    <li className="group rounded-lg border bg-surface p-1.5">
      <div className="flex items-center gap-1.5">
        <Input
          aria-label="Column name"
          title={a.name}
          data-cy="column-name"
          autoFocus={autoFocus}
          value={a.name}
          maxLength={64}
          className="text-ellipsis h-8 min-w-0 flex-1 border-transparent px-2 font-mono text-[13px]"
          onFocus={(e) => autoFocus && e.target.select()}
          onChange={(e) => patch({ name: e.target.value }, `column-name:${a.id}`)}
          onKeyDown={(e) => e.key === "Enter" && onEnter()}
        />
        <Select
          aria-label={`Type of ${a.name}`}
          data-cy="column-type"
          wrapperClassName="w-[104px] shrink-0"
          className="h-8 px-2 font-mono text-[12.5px]"
          value={a.type}
          onChange={(e) => patch({ type: e.target.value as DataType })}
        >
          {DATA_TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
        {canEdit && (
          <Menu
            trigger={
              <button
                type="button"
                aria-label={`More for ${a.name}`}
                data-cy="column-menu"
                className="grid size-7 shrink-0 place-items-center rounded-md text-fg-faint hover:bg-hover hover:text-fg"
              >
                <Ellipsis className="size-4" />
              </button>
            }
            items={[
              { name: "column-up", label: "Move up", icon: <ArrowUp />, disabled: first, onSelect: () => edit((d) => moveAttribute(d, entityId, a.id, -1)) },
              {
                name: "column-down",
                label: "Move down",
                icon: <ArrowDown />,
                disabled: last,
                onSelect: () => edit((d) => moveAttribute(d, entityId, a.id, 1)),
              },
              {
                name: "column-delete",
                label: "Delete column",
                icon: <Trash2 />,
                danger: true,
                separated: true,
                onSelect: () => edit((d) => removeAttribute(d, entityId, a.id)),
              },
            ]}
          />
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1 pl-1">
        <Flag name="key" on={a.isPrimaryKey} tone="key" hint="Primary key: identifies each row" onChange={(on) => patch({ isPrimaryKey: on })}>
          <KeyRound className="size-3" aria-hidden />
          Key
        </Flag>
        <Flag
          name="required"
          on={!a.nullable}
          disabled={a.isPrimaryKey}
          hint={a.isPrimaryKey ? "A primary key is always required" : "Required: every row must have a value"}
          onChange={(on) => patch({ nullable: !on })}
        >
          Required
        </Flag>
        <Flag name="unique" on={a.unique} hint="Unique: no two rows may share a value" onChange={(on) => patch({ unique: on })}>
          Unique
        </Flag>
        {a.type === "string" && (
          <label className="flex items-center gap-1 text-xs text-fg-muted">
            Max
            <input
              data-cy="column-length"
              inputMode="numeric"
              className="h-6 w-12 rounded border bg-surface px-1.5 font-mono text-xs text-fg"
              value={a.length ?? ""}
              placeholder="255"
              onChange={(e) => patch({ length: lengthOf(e.target.value) }, `column-length:${a.id}`)}
            />
          </label>
        )}
        {pointsTo && <span className="ml-auto truncate pr-1 text-xs font-medium text-rel">points to {pointsTo}</span>}
      </div>
    </li>
  )
})

interface FlagProps {
  name: string
  on: boolean
  hint: string
  tone?: "key"
  disabled?: boolean
  onChange: (on: boolean) => void
  children: ReactNode
}

const Flag = ({ name, on, hint, tone, disabled = false, onChange, children }: FlagProps) => (
  <Tip text={hint}>
    <button
      type="button"
      aria-pressed={on}
      aria-disabled={disabled}
      data-cy={`column-${name}`}
      onClick={() => !disabled && onChange(!on)}
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded px-1.5 text-xs font-medium text-fg-faint enabled:hover:bg-hover",
        on && (tone === "key" ? "bg-key-soft text-key hover:bg-key-soft" : "bg-hover text-fg"),
        disabled && "cursor-default opacity-60",
      )}
    >
      {children}
    </button>
  </Tip>
)

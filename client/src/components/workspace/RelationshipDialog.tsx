import { useMemo, useState } from "react"
import { entityById, primaryKey, TYPE_LABEL, TYPE_SHORT } from "../../engine/model"
import { human, pascal, plural, requiredHint } from "../../engine/naming"
import { candidateColumns, connect } from "../../engine/relationshipOps"
import { summarise } from "../../engine/teach/steps"
import type { DeleteRule, ProjectDoc, RelationshipType } from "../../engine/types"
import { useWorkspace } from "../../stores/workspace.store"
import { cn } from "../../utils/cn"
import { Button } from "../shared/Button"
import { Notice } from "../shared/Display"
import { Field, Input, Select, Switch } from "../shared/Field"
import { Modal } from "../shared/Modal"
import { DeleteRulePicker } from "./DeleteRulePicker"

export interface RelationshipDraft {
  fromId: string | null
  toId: string | null
  type?: RelationshipType
  /** An existing column chosen by dragging from it. */
  fk?: string
}

const TYPES: RelationshipType[] = ["one-to-many", "many-to-one", "one-to-one", "many-to-many"]
const NEW = ""

function sentence(type: RelationshipType, a: string, b: string): string {
  const [x, y] = [human(a), human(b)]
  if (type === "one-to-many") return `One ${x} has many ${plural(y)}`
  if (type === "many-to-one") return `Many ${plural(x)} belong to one ${y}`
  if (type === "one-to-one") return `One ${x} has one ${y}`
  return `Many ${plural(x)} have many ${plural(y)}`
}

export function RelationshipDialog({ draft, onClose }: { draft: RelationshipDraft | null; onClose: () => void }) {
  return (
    <Modal
      open={draft !== null}
      onClose={onClose}
      size="md"
      title="Connect two models"
      description="Choose the sentence that is true. The foreign key follows from it."
    >
      {draft && <RelationshipForm draft={draft} onClose={onClose} />}
    </Modal>
  )
}

function RelationshipForm({ draft, onClose }: { draft: RelationshipDraft; onClose: () => void }) {
  const { doc, edit, select } = useWorkspace()
  const [fromId, setFromId] = useState(draft.fromId ?? doc.entities[0]?.id ?? "")
  const [toId, setToId] = useState(draft.toId ?? doc.entities.find((e) => e.id !== fromId)?.id ?? fromId)
  const [type, setType] = useState<RelationshipType>(draft.type ?? "one-to-many")
  const [required, setRequired] = useState(fromId !== toId)
  const [onDelete, setOnDelete] = useState<DeleteRule>("restrict")
  const [fk, setFk] = useState(draft.fk ?? NEW)
  const [role, setRole] = useState("")

  const [from, to] = [entityById(doc, fromId), entityById(doc, toId)]
  const [parent, child] = type === "many-to-one" ? [to, from] : [from, to]
  const single = parent ? primaryKey(parent).length <= 1 : true
  const candidates = parent && child && single && primaryKey(parent).length === 1 ? candidateColumns(parent, child).filter((a) => !a.isPrimaryKey) : []
  const chosen = candidates.find((a) => a.id === fk)
  const self = fromId === toId
  const many = type === "many-to-many"
  const rule = required && onDelete === "set-null" ? "restrict" : onDelete

  const build = (d: ProjectDoc) => {
    const key = parent ? primaryKey(parent)[0] : undefined
    return connect(d, {
      fromId,
      toId,
      type,
      required,
      onDelete: rule,
      ...(chosen && key ? { columns: [{ fk: chosen.id, pk: key.id }] } : {}),
      ...(role.trim() && !chosen ? { role: pascal(role) } : {}),
    })
  }
  const preview = useMemo(() => {
    if (!from || !to) return null
    const result = build(doc)
    const before = new Set(doc.entities.map((e) => e.id))
    const column = child && entityById(result.doc, child.id)?.attributes.find((a) => !child.attributes.some((b) => b.id === a.id))
    return { summary: summarise(result.doc, result.relationshipId), column: column?.name, junction: result.doc.entities.find((e) => !before.has(e.id))?.name }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `build` only combines the values listed
  }, [doc, fromId, toId, type, required, rule, fk, role])

  const save = () => {
    const result = build(doc)
    edit(() => result.doc)
    select({ kind: "relationship", id: result.relationshipId })
    onClose()
  }
  if (!from || !to || !parent || !child) return null
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <Field label="From">
          {(p) => (
            <Select
              {...p}
              data-cy="connect-from"
              value={fromId}
              onChange={(e) => {
                setFromId(e.target.value)
                setFk(NEW)
                setRequired(e.target.value !== toId)
              }}
            >
              {doc.entities.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="To">
          {(p) => (
            <Select
              {...p}
              data-cy="connect-to"
              value={toId}
              onChange={(e) => {
                setToId(e.target.value)
                setFk(NEW)
                // The first row of a self-referencing table has nothing to point to yet.
                setRequired(e.target.value !== fromId)
              }}
            >
              {doc.entities.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.id === fromId ? `${e.name} (itself)` : e.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Which is true?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TYPES.map((t) => (
            <label
              key={t}
              className={cn(
                "cursor-pointer rounded-lg border px-3 py-2.5 hover:border-line-strong has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-link",
                t === type && "border-rel-line bg-rel-soft hover:border-rel-line",
              )}
            >
              <input
                type="radio"
                name="type"
                value={t}
                checked={t === type}
                data-cy={`type-${t}`}
                className="sr-only"
                onChange={() => {
                  setType(t)
                  setFk(NEW)
                }}
              />
              <span className="block font-medium">{sentence(t, from.name, to.name)}</span>
              <span className="text-[13px] text-fg-muted">
                {TYPE_LABEL[t]} <span className="font-mono">({TYPE_SHORT[t]})</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {!many && (
        <>
          <Switch
            label="Required"
            data-cy="connect-required"
            hint={requiredHint(parent.name, child.name, required)}
            checked={required}
            onChange={setRequired}
          />
          <DeleteRulePicker parent={parent.name} child={child.name} value={rule} required={required} onChange={setOnDelete} />
          <div className="grid gap-3 sm:grid-cols-2">
            {candidates.length > 0 && (
              <Field label={`Foreign key in ${child.name}`}>
                {(p) => (
                  <Select {...p} data-cy="connect-fk" value={fk} onChange={(e) => setFk(e.target.value)}>
                    <option value={NEW}>Create a new column</option>
                    {candidates.map((a) => (
                      <option key={a.id} value={a.id}>
                        Use {a.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
            {!chosen && (
              <Field
                label="Role (optional)"
                hint={self ? "Such as Manager or Parent. It names the new column." : "Only when the name alone is unclear, such as Author."}
              >
                {(p) => (
                  <Input
                    {...p}
                    data-cy="connect-role"
                    value={role}
                    maxLength={40}
                    placeholder={self ? "Manager" : parent.name}
                    onChange={(e) => setRole(e.target.value)}
                  />
                )}
              </Field>
            )}
          </div>
        </>
      )}
      <div className="sticky -bottom-5 -mx-5 -mb-5 space-y-3 border-t bg-surface px-5 py-3">
        {preview && (
          <Notice tone="rel">
            <p className="font-medium">{preview.summary}</p>
            <p className="mt-0.5 text-fg-muted">
              {many ? (
                <>
                  Creates the junction table <b className="font-mono text-fg">{preview.junction}</b>, with a foreign key to each side.
                </>
              ) : preview.column ? (
                <>
                  Adds{" "}
                  <b className="font-mono text-fg">
                    {child.name}.{preview.column}
                  </b>{" "}
                  as the foreign key.
                </>
              ) : (
                <>
                  Uses{" "}
                  <b className="font-mono text-fg">
                    {child.name}.{chosen?.name}
                  </b>{" "}
                  as the foreign key.
                </>
              )}
            </p>
          </Notice>
        )}
        <div className="flex justify-end gap-2">
          <Button data-cy="connect-cancel" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" data-cy="connect-save" onClick={save}>
            Connect
          </Button>
        </div>
      </div>
    </div>
  )
}

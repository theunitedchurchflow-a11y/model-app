import { requiredHint } from "../../engine/naming"
import { ArrowLeftRight, Trash2 } from "lucide-react"
import { useState } from "react"
import { entityById, isManyToMany, isRequired, primaryKey, relationshipType, resolveColumns, TYPE_LABEL } from "../../engine/model"
import { candidateColumns, changeType, connectManyToMany, disconnect, patchRelationship, setRequired, swapManyToMany } from "../../engine/relationshipOps"
import type { ForeignKeyRelationship, ManyToManyRelationship, Relationship, RelationshipType } from "../../engine/types"
import type { Issue } from "../../engine/validate"
import { useCanEdit, useWorkspace } from "../../stores/workspace.store"
import { Button } from "../shared/Button"
import { Notice } from "../shared/Display"
import { Editable, Select, Switch } from "../shared/Field"
import { Modal } from "../shared/Modal"
import { DeleteRulePicker } from "./DeleteRulePicker"
import { IssueCard } from "./IssueCard"
import { RelationshipRow } from "./RelationshipRow"

export function RelationshipDetails({ relationship: r, issues }: { relationship: Relationship; issues: Issue[] }) {
  const canEdit = useCanEdit()
  const [removing, setRemoving] = useState(false)
  const mine = issues.filter((i) => i.relationshipId === r.id && i.severity !== "info")
  return (
    <div className="scroll-slim min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
      {isManyToMany(r) ? (
        <ManyDetails r={r} canEdit={canEdit} />
      ) : (
        <Editable on={canEdit} className="space-y-5">
          <LinkDetails r={r} />
        </Editable>
      )}
      {mine.map((i) => (
        <IssueCard key={i.id} issue={i} />
      ))}
      {canEdit && (
        <div className="border-t pt-4">
          <Button
            size="sm"
            variant="ghost"
            className="text-danger hover:text-danger"
            data-cy="relationship-delete"
            icon={<Trash2 className="size-4" />}
            onClick={() => setRemoving(true)}
          >
            Remove relationship
          </Button>
        </div>
      )}
      <RemoveDialog relationship={r} open={removing} onClose={() => setRemoving(false)} />
    </div>
  )
}

function LinkDetails({ r }: { r: ForeignKeyRelationship }) {
  const { doc, edit } = useWorkspace()
  const parent = entityById(doc, r.principalId)
  const child = entityById(doc, r.dependentId)
  if (!parent || !child) return null
  const required = isRequired(doc, r)
  const locked = resolveColumns(doc, r)?.pairs.some((p) => p.fk.isPrimaryKey) ?? false
  const keys = primaryKey(parent)
  const candidates = candidateColumns(parent, child)
  const setColumn = (index: number, fk: string) => {
    const columns = r.columns.length > 0 ? r.columns.map((c, i) => (i === index ? { ...c, fk } : c)) : [{ fk, pk: keys[0]?.id ?? "" }]
    edit((d) => patchRelationship(d, r.id, { columns }))
  }
  const pairs = r.columns.length > 0 ? r.columns : [{ fk: "", pk: keys[0]?.id ?? "" }]
  return (
    <>
      <label className="block space-y-1.5">
        <span className="block text-[13px] font-medium">Type</span>
        <Select data-cy="relationship-type" value={relationshipType(r)} onChange={(e) => edit((d) => changeType(d, r.id, e.target.value as RelationshipType))}>
          {(["one-to-one", "one-to-many", "many-to-one"] as const).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
              {t === "many-to-one" ? `, read from ${child.name}` : t === "one-to-many" ? `, read from ${parent.name}` : ""}
            </option>
          ))}
        </Select>
      </label>
      <div>
        <p className="mb-1.5 text-[13px] font-medium">Foreign key</p>
        <div className="space-y-2">
          {pairs.map((c, i) => {
            const known = child.attributes.some((a) => a.id === c.fk)
            const options = child.attributes.filter((a) => a.id === c.fk || candidates.includes(a))
            return (
              <div key={`${c.fk}${i}`} className="flex flex-wrap items-center gap-2 font-mono text-[13px]">
                <span className="text-fg-muted">{child.name}.</span>
                <Select
                  aria-label="Foreign key column"
                  data-cy="relationship-fk"
                  wrapperClassName="-ml-1.5 min-w-32 flex-1"
                  className="h-8 font-mono text-[13px]"
                  value={known ? c.fk : ""}
                  onChange={(e) => setColumn(i, e.target.value)}
                >
                  {!known && <option value="">choose a column</option>}
                  {options.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
                <span className="w-full text-fg-muted">
                  points to{" "}
                  <span className="text-key">
                    {parent.name}.{parent.attributes.find((a) => a.id === c.pk)?.name ?? "missing column"}
                  </span>
                </span>
              </div>
            )
          })}
        </div>
      </div>
      <Switch
        label="Required"
        data-cy="relationship-required"
        hint={locked ? "The foreign key is part of a primary key, so it can never be empty." : requiredHint(parent.name, child.name, required)}
        checked={required}
        disabled={locked}
        onChange={(on) => edit((d) => setRequired(d, r.id, on))}
      />
      <DeleteRulePicker
        parent={parent.name}
        child={child.name}
        value={r.onDelete}
        required={required}
        onChange={(onDelete) => edit((d) => patchRelationship(d, r.id, { onDelete }))}
      />
    </>
  )
}

function ManyDetails({ r, canEdit }: { r: ManyToManyRelationship; canEdit: boolean }) {
  const { doc, edit, select } = useWorkspace()
  const junction = entityById(doc, r.junctionId)
  const halves = doc.relationships.filter((x) => x.id === r.leftRelId || x.id === r.rightRelId)
  if (!junction)
    return (
      <Notice tone="warn">
        <b className="font-semibold">This link has nowhere to be stored.</b>
        <p className="mt-1">A many-to-many needs a junction table with a foreign key to each side.</p>
        {canEdit && (
          <Button size="sm" className="mt-2.5" data-cy="add-junction" onClick={() => edit((d) => connectManyToMany(d, r.leftId, r.rightId, r.id).doc)}>
            Add a junction table
          </Button>
        )}
      </Notice>
    )
  return (
    <>
      <p>
        Stored in the junction table{" "}
        <button
          type="button"
          data-cy="open-junction"
          className="font-semibold text-link hover:underline"
          onClick={() => select({ kind: "entity", id: junction.id })}
        >
          {junction.name}
        </button>
        .{canEdit && " Add columns there for facts about the link itself."}
      </p>
      <div>
        <p className="mb-1 text-[13px] font-medium">Made of two real relationships</p>
        <div className="-mx-2">
          {halves.map((h) => (
            <RelationshipRow key={h.id} doc={doc} relationship={h} onSelect={(id) => select({ kind: "relationship", id })} />
          ))}
        </div>
      </div>
      {canEdit && (
        <Button size="sm" data-cy="relationship-swap" icon={<ArrowLeftRight className="size-4" />} onClick={() => edit((d) => swapManyToMany(d, r.id))}>
          Read it from the other side
        </Button>
      )}
    </>
  )
}

function RemoveDialog({ relationship: r, open, onClose }: { relationship: Relationship; open: boolean; onClose: () => void }) {
  const { edit } = useWorkspace()
  const [withColumns, setWithColumns] = useState(true)
  const many = isManyToMany(r)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Remove this relationship?"
      description={
        many ? "The junction table and its two relationships stay. Only the many-to-many summary is removed." : "Both models stay. You can undo this."
      }
      footer={
        <>
          <Button data-cy="remove-cancel" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            data-cy="remove-confirm"
            onClick={() => {
              onClose()
              edit((d) => disconnect(d, r.id, withColumns && !many))
            }}
          >
            Remove
          </Button>
        </>
      }
    >
      {!many && (
        <Switch
          label="Delete the foreign key column too"
          hint="It stays if another relationship uses it or it is a primary key."
          checked={withColumns}
          onChange={setWithColumns}
          data-cy="remove-columns"
        />
      )}
    </Modal>
  )
}

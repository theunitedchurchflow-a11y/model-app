import { Copy, Database, Plus, Trash2 } from "lucide-react"
import { useMemo, useState } from "react"
import { entityById, foreignKeysOf, isForeignKey } from "../../engine/model"
import { addAttribute, column, duplicateEntity, freeName, removeEntity, updateEntity } from "../../engine/operations"
import { inStyle, styleOf } from "../../engine/naming"
import type { Entity } from "../../engine/types"
import { issuesFor, type Issue } from "../../engine/validate"
import { useWorkspace } from "../../stores/workspace.store"
import { Button } from "../shared/Button"
import { Field, Input, Textarea } from "../shared/Field"
import { ConfirmDialog } from "../shared/Modal"
import { AttributeRow } from "./AttributeRow"
import { IssueCard } from "./IssueCard"
import { RelationshipRow } from "./RelationshipRow"

export function EntityInspector({ entity, issues }: { entity: Entity; issues: Issue[] }) {
  const { doc, projectId, edit, select, setView } = useWorkspace()
  const [added, setAdded] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const pointsTo = useMemo(
    () => new Map(foreignKeysOf(doc, entity.id).flatMap((r) => r.columns.map((c) => [c.fk, entityById(doc, r.principalId)?.name ?? null]))),
    [doc, entity.id],
  )
  const related = doc.relationships.filter((r) =>
    isForeignKey(r)
      ? r.principalId === entity.id || r.dependentId === entity.id
      : r.leftId === entity.id || r.rightId === entity.id || r.junctionId === entity.id,
  )
  const mine = issuesFor(issues, entity.id).filter((i) => i.severity !== "info")

  const addColumn = () => {
    const name = freeName(
      entity.attributes.map((a) => a.name),
      inStyle("NewColumn", styleOf(entity)),
    )
    const next = column(name, "string", { nullable: true })
    setAdded(next.id)
    edit((d) => addAttribute(d, entity.id, next))
  }
  const duplicate = () => {
    const copy = duplicateEntity(doc, entity.id)
    if (!copy) return
    edit(() => copy.doc)
    select({ kind: "entity", id: copy.id })
  }
  return (
    <div className="scroll-slim min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
      <Field label="Name">
        {(p) => (
          <Input
            {...p}
            data-cy="entity-name"
            className="font-medium"
            value={entity.name}
            maxLength={64}
            onChange={(e) => edit((d) => updateEntity(d, entity.id, (x) => ({ ...x, name: e.target.value })), `entity-name:${entity.id}`)}
          />
        )}
      </Field>

      <section>
        <h3 className="mb-2 text-[13px] font-semibold">Columns</h3>
        <ul className="space-y-1.5">
          {entity.attributes.map((a, i) => (
            <AttributeRow
              key={a.id}
              entityId={entity.id}
              attribute={a}
              pointsTo={pointsTo.get(a.id) ?? null}
              first={i === 0}
              last={i === entity.attributes.length - 1}
              autoFocus={a.id === added}
              onEnter={addColumn}
            />
          ))}
        </ul>
        <Button size="sm" className="mt-2 w-full" data-cy="add-column" icon={<Plus className="size-4" />} onClick={addColumn}>
          Add column
        </Button>
      </section>

      {related.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-[13px] font-semibold">Relationships</h3>
          <div className="-mx-2">
            {related.map((r) => (
              <RelationshipRow key={r.id} doc={doc} relationship={r} onSelect={(id) => select({ kind: "relationship", id })} />
            ))}
          </div>
        </section>
      )}

      {mine.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[13px] font-semibold">Issues</h3>
          {mine.map((i) => (
            <IssueCard key={i.id} issue={i} />
          ))}
        </section>
      )}

      <Field label="Notes">
        {(p) => (
          <Textarea
            {...p}
            data-cy="entity-notes"
            placeholder={`What does one ${entity.name || "row"} stand for?`}
            value={entity.description ?? ""}
            maxLength={500}
            onChange={(e) => edit((d) => updateEntity(d, entity.id, (x) => ({ ...x, description: e.target.value })), `entity-notes:${entity.id}`)}
          />
        )}
      </Field>

      <div className="flex flex-wrap gap-2 border-t pt-4">
        {projectId && (
          <Button size="sm" data-cy="entity-data" icon={<Database className="size-4" />} onClick={() => setView("data")}>
            See its data
          </Button>
        )}
        <Button size="sm" data-cy="entity-duplicate" icon={<Copy className="size-4" />} onClick={duplicate}>
          Duplicate
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-danger hover:text-danger"
          data-cy="entity-delete"
          icon={<Trash2 className="size-4" />}
          onClick={() => setRemoving(true)}
        >
          Delete
        </Button>
      </div>
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false)
          edit((d) => removeEntity(d, entity.id))
        }}
        title={`Delete ${entity.name}?`}
        description={
          related.length > 0
            ? `Its ${related.length} ${related.length === 1 ? "relationship goes" : "relationships go"} with it. Foreign key columns in other models stay. You can undo this.`
            : "You can undo this."
        }
        confirmLabel="Delete model"
        danger
      />
    </div>
  )
}

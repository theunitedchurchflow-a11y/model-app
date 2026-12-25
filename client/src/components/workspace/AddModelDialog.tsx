import { addEntity, freeName, newEntity } from "../../engine/operations"
import { useWorkspace } from "../../stores/workspace.store"
import { PromptDialog } from "../shared/Modal"

export function AddModelDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { doc, edit, select } = useWorkspace()
  const add = (name: string) => {
    const entity = newEntity(
      freeName(
        doc.entities.map((e) => e.name),
        name,
      ),
    )
    edit((d) => addEntity(d, entity))
    select({ kind: "entity", id: entity.id })
    onClose()
  }
  return (
    <PromptDialog
      open={open}
      onClose={onClose}
      onSubmit={add}
      title="Add a model"
      label="Name"
      hint="One thing, in the singular: Employee, not Employees. It starts with an Id column."
      submitLabel="Add model"
      maxLength={64}
    />
  )
}

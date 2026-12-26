import { entityById, relationshipById } from "../../engine/model"
import type { Issue } from "../../engine/validate"
import { useWorkspace } from "../../stores/workspace.store"
import { EntityInspector } from "./EntityInspector"
import { ProjectOverview } from "./ProjectOverview"
import { RelationshipInspector } from "./RelationshipInspector"

export function RightPanel({ issues, onPaste }: { issues: Issue[]; onPaste: () => void }) {
  const doc = useWorkspace((s) => s.doc)
  const selection = useWorkspace((s) => s.selection)
  const entity = selection?.kind === "entity" ? entityById(doc, selection.id) : undefined
  const relationship = selection?.kind === "relationship" ? relationshipById(doc, selection.id) : undefined
  if (entity) return <EntityInspector key={entity.id} entity={entity} issues={issues} onPaste={onPaste} />
  if (relationship) return <RelationshipInspector relationship={relationship} issues={issues} />
  return <ProjectOverview issues={issues} />
}

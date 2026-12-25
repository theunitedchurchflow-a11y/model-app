import { ReactFlowProvider } from "@xyflow/react"
import { Boxes, FileUp, Plus } from "lucide-react"
import { useCallback } from "react"
import { attributeById, entityById } from "../../engine/model"
import type { ProjectDoc } from "../../engine/types"
import type { Issue } from "../../engine/validate"
import { useWorkspace } from "../../stores/workspace.store"
import { CanvasToolbar } from "../canvas/CanvasToolbar"
import { ErCanvas, type DrawnConnection } from "../canvas/ErCanvas"
import { autoLayout } from "../canvas/layout"
import { Button } from "../shared/Button"
import { EmptyState } from "../shared/States"
import type { RelationshipDraft } from "./RelationshipDialog"

interface DiagramViewProps {
  issues: Issue[]
  onConnect: (draft: RelationshipDraft) => void
  /** Offered when the diagram is empty. */
  onAddModel?: () => void
  onImport?: () => void
  embedded?: boolean
}

/** Works out the likely intention behind a drawn line. The dialog then asks before anything is created. */
function draftFrom(doc: ProjectDoc, c: DrawnConnection): RelationshipDraft {
  const column = (entityId: string, id: string | null) => (id ? attributeById(entityById(doc, entityId), id) : undefined)
  const [from, to] = [column(c.fromId, c.fromColumn), column(c.toId, c.toColumn)]
  // From an ordinary column onto a key: that column is the foreign key.
  if (from && !from.isPrimaryKey && to?.isPrimaryKey) return { fromId: c.fromId, toId: c.toId, type: "many-to-one", fk: from.id }
  if (from?.isPrimaryKey && to && !to.isPrimaryKey) return { fromId: c.fromId, toId: c.toId, type: "one-to-many", fk: to.id }
  return { fromId: c.fromId, toId: c.toId }
}

export function DiagramView({ issues, onConnect, onAddModel, onImport, embedded = false }: DiagramViewProps) {
  const { doc, projectId, selection, select, edit } = useWorkspace()
  const allCollapsed = doc.entities.length > 0 && doc.collapsed.length === doc.entities.length
  const move = useCallback((positions: ProjectDoc["positions"]) => edit((d) => ({ ...d, positions: { ...d.positions, ...positions } })), [edit])
  const toggle = useCallback(
    (id: string) => edit((d) => ({ ...d, collapsed: d.collapsed.includes(id) ? d.collapsed.filter((c) => c !== id) : [...d.collapsed, id] })),
    [edit],
  )
  const connect = useCallback((c: DrawnConnection) => onConnect(draftFrom(useWorkspace.getState().doc, c)), [onConnect])

  if (doc.entities.length === 0)
    return (
      <EmptyState
        className="h-full justify-center"
        icon={<Boxes />}
        title="Start with one model"
        action={
          <>
            <Button variant="primary" data-cy="empty-add-model" icon={<Plus className="size-4" />} onClick={onAddModel}>
              Add a model
            </Button>
            <Button data-cy="empty-import" icon={<FileUp className="size-4" />} onClick={onImport}>
              Import code
            </Button>
          </>
        }
      >
        A model describes one kind of thing, such as Department. Add a second one, Employee, and connect them.
      </EmptyState>
    )
  return (
    <ReactFlowProvider key={projectId}>
      <ErCanvas
        doc={doc}
        issues={issues}
        selection={selection}
        onSelect={select}
        onMove={move}
        onConnect={connect}
        onToggle={toggle}
        minimap={doc.entities.length > 10}
        embedded={embedded}
      >
        <CanvasToolbar
          onArrange={() => edit((d) => ({ ...d, positions: autoLayout(d) }))}
          onToggleAll={() => edit((d) => ({ ...d, collapsed: allCollapsed ? [] : d.entities.map((e) => e.id) }))}
          allCollapsed={allCollapsed}
        />
      </ErCanvas>
    </ReactFlowProvider>
  )
}

import { ReactFlowProvider } from "@xyflow/react"
import { Boxes, FileUp, Plus } from "lucide-react"
import { useCallback, useMemo, useState } from "react"
import { attributeById, entityById, relationshipById, titleOf } from "../../engine/model"
import type { ProjectDoc } from "../../engine/types"
import type { Issue } from "../../engine/validate"
import { useCanEdit, useWorkspace } from "../../stores/workspace.store"
import { CanvasToolbar } from "../canvas/CanvasToolbar"
import { ErCanvas, type DrawnConnection } from "../canvas/ErCanvas"
import { autoLayout, needsArranging } from "../canvas/layout"
import { neighbourhood, partOf } from "../canvas/scope"
import { ScopeBar } from "../canvas/ScopeBar"
import { Button } from "../shared/Button"
import { EmptyState } from "../shared/States"
import type { RelationshipDraft } from "./RelationshipDialog"

/** With fewer models than this, the whole diagram is easy to look at. */
const SCOPE_FROM = 10

interface DiagramViewProps {
  issues: Issue[]
  onConnect: (draft: RelationshipDraft) => void
  /** Offered when the diagram is empty. */
  onAddModel?: () => void
  onImport?: () => void
  embedded?: boolean
  /** Models to pick out from the rest. */
  found?: ReadonlySet<string> | null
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

export function DiagramView({ issues, onConnect, onAddModel, onImport, embedded = false, found = null }: DiagramViewProps) {
  const { doc, projectId, selection, select, edit } = useWorkspace()
  const canEdit = useCanEdit()
  const allCollapsed = doc.entities.length > 0 && doc.collapsed.length === doc.entities.length
  const move = useCallback((positions: ProjectDoc["positions"]) => edit((d) => ({ ...d, positions: { ...d.positions, ...positions } })), [edit])
  const toggle = useCallback(
    (id: string) => edit((d) => ({ ...d, collapsed: d.collapsed.includes(id) ? d.collapsed.filter((c) => c !== id) : [...d.collapsed, id] })),
    [edit],
  )
  const connect = useCallback((c: DrawnConnection) => onConnect(draftFrom(useWorkspace.getState().doc, c)), [onConnect])
  const [folder, setFolder] = useState("")
  const [onlyConnected, setOnlyConnected] = useState(false)
  // Each arrangement is a new view, which starts by showing all of it.
  const [arranged, setArranged] = useState(0)

  const scoped = !embedded && doc.entities.length >= SCOPE_FROM
  const folders = useMemo(
    () => [...new Set(Object.values(doc.folders ?? {}))].filter((f) => doc.entities.some((e) => doc.folders?.[e.id] === f)).sort((a, b) => a.localeCompare(b)),
    [doc],
  )
  const isMessy = useMemo(() => scoped && needsArranging(doc), [scoped, doc])
  const connected = scoped && onlyConnected && selection !== null
  // A search looks through all folders.
  const inFolder = scoped && !connected && !found && folders.includes(folder)
  const part = useMemo(() => {
    if (connected) return partOf(doc, neighbourhood(doc, selection))
    return inFolder ? partOf(doc, new Set(doc.entities.filter((e) => doc.folders?.[e.id] === folder).map((e) => e.id))) : null
  }, [doc, connected, inFolder, folder, selection])
  const chosen = selection?.kind === "entity" ? entityById(doc, selection.id)?.name : undefined
  const link = selection?.kind === "relationship" ? relationshipById(doc, selection.id) : undefined
  const arrange = () => edit((d) => ({ ...d, positions: autoLayout(d) }))
  // In the small view, a click beside the cards would otherwise bring back everything.
  const choose = useCallback((next: Parameters<typeof select>[0]) => (next || !connected ? select(next) : undefined), [connected, select])

  if (doc.entities.length === 0)
    return (
      <EmptyState
        className="h-full justify-center"
        icon={<Boxes />}
        title={canEdit ? "Start with one model" : "Nothing here yet"}
        action={
          canEdit && (
            <>
              <Button variant="primary" data-cy="empty-add-model" icon={<Plus className="size-4" />} onClick={onAddModel}>
                Add a model
              </Button>
              <Button data-cy="empty-import" icon={<FileUp className="size-4" />} onClick={onImport}>
                Import code
              </Button>
            </>
          )
        }
      >
        {canEdit
          ? "A model describes one kind of thing, such as Department. Add a second one, Employee, and connect them."
          : "This project has no models. They appear here as soon as someone adds them."}
      </EmptyState>
    )
  return (
    <div className="relative h-full">
      {scoped && (
        <ScopeBar
          folders={folders}
          folder={inFolder ? folder : ""}
          onFolder={(f) => {
            setFolder(f)
            setOnlyConnected(false)
            useWorkspace.getState().setSearch("")
          }}
          connected={connected}
          onConnected={setOnlyConnected}
          chosen={chosen ?? (link ? titleOf(doc, link) : null)}
          onArrange={
            canEdit && isMessy
              ? () => {
                  arrange()
                  setArranged(arranged + 1)
                }
              : undefined
          }
        />
      )}
      <ReactFlowProvider key={`${projectId}/${arranged}/${connected ? selection.id : inFolder ? folder : ""}`}>
        <ErCanvas
          doc={part ?? doc}
          issues={issues}
          selection={selection}
          onSelect={choose}
          {...(part || !canEdit ? {} : { onMove: move })}
          {...(canEdit ? { onConnect: connect, onToggle: toggle } : {})}
          minimap={(part ?? doc).entities.length > 10}
          embedded={embedded}
          found={part ? null : found}
        >
          <CanvasToolbar
            {...(part || !canEdit ? {} : { onArrange: arrange })}
            {...(canEdit ? { onToggleAll: () => edit((d) => ({ ...d, collapsed: allCollapsed ? [] : d.entities.map((e) => e.id) })) } : {})}
            allCollapsed={allCollapsed}
          />
        </ErCanvas>
      </ReactFlowProvider>
    </div>
  )
}

import "@xyflow/react/dist/style.css"
import { applyNodeChanges, Background, BackgroundVariant, ConnectionMode, MiniMap, ReactFlow, type Connection, type NodeChange } from "@xyflow/react"
import { useCallback, useMemo, useState, type ReactNode } from "react"
import { physicalIds } from "../../engine/linking"
import type { ProjectDoc } from "../../engine/types"
import type { Issue } from "../../engine/validate"
import { useTheme } from "../../contexts/ThemeContext"
import { edgeSpecs, type EdgeSpec } from "./edgeShape"
import { FIT, linkedColumns, nodeShape } from "./geometry"
import { FolderFrames } from "./FolderFrames"
import { KeepInView } from "./KeepInView"
import { ModelNode, type ModelFlowNode } from "./ModelNode"
import { RelationshipEdge, type RelationshipFlowEdge } from "./RelationshipEdge"

const nodeTypes = { model: ModelNode }
const edgeTypes = { relationship: RelationshipEdge }

export interface CanvasSelection {
  kind: "entity" | "relationship"
  id: string
}

/** What was dragged onto what. Column ids are set when a specific column was used. */
export interface DrawnConnection {
  fromId: string
  toId: string
  fromColumn: string | null
  toColumn: string | null
}

interface ErCanvasProps {
  doc: ProjectDoc
  selection: CanvasSelection | null
  onSelect: (selection: CanvasSelection | null) => void
  onMove?: (positions: ProjectDoc["positions"]) => void
  onConnect?: (connection: DrawnConnection) => void
  onToggle?: (entityId: string) => void
  issues?: Issue[]
  minimap?: boolean
  /** Inside a page that scrolls: the wheel scrolls the page and does not zoom. */
  embedded?: boolean
  /** Models that were searched for. The others step back, and the view moves to these. */
  found?: ReadonlySet<string> | null
  children?: ReactNode
}

const columnOf = (handle: string | null) => (handle && handle !== "top" && !handle.startsWith("head") ? handle.replace(/:(left|right)$/, "") : null)

/** What lights up for a selection: the tables, columns and lines that take part in it. */
function focusFor(doc: ProjectDoc, specs: EdgeSpec[], selection: CanvasSelection | null) {
  if (!selection) return null
  const ids =
    selection.kind === "relationship"
      ? new Set([selection.id, ...physicalIds(doc, selection.id)])
      : new Set(specs.filter((s) => s.principalId === selection.id || s.dependentId === selection.id).map((s) => s.id))
  const active = specs.filter((s) => ids.has(s.id))
  if (active.length === 0) return null // nothing is linked to it, so there is nothing to stand out from
  const entities = new Set(active.flatMap((s) => [s.principalId, s.dependentId]))
  if (selection.kind === "entity") entities.add(selection.id)
  const columns = new Set(active.flatMap((s) => (s.relationship.kind === "many-to-many" ? [] : s.relationship.columns.flatMap((c) => [c.fk, c.pk]))))
  return { ids, entities, columns }
}

export function ErCanvas({
  doc,
  selection,
  onSelect,
  onMove,
  onConnect,
  onToggle,
  issues,
  minimap = false,
  embedded = false,
  found = null,
  children,
}: ErCanvasProps) {
  const { theme } = useTheme()
  const specs = useMemo(() => edgeSpecs(doc), [doc])
  const focus = useMemo(() => focusFor(doc, specs, selection), [doc, specs, selection])
  const selectRelationship = useCallback((id: string) => onSelect({ kind: "relationship", id }), [onSelect])

  const wanted = useMemo((): ModelFlowNode[] => {
    const linked = linkedColumns(doc)
    const severity = new Map<string, "error" | "warning">()
    for (const issue of issues ?? [])
      if (issue.severity !== "info") for (const id of issue.entityIds) if (severity.get(id) !== "error") severity.set(id, issue.severity)
    return doc.entities.map((entity) => ({
      id: entity.id,
      type: "model",
      position: doc.positions[entity.id] ?? { x: 0, y: 0 },
      selected: selection?.kind === "entity" && selection.id === entity.id,
      ariaLabel: `${entity.name}, ${entity.attributes.length} columns`,
      data: {
        shape: nodeShape(doc, entity, linked),
        dimmed: focus ? !focus.entities.has(entity.id) : Boolean(found?.size) && !found!.has(entity.id),
        highlighted: focus?.entities.has(entity.id) && selection?.kind === "relationship" ? focus.columns : null,
        problem: severity.get(entity.id) ?? null,
        connectable: Boolean(onConnect),
        onToggle: onToggle ?? null,
      },
    }))
  }, [doc, focus, found, selection, issues, onConnect, onToggle])

  // React Flow moves cards many times a second while dragging. The project hears about it once, at the end.
  const [nodes, setNodes] = useState(wanted)
  const [shown, setShown] = useState(wanted)
  if (shown !== wanted) {
    setShown(wanted)
    setNodes((now) => wanted.map((w) => ({ ...now.find((n) => n.id === w.id), ...w })))
  }

  const edges = useMemo(
    (): RelationshipFlowEdge[] =>
      specs.map((spec) => ({
        id: spec.id,
        type: "relationship",
        source: spec.principalId,
        target: spec.dependentId,
        sourceHandle: spec.logical ? "top" : `${spec.pkId ?? "head"}:${spec.pkSide}`,
        targetHandle: spec.logical ? "top" : `${spec.fkId ?? "head"}:${spec.fkSide}`,
        focusable: false,
        data: {
          spec,
          active: focus?.ids.has(spec.id) ?? false,
          dimmed: focus ? !focus.ids.has(spec.id) : Boolean(found?.size) && !found!.has(spec.principalId) && !found!.has(spec.dependentId),
          onSelect: selectRelationship,
        },
      })),
    [specs, focus, found, selectRelationship],
  )

  const change = useCallback(
    (changes: NodeChange<ModelFlowNode>[]) =>
      setNodes((n) =>
        applyNodeChanges(
          changes.filter((c) => c.type !== "remove" && c.type !== "select"),
          n,
        ),
      ),
    [],
  )
  const connect = (c: Connection) => onConnect?.({ fromId: c.source, toId: c.target, fromColumn: columnOf(c.sourceHandle), toColumn: columnOf(c.targetHandle) })

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      colorMode={theme}
      connectionMode={ConnectionMode.Loose}
      connectionRadius={36}
      onNodesChange={change}
      onNodeClick={(_, node) => onSelect({ kind: "entity", id: node.id })}
      onEdgeClick={(_, edge) => onSelect({ kind: "relationship", id: edge.id })}
      onPaneClick={() => onSelect(null)}
      onNodeDragStop={(_, _node, moved) => onMove?.(Object.fromEntries(moved.map((n) => [n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) }])))}
      onConnect={connect}
      nodesDraggable={Boolean(onMove)}
      nodesConnectable={Boolean(onConnect)}
      deleteKeyCode={null}
      zoomOnScroll={!embedded}
      preventScrolling={!embedded}
      minZoom={0.08}
      maxZoom={2}
      fitView
      fitViewOptions={FIT}
      proOptions={{ hideAttribution: false }}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
      {minimap && <MiniMap pannable zoomable position="bottom-right" className="!m-3 overflow-hidden rounded-lg border max-md:hidden" />}
      <FolderFrames doc={doc} />
      <KeepInView count={doc.entities.length} focusId={selection?.kind === "entity" ? selection.id : null} found={found} />
      {children}
    </ReactFlow>
  )
}

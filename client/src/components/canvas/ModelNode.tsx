import { Handle, Position, useStore, type Node, type NodeProps } from "@xyflow/react"
import { ChevronsDownUp, ChevronsUpDown, KeyRound, Link2, TriangleAlert } from "lucide-react"
import { memo } from "react"
import { cn } from "../../utils/cn"
import { Badge } from "../shared/Display"
import { FOOT_HEIGHT, HEAD_HEIGHT, NODE_WIDTH, ROW_HEIGHT, type NodeShape } from "./geometry"

export type ModelNodeData = {
  shape: NodeShape
  dimmed: boolean
  highlighted: Set<string> | null
  problem: "error" | "warning" | null
  connectable: boolean
  onToggle: ((entityId: string) => void) | null
}
export type ModelFlowNode = Node<ModelNodeData, "model">

/** Below this zoom the columns cannot be read, so the card shows its name in large letters instead. */
const FAR = 0.45

const HANDLE = "!size-2.5 !border-2 !border-surface !bg-rel-line opacity-0 transition-opacity group-hover/row:opacity-100"

export const ModelNode = memo(function ModelNode({ data, selected }: NodeProps<ModelFlowNode>) {
  const { shape, dimmed, highlighted, problem, connectable, onToggle } = data
  const { entity, rows, hidden, collapsed, junction } = shape
  const far = useStore((s) => s.transform[2] < FAR)
  return (
    <div
      data-cy={`node-${entity.name}`}
      style={{ width: NODE_WIDTH }}
      className={cn(
        "group/node rounded-lg border border-line-strong bg-surface shadow-card transition-[opacity,box-shadow]",
        selected && "border-fg ring-1 ring-fg",
        highlighted && !selected && "border-rel-line ring-1 ring-rel-line",
        junction && "border-dashed",
        dimmed && "opacity-40",
      )}
    >
      {far && (
        <span
          aria-hidden
          className="absolute inset-0 z-10 flex items-center justify-center overflow-hidden rounded-lg bg-surface p-2 text-center text-[32px] font-semibold leading-tight [overflow-wrap:anywhere]"
        >
          {entity.name}
        </span>
      )}
      {/* Anchors for the many-to-many arc. They are never dragged from. */}
      <Handle id="top" type="source" position={Position.Top} isConnectable={false} className="!pointer-events-none !opacity-0" />
      {/* Where a line ends when its column is missing. */}
      <Handle
        id="head:left"
        type="source"
        position={Position.Left}
        isConnectable={false}
        style={{ top: HEAD_HEIGHT / 2 }}
        className="!pointer-events-none !opacity-0"
      />
      <Handle
        id="head:right"
        type="source"
        position={Position.Right}
        isConnectable={false}
        style={{ top: HEAD_HEIGHT / 2 }}
        className="!pointer-events-none !opacity-0"
      />
      <header style={{ height: HEAD_HEIGHT }} className="flex items-center gap-2 border-b px-3">
        <span className="min-w-0 flex-1 truncate font-semibold" title={entity.name}>
          {entity.name}
        </span>
        {problem && (
          <TriangleAlert
            className={cn("size-4 shrink-0", problem === "error" ? "text-danger" : "text-warn")}
            aria-label={problem === "error" ? "This model has an error" : "This model has a warning"}
          />
        )}
        {junction && <Badge>junction</Badge>}
        {onToggle && (
          <button
            type="button"
            data-cy={`toggle-${entity.name}`}
            aria-label={collapsed ? `Show all columns of ${entity.name}` : `Show only the keys of ${entity.name}`}
            title={collapsed ? "Show all columns" : "Show only keys"}
            className="nodrag -mr-1 rounded p-1 text-fg-faint opacity-0 hover:bg-hover hover:text-fg focus-visible:opacity-100 group-hover/node:opacity-100"
            onClick={(e) => {
              e.stopPropagation()
              onToggle(entity.id)
            }}
          >
            {collapsed ? <ChevronsUpDown className="size-3.5" /> : <ChevronsDownUp className="size-3.5" />}
          </button>
        )}
      </header>
      <ul>
        {rows.map(({ attribute: a, isForeignKey }) => (
          <li
            key={a.id}
            style={{ height: ROW_HEIGHT }}
            className={cn(
              "group/row relative flex items-center gap-2 px-3 font-mono text-[12.5px]",
              highlighted?.has(a.id) && (a.isPrimaryKey && !isForeignKey ? "bg-key-soft" : "bg-rel-soft"),
            )}
          >
            <Handle id={`${a.id}:left`} type="source" position={Position.Left} isConnectable={connectable} className={HANDLE} />
            <KeyIcons isPrimary={a.isPrimaryKey} isForeign={isForeignKey} />
            <span className={cn("min-w-0 flex-1 truncate", (a.isPrimaryKey || isForeignKey) && "font-medium")} title={a.name}>
              {a.name}
            </span>
            <span className="shrink-0 text-fg-faint" title={a.nullable ? "May be empty" : "Required"}>
              {a.type}
              {a.nullable && "?"}
            </span>
            <Handle id={`${a.id}:right`} type="source" position={Position.Right} isConnectable={connectable} className={HANDLE} />
          </li>
        ))}
      </ul>
      {(hidden > 0 || entity.attributes.length === 0) && (
        <p style={{ height: FOOT_HEIGHT }} className="flex items-center px-3 text-xs text-fg-faint">
          {hidden > 0 ? `${hidden} more ${hidden === 1 ? "column" : "columns"}` : "No columns yet"}
        </p>
      )}
    </div>
  )
})

/** Icon and colour together, so keys are recognisable without colour. */
export function KeyIcons({ isPrimary, isForeign }: { isPrimary: boolean; isForeign: boolean }) {
  return (
    <span className="flex w-7 shrink-0 gap-0.5">
      {isPrimary && (
        <span title="Primary key">
          <KeyRound className="size-3 text-key" aria-label="Primary key" />
        </span>
      )}
      {isForeign && (
        <span title="Foreign key">
          <Link2 className="size-3 text-rel" aria-label="Foreign key" />
        </span>
      )}
    </span>
  )
}

import { EdgeLabelRenderer, type Edge, type EdgeProps } from "@xyflow/react"
import { memo } from "react"
import { cn } from "../../utils/cn"
import { arcPath, endMark, linePath, type EdgeSpec, type EndKind, type Point, type Side } from "./edgeShape"

export type RelationshipEdgeData = { spec: EdgeSpec; active: boolean; dimmed: boolean; onSelect: (id: string) => void }
export type RelationshipFlowEdge = Edge<RelationshipEdgeData, "relationship">

function EndMark({ at, side, kind }: { at: Point; side: Side; kind: EndKind }) {
  const { path, ring } = endMark(at, side, kind)
  return (
    <>
      <path d={path} fill="none" />
      {ring && <circle cx={ring.x} cy={ring.y} r={4} fill="var(--canvas)" />}
    </>
  )
}

export const RelationshipEdge = memo(function RelationshipEdge({ sourceX, sourceY, targetX, targetY, data }: EdgeProps<RelationshipFlowEdge>) {
  if (!data) return null
  const { spec, active, dimmed, onSelect } = data
  const [from, to] = [
    { x: sourceX, y: sourceY },
    { x: targetX, y: targetY },
  ]
  const { path, label } = spec.logical
    ? arcPath(from, to, spec.lane)
    : linePath(from, spec.pkSide, to, spec.fkSide, spec.lane, spec.principalId === spec.dependentId)
  const colour = spec.broken ? "var(--danger)" : "var(--rel-line)"
  return (
    <>
      <g stroke={colour} strokeWidth={active ? 2.25 : 1.5} className={cn("transition-opacity", dimmed && "opacity-25")}>
        <path
          d={path}
          fill="none"
          className={active ? "edge-flow" : ""}
          strokeDasharray={spec.logical || spec.broken ? "3 5" : undefined}
          strokeOpacity={spec.logical && !active ? 0.75 : 1}
        />
        {!spec.logical && (
          <>
            <EndMark at={from} side={spec.pkSide} kind={spec.principalEnd} />
            <EndMark at={to} side={spec.fkSide} kind={spec.dependentEnd} />
          </>
        )}
      </g>
      {/* A wide invisible line, so the relationship is easy to hit. The label below is the keyboard way in. */}
      <path d={path} fill="none" stroke="transparent" strokeWidth={18} className="cursor-pointer" />
      <EdgeLabelRenderer>
        <button
          type="button"
          data-cy={`edge-${spec.id}`}
          aria-label={spec.description}
          aria-pressed={active}
          title={spec.description}
          onClick={(e) => {
            e.stopPropagation()
            onSelect(spec.id)
          }}
          style={{ transform: `translate(-50%, -50%) translate(${label.x}px, ${label.y}px)`, zIndex: active ? 10 : 1 }}
          className={cn(
            "nodrag nopan pointer-events-auto absolute rounded-full border bg-surface px-2 py-px font-mono text-xs font-medium transition-colors hover:border-rel-line",
            spec.broken ? "border-danger text-danger" : "text-rel",
            active && "border-rel-line bg-rel-soft",
            dimmed && "opacity-40",
          )}
        >
          {spec.label}
          {spec.optional && !spec.broken && <span className="ml-1 font-sans text-fg-muted">optional</span>}
          {spec.broken && <span className="ml-1 font-sans">incomplete</span>}
        </button>
      </EdgeLabelRenderer>
    </>
  )
})

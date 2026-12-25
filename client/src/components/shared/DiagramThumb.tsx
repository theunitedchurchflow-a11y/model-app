import { useMemo } from "react"
import type { ProjectDoc } from "../../engine/types"
import { edgeSpecs, linePath } from "../canvas/edgeShape"
import { linkedColumns, NODE_WIDTH, nodeShape, rowCentre } from "../canvas/geometry"
import { withPositions } from "../canvas/layout"

/** The real diagram in miniature: cards and lines, without the words. */
export function DiagramThumb({ build }: { build: () => ProjectDoc }) {
  const picture = useMemo(() => {
    const doc = withPositions(build())
    const linked = linkedColumns(doc)
    const nodes = new Map(doc.entities.map((e) => [e.id, { ...nodeShape(doc, e, linked), at: doc.positions[e.id] }]))
    const lines = edgeSpecs(doc)
      .filter((s) => !s.logical)
      .map((s) => {
        const [p, d] = [nodes.get(s.principalId)!, nodes.get(s.dependentId)!]
        const from = { x: p.at.x + (s.pkSide === "right" ? NODE_WIDTH : 0), y: p.at.y + rowCentre(p, s.pkId) }
        const to = { x: d.at.x + (s.fkSide === "right" ? NODE_WIDTH : 0), y: d.at.y + rowCentre(d, s.fkId) }
        return { id: s.id, path: linePath(from, s.pkSide, to, s.fkSide, s.lane, p === d).path }
      })
    const all = [...nodes.values()]
    const [x, y] = [Math.min(...all.map((n) => n.at.x)) - 70, Math.min(...all.map((n) => n.at.y)) - 30]
    const [w, h] = [Math.max(...all.map((n) => n.at.x)) + NODE_WIDTH + 70 - x, Math.max(...all.map((n) => n.at.y + n.height)) + 30 - y]
    return { all, lines, box: `${x} ${y} ${w} ${h}` }
  }, [build])
  return (
    <svg aria-hidden viewBox={picture.box} className="h-32 w-full">
      <g fill="none" stroke="var(--rel-line)" strokeWidth={5}>
        {picture.lines.map((l) => (
          <path key={l.id} d={l.path} />
        ))}
      </g>
      {picture.all.map((n) => (
        <g key={n.entity.id}>
          <rect x={n.at.x} y={n.at.y} width={NODE_WIDTH} height={n.height} rx={12} fill="var(--surface)" stroke="var(--line-strong)" strokeWidth={4} />
          <rect x={n.at.x + 20} y={n.at.y + 14} width={110} height={12} rx={6} fill="var(--fg)" />
          {n.rows.map((r, i) => (
            <rect
              key={r.attribute.id}
              x={n.at.x + 20}
              y={n.at.y + 50 + i * 28}
              width={90 + ((r.attribute.name.length * 13) % 90)}
              height={8}
              rx={4}
              fill={r.isForeignKey ? "var(--rel-line)" : r.attribute.isPrimaryKey ? "var(--key)" : "var(--line)"}
            />
          ))}
        </g>
      ))}
    </svg>
  )
}

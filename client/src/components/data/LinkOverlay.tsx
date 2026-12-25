import { useLayoutEffect, useState, type RefObject } from "react"
import type { Link } from "../../engine/linking"

interface Line {
  key: string
  path: string
}

export const cellId = (entityId: string, rowId: string, attributeId: string): string => `${entityId}|${rowId}|${attributeId}`

/** Joins the rows that share a key value, from the edge of one table to the edge of the other, so that no line crosses the text. */
export function LinkOverlay({ container, links, watch }: { container: RefObject<HTMLDivElement | null>; links: Link[]; watch: unknown }) {
  const [lines, setLines] = useState<Line[]>([])

  useLayoutEffect(() => {
    const root = container.current
    if (!root) return
    const measure = () => {
      const origin = root.getBoundingClientRect()
      const cells = new Map([...root.querySelectorAll<HTMLElement>("[data-cell]")].map((el) => [el.dataset.cell!, el]))
      const boxOf = (id: string) => {
        const cell = cells.get(id)
        const table = cell?.closest("section")?.getBoundingClientRect()
        if (!cell || !table) return undefined
        const box = cell.getBoundingClientRect()
        return { left: table.left - origin.left, right: table.right - origin.left, y: box.top - origin.top + box.height / 2 }
      }
      setLines(
        links.flatMap((l) => {
          const fk = boxOf(cellId(l.dependentId, l.dependentRowId, l.fkIds[0]))
          const pk = boxOf(cellId(l.principalId, l.principalRowId, l.pkIds[0]))
          return fk && pk ? [{ key: `${l.relationshipId}:${l.dependentRowId}`, path: curve(pk, fk) }] : []
        }),
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [container, links, watch])

  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible">
      <g fill="none" stroke="var(--rel-line)" strokeWidth={2} strokeLinecap="round">
        {lines.map((l) => (
          <path key={l.key} d={l.path} className="edge-flow" />
        ))}
      </g>
    </svg>
  )
}

interface Box {
  left: number
  right: number
  y: number
}

function curve(pk: Box, fk: Box): string {
  if (fk.left >= pk.right) return bend(pk.right, pk.y, fk.left, fk.y, 1, -1)
  if (fk.right <= pk.left) return bend(pk.left, pk.y, fk.right, fk.y, -1, 1)
  // One above the other: go round the left side.
  return bend(pk.left, pk.y, fk.left, fk.y, -1, -1)
}

function bend(x1: number, y1: number, x2: number, y2: number, d1: number, d2: number): string {
  const pull = Math.min(90, Math.max(28, Math.abs(x2 - x1) / 2))
  return `M ${x1} ${y1} C ${x1 + pull * d1} ${y1}, ${x2 + pull * d2} ${y2}, ${x2} ${y2}`
}

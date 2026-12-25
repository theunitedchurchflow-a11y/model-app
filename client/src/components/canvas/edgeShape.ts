import { getSmoothStepPath, Position } from "@xyflow/react"
import {
  attributeById,
  entityById,
  fkNames,
  foreignKeys,
  isForeignKey,
  isRequired,
  relationshipType,
  titleOf,
  TYPE_LABEL,
  TYPE_SHORT,
} from "../../engine/model"
import { isBroken } from "../../engine/relationshipOps"
import type { ProjectDoc, Relationship } from "../../engine/types"
import { HEAD_HEIGHT, NODE_WIDTH } from "./geometry"

export type Side = "left" | "right"
/** What stands at one end of a line: how few and how many rows can be there. */
export type EndKind = "one" | "zero-one" | "many"

export interface EdgeSpec {
  id: string
  relationship: Relationship
  principalId: string
  dependentId: string
  /** Columns the line touches. Absent for the summary line of a many-to-many. */
  pkId?: string
  fkId?: string
  pkSide: Side
  fkSide: Side
  principalEnd: EndKind
  dependentEnd: EndKind
  label: string
  /** Read out by screen readers. */
  description: string
  optional: boolean
  logical: boolean
  broken: boolean
  /** Separates lines that would otherwise run on top of each other. */
  lane: number
}

/** One line per foreign key, and one dashed summary line per many-to-many. */
export function edgeSpecs(doc: ProjectDoc): EdgeSpec[] {
  const lanes = new Map<string, number>()
  const laneOf = (a: string, b: string) => {
    const key = [a, b].sort().join()
    const lane = lanes.get(key) ?? 0
    lanes.set(key, lane + 1)
    return lane
  }
  const x = (id: string) => doc.positions[id]?.x ?? 0
  const fkEdges = foreignKeys(doc).flatMap((r): EdgeSpec[] => {
    const [principal, dependent] = [entityById(doc, r.principalId), entityById(doc, r.dependentId)]
    if (!principal || !dependent) return []
    const self = principal.id === dependent.id
    const gap = x(dependent.id) - x(principal.id)
    // Cards that overlap horizontally are joined on the same side, so the line does not cross them.
    const sameSide = Math.abs(gap) < NODE_WIDTH + 24
    const [pkSide, fkSide]: Side[] = self || sameSide ? ["right", "right"] : gap > 0 ? ["right", "left"] : ["left", "right"]
    const optional = !isRequired(doc, r)
    const type = relationshipType(r)
    const pair = r.columns[0]
    return [
      {
        id: r.id,
        relationship: r,
        principalId: principal.id,
        dependentId: dependent.id,
        ...(pair && attributeById(principal, pair.pk) ? { pkId: pair.pk } : {}),
        ...(pair && attributeById(dependent, pair.fk) ? { fkId: pair.fk } : {}),
        pkSide,
        fkSide,
        principalEnd: optional ? "zero-one" : "one",
        dependentEnd: r.kind === "one-to-one" ? "zero-one" : "many",
        label: TYPE_SHORT[type],
        description: `${titleOf(doc, r)}, ${TYPE_LABEL[type]}, ${optional ? "optional" : "required"}, through ${fkNames(doc, r)}`,
        optional,
        logical: false,
        broken: isBroken(doc, r),
        lane: laneOf(principal.id, dependent.id),
      },
    ]
  })
  const summaries = doc.relationships.flatMap((r): EdgeSpec[] => {
    if (isForeignKey(r) || !entityById(doc, r.leftId) || !entityById(doc, r.rightId)) return []
    return [
      {
        id: r.id,
        relationship: r,
        principalId: r.leftId,
        dependentId: r.rightId,
        pkSide: "right",
        fkSide: "left",
        principalEnd: "many",
        dependentEnd: "many",
        label: "N:N",
        description: `${titleOf(doc, r)}, Many-to-Many`,
        optional: false,
        logical: true,
        broken: !r.junctionId,
        lane: laneOf(r.leftId, r.rightId),
      },
    ]
  })
  return [...fkEdges, ...summaries]
}

export interface Point {
  x: number
  y: number
}

const position = (side: Side) => (side === "left" ? Position.Left : Position.Right)

/** The line itself and the point its label sits on. */
export function linePath(from: Point, fromSide: Side, to: Point, toSide: Side, lane: number, self: boolean): { path: string; label: Point } {
  const shift = lane * 18
  if (fromSide === toSide) {
    const out = (fromSide === "right" ? Math.max(from.x, to.x) + 44 + shift : Math.min(from.x, to.x) - 44 - shift) + (self ? 8 : 0)
    const dir = to.y >= from.y ? 1 : -1
    const r = Math.min(10, Math.abs(to.y - from.y) / 2)
    const h = fromSide === "right" ? 1 : -1
    const path = `M ${from.x} ${from.y} H ${out - r * h} Q ${out} ${from.y} ${out} ${from.y + r * dir} V ${to.y - r * dir} Q ${out} ${to.y} ${out - r * h} ${to.y} H ${to.x}`
    return { path, label: { x: out, y: (from.y + to.y) / 2 } }
  }
  const [path, x, y] = getSmoothStepPath({
    sourceX: from.x,
    sourceY: from.y,
    sourcePosition: position(fromSide),
    targetX: to.x,
    targetY: to.y,
    targetPosition: position(toSide),
    borderRadius: 10,
    centerX: (from.x + to.x) / 2 + shift,
  })
  return { path, label: { x, y } }
}

/**
 * A many-to-many, clear of the two real lines through the junction: an arc above cards that stand side by side,
 * or a bracket to the left of cards that stand above each other. Both points are the middle of a card’s top edge.
 */
export function arcPath(from: Point, to: Point, lane: number): { path: string; label: Point } {
  if (Math.abs(to.x - from.x) < NODE_WIDTH) {
    const [a, b] = [from, to].map((p) => ({ x: p.x - NODE_WIDTH / 2, y: p.y + HEAD_HEIGHT / 2 }))
    const out = Math.min(a.x, b.x) - 52 - lane * 20
    return { path: `M ${a.x} ${a.y} C ${out} ${a.y}, ${out} ${b.y}, ${b.x} ${b.y}`, label: { x: (a.x + b.x) / 8 + out * 0.75, y: (a.y + b.y) / 2 } }
  }
  const lift = Math.min(150, 56 + Math.abs(to.x - from.x) * 0.08) + lane * 20
  const top = Math.min(from.y, to.y) - lift
  return {
    path: `M ${from.x} ${from.y} C ${from.x} ${top}, ${to.x} ${top}, ${to.x} ${to.y}`,
    label: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 8 + top * 0.75 },
  }
}

/** Crow’s foot notation: a fork for many, a bar for one, a ring for “may be none”. */
export function endMark(at: Point, side: Side, kind: EndKind): { path: string; ring: Point | null } {
  const d = side === "right" ? 1 : -1
  const bar = (offset: number) => `M ${at.x + offset * d} ${at.y - 6} V ${at.y + 6}`
  if (kind === "many") return { path: `M ${at.x} ${at.y - 6} L ${at.x + 11 * d} ${at.y} L ${at.x} ${at.y + 6}`, ring: null }
  return kind === "one" ? { path: `${bar(7)} ${bar(11)}`, ring: null } : { path: bar(7), ring: { x: at.x + 14 * d, y: at.y } }
}

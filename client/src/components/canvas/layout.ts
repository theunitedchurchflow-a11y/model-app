import dagre from "@dagrejs/dagre"
import { foreignKeys } from "../../engine/model"
import type { ProjectDoc } from "../../engine/types"
import { FRAME, linkedColumns, NODE_WIDTH, nodeShape } from "./geometry"

const GRID = 8
const snap = (n: number) => Math.round(n / GRID) * GRID

type Positions = ProjectDoc["positions"]
type Heights = Map<string, number>

/** From this many models on, one flow from left to right becomes a tower that has to be scrolled through. */
const MANY = 12
/** Wider than tall, as a screen is. */
const RATIO = 1.6
const [GAP, RANK_GAP, COLUMN_GAP] = [44, 120, 72]

const heightsOf = (doc: ProjectDoc): Heights => {
  const linked = linkedColumns(doc)
  return new Map(doc.entities.map((e) => [e.id, nodeShape(doc, e, linked).height]))
}

/** Places models so that lines run left to right, from the tables referenced to the tables that reference them. */
function flow(doc: ProjectDoc, ids: string[], heights: Heights): Positions {
  const graph = new dagre.graphlib.Graph({ multigraph: true })
  graph.setGraph({ rankdir: "LR", nodesep: GAP, ranksep: RANK_GAP, marginx: 40, marginy: 40 })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const id of ids) graph.setNode(id, { width: NODE_WIDTH, height: heights.get(id)! })
  const known = new Set(ids)
  for (const r of foreignKeys(doc))
    if (r.principalId !== r.dependentId && known.has(r.principalId) && known.has(r.dependentId)) graph.setEdge(r.principalId, r.dependentId, {}, r.id)
  dagre.layout(graph)
  return Object.fromEntries(ids.map((id) => [id, { x: graph.node(id).x - NODE_WIDTH / 2, y: graph.node(id).y - heights.get(id)! / 2 }]))
}

interface Block {
  positions: Positions
  width: number
  height: number
}

/** The same order from left to right, with each tall column broken into several beside each other. */
function compact(positions: Positions, heights: Heights): Block {
  const ids = Object.keys(positions).sort((a, b) => positions[a].x - positions[b].x || positions[a].y - positions[b].y)
  const area = ids.reduce((sum, id) => sum + (heights.get(id)! + GAP) * (NODE_WIDTH + COLUMN_GAP), 0)
  const limit = Math.max(Math.sqrt(area / RATIO), ...ids.map((id) => heights.get(id)!))
  const placed: Positions = {}
  let [x, y, height] = [0, 0, 0]
  ids.forEach((id, i) => {
    const [own, before] = [heights.get(id)!, ids[i - 1]]
    const nextRank = before !== undefined && positions[before].x !== positions[id].x
    if (nextRank || (y > 0 && y + own > limit)) {
      x += NODE_WIDTH + (nextRank ? RANK_GAP : COLUMN_GAP)
      y = 0
    }
    placed[id] = { x, y }
    y += own + GAP
    height = Math.max(height, y - GAP)
  })
  return { positions: placed, width: x + NODE_WIDTH, height }
}

/** Models that belong together: those of one folder, or without folders those that are linked. */
function groupsOf(doc: ProjectDoc): string[][] {
  const groups = new Map<string, string[]>()
  const add = (key: string, id: string) => groups.set(key, [...(groups.get(key) ?? []), id])
  if (doc.entities.some((e) => doc.folders?.[e.id])) {
    for (const e of doc.entities) add(doc.folders?.[e.id] ?? "", e.id)
    return [...groups.values()]
  }
  const parent = new Map(doc.entities.map((e) => [e.id, e.id]))
  const root = (id: string): string => (parent.get(id) === id ? id : root(parent.get(id)!))
  const linked = new Set<string>()
  for (const r of foreignKeys(doc)) {
    if (r.principalId === r.dependentId || !parent.has(r.principalId) || !parent.has(r.dependentId)) continue
    parent.set(root(r.principalId), root(r.dependentId))
    linked.add(r.principalId).add(r.dependentId)
  }
  for (const e of doc.entities) add(linked.has(e.id) ? root(e.id) : "", e.id)
  return [...groups.values()]
}

/** Places every model. Many of them are placed group by group, so that the whole is about as wide as a screen. */
export function autoLayout(doc: ProjectDoc): Positions {
  const heights = heightsOf(doc)
  const snapped = (positions: Positions, dx = 0, dy = 0): Positions =>
    Object.fromEntries(Object.entries(positions).map(([id, p]) => [id, { x: snap(p.x + dx), y: snap(p.y + dy) }]))
  if (doc.entities.length <= MANY)
    return snapped(
      flow(
        doc,
        doc.entities.map((e) => e.id),
        heights,
      ),
    )

  const blocks = groupsOf(doc)
    .map((ids) => compact(flow(doc, ids, heights), heights))
    .map((b) => ({ ...b, width: b.width + FRAME.side * 2 + FRAME.gap, height: b.height + FRAME.top + FRAME.side + FRAME.gap }))
    .sort((a, b) => b.height - a.height)
  const width = Math.max(Math.sqrt(blocks.reduce((sum, b) => sum + b.width * b.height, 0) * RATIO), ...blocks.map((b) => b.width))
  const placed: Positions = {}
  /** Rows of blocks. Under a block that is shorter than its row, the next ones that fit are stacked. */
  const rows: { y: number; height: number; stacks: { x: number; width: number; used: number }[] }[] = []
  for (const block of blocks) {
    let spot: { x: number; y: number } | undefined
    for (const row of rows) {
      const stack = row.stacks.find((s) => s.width >= block.width && row.height - s.used >= block.height)
      if (stack) {
        spot = { x: stack.x, y: row.y + stack.used }
        stack.used += block.height
        break
      }
      const last = row.stacks[row.stacks.length - 1]
      if (last.x + last.width + block.width <= width) {
        spot = { x: last.x + last.width, y: row.y }
        row.stacks.push({ x: spot.x, width: block.width, used: block.height })
        break
      }
    }
    if (!spot) {
      const last = rows[rows.length - 1]
      spot = { x: 0, y: last ? last.y + last.height : 0 }
      rows.push({ y: spot.y, height: block.height, stacks: [{ x: 0, width: block.width, used: block.height }] })
    }
    Object.assign(placed, snapped(block.positions, spot.x + FRAME.side, spot.y + FRAME.top))
  }
  return placed
}

export interface Frame {
  folder: string
  x: number
  y: number
  width: number
  height: number
}

/** A box round the models of each folder. Boxes that would overlap, because their models are mixed, are left out. */
export function folderFrames(doc: ProjectDoc): Frame[] {
  const heights = heightsOf(doc)
  const boxes = new Map<string, { left: number; top: number; right: number; bottom: number }>()
  const loose: { x: number; y: number; id: string }[] = []
  for (const e of doc.entities) {
    const [at, folder] = [doc.positions[e.id], doc.folders?.[e.id]]
    if (!at) continue
    if (!folder) {
      loose.push({ ...at, id: e.id })
      continue
    }
    const box = boxes.get(folder) ?? { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    boxes.set(folder, {
      left: Math.min(box.left, at.x - FRAME.side),
      top: Math.min(box.top, at.y - FRAME.top),
      right: Math.max(box.right, at.x + NODE_WIDTH + FRAME.side),
      bottom: Math.max(box.bottom, at.y + heights.get(e.id)! + FRAME.side),
    })
  }
  const all = [...boxes]
  return all
    .filter(([folder, a]) => !all.some(([other, b]) => other !== folder && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom))
    .filter(([, a]) => !loose.some((n) => n.x < a.right && n.x + NODE_WIDTH > a.left && n.y < a.bottom && n.y + heights.get(n.id)! > a.top))
    .map(([folder, b]) => ({ folder, x: b.left, y: b.top, width: b.right - b.left, height: b.bottom - b.top }))
}

/** So much taller than wide that most of it is always out of sight. */
export function isTower(doc: ProjectDoc): boolean {
  const all = doc.entities.flatMap((e) => doc.positions[e.id] ?? [])
  if (all.length <= MANY) return false
  const span = (values: number[]) => Math.max(...values) - Math.min(...values)
  return span(all.map((p) => p.y)) > 3 * (span(all.map((p) => p.x)) + NODE_WIDTH)
}

/** A new arrangement would help: it is a tower, or models grew into each other, so that most folders have no box any more. */
export function needsArranging(doc: ProjectDoc): boolean {
  if (isTower(doc)) return true
  const folders = new Set(doc.entities.map((e) => doc.folders?.[e.id]).filter(Boolean)).size
  return folders > 1 && folderFrames(doc).length * 2 < folders
}

/** Gives a place to models that have none. Existing positions are never touched. */
export function withPositions(doc: ProjectDoc): ProjectDoc {
  const missing = doc.entities.filter((e) => !doc.positions[e.id])
  if (missing.length === 0) return doc
  if (missing.length === doc.entities.length) return { ...doc, positions: autoLayout(doc) }
  const placed = doc.entities.filter((e) => doc.positions[e.id])
  const linked = linkedColumns(doc)
  const positions = { ...doc.positions }
  let x = Math.max(...placed.map((e) => positions[e.id].x)) + NODE_WIDTH + 96
  let y = Math.min(...placed.map((e) => positions[e.id].y))
  if (missing.length > MANY) {
    // A large import gets an arrangement of its own, beside what is there.
    const added = autoLayout({ ...doc, entities: missing })
    for (const [id, p] of Object.entries(added)) positions[id] = { x: snap(p.x + x), y: snap(p.y + y) }
    return { ...doc, positions }
  }
  for (const e of missing) {
    positions[e.id] = { x: snap(x), y: snap(y) }
    y += nodeShape(doc, e, linked).height + 40
    if (y > 900) {
      y = Math.min(...placed.map((p) => positions[p.id].y))
      x += NODE_WIDTH + 96
    }
  }
  return { ...doc, positions }
}

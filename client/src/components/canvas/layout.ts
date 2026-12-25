import dagre from "@dagrejs/dagre"
import { foreignKeys } from "../../engine/model"
import type { ProjectDoc } from "../../engine/types"
import { linkedColumns, NODE_WIDTH, nodeShape } from "./geometry"

const GRID = 8
const snap = (n: number) => Math.round(n / GRID) * GRID

/** Places every model so that lines run left to right, from the tables referenced to the tables that reference them. */
export function autoLayout(doc: ProjectDoc): ProjectDoc["positions"] {
  const linked = linkedColumns(doc)
  const graph = new dagre.graphlib.Graph({ multigraph: true })
  graph.setGraph({ rankdir: "LR", nodesep: 44, ranksep: 120, marginx: 40, marginy: 40 })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const e of doc.entities) graph.setNode(e.id, { width: NODE_WIDTH, height: nodeShape(doc, e, linked).height })
  const known = new Set(doc.entities.map((e) => e.id))
  for (const r of foreignKeys(doc))
    if (r.principalId !== r.dependentId && known.has(r.principalId) && known.has(r.dependentId)) graph.setEdge(r.principalId, r.dependentId, {}, r.id)
  dagre.layout(graph)
  return Object.fromEntries(
    doc.entities.map((e) => {
      const node = graph.node(e.id)
      return [e.id, { x: snap(node.x - NODE_WIDTH / 2), y: snap(node.y - nodeShape(doc, e, linked).height / 2) }]
    }),
  )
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

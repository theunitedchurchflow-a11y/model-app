import type { ProjectDoc } from "../../engine/types"
import { fileName, saveFile } from "../../utils/saveFile"
import { arcPath, edgeSpecs, endMark, linePath, type EdgeSpec, type Point } from "./edgeShape"
import { FOOT_HEIGHT, HEAD_HEIGHT, linkedColumns, NODE_WIDTH, nodeShape, ROW_HEIGHT, rowCentre, type NodeShape } from "./geometry"

/** Drawn on white whatever the theme, because exported pictures mostly end up in documents. */
const INK = { fg: "#14181c", muted: "#55606b", line: "#b9c0c7", soft: "#dde1e5", key: "#8f5200", rel: "#0b716c", relLine: "#2a9d96", danger: "#b42318" }
const SANS = "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"
const MONO = "'IBM Plex Mono', Consolas, Menlo, monospace"
const MARGIN = 40

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s)

interface Placed extends NodeShape {
  at: Point
}

/** A real vector drawing of the diagram, not a screenshot, so it stays sharp and its text stays text. */
export function diagramSvg(doc: ProjectDoc): { svg: string; width: number; height: number } {
  const linked = linkedColumns(doc)
  const nodes = new Map(doc.entities.map((e): [string, Placed] => [e.id, { ...nodeShape(doc, e, linked), at: doc.positions[e.id] ?? { x: 0, y: 0 } }]))
  const all = [...nodes.values()]
  const specs = edgeSpecs(doc)
  const drawn = specs.map((s) => drawEdge(s, nodes))
  const xs = [...all.flatMap((n) => [n.at.x, n.at.x + NODE_WIDTH]), ...drawn.map((d) => d.label.x + 60), ...drawn.map((d) => d.label.x - 60)]
  const ys = [...all.flatMap((n) => [n.at.y, n.at.y + n.height]), ...drawn.map((d) => d.label.y - 12)]
  const [left, top] = [Math.min(...xs) - MARGIN, Math.min(...ys) - MARGIN]
  const [width, height] = [Math.ceil(Math.max(...xs) + MARGIN - left), Math.ceil(Math.max(...ys) + MARGIN - top)]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}"><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#fff"/>${drawn.map((d) => d.line).join("")}${all.map(drawNode).join("")}${drawn.map((d) => d.tag).join("")}</svg>`
  return { svg, width, height }
}

function drawNode({ at, entity, rows, hidden, height, junction }: Placed): string {
  const text = (x: number, y: number, value: string, extra: string) => `<text x="${at.x + x}" y="${at.y + y}" ${extra}>${escape(value)}</text>`
  const lines = rows.map(({ attribute: a, isForeignKey }, i) => {
    const y = HEAD_HEIGHT + i * ROW_HEIGHT + 19
    const tag = [a.isPrimaryKey ? `<tspan fill="${INK.key}">PK</tspan>` : "", isForeignKey ? `<tspan fill="${INK.rel}">FK</tspan>` : ""]
      .filter(Boolean)
      .join(" ")
    return `<text x="${at.x + 12}" y="${at.y + y}" font-family="${MONO}" font-size="10" font-weight="600">${tag}</text>${text(48, y, cut(a.name, 17), `font-family="${MONO}" font-size="12.5" fill="${INK.fg}"`)}${text(NODE_WIDTH - 12, y, a.type + (a.nullable ? "?" : ""), `font-family="${MONO}" font-size="12" fill="${INK.muted}" text-anchor="end"`)}`
  })
  const foot =
    hidden > 0
      ? text(12, HEAD_HEIGHT + rows.length * ROW_HEIGHT + FOOT_HEIGHT - 9, `${hidden} more columns`, `font-family="${SANS}" font-size="12" fill="${INK.muted}"`)
      : ""
  const tag = junction ? text(NODE_WIDTH - 12, 25, "junction", `font-family="${SANS}" font-size="12" fill="${INK.muted}" text-anchor="end"`) : ""
  return `<g><rect x="${at.x}" y="${at.y}" width="${NODE_WIDTH}" height="${height}" rx="8" fill="#fff" stroke="${INK.line}"${junction ? ' stroke-dasharray="4 3"' : ""}/><path d="M ${at.x} ${at.y + HEAD_HEIGHT} H ${at.x + NODE_WIDTH}" stroke="${INK.soft}"/>${text(12, 26, cut(entity.name, junction ? 18 : 28), `font-family="${SANS}" font-size="14" font-weight="600" fill="${INK.fg}"`)}${tag}${lines.join("")}${foot}</g>`
}

function drawEdge(spec: EdgeSpec, nodes: Map<string, Placed>): { line: string; tag: string; label: Point } {
  const [p, d] = [nodes.get(spec.principalId)!, nodes.get(spec.dependentId)!]
  const anchor = (n: Placed, side: "left" | "right", column: string | undefined): Point => ({
    x: n.at.x + (side === "right" ? NODE_WIDTH : 0),
    y: n.at.y + rowCentre(n, column),
  })
  const topOf = (n: Placed): Point => ({ x: n.at.x + NODE_WIDTH / 2, y: n.at.y })
  const [from, to] = spec.logical ? [topOf(p), topOf(d)] : [anchor(p, spec.pkSide, spec.pkId), anchor(d, spec.fkSide, spec.fkId)]
  const { path, label } = spec.logical ? arcPath(from, to, spec.lane) : linePath(from, spec.pkSide, to, spec.fkSide, spec.lane, p === d)
  const colour = spec.broken ? INK.danger : INK.relLine
  const marks = spec.logical ? [] : [endMark(from, spec.pkSide, spec.principalEnd), endMark(to, spec.fkSide, spec.dependentEnd)]
  const line = `<g fill="none" stroke="${colour}" stroke-width="1.5"><path d="${path}"${spec.logical || spec.broken ? ' stroke-dasharray="3 5"' : ""}/>${marks.map((m) => `<path d="${m.path}"/>${m.ring ? `<circle cx="${m.ring.x}" cy="${m.ring.y}" r="4" fill="#fff"/>` : ""}`).join("")}</g>`
  const words = spec.optional ? `${spec.label} optional` : spec.label
  const w = words.length * 7 + 14
  const tag = `<g><rect x="${label.x - w / 2}" y="${label.y - 10}" width="${w}" height="20" rx="10" fill="#fff" stroke="${INK.soft}"/><text x="${label.x}" y="${label.y + 4}" text-anchor="middle" font-family="${MONO}" font-size="11.5" fill="${spec.broken ? INK.danger : INK.rel}">${words}</text></g>`
  return { line, tag, label }
}

async function toCanvas(doc: ProjectDoc, scale: number): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const { svg, width, height } = diagramSvg(doc)
  // Browsers refuse canvases beyond roughly 16,000 pixels a side.
  const ratio = Math.min(scale, 14_000 / Math.max(width, height))
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await image.decode()
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return { canvas, width, height }
}

export type PictureFormat = "png" | "svg" | "pdf"

export async function exportDiagram(doc: ProjectDoc, name: string, format: PictureFormat): Promise<void> {
  const file = `${fileName(name)}-diagram.${format}`
  if (format === "svg") return saveFile(diagramSvg(doc).svg, file, "image/svg+xml")
  const { canvas, width, height } = await toCanvas(doc, 2)
  if (format === "png") {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"))
    if (!blob) throw new Error("The browser could not create the picture. Try SVG instead.")
    return saveFile(blob, file)
  }
  const { jsPDF } = await import("jspdf")
  const pdf = new jsPDF({
    orientation: width >= height ? "landscape" : "portrait",
    unit: "px",
    format: [width, height],
    compress: true,
    hotfixes: ["px_scaling"],
  })
  pdf.addImage(canvas, "PNG", 0, 0, width, height)
  pdf.save(file)
}

import { foreignKeys, isJunction } from "../../engine/model"
import type { Attribute, Entity, ProjectDoc } from "../../engine/types"

/** Fixed sizes, so that the layout, the exported picture and the live canvas all agree. */
export const NODE_WIDTH = 252
export const HEAD_HEIGHT = 40
export const ROW_HEIGHT = 28
export const FOOT_HEIGHT = 26
/** The space round the models of one folder: at the sides, above for its name, and between two folders. */
export const FRAME = { side: 32, top: 88, gap: 64 }

/** Ids of the columns that carry a relationship, on either side. */
export function linkedColumns(doc: ProjectDoc): { fks: Set<string>; targets: Set<string> } {
  const pairs = foreignKeys(doc).flatMap((r) => r.columns)
  return { fks: new Set(pairs.map((c) => c.fk)), targets: new Set(pairs.map((c) => c.pk)) }
}

export interface NodeShape {
  entity: Entity
  rows: { attribute: Attribute; isForeignKey: boolean }[]
  /** Columns left out because the model is collapsed to its keys. */
  hidden: number
  collapsed: boolean
  junction: boolean
  height: number
}

export function nodeShape(doc: ProjectDoc, entity: Entity, linked = linkedColumns(doc)): NodeShape {
  const collapsed = doc.collapsed.includes(entity.id)
  const kept = collapsed ? entity.attributes.filter((a) => a.isPrimaryKey || linked.fks.has(a.id) || linked.targets.has(a.id)) : entity.attributes
  const hidden = entity.attributes.length - kept.length
  const hasFoot = hidden > 0 || entity.attributes.length === 0
  return {
    entity,
    rows: kept.map((attribute) => ({ attribute, isForeignKey: linked.fks.has(attribute.id) })),
    hidden,
    collapsed,
    junction: isJunction(doc, entity.id),
    height: HEAD_HEIGHT + kept.length * ROW_HEIGHT + (hasFoot ? FOOT_HEIGHT : 0) + 2,
  }
}

/** Vertical centre of a column's row, measured from the top of the card. */
export function rowCentre(shape: NodeShape, attributeId: string | undefined): number {
  const index = shape.rows.findIndex((r) => r.attribute.id === attributeId)
  return index < 0 ? HEAD_HEIGHT / 2 : HEAD_HEIGHT + index * ROW_HEIGHT + ROW_HEIGHT / 2 + 1
}

/** How the whole diagram is fitted into the view. */
export const FIT = { padding: 0.18, maxZoom: 1.1 }

import { entityIdsOf } from "../../engine/model"
import type { ProjectDoc } from "../../engine/types"
import type { CanvasSelection } from "./ErCanvas"
import { autoLayout } from "./layout"

/** The model or relationship that was chosen, and every model one step away from it. */
export function neighbourhood(doc: ProjectDoc, selection: CanvasSelection): Set<string> {
  if (selection.kind === "relationship") return new Set(doc.relationships.filter((r) => r.id === selection.id).flatMap(entityIdsOf))
  const touching = doc.relationships.map(entityIdsOf).filter((ids) => ids.includes(selection.id))
  return new Set([selection.id, ...touching.flat()])
}

/** A smaller diagram of some of the models, arranged for itself. It is only for looking at, so the saved places stay as they are. */
export function partOf(doc: ProjectDoc, ids: ReadonlySet<string>): ProjectDoc {
  const part = {
    ...doc,
    entities: doc.entities.filter((e) => ids.has(e.id)),
    relationships: doc.relationships.filter((r) => entityIdsOf(r).every((id) => ids.has(id))),
  }
  // No boxes round the folders: the control above the diagram already says what is shown.
  return { ...part, positions: autoLayout(part), folders: {} }
}

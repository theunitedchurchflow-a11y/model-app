import { useDeferredValue, useMemo } from "react"
import type { Entity } from "../engine/types"
import { useWorkspace } from "../stores/workspace.store"
import { bestFirst, plain } from "../utils/match"

/** What the search beside the models finds. The list and every view show the same models. */
export function useModelSearch(): { models: Entity[]; ids: ReadonlySet<string> | null } {
  const entities = useWorkspace((s) => s.doc.entities)
  const needle = useDeferredValue(plain(useWorkspace((s) => s.search)))
  return useMemo(() => {
    if (!needle) return { models: entities, ids: null }
    const models = bestFirst(
      entities.filter((e) => plain(e.name).includes(needle)),
      needle,
    )
    return { models, ids: new Set(models.map((e) => e.id)) }
  }, [entities, needle])
}

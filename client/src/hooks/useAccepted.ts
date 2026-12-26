import { useCallback, useState } from "react"
import type { ImportResult } from "../engine/import"
import type { ProjectDoc } from "../engine/types"

/** Which hinted relationships the learner has switched on in an import preview. */
export function useAccepted() {
  const [accepted, setAccepted] = useState<Set<string>>(new Set())
  const toggle = useCallback(
    (key: string, on: boolean) =>
      setAccepted((all) => {
        const next = new Set(all)
        if (on) next.add(key)
        else next.delete(key)
        return next
      }),
    [],
  )
  const applyTo = useCallback(
    (result: ImportResult): ProjectDoc => result.questions.filter((q) => accepted.has(q.key)).reduce((d, q) => q.apply(d), result.doc),
    [accepted],
  )
  return { accepted, toggle, applyTo }
}

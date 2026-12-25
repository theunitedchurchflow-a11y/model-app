import { useDeferredValue, useMemo } from "react"
import { validateDoc, type Issue } from "../engine/validate"
import type { ProjectDoc } from "../engine/types"

/** Problems in the model. Worked out a moment after typing, so that large models stay quick to edit. */
export function useIssues(doc: ProjectDoc): Issue[] {
  const settled = useDeferredValue(doc)
  return useMemo(() => validateDoc(settled), [settled])
}

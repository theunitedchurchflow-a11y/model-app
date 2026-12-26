import type { SelectHTMLAttributes } from "react"
import type { AiModel } from "../../types/ai.types"
import { Select } from "../shared/Field"
import { modelChoices, modelLabel } from "./aiText"

interface ModelSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  models: AiModel[]
  favorites?: string[]
  /** Offered although the provider did not name them: what is saved now. */
  keep?: (string | null)[]
  /** The first choice, with an empty value. */
  empty?: string
}

export function ModelSelect({ models, favorites = [], keep = [], empty, ...rest }: ModelSelectProps) {
  const { starred, others } = modelChoices(models, favorites, keep)
  const options = (list: AiModel[]) =>
    list.map((m) => (
      <option key={m.id} value={m.id}>
        {modelLabel(m)}
      </option>
    ))
  return (
    <Select {...rest}>
      {empty !== undefined && <option value="">{empty}</option>}
      {starred.length > 0 ? (
        <>
          <optgroup label="Starred">{options(starred)}</optgroup>
          {others.length > 0 && <optgroup label="All models">{options(others)}</optgroup>}
        </>
      ) : (
        options(others)
      )}
    </Select>
  )
}

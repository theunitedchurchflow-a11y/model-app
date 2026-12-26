import { Star } from "lucide-react"
import { useState } from "react"
import { useAiKeyModels } from "../../hooks/useAi"
import { MAX_FAVORITES, type AiKey, type AiKeyScope } from "../../types/ai.types"
import { cn } from "../../utils/cn"
import { IconButton } from "../shared/Button"
import { Input } from "../shared/Field"
import { ErrorState, Skeleton } from "../shared/States"
import { modelChoices, modelLabel } from "./aiText"

interface AiFavoritesProps {
  scope: AiKeyScope
  saved: AiKey
  /** While one star is being saved the others wait, because each change sends the whole list. */
  saving: boolean
  onChange: (models: string[]) => void
}

export function AiFavorites({ scope, saved, saving, onChange }: AiFavoritesProps) {
  const models = useAiKeyModels(scope, saved.id)
  const [search, setSearch] = useState("")
  const starred = saved.favoriteModels
  const { starred: first, others } = modelChoices(models.data ?? [], starred)
  const term = search.trim().toLowerCase()
  const shown = [...first, ...others].filter((m) => `${m.label} ${m.id}`.toLowerCase().includes(term))
  const full = starred.length >= MAX_FAVORITES
  return (
    <div className="space-y-3 rounded-lg border p-4">
      <p className="text-fg-muted">
        Starred models can be switched to with one click. They are also the backups: when the model in use reaches its quota or rate limit, these are tried
        next, and billed like it. Star none to turn that off.
      </p>
      <Input aria-label="Search models" data-cy="ai-favorites-search" placeholder="Search models" value={search} onChange={(e) => setSearch(e.target.value)} />
      {models.loading && <Skeleton className="h-24" />}
      {models.error && <ErrorState className="py-4" message={models.error} onRetry={models.refresh} />}
      <ul className="scroll-slim max-h-64 divide-y overflow-y-auto rounded-lg border">
        {shown.map((m) => {
          const on = starred.includes(m.id)
          return (
            <li key={m.id} className="flex items-center gap-1.5 px-1.5 py-0.5">
              <IconButton
                label={on ? `Remove the star from ${m.label}` : full ? `At most ${MAX_FAVORITES} can be starred` : `Star ${m.label}`}
                data-cy="ai-star"
                aria-pressed={on}
                disabled={saving || (full && !on)}
                onClick={() => onChange(on ? starred.filter((x) => x !== m.id) : [...starred, m.id])}
              >
                <Star className={cn(on && "fill-current text-key")} />
              </IconButton>
              <span className="min-w-0 break-words">{modelLabel(m)}</span>
            </li>
          )
        })}
      </ul>
      {!models.loading && !models.error && shown.length === 0 && <p className="text-fg-muted">No model matches.</p>}
    </div>
  )
}

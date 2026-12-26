import { Pencil, Star, Trash2 } from "lucide-react"
import type { ReactNode } from "react"
import type { AiKey, AiKeyUsage } from "../../types/ai.types"
import { cn } from "../../utils/cn"
import { tokens } from "../../utils/numbers"
import { Button, IconButton } from "../shared/Button"
import { Badge } from "../shared/Display"
import { usageNote } from "./aiText"

interface AiKeyRowProps {
  saved: AiKey
  title: string
  usage: AiKeyUsage[]
  busy: boolean
  onUse: () => void
  onEdit: () => void
  onStars: () => void
  onRemove: () => void
  onModel: (model: string) => void
  /** Whichever panel is open for this key. */
  children?: ReactNode
}

export function AiKeyRow({ saved, title, usage, busy, onUse, onEdit, onStars, onRemove, onModel, children }: AiKeyRowProps) {
  const today = usage.filter((u) => u.keyId === saved.id)
  const spent = today.reduce((n, u) => n + u.tokens, 0)
  const details = [saved.name && saved.providerLabel, saved.model, saved.chatModel && `tutor: ${saved.chatModel}`, saved.baseUrl].filter(Boolean).join(" · ")
  return (
    <li className="space-y-3 py-3.5" data-cy="ai-key">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {title}
            {saved.isActive && <Badge tone="ok">In use</Badge>}
          </p>
          <p className="break-words text-[13px] text-fg-muted">{details}</p>
          <p className="text-[13px] text-fg-muted">
            {saved.keyLast4 && `Ends in ${saved.keyLast4} · `}
            {spent > 0 ? `${tokens(spent)} today` : "Not used today"}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {!saved.isActive && (
            <Button size="sm" data-cy="ai-key-use" disabled={busy} onClick={onUse}>
              Use this key
            </Button>
          )}
          <IconButton label="Starred models" data-cy="ai-key-stars" onClick={onStars}>
            <Star />
          </IconButton>
          <IconButton label="Change" data-cy="ai-key-edit" onClick={onEdit}>
            <Pencil />
          </IconButton>
          <IconButton label="Remove" data-cy="ai-key-remove" disabled={busy} onClick={onRemove}>
            <Trash2 />
          </IconButton>
        </div>
      </div>
      {saved.favoriteModels.length > 0 && (
        <ul aria-label={`Starred models of ${title}`} className="flex flex-wrap gap-1.5">
          {saved.favoriteModels.map((model) => {
            const current = model === saved.model
            const used = today.find((u) => u.model === model)
            const note = usageNote(used)
            return (
              <li key={model} className="max-w-full">
                <button
                  type="button"
                  data-cy="ai-favorite"
                  aria-pressed={current}
                  disabled={busy || current}
                  onClick={() => onModel(model)}
                  className={cn(
                    "max-w-full break-all rounded-md border px-2 py-1 text-left text-[13px]",
                    current ? "border-line-strong bg-subtle font-medium" : "text-fg-muted hover:border-line-strong hover:text-fg",
                  )}
                >
                  {model}
                  {note && <span className={cn("font-normal", used?.limitedAt ? "text-warn" : "text-fg-faint")}> · {note}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {children}
    </li>
  )
}

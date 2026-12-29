import { useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { useAiStatus, useCan } from "../../hooks/useAi"
import type { AiFeature } from "../../types/ai.types"
import { cn } from "../../utils/cn"
import { Notice } from "../shared/Display"
import { Skeleton } from "../shared/States"

/**
 * Shows an AI feature when it can be used, and otherwise says why not and what to do about it.
 * A feature that has been open stays open: the answer that used the last token must not vanish with it.
 */
export function AiGate({ feature, className, children }: { feature: AiFeature; className?: string; children: ReactNode }) {
  const status = useAiStatus(feature)
  const isAdmin = useCan("ai.managekeys")
  const s = status.data
  const usable = Boolean(s?.available) && s?.credits?.balance !== 0
  const [opened, setOpened] = useState(usable)
  if (usable && !opened) setOpened(true)
  if (status.loading)
    return (
      <div className={cn("space-y-2", className)}>
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    )
  if (usable) return children

  const [title, about] = !s
    ? ["AI could not be reached.", status.error]
    : !s.storageReady
      ? ["AI is not switched on.", "This server cannot store AI keys yet. Whoever runs it has to set AI_KEYS_SECRET first."]
      : s.available
        ? ["You have no AI tokens left.", "Ask an admin for more, or add your own API key. Requests on your own key are never counted."]
        : s.unreadable
          ? [
              "The saved AI key can’t be read.",
              isAdmin
                ? "It was saved with a different AI_KEYS_SECRET than this server has. Set that secret on this server, or enter the key again."
                : "Ask an admin to enter it again, or add your own API key.",
            ]
          : [
              "AI is not switched on yet.",
              isAdmin ? "Add an API key for everyone, or one only for you." : "Add your own API key from Anthropic, OpenAI, Google or Ollama to use it.",
            ]
  return (
    <>
      <div className={className}>
        <Notice>
          <b className="font-semibold">{title}</b>
          <p className="mt-1 text-fg-muted">{about} Everything else works without it.</p>
          {s?.storageReady && (
            <Link to="/settings" data-cy="ai-open-settings" className="mt-2 inline-block font-medium text-link hover:underline">
              Open AI settings
            </Link>
          )}
        </Notice>
      </div>
      {opened && children}
    </>
  )
}

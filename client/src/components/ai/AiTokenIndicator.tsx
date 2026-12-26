import { Coins } from "lucide-react"
import { Link } from "react-router-dom"
import { useAiStatus } from "../../hooks/useAi"
import { cn } from "../../utils/cn"
import { compact, tokens } from "../../utils/numbers"
import { Tip } from "../shared/Tip"

/** What is left to spend. Nothing is shown when nothing is counted: on a personal key, or with metering off. */
export function AiTokenIndicator() {
  const balance = useAiStatus().data?.credits?.balance
  if (balance === undefined) return null
  return (
    <Tip text={balance > 0 ? `${tokens(balance)} left for AI` : "You have no AI tokens left"}>
      <Link
        to="/settings"
        data-cy="ai-tokens"
        aria-label={`AI tokens left: ${balance}`}
        className={cn(
          "tabular inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium hover:bg-hover",
          balance > 0 ? "text-fg-muted" : "text-warn",
        )}
      >
        <Coins className="size-4" aria-hidden />
        {compact(balance)}
      </Link>
    </Tip>
  )
}

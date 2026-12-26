import { useState } from "react"
import { useAiCredits, useAiStatus } from "../../hooks/useAi"
import type { AiCreditEntry } from "../../types/ai.types"
import { cn } from "../../utils/cn"
import { fullDate } from "../../utils/formatDate"
import { count, tokens } from "../../utils/numbers"
import { Button } from "../shared/Button"
import { ConfirmDialog } from "../shared/Modal"
import { Pagination } from "../shared/Navigation"
import { QueryState, Skeleton } from "../shared/States"
import { featureLabel } from "./aiText"
import { SettingsCard } from "./SettingsCard"

const describe = (e: AiCreditEntry) =>
  e.type === "usage" ? featureLabel(e.feature) : (e.note ?? (e.type === "grant" ? "Added by an admin" : "Taken back by an admin"))

export function AiTokensCard() {
  const { balance, history, clear } = useAiCredits()
  const status = useAiStatus()
  const [clearing, setClearing] = useState(false)
  if (balance.data && !balance.data.metered && history.items.length === 0) return null
  return (
    <SettingsCard
      title="Your tokens"
      about="Tokens pay for AI on the app’s shared key. A question uses a few thousand, and a model draft or a review more. A request that fails costs nothing."
    >
      <QueryState loading={balance.loading} error={balance.error} onRetry={balance.refresh} skeleton={<Skeleton className="h-12" />}>
        <p>
          <span className="tabular text-2xl font-semibold tracking-tight" data-cy="ai-balance">
            {count(balance.data?.balance ?? 0)}
          </span>{" "}
          <span className="text-fg-muted">left</span>
        </p>
        <p className="text-fg-muted">
          {balance.data?.metered === false
            ? "Tokens are not being counted right now."
            : status.data?.source === "user"
              ? "You are using your own key, so none of these are being spent."
              : balance.data?.balance === 0
                ? "Ask an admin for tokens, or add your own key above."
                : null}
        </p>
      </QueryState>
      {history.items.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">History</h3>
            <Button size="sm" variant="ghost" data-cy="ai-history-clear" onClick={() => setClearing(true)}>
              Clear history
            </Button>
          </div>
          <ul className="divide-y border-y">
            {history.items.map((e) => (
              <li key={e.id} className="flex items-baseline justify-between gap-4 py-2">
                <span className="min-w-0 break-words">
                  {describe(e)} <span className="text-[13px] text-fg-faint">{fullDate(e.createdAt)}</span>
                </span>
                <span className={cn("tabular shrink-0", e.amount > 0 && "text-ok")}>
                  {e.amount > 0 ? "+" : ""}
                  {count(e.amount)}
                </span>
              </li>
            ))}
          </ul>
          <Pagination meta={history.meta} onChange={history.goToPage} />
        </div>
      )}
      <ConfirmDialog
        open={clearing}
        onClose={() => setClearing(false)}
        onConfirm={() => {
          clear.run()
          setClearing(false)
        }}
        title="Clear your history?"
        description={`${tokens(balance.data?.balance ?? 0)} stay in your balance. Only the list is emptied, and it cannot be brought back here.`}
        confirmLabel="Clear history"
        danger
      />
    </SettingsCard>
  )
}

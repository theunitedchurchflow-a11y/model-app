import { useState } from "react"
import { useAiCreditsAdmin } from "../../hooks/useAi"
import { useDebounce } from "../../hooks/useDebounce"
import type { AiCreditAccount } from "../../types/ai.types"
import { count } from "../../utils/numbers"
import { Button } from "../shared/Button"
import { Input, Switch } from "../shared/Field"
import { ConfirmDialog } from "../shared/Modal"
import { Pagination } from "../shared/Navigation"
import { QueryState, Skeleton } from "../shared/States"
import { Figures } from "./Figures"
import { GrantTokensDialog } from "./GrantTokensDialog"
import { SettingsCard } from "./SettingsCard"

export function AiTokensAdminCard() {
  const [search, setSearch] = useState("")
  const { summary, accounts, setMetering } = useAiCreditsAdmin(useDebounce(search.trim()))
  const [granting, setGranting] = useState<AiCreditAccount | null>(null)
  const [stopping, setStopping] = useState(false)
  const s = summary.data
  return (
    <SettingsCard
      title="Tokens"
      about="Each person spends their own balance on the shared key. New accounts start at zero, so AI is closed to them until you give some."
    >
      <QueryState loading={summary.loading} error={summary.error} onRetry={summary.refresh} skeleton={<Skeleton className="h-20" />}>
        {s && (
          <>
            <Switch
              label="Count tokens"
              hint="When this is off, everyone with an account can use the shared key without a limit."
              checked={s.metered}
              disabled={setMetering.loading}
              onChange={(on) => (on ? setMetering.run(true) : setStopping(true))}
              data-cy="ai-metering"
            />
            <Figures
              items={[
                { label: "Used this month", value: count(s.usedThisMonth) },
                { label: "Given this month", value: count(s.givenThisMonth) },
                { label: "Left in all balances", value: count(s.totalBalance) },
              ]}
            />
          </>
        )}
      </QueryState>
      <Input
        aria-label="Search people"
        data-cy="ai-accounts-search"
        placeholder="Search by name or email"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <QueryState
        loading={accounts.loading}
        error={accounts.error}
        onRetry={accounts.refresh}
        empty={accounts.items.length === 0}
        skeleton={<Skeleton className="h-32" />}
        whenEmpty={<p className="text-fg-muted">Nobody matches.</p>}
      >
        <ul className="divide-y border-y">
          {accounts.items.map((a) => (
            <li key={a.userId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
              <span className="min-w-0">
                <span className="block truncate font-medium">{a.name}</span>
                <span className="block truncate text-[13px] text-fg-muted">{a.email}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className="tabular">{count(a.balance)}</span>
                <Button size="sm" data-cy="ai-grant" onClick={() => setGranting(a)}>
                  Change
                </Button>
              </span>
            </li>
          ))}
        </ul>
        <Pagination meta={accounts.meta} onChange={accounts.goToPage} />
      </QueryState>
      <GrantTokensDialog account={granting} onClose={() => setGranting(null)} />
      <ConfirmDialog
        open={stopping}
        onClose={() => setStopping(false)}
        onConfirm={() => {
          setMetering.run(false)
          setStopping(false)
        }}
        title="Stop counting tokens?"
        description="Anyone can create an account here, and each of them could then use your key without a limit, up to the request limit of 30 in 15 minutes. Balances are kept."
        confirmLabel="Stop counting"
        danger
      />
    </SettingsCard>
  )
}

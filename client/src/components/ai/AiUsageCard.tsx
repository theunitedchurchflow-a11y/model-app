import { useState } from "react"
import { useAiUsageReport } from "../../hooks/useAi"
import { count } from "../../utils/numbers"
import { Select } from "../shared/Field"
import { QueryState, Skeleton } from "../shared/States"
import { featureLabel } from "./aiText"
import { Figures } from "./Figures"
import { SettingsCard } from "./SettingsCard"

const ERRORS: Record<string, string> = {
  auth: "Key rejected",
  account: "Provider’s quota or plan",
  rate_limit: "Rate limit",
  invalid_request: "Model could not run it",
  refused: "AI declined",
  truncated: "Answer cut off",
  invalid_output: "Unusable answer",
  unavailable: "Provider not reachable",
  cancelled: "Stopped by the person",
}
const seconds = (ms: number | null) => (ms === null ? "–" : `${(ms / 1000).toFixed(1)} s`)

export function AiUsageCard() {
  const [days, setDays] = useState(30)
  const report = useAiUsageReport(days)
  const r = report.data
  return (
    <SettingsCard
      title="Usage"
      about="What ran on the shared keys. Requests on personal keys are not included, and what people ask is never stored."
      action={
        <Select aria-label="Period" data-cy="ai-usage-days" wrapperClassName="w-36" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[7, 30, 90].map((d) => (
            <option key={d} value={d}>
              Last {d} days
            </option>
          ))}
        </Select>
      }
    >
      <QueryState
        loading={report.loading}
        error={report.error}
        onRetry={report.refresh}
        empty={r?.totals.requests === 0}
        skeleton={<Skeleton className="h-32" />}
        whenEmpty={<p className="text-fg-muted">Nothing ran in this period.</p>}
      >
        {r && (
          <>
            <Figures
              items={[
                { label: "Requests", value: count(r.totals.requests) },
                { label: "Tokens", value: count(r.totals.tokens) },
                { label: "People", value: count(r.totals.people) },
                { label: "Failed", value: count(r.totals.failed) },
              ]}
            />
            <div className="scroll-slim overflow-x-auto">
              <table className="w-full min-w-[480px] text-left">
                <thead className="text-[13px] text-fg-muted">
                  <tr className="border-b">
                    <th className="py-2 font-medium">Feature</th>
                    {["Requests", "Failed", "Tokens", "Typical time"].map((h) => (
                      <th key={h} className="py-2 pl-4 text-right font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular divide-y">
                  {r.features.map((f) => (
                    <tr key={f.feature}>
                      <td className="py-2">{featureLabel(f.feature)}</td>
                      {[count(f.requests), count(f.failed), count(f.tokens), seconds(f.typicalMs)].map((v, i) => (
                        <td key={i} className="py-2 pl-4 text-right">
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {r.errors.length > 0 && (
              <p className="text-fg-muted">
                <b className="font-semibold text-fg">Why requests failed:</b>{" "}
                {r.errors.map((e) => `${ERRORS[e.kind] ?? "Other"} (${count(e.count)})`).join(", ")}
              </p>
            )}
          </>
        )}
      </QueryState>
    </SettingsCard>
  )
}

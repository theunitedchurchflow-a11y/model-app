import { useId } from "react"
import { workOf, type Facts } from "../../engine/flow"
import { useFlow } from "../../stores/flow.store"
import { cn } from "../../utils/cn"
import { compact, count } from "../../utils/numbers"

const SIZES = [100, 1_000, 10_000, 100_000, 1_000_000]
/** How long a trip takes and how fast rows are read, roughly. Only to give the numbers a feeling. */
const FEEL = [
  { upTo: 2_000, say: "You would not notice this." },
  { upTo: 50_000, say: "Still quick when one person asks. It adds up when many do." },
  { upTo: 500_000, say: "People would start to notice this." },
  { upTo: Infinity, say: "This would feel slow, and it keeps the database busy for everyone else." },
]
/** One trip, and one row that travels to the app, count like reading this many rows. */
const TRIP = 200
const SENT = 20

const MEASURES = [
  { key: "read", label: "Rows the database looks at" },
  { key: "sent", label: "Rows sent to the app" },
  { key: "trips", label: "Trips to the database" },
] as const

/** Each step of the bar is ten times more, or one row would not be seen beside a million. */
const width = (n: number, most: number) => `${Math.max(3, (Math.log10(n + 1) / Math.log10(most + 1)) * 100)}%`

/** How the work grows with the table, now and after following the advice. */
export function WorkMeter({ facts, better }: { facts: Facts; better: Facts | null }) {
  const { rows, setRows } = useFlow()
  const id = useId()
  const now = workOf(facts, rows)
  const then = better && workOf(better, rows)
  const feel = (w: typeof now) => FEEL.find((f) => w.read + w.sent * SENT + w.trips * TRIP <= f.upTo)!.say
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div>
        <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-[13px]">
          <span className="font-medium">If the table had</span>
          <span className="tabular font-semibold">{count(rows)} rows</span>
        </label>
        <input
          id={id}
          type="range"
          data-cy="flow-rows"
          min={0}
          max={SIZES.length - 1}
          step={1}
          value={SIZES.indexOf(rows)}
          aria-valuetext={`${count(rows)} rows`}
          onChange={(e) => setRows(SIZES[Number(e.target.value)])}
          className="mt-1 w-full accent-(--rel)"
        />
      </div>
      <dl className="space-y-2.5">
        {MEASURES.map(({ key, label }) => {
          const after = then && Math.round(then[key]) !== Math.round(now[key]) ? then[key] : null
          const isBetter = after !== null && after < now[key]
          const most = Math.max(now[key], then?.[key] ?? 0, key === "trips" ? 20 : rows)
          return (
            <div key={key}>
              <dt className="text-[13px] text-fg-muted">{label}</dt>
              <dd className="space-y-1">
                <Bar label={after !== null ? "Now" : undefined} value={now[key]} width={width(now[key], most)} tone={isBetter ? "bg-warn" : "bg-line-strong"} />
                {after !== null && <Bar label="After" value={after} width={width(after, most)} tone={isBetter ? "bg-ok" : "bg-line-strong"} />}
              </dd>
            </div>
          )
        })}
      </dl>
      <p>
        {feel(now)}
        {then && feel(then) !== feel(now) && <span className="text-fg-muted"> After the change: {feel(then)[0].toLowerCase() + feel(then).slice(1)}</span>}
      </p>
      <p className="text-[13px] text-fg-muted">An estimate from reading the code, not a measurement. The bars grow in steps of ten times.</p>
    </div>
  )
}

const Bar = ({ label, value, width, tone }: { label?: string | undefined; value: number; width: string; tone: string }) => (
  <div className="flex items-center gap-2">
    {label && <span className="w-11 shrink-0 text-[13px] text-fg-muted">{label}</span>}
    <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-subtle">
      <span className={cn("block h-full rounded-full transition-[width] duration-300", tone)} style={{ width }} />
    </span>
    <span className="tabular w-14 shrink-0 text-right text-[13px] font-medium">{value < 10_000 ? count(Math.round(value)) : compact(value)}</span>
  </div>
)

import { motion } from "framer-motion"
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react"
import { useEffect, useMemo, useRef } from "react"
import { LANES, valueWords, whenWords, worstOf, type Flow, type Lane, type Step } from "../../engine/flow"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import { useFlow } from "../../stores/flow.store"
import { cn } from "../../utils/cn"
import { Button, IconButton } from "../shared/Button"
import { Badge } from "../shared/Display"
import { Tabs } from "../shared/Navigation"
import { Tip } from "../shared/Tip"
import { LANE, LevelBadge } from "./parts"

const DETAIL = [
  { value: "all", label: "Every step" },
  { value: "database", label: "Only the database" },
] as const
const TOUCHES = /^(?:read|save|service)$/
/** Long enough to read a step while it plays. */
const PACE = 2600

const insideWords = (i: Step["inside"][number]) => (i.kind === "each" ? `For each of ${valueWords(i.text)}` : whenWords(i.text))

/** A request as a journey: each row is a step, and the arrow shows who asks whom. */
export function FlowSteps({ flow, onStep }: { flow: Flow; onStep: () => void }) {
  const { step, setStep, playing, setPlaying, onlyDatabase, setOnlyDatabase } = useFlow()
  const steps = useMemo(
    () => flow.steps.filter((s) => !onlyDatabase || (TOUCHES.test(s.kind) && (s.kind !== "service" || s.queries.length > 0))),
    [flow, onlyDatabase],
  )
  // A lane that nothing uses only takes space.
  const lanes = LANES.filter((l) => (l === "repository" && flow.steps.some((s) => s.repository)) || flow.steps.some((s) => s.from === l || s.to === l))
  const at = steps.findIndex((s) => s.id === step)
  const list = useRef<HTMLOListElement>(null)
  const still = useMediaQuery("(prefers-reduced-motion: reduce)")

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(
      () => {
        if (at + 1 < steps.length) setStep(steps[at + 1].id)
        else setPlaying(false)
      },
      at < 0 ? 0 : PACE,
    )
    return () => clearTimeout(timer)
  }, [playing, at, steps, setStep, setPlaying])
  useEffect(() => {
    if (step === null) return
    list.current?.querySelector(`[data-step="${step}"]`)?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" })
  }, [step, still])

  const go = (to: number) => {
    setPlaying(false)
    setStep(steps[Math.max(0, Math.min(steps.length - 1, to))]?.id ?? null)
  }
  const play = () => {
    if (at === steps.length - 1) setStep(null)
    setPlaying(!playing)
  }
  return (
    <section aria-label="Steps" className="@container">
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
        <Button size="sm" variant="primary" data-cy="flow-play" icon={playing ? <Pause className="size-4" /> : <Play className="size-4" />} onClick={play}>
          {playing ? "Pause" : at === steps.length - 1 ? "Play again" : "Play"}
        </Button>
        <IconButton label="Previous step" data-cy="flow-previous" disabled={at <= 0} onClick={() => go(at - 1)}>
          <ChevronLeft />
        </IconButton>
        <IconButton label="Next step" data-cy="flow-next" disabled={at === steps.length - 1} onClick={() => go(at + 1)}>
          <ChevronRight />
        </IconButton>
        {step !== null && (
          <IconButton label="Start again" data-cy="flow-reset" onClick={() => (setPlaying(false), setStep(null))}>
            <RotateCcw />
          </IconButton>
        )}
        <span className="tabular text-[13px] text-fg-muted">{at < 0 ? `${steps.length} steps` : `Step ${at + 1} of ${steps.length}`}</span>
        <Tabs
          look="segment"
          label="Steps to show"
          name="flow-detail"
          className="ml-auto"
          items={DETAIL}
          value={onlyDatabase ? "database" : "all"}
          onChange={(v) => setOnlyDatabase(v === "database")}
        />
      </div>
      <div className="sticky top-0 z-10 border-y bg-surface py-1.5 @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <span className="max-@3xl:hidden" />
        <ul className="flex px-2">
          {lanes.map((l) => (
            <li key={l} className="min-w-0 flex-1">
              <Tip text={LANE[l].about}>
                <span className="flex flex-col items-center gap-0.5 text-[11px] text-fg-muted [&_svg]:size-4">
                  {LANE[l].icon}
                  <span className="max-w-full truncate max-@md:sr-only">{LANE[l].label}</span>
                </span>
              </Tip>
            </li>
          ))}
        </ul>
      </div>
      <ol ref={list} className="pb-10">
        {steps.map((s, i) => {
          const before = steps[i - 1]?.inside.map((x) => x.text).join() ?? ""
          const isNew = s.inside.length > 0 && s.inside.map((x) => x.text).join() !== before
          return (
            <li key={s.id} data-step={s.id} className={cn(s.inside.length > 0 && "bg-subtle/60")}>
              {isNew && (
                <p className="flex flex-wrap gap-x-3 px-4 pt-2 text-[13px] font-medium">
                  {s.inside.map((x, n) => (
                    <span key={n} className={x.kind === "each" ? "text-warn" : "text-fg-muted"}>
                      {insideWords(x)}
                    </span>
                  ))}
                </p>
              )}
              <button
                type="button"
                data-cy={`flow-step-${s.id}`}
                aria-pressed={step === s.id}
                onClick={() => {
                  setPlaying(false)
                  setStep(s.id)
                  onStep()
                }}
                className={cn(
                  "grid w-full items-center border-b border-l-2 border-l-transparent text-left hover:bg-hover @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]",
                  step === s.id && "border-l-rel bg-surface",
                )}
              >
                <span className="flex min-w-0 gap-2.5 py-2.5 pl-3.5 pr-3 max-@3xl:pb-0">
                  <span className="tabular mt-px w-5 shrink-0 text-right text-[13px] text-fg-faint">{s.id + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("break-words", s.kind === "memory" && "text-fg-muted")}>{s.say}</span>
                    <span className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
                      {s.repository && s.kind !== "service" && (
                        <span className="break-all font-mono text-xs text-fg-muted">
                          {s.repository.name}.{s.repository.method}
                        </span>
                      )}
                      {s.status && <Badge tone="danger">{s.status}</Badge>}
                      {s.findings.length > 0 && <LevelBadge level={worstOf(s.findings)} />}
                    </span>
                  </span>
                </span>
                <Journey step={s} lanes={lanes} active={step === s.id} still={still} />
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const TONE: Record<Step["kind"], { line: string; dot: string }> = {
  send: { line: "border-line-strong", dot: "bg-fg-muted" },
  check: { line: "border-line-strong", dot: "bg-fg-muted" },
  read: { line: "border-rel-line", dot: "bg-rel" },
  service: { line: "border-rel-line", dot: "bg-rel" },
  track: { line: "border-line-strong border-dashed", dot: "bg-fg-muted" },
  save: { line: "border-key", dot: "bg-key" },
  stop: { line: "border-danger border-dashed", dot: "bg-danger" },
  memory: { line: "border-line-strong", dot: "bg-fg-muted" },
  answer: { line: "border-ok", dot: "bg-ok" },
}

/** The arrow of one step across the lanes. A question to the database comes back with an answer. */
function Journey({ step, lanes, active, still }: { step: Step; lanes: Lane[]; active: boolean; still: boolean }) {
  const centre = (l: Lane) => ((lanes.indexOf(l) + 0.5) / lanes.length) * 100
  const [from, to] = [centre(step.from), centre(step.to)]
  const [left, right] = [Math.min(from, to), Math.max(from, to)]
  const { line, dot } = TONE[step.kind]
  const comesBack = step.to === "database" || step.kind === "check"
  const path = comesBack ? [from, to, from] : [from, to]
  return (
    <span aria-hidden className="relative block h-11 self-stretch px-2 @3xl:h-auto @3xl:min-h-11">
      <span className="absolute inset-x-2 inset-y-0">
        {lanes.map((l) => (
          <span key={l} className="absolute inset-y-0 border-l border-line" style={{ left: `${centre(l)}%` }} />
        ))}
        {from === to ? (
          <span className={cn("absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 bg-surface", line)} style={{ left: `${from}%` }} />
        ) : (
          <>
            <span className={cn("absolute top-1/2 border-t-2", line, comesBack && "-mt-1")} style={{ left: `${left}%`, width: `${right - left}%` }} />
            <Head at={to} right={to > from} line={line} className={comesBack ? "-mt-1" : ""} />
            {comesBack && (
              <>
                <span className={cn("absolute top-1/2 mt-1.5 border-t border-dashed", line)} style={{ left: `${left}%`, width: `${right - left}%` }} />
                <Head at={from} right={from > to} line={line} className="mt-1.5" />
              </>
            )}
            {/* The repository stands in between, and passes the question on. */}
            {step.repository && step.to === "database" && step.kind === "read" && (
              <span
                className={cn("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-surface", line)}
                style={{ left: `${centre("repository")}%` }}
              />
            )}
          </>
        )}
        {active && !still && from !== to && (
          <motion.span
            className={cn("absolute top-1/2 -ml-1.5 -mt-1.5 size-3 rounded-full shadow-card", dot)}
            initial={{ left: `${from}%` }}
            animate={{ left: path.map((p) => `${p}%`) }}
            transition={{ duration: comesBack ? 1.8 : 1, ease: "easeInOut", repeat: Infinity, repeatDelay: 0.8 }}
          />
        )}
      </span>
    </span>
  )
}

const Head = ({ at, right, line, className }: { at: number; right: boolean; line: string; className: string }) => (
  <span className={cn("absolute top-1/2 block", className)} style={{ left: `${at}%` }}>
    <span
      className={cn("absolute size-2 -translate-y-[3px] border-r-2 border-t-2 !border-solid", line, right ? "-translate-x-2 rotate-45" : "rotate-[225deg]")}
    />
  </span>
)

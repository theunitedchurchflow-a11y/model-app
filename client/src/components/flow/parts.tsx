import { AppWindow, Database, Gauge, Library, MessagesSquare, Mail, ShieldCheck, Signpost } from "lucide-react"
import type { ReactNode } from "react"
import type { Finding, Lane, Level } from "../../engine/flow"
import { cn } from "../../utils/cn"
import { Badge } from "../shared/Display"
import { FixView } from "./FixView"

export const LANE: Record<Lane, { label: string; icon: ReactNode; about: string }> = {
  app: { label: "App", icon: <AppWindow />, about: "The website or the phone app. It sends a request and waits for the answer." },
  controller: {
    label: "Controller",
    icon: <Signpost />,
    about: "The front door. It matches the address to a method, and passes the request on. It does no work itself.",
  },
  mediator: { label: "MediatR", icon: <Mail />, about: "The post office. It reads the type of the request, and brings it to the one handler for it." },
  validator: { label: "Validator", icon: <ShieldCheck />, about: "Checks that the request is filled in correctly, before anything else is done." },
  handler: { label: "Handler", icon: <MessagesSquare />, about: "Does the work, step by step. Each request has its own handler." },
  repository: { label: "Repository", icon: <Library />, about: "The librarian of one table. The handler asks it for rows, and it knows how to get them." },
  database: { label: "Database", icon: <Database />, about: "Where the rows are kept. A trip to it takes far longer than anything done in memory." },
}

export const LEVEL: Record<Level, { label: string; tone: "danger" | "warn" | "neutral"; dot: string }> = {
  slow: { label: "Slow", tone: "danger", dot: "bg-danger" },
  watch: { label: "Worth a look", tone: "warn", dot: "bg-warn" },
  tip: { label: "Small win", tone: "neutral", dot: "bg-line-strong" },
}

export const LevelBadge = ({ level }: { level: Level | null }) =>
  level ? <Badge tone={LEVEL[level].tone}>{LEVEL[level].label}</Badge> : <Badge tone="ok">Looks fine</Badge>

export const LevelDot = ({ level }: { level: Level | null }) =>
  level && level !== "tip" ? <span role="img" aria-label={LEVEL[level].label} className={cn("size-1.5 shrink-0 rounded-full", LEVEL[level].dot)} /> : null

export const KIND = {
  command: { label: "Command", about: "It changes something: adds, edits or deletes.", many: "Change something: add, edit or delete." },
  query: { label: "Query", about: "It only reads. Nothing is changed.", many: "Only read. Nothing is changed." },
} as const

/** Code in a box. Long lines wrap, because the panel is narrow. */
export const CodeText = ({ children, className }: { children: ReactNode; className?: string }) => (
  <pre
    className={cn(
      "scroll-slim overflow-x-auto whitespace-pre-wrap break-words rounded-lg border bg-subtle p-3 font-mono text-[12.5px] leading-relaxed",
      className,
    )}
  >
    <code>{children}</code>
  </pre>
)

export function FindingCard({ finding, onGo }: { finding: Finding; onGo?: (() => void) | undefined }) {
  return (
    <article className="rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <LevelBadge level={finding.level} />
        <h4 className="min-w-0 flex-1 basis-40 font-medium">{finding.title}</h4>
        {onGo && (
          <button type="button" data-cy="finding-go" className="text-[13px] font-medium text-link hover:underline" onClick={onGo}>
            Show where
          </button>
        )}
      </div>
      <p className="mt-1.5 text-fg-muted">{finding.why}</p>
      {finding.better && (
        <div className="mt-2.5 space-y-2">
          {finding.better.map((fix, i) => (
            <FixView key={i} fix={fix} />
          ))}
        </div>
      )}
      {finding.check && (
        <p className="mt-2 flex gap-2 text-[13px] text-fg-muted">
          <Gauge className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            <b className="font-medium text-fg">Check first. </b>
            {finding.check}
          </span>
        </p>
      )}
    </article>
  )
}

export const Heading = ({ children, className }: { children: ReactNode; className?: string }) => (
  <h3 className={cn("text-[13px] font-semibold", className)}>{children}</h3>
)

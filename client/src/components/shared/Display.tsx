import type { ReactNode } from "react"
import { cn } from "../../utils/cn"

type Tone = "neutral" | "key" | "rel" | "danger" | "warn" | "ok"
const TONE: Record<Tone, string> = {
  neutral: "bg-subtle text-fg-muted",
  key: "bg-key-soft text-key",
  rel: "bg-rel-soft text-rel",
  danger: "bg-danger-soft text-danger",
  warn: "bg-warn-soft text-warn",
  ok: "bg-ok-soft text-ok",
}

export const Badge = ({ tone = "neutral", mono = false, className, children }: { tone?: Tone; mono?: boolean; className?: string; children: ReactNode }) => (
  <span className={cn("inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-px text-xs font-medium", TONE[tone], mono && "font-mono", className)}>
    {children}
  </span>
)

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <path
          d="M9 7h4a4 4 0 0 1 4 4v7M13.5 21l3.5-4 3.5 4M17 17v4"
          fill="none"
          stroke="var(--rel-line)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="2.5" y="3" width="8" height="8" rx="2" fill="var(--key)" />
      </svg>
      {!compact && "RelateDB"}
    </span>
  )
}

export const Code = ({ children, className }: { children: ReactNode; className?: string }) => (
  <code className={cn("rounded bg-subtle px-1 py-px font-mono text-[0.92em]", className)}>{children}</code>
)

/** A calm box for something the reader should notice. */
export function Notice({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex gap-2.5 rounded-lg px-3 py-2.5 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0", TONE[tone], className)}>
      {icon}
      <div className="min-w-0 flex-1 text-fg">{children}</div>
    </div>
  )
}

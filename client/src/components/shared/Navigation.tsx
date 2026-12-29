import { ChevronLeft, ChevronRight } from "lucide-react"
import type { KeyboardEvent, ReactNode } from "react"
import type { PaginationMeta } from "../../types/api.types"
import { cn } from "../../utils/cn"
import { IconButton } from "./Button"

export interface TabItem<T extends string> {
  value: T
  label: string
  icon?: ReactNode
  badge?: ReactNode
}

interface TabsProps<T extends string> {
  items: readonly TabItem<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  name: string
  className?: string
  /** `underline` heads a panel; `segment` is a compact switch. */
  look?: "underline" | "segment"
}

/** Tabs with arrow-key movement. The panel they control is labelled by the caller. */
export function Tabs<T extends string>({ items, value, onChange, label, name, className, look = "underline" }: TabsProps<T>) {
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0
    if (!step) return
    e.preventDefault()
    const index = items.findIndex((i) => i.value === value)
    const next = items[(index + step + items.length) % items.length]
    onChange(next.value)
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus()
  }
  return (
    // The tabs inside take the focus; this element only listens for arrow keys on their behalf.
    <div
      role="tablist"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={move}
      className={cn(
        "scroll-slim flex min-w-0 overflow-x-auto overflow-y-hidden",
        look === "segment" ? "gap-0.5 rounded-lg bg-subtle p-0.5" : "gap-1 border-b",
        className,
      )}
    >
      {items.map((item) => {
        const active = item.value === value
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={item.label}
            title={item.icon && look === "segment" ? item.label : undefined}
            tabIndex={active ? 0 : -1}
            data-value={item.value}
            data-cy={`${name}-${item.value}`}
            onClick={() => onChange(item.value)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-medium transition-colors [&_svg]:size-4",
              look === "segment" ? "h-7 rounded-md px-2.5" : "-mb-px h-9 border-b-2 border-transparent px-2.5",
              active ? (look === "segment" ? "bg-surface text-fg shadow-card" : "border-fg text-fg") : "text-fg-muted hover:text-fg",
            )}
          >
            {item.icon}
            <span className={item.icon && look === "segment" ? (active ? "max-lg:hidden" : "max-[1200px]:hidden") : ""}>{item.label}</span>
            {item.badge}
          </button>
        )
      })}
    </div>
  )
}

export function Pagination({ meta, onChange }: { meta: PaginationMeta | null; onChange: (page: number) => void }) {
  if (!meta || meta.totalPages <= 1) return null
  return (
    <nav aria-label="Pages" className="flex items-center justify-center gap-2">
      <IconButton label="Previous page" data-cy="page-previous" disabled={!meta.hasPrev} onClick={() => onChange(meta.page - 1)}>
        <ChevronLeft />
      </IconButton>
      <span className="tabular text-[13px] text-fg-muted">
        Page {meta.page} of {meta.totalPages}
      </span>
      <IconButton label="Next page" data-cy="page-next" disabled={!meta.hasNext} onClick={() => onChange(meta.page + 1)}>
        <ChevronRight />
      </IconButton>
    </nav>
  )
}

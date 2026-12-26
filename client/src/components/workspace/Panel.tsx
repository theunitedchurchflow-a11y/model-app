import { X } from "lucide-react"
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react"
import { cn } from "../../utils/cn"
import { storage } from "../../utils/storage"
import { IconButton } from "../shared/Button"

/** In pixels. `share` is the most that a panel may take of the window, so that the middle always keeps room. */
const SIZE = {
  left: { usual: 256, least: 224, share: 0.3 },
  right: { usual: 380, least: 280, share: 0.45 },
}
const STEP = 16

interface PanelProps {
  side: "left" | "right"
  open: boolean
  label: string
  onClose: () => void
  children: ReactNode
}

/** Beside the canvas on a wide screen, where its edge can be dragged. Over the canvas on a narrow one. */
export function Panel({ side, open, label, onClose, children }: PanelProps) {
  const { usual, least, share } = SIZE[side]
  const key = `rdb-panel-${side}`
  const [width, setWidth] = useState(() => Math.max(least, Number(storage.get(key)) || usual))
  const [dragging, setDragging] = useState(false)
  const panel = useRef<HTMLElement>(null)
  /** Where the pointer took hold, how wide the panel was then, and how wide it is by now. */
  const held = useRef<{ x: number; width: number; now: number } | null>(null)
  if (!open) return null

  const most = () => Math.max(least, Math.floor(window.innerWidth * share))
  /** What is on screen, which is less than `width` when the window became smaller. */
  const shown = () => panel.current?.offsetWidth ?? width
  const within = (next: number) => Math.round(Math.min(most(), Math.max(least, next)))
  const keep = (next: number) => {
    setWidth(within(next))
    storage.set(key, String(within(next)))
  }
  const reset = () => {
    setWidth(usual)
    storage.remove(key)
  }
  /** Moving away from the middle makes the left panel smaller and the right one larger. */
  const towards = side === "left" ? 1 : -1

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    held.current = { x: e.clientX, width: shown(), now: shown() }
    setDragging(true)
  }
  const onPointerMove = (e: PointerEvent) => {
    if (!held.current) return
    held.current.now = within(held.current.width + (e.clientX - held.current.x) * towards)
    setWidth(held.current.now)
  }
  const letGo = () => {
    if (!held.current) return
    // A click alone changes nothing.
    if (held.current.now !== held.current.width) keep(held.current.now)
    held.current = null
    setDragging(false)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const next = {
      ArrowLeft: () => keep(shown() - STEP * towards),
      ArrowRight: () => keep(shown() + STEP * towards),
      Home: () => keep(least),
      End: () => keep(most()),
      Enter: reset,
    }[e.key]
    if (!next) return
    e.preventDefault()
    next()
  }

  return (
    <aside
      ref={panel}
      aria-label={label}
      style={{ "--panel": `${width}px`, "--panel-most": `max(${least}px, ${share * 100}vw)` } as CSSProperties}
      className={cn(
        "relative flex min-h-0 shrink-0 flex-col break-words bg-surface max-lg:absolute max-lg:inset-y-0 max-lg:z-20 max-lg:shadow-pop lg:w-(--panel) lg:max-w-(--panel-most)",
        side === "left" ? "max-lg:left-0 max-lg:w-64 border-r" : "max-lg:right-0 max-lg:w-[380px] max-lg:max-w-full border-l",
      )}
    >
      <IconButton label={`Close ${label.toLowerCase()}`} data-cy={`close-${side}`} className="absolute right-2 top-2 z-10 lg:hidden" onClick={onClose}>
        <X />
      </IconButton>
      {children}
      {/* A separator that can be moved takes the focus and the arrow keys, which this rule does not know. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        role="separator"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={`Width of ${label.toLowerCase()}`}
        aria-valuenow={Math.min(width, most())}
        aria-valuemin={least}
        aria-valuemax={most()}
        title="Drag to change the width. Double-click for the usual width."
        data-cy={`resize-${side}`}
        className={cn(
          "group absolute inset-y-0 z-20 flex w-2.5 cursor-col-resize touch-none justify-center outline-none max-lg:hidden",
          side === "left" ? "-right-[5.5px]" : "-left-[5.5px]",
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onLostPointerCapture={letGo}
        onDoubleClick={reset}
        onKeyDown={onKeyDown}
      >
        <span className={cn("w-0.5 transition-colors group-hover:bg-link group-focus-visible:bg-link", dragging && "bg-link")} />
      </div>
    </aside>
  )
}

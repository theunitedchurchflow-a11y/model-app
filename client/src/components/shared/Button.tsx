import { LoaderCircle } from "lucide-react"
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react"
import { cn } from "../../utils/cn"
import { Tip } from "./Tip"

type Variant = "primary" | "secondary" | "ghost" | "danger"
type Size = "sm" | "md"

const VARIANT: Record<Variant, string> = {
  primary: "bg-ink text-on-ink hover:bg-ink-hover",
  secondary: "border bg-surface text-fg hover:bg-subtle hover:border-line-strong",
  ghost: "text-fg-muted hover:bg-hover hover:text-fg",
  danger: "bg-danger text-surface hover:opacity-90 dark:text-canvas",
}
const SIZE: Record<Size, string> = { sm: "h-8 gap-1.5 px-2.5 text-[13px]", md: "h-9 gap-2 px-3.5" }

export const buttonClass = (variant: Variant = "secondary", size: Size = "md", extra?: string): string =>
  cn(
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
    VARIANT[variant],
    SIZE[size],
    extra,
  )

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
  ref?: Ref<HTMLButtonElement>
}

export function Button({ variant = "secondary", size = "md", loading = false, icon, className, children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass(variant, size, className)} {...rest}>
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  /** Shown in the tooltip after the label, such as `Ctrl+Z`. */
  hint?: string
  active?: boolean
  ref?: Ref<HTMLButtonElement>
}

/** An icon alone always carries a name: read out by screen readers and shown as a tooltip. */
export function IconButton({ label, hint, active = false, className, children, type = "button", ...rest }: IconButtonProps) {
  return (
    <Tip text={hint ? `${label} (${hint})` : label}>
      <button
        type={type}
        aria-label={label}
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4",
          active && "bg-hover text-fg",
          className,
        )}
        {...rest}
      >
        {children}
      </button>
    </Tip>
  )
}

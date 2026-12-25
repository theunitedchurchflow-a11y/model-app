import { CircleAlert, LoaderCircle } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { cn } from "../../utils/cn"
import { Button } from "./Button"

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("animate-pulse rounded-md bg-hover", className)} />

export function EmptyState({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-10 text-center", className)}>
      {icon && <span className="mb-3 text-fg-faint [&_svg]:size-7 [&_svg]:stroke-[1.5]">{icon}</span>}
      <h3 className="font-semibold">{title}</h3>
      {children && <div className="mt-1 max-w-sm text-fg-muted">{children}</div>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry, className }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <EmptyState
      className={className ?? ""}
      icon={<CircleAlert />}
      title="That didn’t load"
      action={
        onRetry && (
          <Button data-cy="retry" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    >
      {message}
    </EmptyState>
  )
}

/** Shows after a few seconds, because a sleeping free server takes a while and silence looks like a failure. */
export function SlowNotice({ after = 4000 }: { after?: number }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), after)
    return () => clearTimeout(timer)
  }, [after])
  return (
    <p role="status" className="min-h-5 text-center text-[13px] text-fg-muted">
      {slow ? "The server is waking up. This can take up to a minute." : ""}
    </p>
  )
}

export function FullPageLoader() {
  return (
    <div className="grid h-full min-h-60 place-content-center justify-items-center gap-3">
      <LoaderCircle className="size-6 animate-spin text-fg-faint" aria-label="Loading" />
      <SlowNotice />
    </div>
  )
}

interface QueryStateProps {
  loading: boolean
  error: string | null
  empty?: boolean
  onRetry: () => void
  skeleton: ReactNode
  whenEmpty?: ReactNode
  children: ReactNode
}

export function QueryState({ loading, error, empty = false, onRetry, skeleton, whenEmpty, children }: QueryStateProps) {
  if (loading)
    return (
      <>
        {skeleton}
        <SlowNotice />
      </>
    )
  if (error) return <ErrorState message={error} onRetry={onRetry} />
  return empty ? whenEmpty : children
}

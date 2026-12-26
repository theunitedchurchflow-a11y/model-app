import type { ReactNode } from "react"

export function SettingsCard({ title, about, action, children }: { title: string; about?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0 max-w-2xl">
          <h2 className="text-base font-semibold">{title}</h2>
          {about && <p className="mt-0.5 text-fg-muted">{about}</p>}
        </div>
        {action}
      </header>
      <div className="space-y-5 px-5 pb-5">{children}</div>
    </section>
  )
}

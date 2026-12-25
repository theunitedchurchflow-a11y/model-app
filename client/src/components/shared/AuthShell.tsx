import type { ReactNode } from "react"
import { Logo } from "./Display"
import { ThemeToggle } from "./Layout"

const ROWS = [
  { name: "Ada Mensah", id: 1 },
  { name: "Ravi Shah", id: 2 },
  { name: "Mei Tan", id: 1 },
]

/** The sign-in frame. The picture beside the form is the product in miniature: two tables joined by equal values. */
export function AuthShell({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <div className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Logo />
          <ThemeToggle />
        </div>
        <main className="m-auto w-full max-w-sm py-10">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mb-6 mt-1 text-fg-muted">{lead}</p>
          {children}
        </main>
      </div>
      <aside aria-hidden className="hidden place-content-center gap-10 border-l bg-subtle p-10 lg:grid">
        <p className="max-w-md text-xl font-medium leading-snug tracking-tight">
          A relationship is two equal values in two tables. See them connect, and the rest makes sense.
        </p>
        <div className="relative w-[440px] font-mono text-[13px]">
          <div className="w-44 rounded-lg border bg-surface shadow-card">
            <p className="border-b px-3 py-2 font-sans font-semibold">Department</p>
            <p className="flex gap-4 bg-key-soft px-3 py-1.5">
              <b className="text-key">1</b> Engineering
            </p>
            <p className="flex gap-4 px-3 py-1.5">
              <b>2</b> Finance
            </p>
          </div>
          <div className="ml-auto mt-6 w-60 rounded-lg border bg-surface shadow-card">
            <p className="flex justify-between border-b px-3 py-2 font-sans">
              <b className="font-semibold">Employee</b> <span className="text-fg-muted">DepartmentId</span>
            </p>
            {ROWS.map((r) => (
              <p key={r.name} className={`flex justify-between px-3 py-1.5 ${r.id === 1 ? "bg-rel-soft" : ""}`}>
                {r.name} <b className={r.id === 1 ? "text-rel" : ""}>{r.id}</b>
              </p>
            ))}
          </div>
          <svg className="absolute inset-0 size-full" fill="none" stroke="var(--rel-line)" strokeWidth="1.75">
            <path className="edge-flow" d="M88 104 V 160 Q 88 172 100 172 H 200 M88 160 V 222 Q 88 234 100 234 H 200" />
          </svg>
        </div>
      </aside>
    </div>
  )
}

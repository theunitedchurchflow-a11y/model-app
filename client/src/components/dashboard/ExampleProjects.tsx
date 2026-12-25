import { LoaderCircle } from "lucide-react"
import { EXAMPLES, type Example } from "../../engine/examples"
import { DiagramThumb } from "../shared/DiagramThumb"

/** Opening one makes a copy of your own, so it can be changed freely. */
export function ExampleProjects({ starting, onOpen }: { starting: string | null; onOpen: (example: Example) => void }) {
  return (
    <section aria-labelledby="examples-title">
      <h2 id="examples-title" className="text-lg font-semibold tracking-tight">
        Example projects
      </h2>
      <p className="mb-3 text-fg-muted">Open one to get your own copy, filled with sample data.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {EXAMPLES.map((e) => (
          <button
            key={e.id}
            type="button"
            data-cy={`example-${e.id}`}
            disabled={starting !== null}
            onClick={() => onOpen(e)}
            className="group flex flex-col overflow-hidden rounded-xl border bg-surface text-left transition-colors hover:border-line-strong disabled:opacity-70"
          >
            <span className="relative block w-full border-b bg-canvas p-3">
              <DiagramThumb build={e.build} />
              {starting === e.id && <LoaderCircle aria-label="Opening" className="absolute right-3 top-3 size-5 animate-spin text-fg-muted" />}
            </span>
            <span className="block space-y-1 p-4">
              <span className="flex items-baseline justify-between gap-2">
                <b className="font-semibold group-hover:underline">{e.name}</b>
                <span className="tabular shrink-0 text-[13px] text-fg-faint">{e.models} models</span>
              </span>
              <span className="block text-fg-muted">{e.description}</span>
              <span className="block pt-1 text-[13px] text-rel">{e.teaches.join(", ")}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

import { lazy, Suspense, useMemo, useState } from "react"
import { codeText, generateCode, type CodeTarget } from "../../engine/codegen"
import type { ProjectDoc } from "../../engine/types"
import { Skeleton } from "../shared/States"

const CodeEditor = lazy(() => import("../code/CodeEditor"))
const LINE = 21

export function CodeDemo({ model, target, file: name }: { model: () => ProjectDoc; target: CodeTarget; file: string }) {
  const file = useMemo(() => generateCode(model(), target, null).find((f) => f.name === name), [model, target, name])
  const noted = useMemo(() => file?.lines.flatMap((l, i) => (l.note ? [i + 1] : [])) ?? [], [file])
  const [line, setLine] = useState<number | null>(noted[0] ?? null)
  if (!file) return null
  return (
    <div className="overflow-hidden rounded-lg border bg-surface">
      <div style={{ height: Math.min(420, file.lines.length * LINE + 36) }}>
        <Suspense fallback={<Skeleton className="m-4 h-3/4" />}>
          <CodeEditor
            value={codeText(file)}
            language={file.language}
            label={`${file.name}, read only`}
            notedLines={noted}
            activeLine={line}
            onLine={(n) => setLine(noted.findLast((x) => x <= n) ?? null)}
          />
        </Suspense>
      </div>
      <div className="flex min-h-14 items-start gap-3 border-t px-4 py-2.5" aria-live="polite">
        <span className="tabular shrink-0 font-mono text-[13px] leading-6 text-fg-faint">{line ? `Line ${line}` : ""}</span>
        <p className="flex-1">{line ? file.lines[line - 1].note : "Click a line to see what it does."}</p>
        <span className="flex shrink-0 gap-1">
          {noted.length > 1 && (
            <button
              type="button"
              data-cy="code-next-note"
              className="font-medium text-link hover:underline"
              onClick={() => setLine(noted[(noted.indexOf(line ?? -1) + 1) % noted.length])}
            >
              Next
            </button>
          )}
        </span>
      </div>
    </div>
  )
}

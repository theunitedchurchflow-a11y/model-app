import { useMemo } from "react"
import type { Fix } from "../../engine/flow"
import { cn } from "../../utils/cn"
import { aroundChanges, lineDiff } from "../../utils/lineDiff"
import { CopyButton } from "../shared/SqlBlock"

const LOOK = {
  same: { mark: " ", say: "", className: "text-fg-muted", part: "" },
  old: { mark: "−", say: "Take out: ", className: "bg-danger-soft", part: "bg-danger/30" },
  new: { mark: "+", say: "Put in: ", className: "bg-ok-soft", part: "bg-ok/30" },
}

/** A suggested change in the code of the project: what to take out, what to put in, and where. */
export function FixView({ fix }: { fix: Fix }) {
  const { lines, first } = useMemo(() => {
    const all = lineDiff(fix.before, fix.after)
    return { lines: aroundChanges(all), first: all.findIndex((l) => l.kind !== "same") }
  }, [fix])
  const file = fix.path?.slice(fix.path.lastIndexOf("/") + 1)
  return (
    <figure className="overflow-hidden rounded-lg border">
      <figcaption className="flex items-center min-h-9 gap-2 border-b bg-subtle py-1 pl-3 pr-1 text-[13px]">
        <span className="min-w-0 flex-1 break-words" title={fix.path}>
          {file ? (
            <>
              <b className="font-medium">{file}</b>
              {fix.before !== "" && <span className="text-fg-muted">, line {(fix.line ?? 1) + first}</span>}
            </>
          ) : (
            <b className="font-medium">The idea. Put your own names in.</b>
          )}
        </span>
        {fix.after !== "" && <CopyButton text={fix.after} label="Copy the new code" />}
      </figcaption>
      <pre className="overflow-hidden py-1.5 font-mono text-[12.5px] leading-relaxed">
        <code>
          {lines.map((l, i) =>
            typeof l === "number" ? (
              <span key={i} className="block px-3 text-fg-faint">
                … {l} {l === 1 ? "line" : "lines"} the same
              </span>
            ) : (
              <span key={i} className={cn("flex gap-2 px-3", LOOK[l.kind].className)}>
                <span aria-hidden className="w-2 shrink-0 select-none">
                  {LOOK[l.kind].mark}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                  <span className="sr-only">{LOOK[l.kind].say}</span>
                  {l.part ? (
                    <>
                      {l.text.slice(0, l.part[0])}
                      <span className={cn("rounded-xs", LOOK[l.kind].part)}>{l.text.slice(...l.part)}</span>
                      {l.text.slice(l.part[1])}
                    </>
                  ) : (
                    l.text || " "
                  )}
                </span>
              </span>
            ),
          )}
        </code>
      </pre>
      {fix.note && <p className="border-t px-3 py-2 text-[13px] text-fg-muted">{fix.note}</p>}
    </figure>
  )
}

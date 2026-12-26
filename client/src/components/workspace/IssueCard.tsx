import { CircleAlert, Info, TriangleAlert } from "lucide-react"
import type { Issue, Severity } from "../../engine/validate"
import { useCanEdit, useWorkspace } from "../../stores/workspace.store"
import { Button } from "../shared/Button"

const LOOK: Record<Severity, { icon: typeof Info; tone: string; name: string }> = {
  error: { icon: CircleAlert, tone: "text-danger", name: "Error" },
  warning: { icon: TriangleAlert, tone: "text-warn", name: "Warning" },
  info: { icon: Info, tone: "text-link", name: "Suggestion" },
}

/** One problem: what is wrong, why it matters, and fixes that happen only when chosen. */
export function IssueCard({ issue, onShow }: { issue: Issue; onShow?: () => void }) {
  const edit = useWorkspace((s) => s.edit)
  const fixes = useCanEdit() ? issue.fixes : []
  const { icon: Icon, tone, name } = LOOK[issue.severity]
  return (
    <article data-cy={`issue-${issue.severity}`} className="flex gap-3 rounded-lg border bg-surface p-3.5">
      <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-label={name} />
      <div className="min-w-0 flex-1 break-words">
        <h3 className="font-semibold">{issue.title}</h3>
        <p className="mt-1 text-fg-muted">{issue.explanation}</p>
        <p className="mt-1.5">{issue.suggestion}</p>
        {(fixes.length > 0 || onShow) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {fixes.map((fix) => (
              <Button
                key={fix.label}
                size="sm"
                data-cy="issue-fix"
                className="h-auto min-h-8 max-w-full whitespace-normal py-1 text-left wrap-anywhere"
                onClick={() => edit(fix.apply)}
              >
                {fix.label}
              </Button>
            ))}
            {onShow && (
              <Button size="sm" variant="ghost" data-cy="issue-show" onClick={onShow}>
                Show in diagram
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  )
}

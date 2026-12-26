import { CircleCheck } from "lucide-react"
import { useMemo } from "react"
import { checkAllRecords } from "../../engine/recordCheck"
import type { Issue } from "../../engine/validate"
import { useWorkspace } from "../../stores/workspace.store"
import { cn } from "../../utils/cn"
import { EmptyState } from "../shared/States"
import { DesignReview } from "./DesignReview"
import { IssueCard } from "./IssueCard"

const GROUPS = [
  { severity: "error", title: "Errors", about: "A database would refuse these, or store the wrong thing." },
  { severity: "warning", title: "Warnings", about: "These work, but often cause trouble later." },
  { severity: "info", title: "Suggestions", about: "Worth a look. They may be exactly what you want." },
] as const

interface IssuesViewProps {
  issues: Issue[]
  hasModels: boolean
  /** Limits the list to these models. */
  among?: ReadonlySet<string> | null
  className?: string
}

export function IssuesView({ issues, hasModels, among = null, className }: IssuesViewProps) {
  const select = useWorkspace((s) => s.select)
  const setView = useWorkspace((s) => s.setView)
  const doc = useWorkspace((s) => s.doc)
  const broken = useMemo(() => new Set([...checkAllRecords(doc).values()].flat().map((p) => p.rowId)).size, [doc])
  const records = broken > 0 && (
    <p>
      {broken} sample {broken === 1 ? "record breaks" : "records break"} a rule.{" "}
      <button type="button" data-cy="issues-records" className="font-medium text-link hover:underline" onClick={() => setView("data")}>
        See {broken === 1 ? "it" : "them"} in Data
      </button>
    </p>
  )
  const show = (issue: Issue) => {
    select(issue.relationshipId ? { kind: "relationship", id: issue.relationshipId } : { kind: "entity", id: issue.entityIds[0] })
    setView("diagram")
  }
  if (issues.length === 0)
    return (
      <div className={cn("scroll-slim overflow-y-auto", className)}>
        <EmptyState
          className={hasModels ? "" : "h-full justify-center"}
          icon={<CircleCheck />}
          title={hasModels ? (broken > 0 ? "The model is fine" : "No issues found") : "Nothing to check yet"}
          action={records || undefined}
        >
          {hasModels
            ? "Every key, type and relationship in this model fits together."
            : "Add models, and this page explains anything that does not fit together."}
        </EmptyState>
        {hasModels && (
          <div className="mx-auto max-w-3xl px-4 pb-6 sm:px-6">
            <DesignReview issues={issues} />
          </div>
        )}
      </div>
    )
  const listed = among ? issues.filter((i) => i.entityIds.some((id) => among.has(id))) : issues
  return (
    <div className={cn("scroll-slim overflow-y-auto", className)}>
      <div className="mx-auto max-w-3xl space-y-8 p-4 sm:p-6">
        <p className="text-fg-muted">Nothing is changed for you. Each fix is applied only when you choose it, and can be undone.</p>
        {records}
        {listed.length === 0 && <p>No issues for the models you searched for.</p>}
        {GROUPS.map(({ severity, title, about }) => {
          const found = listed.filter((i) => i.severity === severity)
          if (found.length === 0) return null
          return (
            <section key={severity} className="space-y-2.5">
              <header>
                <h2 className="text-base font-semibold">
                  {title} <span className="tabular font-normal text-fg-muted">({found.length})</span>
                </h2>
                <p className="text-fg-muted">{about}</p>
              </header>
              {found.map((issue) => (
                <IssueCard key={issue.id} issue={issue} {...(issue.relationshipId || issue.entityIds[0] ? { onShow: () => show(issue) } : {})} />
              ))}
            </section>
          )
        })}
        <DesignReview issues={issues} />
      </div>
    </div>
  )
}

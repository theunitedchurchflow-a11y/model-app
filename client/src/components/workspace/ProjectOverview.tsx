import { useMemo, useState } from "react"
import { factsAbout } from "../../engine/teach/steps"
import type { Issue } from "../../engine/validate"
import { useCanEdit, useWorkspace } from "../../stores/workspace.store"
import { Editable, Field, Textarea } from "../shared/Field"
import { Tabs } from "../shared/Navigation"
import { AskTutor } from "../teach/AskTutor"
import { IssueCard } from "./IssueCard"

const TABS = [
  { value: "about", label: "Project" },
  { value: "ask", label: "Ask" },
] as const

/** What the right panel shows when nothing is selected. */
export function ProjectOverview({ issues }: { issues: Issue[] }) {
  const { doc, projectId, description, describe, setView } = useWorkspace()
  const canEdit = useCanEdit()
  const [tab, setTab] = useState<"about" | "ask">("about")
  const facts = useMemo(() => (tab === "ask" ? factsAbout(doc, null) : ""), [doc, tab])
  const worst = issues.filter((i) => i.severity !== "info").slice(0, 3)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Tabs label="Project" name="project-tab" className="px-3 pt-1.5" items={TABS} value={tab} onChange={setTab} />
      {tab === "ask" ? (
        <AskTutor
          topic="model"
          facts={facts}
          key={projectId}
          suggestions={["Explain this model to me from the start", "Which table should I add to first, and why?", "Is any information stored twice?"]}
        />
      ) : (
        <div className="scroll-slim min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
          <section className="space-y-2.5">
            <h2 className="text-base font-semibold">Pick something to look at</h2>
            <p>
              <b className="font-medium">Click a line</b> <span className="text-fg-muted">to learn how that relationship works, one step at a time.</span>
            </p>
            <p>
              <b className="font-medium">Click a model</b> <span className="text-fg-muted">to {canEdit ? "edit" : "see"} its columns.</span>
            </p>
            {canEdit && (
              <p>
                <b className="font-medium">Drag from a column</b> <span className="text-fg-muted">to another model to connect them.</span>
              </p>
            )}
          </section>
          {worst.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-[13px] font-semibold">Needs attention</h3>
              {worst.map((i) => (
                <IssueCard key={i.id} issue={i} />
              ))}
              {issues.length > worst.length && (
                <button type="button" data-cy="all-issues" className="font-medium text-link hover:underline" onClick={() => setView("issues")}>
                  See all {issues.length}
                </button>
              )}
            </section>
          )}
          <Editable on={canEdit}>
            <Field label="Project notes">
              {(p) => (
                <Textarea
                  {...p}
                  data-cy="project-notes"
                  className="min-h-28"
                  placeholder={canEdit ? "What is this model for?" : "No notes"}
                  value={description}
                  maxLength={500}
                  onChange={(e) => describe({ description: e.target.value })}
                />
              )}
            </Field>
          </Editable>
        </div>
      )}
    </div>
  )
}

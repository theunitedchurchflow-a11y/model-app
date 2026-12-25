import { useMemo, useState } from "react"
import { factsAbout, summarise } from "../../engine/teach/steps"
import { relationshipType, titleOf, TYPE_LABEL } from "../../engine/model"
import type { Relationship } from "../../engine/types"
import type { Issue } from "../../engine/validate"
import { useWorkspace } from "../../stores/workspace.store"
import { Badge } from "../shared/Display"
import { Tabs } from "../shared/Navigation"
import { AskTutor } from "../teach/AskTutor"
import type { OpenView } from "../teach/StepVisual"
import { TeachPanel } from "../teach/TeachPanel"
import { RelationshipDetails } from "./RelationshipDetails"

const TABS = [
  { value: "learn", label: "How it works" },
  { value: "details", label: "Details" },
  { value: "ask", label: "Ask" },
] as const
type Tab = (typeof TABS)[number]["value"]

export function RelationshipInspector({ relationship: r, issues }: { relationship: Relationship; issues: Issue[] }) {
  const { doc, projectId, setView, setActiveRow } = useWorkspace()
  const [tab, setTab] = useState<Tab>("learn")
  const facts = useMemo(() => (tab === "ask" ? factsAbout(doc, r.id) : ""), [doc, r.id, tab])
  const type = relationshipType(r)
  const open: OpenView = (view, row) => {
    if (row) setActiveRow(row)
    setView(view)
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="px-4 pb-3 pt-4">
        <Badge tone="rel">{TYPE_LABEL[type]}</Badge>
        <h2 className="mt-1.5 text-base font-semibold">{titleOf(doc, r)}</h2>
        <p className="mt-0.5 text-fg-muted">{summarise(doc, r.id)}</p>
      </header>
      <Tabs label="Relationship" name="relationship-tab" className="px-3" items={TABS} value={tab} onChange={setTab} />
      {tab === "learn" && <TeachPanel key={r.id} doc={doc} relationshipId={r.id} onOpen={open} />}
      {tab === "details" && <RelationshipDetails key={r.id} relationship={r} issues={issues} />}
      {tab === "ask" && (
        <AskTutor
          topic="relationship"
          facts={facts}
          key={`${projectId}:${r.id}`}
          suggestions={[
            "Explain this with an everyday example",
            "When would I choose a different type of relationship here?",
            "What could go wrong with this design?",
          ]}
        />
      )}
    </div>
  )
}

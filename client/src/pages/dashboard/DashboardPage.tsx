import { FileUp, Plus, Sparkles } from "lucide-react"
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { ExampleProjects } from "../../components/dashboard/ExampleProjects"
import { ProjectList } from "../../components/dashboard/ProjectList"
import { ProgressCard } from "../../components/learn/ProgressCard"
import { Button } from "../../components/shared/Button"
import { PromptDialog } from "../../components/shared/Modal"
import { ImportDialog } from "../../components/workspace/ImportDialog"
import { useAuth } from "../../contexts/AuthContext"
import { emptyDoc, type ProjectDoc } from "../../engine/types"
import { useProgress } from "../../hooks/useProgress"
import { useCreateProject } from "../../hooks/useProjects"

const EMPTY = emptyDoc()

export default function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { byLesson } = useProgress()
  const create = useCreateProject()
  const [dialog, setDialog] = useState<"new" | "import" | "describe" | null>(null)
  /** Which button is waiting, so that only that one shows it. */
  const [starting, setStarting] = useState<string | null>(null)

  const start = async (from: string, name: string, doc: ProjectDoc, description = "") => {
    setStarting(from)
    try {
      const project = await create.runAsync({ name, description, doc })
      void navigate(`/project/${project.id}`)
    } catch {
      setStarting(null) // the message has been shown
    }
  }
  return (
    <div className="space-y-12">
      <section className="flex flex-wrap items-start justify-between gap-8">
        <div className="max-w-xl">
          <h1 className="text-2xl font-semibold tracking-tight">Welcome, {user?.name.split(" ")[0]}</h1>
          <p className="mt-1.5 text-fg-muted">
            Draw two models, connect them, and follow the rows from one to the other. The SQL and the code are written as you go.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" data-cy="new-project" icon={<Plus className="size-4" />} onClick={() => setDialog("new")}>
              Create new project
            </Button>
            <Button data-cy="import-project" icon={<FileUp className="size-4" />} onClick={() => setDialog("import")}>
              Import models
            </Button>
            <Button data-cy="describe-project" icon={<Sparkles className="size-4" />} onClick={() => setDialog("describe")}>
              Describe your app
            </Button>
          </div>
        </div>
        <ProgressCard byLesson={byLesson} />
      </section>
      <ProjectList onNew={() => setDialog("new")} />
      <ExampleProjects starting={starting} onOpen={(e) => void start(e.id, e.name, e.build(), e.description)} />
      <PromptDialog
        open={dialog === "new"}
        onClose={() => setDialog(null)}
        onSubmit={(name) => void start("new", name, EMPTY)}
        title="Create a project"
        label="Project name"
        hint="For example: Library, or Payroll."
        submitLabel="Create project"
        loading={starting === "new"}
      />
      <ImportDialog
        open={dialog === "import" || dialog === "describe"}
        startWith={dialog === "describe" ? "describe" : "code"}
        onClose={() => setDialog(null)}
        base={EMPTY}
        submitLabel="Create project"
        loading={starting === "import"}
        onImport={(doc, summary) => void start("import", summary === undefined ? "Imported models" : "Drafted models", doc, summary)}
      />
    </div>
  )
}

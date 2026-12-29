import {
  CircleAlert,
  ClipboardList,
  CloudCheck,
  CloudUpload,
  Code2,
  Database,
  Eye,
  ListChecks,
  PanelLeft,
  PanelRight,
  Redo2,
  Route,
  Table2,
  Undo2,
  UsersRound,
  Workflow,
} from "lucide-react"
import { useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import type { Issue } from "../../engine/validate"
import { useCanEdit, useWorkspace, type SaveState, type WorkspaceView } from "../../stores/workspace.store"
import { cn } from "../../utils/cn"
import { Button, IconButton } from "../shared/Button"
import { Badge, Logo } from "../shared/Display"
import { AiTokenIndicator } from "../ai/AiTokenIndicator"
import { AccountMenu, ThemeToggle } from "../shared/Layout"
import { PromptDialog } from "../shared/Modal"
import { Tabs } from "../shared/Navigation"
import { Tip } from "../shared/Tip"
import { ExportMenu } from "./ExportMenu"
import { ShareDialog } from "./ShareDialog"

const VIEWS = [
  { value: "diagram", label: "Diagram", icon: <Workflow /> },
  { value: "data", label: "Data", icon: <Table2 /> },
  { value: "query", label: "Query", icon: <Database /> },
  { value: "flow", label: "Flow", icon: <Route /> },
  { value: "code", label: "Code", icon: <Code2 /> },
  { value: "stories", label: "Stories", icon: <ClipboardList /> },
  { value: "issues", label: "Issues", icon: <ListChecks /> },
] as const satisfies readonly { value: WorkspaceView; label: string; icon: ReactNode }[]

interface TopBarProps {
  issues: Issue[]
  left: boolean
  right: boolean
  onLeft: () => void
  onRight: () => void
}

export function TopBar({ issues, left, right, onLeft, onRight }: TopBarProps) {
  const { projectId, name, view, setView, undo, redo, describe, saveState } = useWorkspace()
  const canEdit = useCanEdit()
  const canUndo = useWorkspace((s) => s.past.length > 0)
  const canRedo = useWorkspace((s) => s.future.length > 0)
  const [renaming, setRenaming] = useState(false)
  const [sharing, setSharing] = useState(false)
  const errors = issues.filter((i) => i.severity === "error").length
  const views = VIEWS.map((v) =>
    v.value === "issues" && issues.length > 0
      ? {
          ...v,
          badge: (
            <span className={cn("tabular rounded px-1 text-xs", errors > 0 ? "bg-danger-soft text-danger" : "bg-hover text-fg-muted")}>
              {errors || issues.length}
            </span>
          ),
        }
      : v,
  )
  return (
    <header className="z-20 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b bg-surface px-2 py-1.5 sm:px-3">
      <Link to="/" data-cy="workspace-home" aria-label="Back to projects" className="mr-1 rounded">
        <Logo compact />
      </Link>
      <IconButton label={`${left ? "Hide" : "Show"} ${view === "flow" ? "the list" : "models"}`} data-cy="toggle-left" active={left} onClick={onLeft}>
        <PanelLeft />
      </IconButton>
      <button
        type="button"
        data-cy="rename-project"
        title={canEdit ? "Rename" : name}
        disabled={!canEdit}
        onClick={() => setRenaming(true)}
        className="min-w-0 max-w-40 truncate rounded-md px-1.5 py-1 font-semibold enabled:hover:bg-hover lg:max-w-56"
      >
        {name}
      </button>
      {canEdit || saveState === "gone" ? <SaveBadge state={saveState} /> : <ViewOnly />}
      <Tabs
        look="segment"
        label="View"
        name="view"
        className="order-last w-full sm:order-none sm:mx-auto sm:w-auto"
        items={views}
        value={view}
        onChange={setView}
      />
      <div className="ml-auto flex items-center gap-0.5 sm:ml-0">
        {canEdit && (
          <>
            <IconButton label="Undo" hint="Ctrl+Z" data-cy="undo" disabled={!canUndo} onClick={undo}>
              <Undo2 />
            </IconButton>
            <IconButton label="Redo" hint="Ctrl+Shift+Z" data-cy="redo" disabled={!canRedo} onClick={redo}>
              <Redo2 />
            </IconButton>
          </>
        )}
        <Button
          size="sm"
          className="mr-1.5"
          data-cy="share-project"
          aria-label="Share"
          icon={<UsersRound className="size-4" />}
          onClick={() => setSharing(true)}
        >
          <span className="max-xl:hidden">Share</span>
        </Button>
        <ExportMenu />
        <span className="max-xl:hidden">
          <AiTokenIndicator />
        </span>
        <span className="ml-1 flex max-sm:hidden">
          <ThemeToggle />
        </span>
        <IconButton label={right ? "Hide details" : "Show details"} data-cy="toggle-right" active={right} onClick={onRight}>
          <PanelRight />
        </IconButton>
        <AccountMenu />
      </div>
      <PromptDialog
        open={renaming}
        onClose={() => setRenaming(false)}
        onSubmit={(next) => {
          describe({ name: next })
          setRenaming(false)
        }}
        title="Rename project"
        label="Name"
        initial={name}
        submitLabel="Rename"
      />
      {projectId && <ShareDialog projectId={projectId} open={sharing} onClose={() => setSharing(false)} />}
    </header>
  )
}

const SAVE: Record<SaveState, { text: string; about: string }> = {
  saved: { text: "Saved", about: "Every change is saved to your account." },
  waiting: { text: "Saving…", about: "Changes are saved a moment after you make them." },
  saving: { text: "Saving…", about: "Changes are saved a moment after you make them." },
  failed: { text: "Not saved", about: "The last change could not be saved. It is tried again every few seconds. Keep this tab open." },
  gone: { text: "Not saved", about: "This project was deleted, or you no longer have access to it." },
}

const ViewOnly = () => (
  <Tip text="You can look around, export, and make a copy of your own. Changing it needs more access.">
    <span data-cy="view-only">
      <Badge>
        <Eye className="size-3.5" aria-hidden />
        View only
      </Badge>
    </span>
  </Tip>
)

function SaveBadge({ state }: { state: SaveState }) {
  const bad = state === "failed" || state === "gone"
  const Icon = bad ? CircleAlert : state === "saved" ? CloudCheck : CloudUpload
  return (
    <Tip text={SAVE[state].about}>
      <span
        role="status"
        data-cy="save-state"
        data-state={state}
        className={cn("flex items-center gap-1.5 text-[13px]", bad ? "font-medium text-danger" : "text-fg-faint")}
      >
        <Icon className="size-4" aria-hidden />
        <span className={bad ? "" : "max-xl:sr-only"}>{SAVE[state].text}</span>
      </span>
    </Tip>
  )
}

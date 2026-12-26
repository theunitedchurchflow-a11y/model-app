import { FolderOpen, FolderUp, RefreshCw, Trash2 } from "lucide-react"
import { useRef } from "react"
import { useFlow } from "../../stores/flow.store"
import { canRemember } from "../../utils/codeFolder"
import { Button, IconButton } from "../shared/Button"

/** Opens a folder, in the way that this browser can. */
export function OpenFolder({ label = "Open your project folder", variant = "primary" }: { label?: string; variant?: "primary" | "secondary" }) {
  const { openFolder, status } = useFlow()
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        variant={variant}
        data-cy="flow-open"
        loading={status === "reading"}
        icon={<FolderUp className="size-4" />}
        onClick={() => (canRemember() ? void openFolder() : input.current?.click())}
      >
        {label}
      </Button>
      <FolderInput ref={input} />
    </>
  )
}

function FolderInput({ ref }: { ref: React.Ref<HTMLInputElement> }) {
  const openFolder = useFlow((s) => s.openFolder)
  return (
    <input
      ref={ref}
      type="file"
      hidden
      webkitdirectory=""
      data-cy="flow-folder-input"
      onChange={(e) => {
        const chosen = [...(e.target.files ?? [])]
        e.target.value = ""
        if (chosen.length > 0) void openFolder(chosen)
      }}
    />
  )
}

const when = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

/** Which code is shown, and the way to take in what changed since. */
export function SourceBar({ onUpdateModels }: { onUpdateModels?: (() => void) | undefined }) {
  const { folder, status, error, news, isKept, readAgain, forget } = useFlow()
  const input = useRef<HTMLInputElement>(null)
  if (!folder)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-surface px-4 py-2">
        <p className="min-w-0 flex-1 basis-48 text-fg-muted">This is a small example. Some of it is slow on purpose.</p>
        <OpenFolder />
        <Button variant="ghost" data-cy="flow-leave-sample" onClick={() => void forget()}>
          Close
        </Button>
      </div>
    )
  const canReread = folder.handle !== undefined || canRemember()
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b bg-surface px-4 py-2">
      <FolderOpen className="size-4 shrink-0 text-fg-muted" aria-hidden />
      <p className="min-w-0 flex-1 basis-56" role="status">
        <b className="font-medium">{folder.name}</b>{" "}
        <span className="text-[13px] text-fg-muted">
          read {when.format(folder.readAt)}
          {!isKept && ", not kept for next time"}
        </span>
        {news && <span className="block text-[13px]">{news}</span>}
        {error && <span className="block text-[13px] text-danger">{error}</span>}
      </p>
      <Button
        size="sm"
        data-cy="flow-refresh"
        loading={status === "reading"}
        icon={<RefreshCw className="size-4" />}
        title="Reads the folder again, with your latest changes"
        onClick={() => (canReread ? void readAgain() : input.current?.click())}
      >
        Read latest code
      </Button>
      <FolderInput ref={input} />
      {onUpdateModels && (
        <Button
          size="sm"
          data-cy="flow-update-models"
          title="Brings the same changes into the diagram. You see them before anything changes."
          onClick={onUpdateModels}
        >
          Update models
        </Button>
      )}
      <IconButton label="Forget this code" data-cy="flow-forget" onClick={() => void forget()}>
        <Trash2 />
      </IconButton>
    </div>
  )
}

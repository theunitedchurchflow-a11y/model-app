import { useState, type FormEvent } from "react"
import type { PlacedFile } from "../../engine/codegen"
import { cleanFolder, saveFolder } from "../../engine/folders"
import type { ProjectDoc } from "../../engine/types"
import { Button } from "../shared/Button"
import { Field, Input } from "../shared/Field"
import { Modal } from "../shared/Modal"

interface FolderDialogProps {
  /** The folder to change, "" to make one, or null while closed. */
  editing: string | null
  files: PlacedFile[]
  onClose: () => void
  onChange: (change: (doc: ProjectDoc) => ProjectDoc) => void
}

export function FolderDialog(props: FolderDialogProps) {
  return (
    <Modal open={props.editing !== null} onClose={props.onClose} title={props.editing ? "Change folder" : "New folder"}>
      <FolderForm {...props} />
    </Modal>
  )
}

function FolderForm({ editing, files, onClose, onChange }: FolderDialogProps) {
  const from = editing || null
  const [name, setName] = useState(from ?? "")
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(from ? files.filter((f) => f.folder === from).map((f) => f.key) : []))
  const to = cleanFolder(name)

  const toggle = (key: string) => {
    const next = new Set(chosen)
    if (!next.delete(key)) next.add(key)
    setChosen(next)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!to || chosen.size === 0) return
    onChange((d) => saveFolder(d, { from, to, offered: files.map((f) => f.key), chosen: [...chosen] }))
    onClose()
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Folder name" hint="Use / to put a folder inside another, such as Domain/Users.">
        {(p) => <Input {...p} data-cy="folder-name" autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Files in this folder</legend>
        <ul className="scroll-slim max-h-64 overflow-y-auto rounded-lg border p-1">
          {files.map((f) => (
            <li key={f.key}>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-hover">
                <input
                  type="checkbox"
                  data-cy={`folder-file-${f.name}`}
                  className="size-4 shrink-0 accent-link"
                  checked={chosen.has(f.key)}
                  onChange={() => toggle(f.key)}
                />
                <span className="truncate font-mono text-[12.5px]">{f.name}</span>
                {f.folder && f.folder !== from && <span className="ml-auto truncate pl-2 text-[13px] text-fg-muted">in {f.folder}</span>}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="flex justify-end gap-2">
        <Button data-cy="folder-cancel" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" data-cy="folder-save" disabled={!to || chosen.size === 0}>
          {from ? "Save" : "Create folder"}
        </Button>
      </div>
    </form>
  )
}

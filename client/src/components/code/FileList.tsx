import { ChevronRight, Ellipsis, Folder, FolderPlus, FolderX, Pencil } from "lucide-react"
import { useState, type DragEvent } from "react"
import type { PlacedFile } from "../../engine/codegen"
import { moveFile, removeFolder } from "../../engine/folders"
import type { ProjectDoc } from "../../engine/types"
import { cn } from "../../utils/cn"
import { bestMatch, plain, SEARCH_FROM } from "../../utils/match"
import { IconButton } from "../shared/Button"
import { Menu } from "../shared/Menu"
import { SearchBox } from "../shared/SearchBox"
import { FolderDialog } from "./FolderDialog"

/** Marks what is dragged as one of these files, so that nothing else can be dropped here. */
const DRAG_TYPE = "application/x-relatedb-file"

interface FileListProps {
  files: PlacedFile[]
  current: PlacedFile
  /** Limits the list to these files, by key. */
  only?: ReadonlySet<string> | null
  onOpen: (name: string) => void
  /** Moves files between folders. Left out for someone who may only look. */
  onChange?: (change: (doc: ProjectDoc) => ProjectDoc) => void
  className?: string
}

/** The generated files, in the folders the learner made for them. */
export function FileList({ files, current, only = null, onOpen, onChange, className }: FileListProps) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  /** A folder's name while it is being changed, or "" for a new one. */
  const [editing, setEditing] = useState<string | null>(null)
  /** Where a dragged file would land. The list itself is "". */
  const [over, setOver] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const listed = only ? files.filter((f) => only.has(f.key)) : files
  const searchable = listed.length >= SEARCH_FROM
  const needle = searchable ? plain(search) : ""
  const found = listed.filter((f) => plain(f.name).includes(needle))
  const best = bestMatch(found, needle)
  const folders = [...new Set(found.map((f) => f.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b))

  const toggle = (name: string) =>
    setClosed((before) => {
      const next = new Set(before)
      if (!next.delete(name)) next.add(name)
      return next
    })
  const dropInto = (folder: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
      e.preventDefault()
      e.stopPropagation()
      setOver(folder)
    },
    onDrop: (e: DragEvent) => {
      const key = e.dataTransfer.getData(DRAG_TYPE)
      setOver(null)
      if (!key) return
      e.preventDefault()
      e.stopPropagation()
      onChange?.((d) => moveFile(d, key, folder || null))
    },
  })
  const fileButton = (f: PlacedFile) => (
    <button
      key={f.key}
      type="button"
      data-cy={`file-${f.name}`}
      aria-current={f === current}
      title={f.name}
      draggable={Boolean(onChange)}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, f.key)
        e.dataTransfer.effectAllowed = "move"
      }}
      onDragEnd={() => setOver(null)}
      onClick={() => onOpen(f.name)}
      className={cn(
        "block w-full truncate rounded-md px-2 py-1 text-left font-mono text-[12.5px] text-fg-muted hover:bg-hover hover:text-fg",
        f.folder && "pl-7",
        f === current && "bg-subtle font-medium text-fg",
      )}
    >
      {f.name}
    </button>
  )

  return (
    <nav aria-label="Files" className={cn("scroll-slim overflow-y-auto bg-surface p-2", over === "" && "bg-subtle", className)} {...dropInto("")}>
      <div className="mb-1 flex items-center justify-between pl-2">
        <h2 className="text-[13px] font-semibold">Files</h2>
        {onChange && (
          <IconButton label="New folder" data-cy="new-folder" className="size-7" onClick={() => setEditing("")}>
            <FolderPlus />
          </IconButton>
        )}
      </div>
      {searchable && (
        <div className="sticky -top-2 z-10 bg-surface pb-1.5 pt-1">
          <SearchBox
            label="Find a file"
            data-cy="file-search"
            className="h-8"
            value={search}
            onChange={setSearch}
            onEnter={() => needle && best && onOpen(best.name)}
          />
        </div>
      )}
      {found.length === 0 && <p className="break-words px-2 py-1 text-[13px] text-fg-muted">No file matches “{search.trim()}”.</p>}
      {folders.map((name) => {
        const inside = found.filter((f) => f.folder === name)
        // A match inside a closed folder has to be seen.
        const open = needle !== "" || only !== null || !closed.has(name)
        return (
          <section key={name} aria-label={name} className={cn("mb-0.5 rounded-md", over === name && "bg-rel-soft")} {...dropInto(name)}>
            <div className="group flex items-center rounded-md hover:bg-hover">
              <button
                type="button"
                data-cy={`folder-${name}`}
                aria-expanded={open}
                title={name}
                onClick={() => toggle(name)}
                className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left text-[13px] font-medium"
              >
                <ChevronRight className={cn("size-3.5 shrink-0 text-fg-faint transition-transform", open && "rotate-90")} aria-hidden />
                <Folder className="size-3.5 shrink-0 text-fg-muted" aria-hidden />
                <span className="truncate">{name}</span>
                <span className="tabular ml-auto pl-1 text-xs font-normal text-fg-faint">{inside.length}</span>
              </button>
              {onChange && (
                <Menu
                  trigger={
                    <IconButton label={`More for ${name}`} data-cy={`folder-menu-${name}`} className="size-7">
                      <Ellipsis />
                    </IconButton>
                  }
                  items={[
                    { name: "edit-folder", label: "Rename or choose files", icon: <Pencil />, onSelect: () => setEditing(name) },
                    { name: "remove-folder", label: "Remove folder, keep files", icon: <FolderX />, onSelect: () => onChange((d) => removeFolder(d, name)) },
                  ]}
                />
              )}
            </div>
            {open && inside.map(fileButton)}
          </section>
        )
      })}
      {found.filter((f) => !f.folder).map(fileButton)}
      {onChange && <FolderDialog editing={editing} files={files} onClose={() => setEditing(null)} onChange={onChange} />}
    </nav>
  )
}

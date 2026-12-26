import { Download, FolderDown } from "lucide-react"
import { lazy, Suspense, useMemo, useState } from "react"
import { CODE_TARGETS, codeText, filePath, generateCode, TARGET_LABEL, type CodeTarget } from "../../engine/codegen"
import { findDeclaration } from "../../engine/import/source"
import { entityById, titleOf } from "../../engine/model"
import type { ProjectDoc } from "../../engine/types"
import { cn } from "../../utils/cn"
import { fileName, saveFile } from "../../utils/saveFile"
import { storage } from "../../utils/storage"
import { zip } from "../../utils/zip"
import { IconButton } from "../shared/Button"
import { Select } from "../shared/Field"
import { Tabs } from "../shared/Navigation"
import { CopyButton } from "../shared/SqlBlock"
import { EmptyState, Skeleton } from "../shared/States"
import { FileList } from "./FileList"

const CodeEditor = lazy(() => import("./CodeEditor"))
const TARGET_KEY = "rdb-code-target"
const TARGETS = CODE_TARGETS.map((value) => ({ value, label: TARGET_LABEL[value] }))
const NOTHING: number[] = []

function useCodeTarget(): [CodeTarget, (t: CodeTarget) => void] {
  const [target, setTarget] = useState<CodeTarget>(() => CODE_TARGETS.find((t) => t === storage.get(TARGET_KEY)) ?? "efcore")
  return [
    target,
    (next) => {
      storage.set(TARGET_KEY, next)
      setTarget(next)
    },
  ]
}

interface CodeViewProps {
  doc: ProjectDoc
  /** Left out for someone who may only read the code. */
  onChange?: (change: (doc: ProjectDoc) => ProjectDoc) => void
  projectName: string
  /** Code for one relationship, or for everything. */
  relationshipId: string | null
  onRelationship: (id: string | null) => void
  /** Models that were searched for. Only their files are listed. */
  found?: ReadonlySet<string> | null
  /** The model to show: the one chosen in the list, or the best match of a search. */
  focusId?: string | null
  className?: string
}

export function CodeView({ doc, onChange, projectName, relationshipId, onRelationship, found = null, focusId = null, className }: CodeViewProps) {
  const [target, setTarget] = useCodeTarget()
  const [chosen, setChosen] = useState<string | null>(null)
  const [line, setLine] = useState<number | null>(null)
  const files = useMemo(() => generateCode(doc, target, relationshipId), [doc, target, relationshipId])
  // Choosing another model opens its file, whatever was open before.
  const [shown, setShown] = useState(focusId)
  if (focusId !== shown) {
    setShown(focusId)
    setChosen(null)
    setLine(null)
  }
  // Prisma and SQL keep all models in one file, which then stays listed.
  const only = found && files.some((f) => found.has(f.key)) ? found : null
  const listed = only ? files.filter((f) => only.has(f.key)) : files
  const file = listed.find((f) => f.name === chosen) ?? listed.find((f) => f.key === focusId) ?? listed[0]
  const text = useMemo(() => (file ? codeText(file) : ""), [file])
  /** Where the model is, in a file that holds more than one. */
  const place = useMemo(() => {
    const name = focusId && file?.key !== focusId ? entityById(doc, focusId)?.name : undefined
    const at = name ? findDeclaration(text, name) : null
    return at ? text.slice(0, at.start).split("\n").length : null
  }, [doc, focusId, file, text])
  const notes = useMemo(() => file?.lines.flatMap((l, i) => (l.note ? [{ line: i + 1, note: l.note, text: l.text.trim() }] : [])) ?? [], [file])
  const noted = useMemo(() => (notes.length > 0 ? notes.map((n) => n.line) : NOTHING), [notes])

  if (!file)
    return (
      <EmptyState className={cn("justify-center", className)} title="No code yet">
        Add a model, and its classes, tables and queries are written for you here.
      </EmptyState>
    )
  // A click anywhere in a commented block finds the note that heads it.
  const pick = (n: number) => setLine(notes.findLast((x) => x.line <= n)?.line ?? null)
  const open = (name: string) => {
    setChosen(name)
    setLine(null)
  }
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex flex-wrap items-center gap-2 border-b bg-surface px-3 py-2">
        <Tabs
          look="segment"
          label="Language"
          name="target"
          items={TARGETS}
          value={target}
          onChange={(t) => {
            setTarget(t)
            setLine(null)
          }}
        />
        <Select
          aria-label="Code for"
          data-cy="code-scope"
          wrapperClassName="w-60"
          className="h-8"
          value={relationshipId ?? ""}
          onChange={(e) => onRelationship(e.target.value || null)}
        >
          <option value="">Whole model</option>
          {doc.relationships.map((r) => (
            <option key={r.id} value={r.id}>
              Only {titleOf(doc, r)}
            </option>
          ))}
        </Select>
        <div className="ml-auto flex items-center">
          <CopyButton text={text} label="Copy this file" className="size-8" />
          <IconButton label="Download this file" data-cy="download-file" onClick={() => saveFile(text, file.name)}>
            <Download />
          </IconButton>
          <IconButton
            label="Download all files"
            data-cy="download-all"
            onClick={() => saveFile(zip(files.map((f) => ({ name: filePath(f), text: `${codeText(f)}\n` }))), `${fileName(projectName)}-${target}.zip`)}
          >
            <FolderDown />
          </IconButton>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <FileList
          files={files}
          current={file}
          only={only}
          onOpen={open}
          {...(onChange ? { onChange } : {})}
          className="shrink-0 border-b max-lg:max-h-48 lg:w-56 lg:border-b-0 lg:border-r"
        />
        <div className="min-h-64 min-w-0 flex-[1.6] bg-surface">
          <Suspense fallback={<EditorSkeleton />}>
            <CodeEditor value={text} language={file.language} label={`${file.name}, read only`} notedLines={noted} activeLine={line ?? place} onLine={pick} />
          </Suspense>
        </div>
        <aside
          aria-label="Explanations"
          className="scroll-slim min-h-0 flex-1 overflow-y-auto border-t bg-surface max-lg:max-h-[45%] lg:border-l lg:border-t-0"
        >
          <p className="border-b px-4 py-3 font-medium">{file.about}</p>
          <ol className="p-2">
            {notes.map((n) => (
              <li key={n.line}>
                <button
                  type="button"
                  data-cy={`note-${n.line}`}
                  aria-pressed={line === n.line}
                  onClick={() => setLine(n.line)}
                  className={cn("block w-full rounded-md px-2 py-2 text-left hover:bg-subtle", line === n.line && "bg-rel-soft hover:bg-rel-soft")}
                >
                  <span className="flex gap-2 font-mono text-xs text-fg-muted">
                    <span className="tabular w-6 shrink-0 text-right text-fg-faint">{n.line}</span>
                    <span className="truncate">{n.text}</span>
                  </span>
                  <span className="mt-0.5 block pl-8">{n.note}</span>
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  )
}

const EditorSkeleton = () => (
  <div className="space-y-2.5 p-5" aria-label="Loading the editor">
    {["w-1/2", "w-2/3", "w-1/3", "w-3/5", "w-1/2"].map((w, i) => (
      <Skeleton key={i} className={cn("h-4", w)} />
    ))}
  </div>
)

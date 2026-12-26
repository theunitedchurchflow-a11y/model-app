import { FileCode, FileUp, Folder, FolderUp, X } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { detectFormat, FORMAT_LABEL, IMPORT_FORMATS, importModels, type ImportFormat, type ImportResult } from "../../engine/import"
import { removeFolder, removeRoot, sourceRoots, type SourceFile } from "../../engine/import/files"
import { findDeclaration } from "../../engine/import/source"
import type { ProjectDoc } from "../../engine/types"
import { useAccepted } from "../../hooks/useAccepted"
import { useDebounce } from "../../hooks/useDebounce"
import { errorMessage } from "../../utils/errors"
import { addSources, modelsIn } from "../../utils/sourceFiles"
import { Button } from "../shared/Button"
import { Notice } from "../shared/Display"
import { Select, Switch, Textarea } from "../shared/Field"
import { Modal } from "../shared/Modal"
import { Tabs } from "../shared/Navigation"
import { DescribeModels } from "./DescribeModels"
import { ImportFindings } from "./ImportFindings"
import { IMPORT_SAMPLES } from "./importSamples"

const WAYS = [
  { value: "code", label: "Paste code" },
  { value: "describe", label: "Describe it to AI" },
] as const
export type ImportWay = (typeof WAYS)[number]["value"]

interface ImportDialogProps {
  open: boolean
  /** Which way is shown first. */
  startWith?: ImportWay
  /** Files that were read already. Their models are in the box from the start. */
  files?: SourceFile[] | undefined
  onClose: () => void
  /** What the imported models are added to. */
  base: ProjectDoc
  submitLabel: string
  loading?: boolean
  /** The summary comes only with models drafted by AI. */
  onImport: (doc: ProjectDoc, summary?: string) => void
}

export function ImportDialog(props: ImportDialogProps) {
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      size="lg"
      title="Import models"
      description="From code you have, or from a description. Paste a corrected model to update it. You see the result before anything changes."
    >
      <ImportWays {...props} />
    </Modal>
  )
}

function ImportWays({ startWith = "code", loading = false, ...rest }: ImportDialogProps) {
  const [way, setWay] = useState<ImportWay>(startWith)
  // Both stay mounted, so that switching between them loses nothing.
  return (
    <>
      <Tabs items={WAYS} value={way} onChange={setWay} label="How to add models" name="import-way" className="mb-4" />
      <div hidden={way !== "code"}>
        <ImportForm {...rest} loading={loading} />
      </div>
      <div hidden={way !== "describe"}>
        <DescribeModels {...rest} loading={loading} />
      </div>
    </>
  )
}

type Analysis = { result: ImportResult; error?: undefined } | { result?: undefined; error: string } | null

function analyse(source: string, format: ImportFormat | null, base: ProjectDoc, update: boolean): Analysis {
  if (!source.trim()) return null
  if (!format) return { error: "This does not look like SQL, C#, TypeScript or JSON. Choose the format above if you are sure." }
  try {
    return { result: importModels(source, format, base, update) }
  } catch (err) {
    return { error: errorMessage(err) }
  }
}

/** What an import can change. */
const contentOf = (doc: ProjectDoc) => JSON.stringify([doc.entities, doc.relationships])

function ImportForm({ onClose, files, base, submitLabel, loading, onImport }: Omit<ImportDialogProps, "open" | "startWith">) {
  const [start] = useState(() => modelsIn(files ?? []))
  const [source, setSource] = useState(start.text)
  const [update, setUpdate] = useState(true)
  const [picked, setPicked] = useState<ImportFormat | null>(null)
  const { accepted, toggle, applyTo } = useAccepted()
  const [fileError, setFileError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [aboutFiles, setAboutFiles] = useState(start.about)
  const file = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const code = useRef<HTMLTextAreaElement>(null)
  const settled = useDebounce(source, 250)
  const detected = useMemo(() => detectFormat(settled), [settled])
  const format = picked ?? detected
  const analysis = useMemo(() => analyse(settled, format, base, update), [settled, format, base, update])
  const result = analysis?.result
  const next = useMemo(() => (result ? applyTo(result) : null), [result, applyTo])
  const changesSomething = useMemo(() => next !== null && contentOf(next) !== contentOf(base), [next, base])
  const roots = useMemo(() => sourceRoots(source), [source])

  const replace = (text: string) => {
    setSource(text)
    setPicked(null)
    setAboutFiles(null)
    setFileError(null)
  }
  const showCode = (model: string) => {
    const box = code.current
    const found = findDeclaration(source, model)
    if (!box || !found) return
    box.focus()
    box.setSelectionRange(found.start, found.end)
    // Lines do not wrap here, so the line number says how far down it is. One line stays above it.
    const line = source.slice(0, found.start).split("\n").length - 1
    box.scrollTo({ top: Math.max(0, line - 1) * parseFloat(getComputedStyle(box).lineHeight), left: 0 })
  }
  const read = async (input: HTMLInputElement) => {
    const chosen = [...(input.files ?? [])]
    input.value = "" // so that choosing the same files again is noticed
    if (chosen.length === 0) return
    setReading(true)
    try {
      const { text, about } = await addSources(source, chosen)
      replace(text)
      setAboutFiles(about)
    } catch (err) {
      setAboutFiles(null)
      setFileError(errorMessage(err))
    } finally {
      setReading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label="Format"
          data-cy="import-format"
          wrapperClassName="w-52"
          value={picked ?? ""}
          onChange={(e) => setPicked((e.target.value || null) as ImportFormat | null)}
        >
          <option value="">{detected ? `Detected: ${FORMAT_LABEL[detected]}` : "Detect the format"}</option>
          {IMPORT_FORMATS.map((f) => (
            <option key={f} value={f}>
              {FORMAT_LABEL[f]}
            </option>
          ))}
        </Select>
        <Button data-cy="import-file" icon={<FileUp className="size-4" />} onClick={() => file.current?.click()}>
          {source.trim() ? "Add files" : "Open files"}
        </Button>
        <Button data-cy="import-folder" loading={reading} icon={<FolderUp className="size-4" />} onClick={() => folder.current?.click()}>
          {source.trim() ? "Add a folder" : "Open a folder"}
        </Button>
        {source !== "" && (
          <Button variant="ghost" data-cy="import-clear" onClick={() => replace("")}>
            Clear
          </Button>
        )}
        <input ref={file} type="file" hidden multiple data-cy="import-file-input" accept=".sql,.cs,.ts,.json,.txt" onChange={(e) => void read(e.target)} />
        <input ref={folder} type="file" hidden webkitdirectory="" data-cy="import-folder-input" onChange={(e) => void read(e.target)} />
        <span className="ml-auto flex flex-wrap items-center gap-1 text-[13px] text-fg-muted">
          Try:
          {IMPORT_FORMATS.map((f) => (
            <button
              key={f}
              type="button"
              data-cy={`import-sample-${f}`}
              className="rounded px-1.5 py-0.5 font-medium text-link hover:bg-hover"
              onClick={() => replace(IMPORT_SAMPLES[f])}
            >
              {f === "csharp" ? "C#" : f === "typescript" ? "TypeScript" : f.toUpperCase()}
            </button>
          ))}
        </span>
      </div>
      {roots.length > 0 && (
        <ul aria-label="Added files and folders" className="scroll-slim flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
          {roots.map((r) => (
            <li key={r.name} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border pl-2 text-[13px]">
              {r.isFolder ? (
                <Folder className="size-3.5 shrink-0 text-fg-muted" aria-hidden />
              ) : (
                <FileCode className="size-3.5 shrink-0 text-fg-muted" aria-hidden />
              )}
              <span className="truncate">{r.name}</span>
              {r.isFolder && <span className="tabular text-fg-muted">{r.count}</span>}
              <button
                type="button"
                aria-label={`Remove ${r.name}`}
                data-cy={`import-remove-${r.name}`}
                className="grid size-6 shrink-0 place-items-center rounded text-fg-faint hover:bg-hover hover:text-fg"
                onClick={() => replace(removeRoot(source, r.name))}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Textarea
          ref={code}
          aria-label="Code to import"
          data-cy="import-source"
          spellCheck={false}
          autoFocus
          placeholder="Paste CREATE TABLE statements, C# classes, TypeScript entities, a JSON Schema or a RelateDB export"
          className="scroll-slim h-72 resize-none whitespace-pre font-mono text-[12.5px] leading-relaxed md:h-96"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />
        <div className="scroll-slim space-y-4 overflow-y-auto md:h-96" aria-live="polite">
          {fileError && <Notice tone="danger">{fileError}</Notice>}
          {aboutFiles && <p className="text-[13px] text-fg-muted">{aboutFiles}</p>}
          {analysis?.error && <Notice tone="danger">{analysis.error}</Notice>}
          {result && (result.updated.length > 0 || !update) && (
            <Switch
              data-cy="import-update"
              label="Update models you already have"
              hint="Their relationships and sample data stay. Switch this off to add copies instead."
              checked={update}
              onChange={setUpdate}
            />
          )}
          {!analysis && !fileError && (
            <p className="grid h-full place-content-center px-6 text-center text-fg-muted">
              What was found appears here: models, relationships, and anything that needs your answer.
            </p>
          )}
          {result && (
            <ImportFindings
              base={base}
              result={result}
              accepted={accepted}
              onToggle={toggle}
              onOpen={showCode}
              onRemoveFolder={roots.length > 0 ? (f) => replace(removeFolder(source, f)) : undefined}
            />
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {result && result.updated.length > 0 && !changesSomething && settled === source && (
          <p role="status" className="mr-auto text-[13px] text-fg-muted">
            {result.questions.length > 0
              ? "Your project already matches this code. To change something, switch it on above."
              : "Your project already matches this code, so there is nothing to apply."}
          </p>
        )}
        <Button data-cy="import-cancel" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          data-cy="import-submit"
          loading={loading ?? false}
          disabled={!changesSomething || settled !== source}
          onClick={() => next && onImport(next)}
        >
          {result?.updated.length ? "Apply to project" : submitLabel}
        </Button>
      </div>
    </div>
  )
}

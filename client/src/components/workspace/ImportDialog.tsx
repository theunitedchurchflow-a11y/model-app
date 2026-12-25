import { FileUp, TriangleAlert } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { detectFormat, FORMAT_LABEL, IMPORT_FORMATS, importModels, type ImportFormat, type ImportResult } from "../../engine/import"
import { relationshipType, titleOf, TYPE_SHORT } from "../../engine/model"
import type { ProjectDoc } from "../../engine/types"
import { useDebounce } from "../../hooks/useDebounce"
import { errorMessage } from "../../utils/errors"
import { Button } from "../shared/Button"
import { Badge, Notice } from "../shared/Display"
import { Select, Switch, Textarea } from "../shared/Field"
import { Modal } from "../shared/Modal"
import { IMPORT_SAMPLES } from "./importSamples"

const MAX_BYTES = 1_000_000

interface ImportDialogProps {
  open: boolean
  onClose: () => void
  /** What the imported models are added to. */
  base: ProjectDoc
  submitLabel: string
  loading?: boolean
  onImport: (doc: ProjectDoc) => void
}

export function ImportDialog(props: ImportDialogProps) {
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      size="lg"
      title="Import models"
      description="Paste code or open a file. You see what was understood before anything is added."
    >
      <ImportForm {...props} />
    </Modal>
  )
}

type Analysis = { result: ImportResult; error?: undefined } | { result?: undefined; error: string } | null

function analyse(source: string, format: ImportFormat | null, base: ProjectDoc): Analysis {
  if (!source.trim()) return null
  if (!format) return { error: "This does not look like SQL, C#, TypeScript or JSON. Choose the format above if you are sure." }
  try {
    return { result: importModels(source, format, base) }
  } catch (err) {
    return { error: errorMessage(err) }
  }
}

function ImportForm({ onClose, base, submitLabel, loading = false, onImport }: ImportDialogProps) {
  const [source, setSource] = useState("")
  const [picked, setPicked] = useState<ImportFormat | null>(null)
  const [accepted, setAccepted] = useState<Set<string>>(new Set())
  const [fileError, setFileError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const settled = useDebounce(source, 250)
  const detected = useMemo(() => detectFormat(settled), [settled])
  const format = picked ?? detected
  const analysis = useMemo(() => analyse(settled, format, base), [settled, format, base])
  const result = analysis?.result

  const read = async (chosen: File | undefined) => {
    if (!chosen) return
    if (chosen.size > MAX_BYTES) return setFileError("That file is larger than 1 MB. Import part of it instead.")
    setFileError(null)
    setPicked(null)
    setSource(await chosen.text())
  }
  const submit = () => {
    if (!result) return
    onImport(result.questions.filter((q) => accepted.has(q.key)).reduce((d, q) => q.apply(d), result.doc))
  }
  const toggle = (key: string, on: boolean) =>
    setAccepted((all) => {
      const next = new Set(all)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })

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
          Open a file
        </Button>
        <input
          ref={file}
          type="file"
          hidden
          data-cy="import-file-input"
          accept=".sql,.cs,.ts,.json,.txt"
          onChange={(e) => {
            void read(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        <span className="ml-auto flex flex-wrap items-center gap-1 text-[13px] text-fg-muted">
          Try:
          {IMPORT_FORMATS.map((f) => (
            <button
              key={f}
              type="button"
              data-cy={`import-sample-${f}`}
              className="rounded px-1.5 py-0.5 font-medium text-link hover:bg-hover"
              onClick={() => {
                setPicked(null)
                setSource(IMPORT_SAMPLES[f])
              }}
            >
              {f === "csharp" ? "C#" : f === "typescript" ? "TypeScript" : f.toUpperCase()}
            </button>
          ))}
        </span>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Textarea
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
          {analysis?.error && <Notice tone="danger">{analysis.error}</Notice>}
          {!analysis && !fileError && (
            <p className="grid h-full place-content-center px-6 text-center text-fg-muted">
              What was found appears here: models, relationships, and anything that needs your answer.
            </p>
          )}
          {result && <Findings base={base} result={result} accepted={accepted} onToggle={toggle} />}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button data-cy="import-cancel" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          data-cy="import-submit"
          loading={loading}
          disabled={!result || result.doc.entities.length === base.entities.length || settled !== source}
          onClick={submit}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}

interface FindingsProps {
  base: ProjectDoc
  result: ImportResult
  accepted: Set<string>
  onToggle: (key: string, on: boolean) => void
}

function Findings({ base, result, accepted, onToggle }: FindingsProps) {
  const known = new Set([...base.entities.map((e) => e.id), ...base.relationships.map((r) => r.id)])
  const models = result.doc.entities.filter((e) => !known.has(e.id))
  const links = result.doc.relationships.filter((r) => !known.has(r.id))
  return (
    <>
      {result.warnings.map((w) => (
        <Notice key={w} tone="warn" icon={<TriangleAlert className="text-warn" />}>
          {w}
        </Notice>
      ))}
      <section>
        <h3 className="mb-1.5 text-[13px] font-semibold">Models ({models.length})</h3>
        <ul className="flex flex-wrap gap-1.5">
          {models.map((e) => (
            <li key={e.id}>
              <Badge mono className="text-fg">
                {e.name} <span className="font-normal text-fg-muted">{e.attributes.length}</span>
              </Badge>
            </li>
          ))}
        </ul>
      </section>
      {links.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-[13px] font-semibold">Relationships ({links.length})</h3>
          <ul className="space-y-1">
            {links.map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <Badge tone="rel" mono className="w-9 justify-center">
                  {TYPE_SHORT[relationshipType(r)]}
                </Badge>
                {titleOf(result.doc, r)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {result.questions.length > 0 && (
        <section>
          <h3 className="text-[13px] font-semibold">Are these relationships? ({result.questions.length})</h3>
          <p className="mb-2 text-[13px] text-fg-muted">The code only hints at them, so they are left out unless you switch them on.</p>
          <div className="space-y-2.5">
            {result.questions.map((q) => (
              <Switch
                key={q.key}
                label={q.title}
                hint={q.reason}
                checked={accepted.has(q.key)}
                onChange={(on) => onToggle(q.key, on)}
                data-cy="import-question"
              />
            ))}
          </div>
        </section>
      )}
    </>
  )
}

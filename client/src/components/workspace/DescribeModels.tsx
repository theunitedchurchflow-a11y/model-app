import { FileText, Paperclip, Sparkles, X } from "lucide-react"
import { useMemo, useRef, useState, type FormEvent } from "react"
import { draftText, importDraft } from "../../engine/import/draft"
import type { ProjectDoc } from "../../engine/types"
import { useAccepted } from "../../hooks/useAccepted"
import { useModelDraft } from "../../hooks/useAi"
import type { AiAttachment, ModelDraft } from "../../types/ai.types"
import { MAX_ATTACHED, readAttachment } from "../../utils/attachment"
import { errorMessage } from "../../utils/errors"
import { tokens } from "../../utils/numbers"
import { AiGate } from "../ai/AiGate"
import { Button } from "../shared/Button"
import { Notice } from "../shared/Display"
import { Field, Input, Textarea } from "../shared/Field"
import { Skeleton } from "../shared/States"
import { ImportFindings } from "./ImportFindings"

const MAX_FILES = 3
const EXAMPLE =
  "A small library. Members borrow books and must return them by a date. A book can have several authors, and we own more than one copy of some books."

interface DescribeModelsProps {
  base: ProjectDoc
  submitLabel: string
  loading: boolean
  onClose: () => void
  /** The summary describes a new project. */
  onImport: (doc: ProjectDoc, summary: string) => void
}

export function DescribeModels(props: DescribeModelsProps) {
  return (
    <AiGate feature="model_draft">
      <DescribeForm {...props} />
    </AiGate>
  )
}

function DescribeForm({ base, submitLabel, loading, onClose, onImport }: DescribeModelsProps) {
  const [description, setDescription] = useState("")
  const [files, setFiles] = useState<AiAttachment[]>([])
  const [fileError, setFileError] = useState<string | null>(null)
  const [draft, setDraft] = useState<ModelDraft | null>(null)
  const [answered, setAnswered] = useState<{ question: string; answer: string }[]>([])
  const picker = useRef<HTMLInputElement>(null)
  const { accepted, toggle, applyTo } = useAccepted()
  const ask = useModelDraft()
  const result = useMemo(() => (draft && draft.tables.length > 0 ? importDraft(draft, base) : null), [draft, base])
  const empty = !description.trim() && files.length === 0

  const attach = async (chosen: File[]) => {
    setFileError(null)
    try {
      const next = [...files]
      for (const file of chosen.slice(0, MAX_FILES - files.length)) next.push(await readAttachment(file))
      if (next.reduce((n, f) => n + f.data.length, 0) > MAX_ATTACHED) throw new Error("Those files are too large together. Send fewer, or smaller ones.")
      setFiles(next)
    } catch (err) {
      setFileError(errorMessage(err))
    }
  }
  const send = (answers: { question: string; answer: string }[], current: ModelDraft | null) => {
    if (empty || ask.loading) return
    void ask
      .runAsync({
        description: description.trim(),
        images: files,
        existingTables: base.entities.map((e) => e.name),
        currentDraft: current ? draftText(current).slice(0, 30_000) : "",
        answers: answers.slice(-20),
      })
      .then((next) => {
        setDraft(next)
        setAnswered(answers)
      })
      .catch(() => undefined) // shown below
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Field
            label="What does your app keep track of?"
            hint="Name the things and how they belong together. Leave out real people’s details: this is sent to the AI provider."
          >
            {(p) => (
              <Textarea
                {...p}
                data-cy="describe-text"
                maxLength={6000}
                className="scroll-slim h-52 resize-none"
                placeholder={EXAMPLE}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            )}
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              data-cy="describe-attach"
              icon={<Paperclip className="size-4" />}
              disabled={files.length >= MAX_FILES}
              onClick={() => picker.current?.click()}
            >
              Add a picture or PDF
            </Button>
            <input
              ref={picker}
              type="file"
              hidden
              multiple
              data-cy="describe-file"
              accept="image/*,application/pdf"
              onChange={(e) => {
                void attach([...(e.target.files ?? [])])
                e.target.value = ""
              }}
            />
            {files.map((f, i) => (
              <span key={`${f.name}-${i}`} className="inline-flex max-w-52 items-center gap-1.5 rounded-md bg-subtle py-1 pl-2 pr-1 text-[13px]">
                <FileText className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{f.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  data-cy="describe-detach"
                  className="rounded p-0.5 hover:bg-hover"
                  onClick={() => setFiles((all) => all.filter((_, at) => at !== i))}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
          {fileError && <Notice tone="danger">{fileError}</Notice>}
          <Button
            variant={draft ? "secondary" : "primary"}
            data-cy="describe-draft"
            icon={<Sparkles className="size-4" />}
            loading={ask.loading}
            disabled={empty}
            onClick={() => send([], null)}
          >
            {draft ? "Start again from this" : "Draft models"}
          </Button>
        </div>
        <div className="scroll-slim space-y-4 overflow-y-auto md:h-96" aria-live="polite">
          {ask.error && (
            <Notice tone="danger">
              <span role="alert">{ask.error}</span>
            </Notice>
          )}
          {ask.loading ? (
            <div className="space-y-2">
              <p className="text-fg-muted">Drafting. This can take a minute.</p>
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : draft ? (
            <>
              <DraftNotes draft={draft} />
              {result && <ImportFindings detailed base={base} result={result} accepted={accepted} onToggle={toggle} />}
              {draft.followUpQuestions.length > 0 && (
                <FollowUp
                  key={draft.followUpQuestions.join()}
                  questions={draft.followUpQuestions}
                  onSend={(answers) => send([...answered, ...answers], draft)}
                />
              )}
            </>
          ) : (
            !ask.error && (
              <p className="grid h-full place-content-center px-6 text-center text-fg-muted">
                A first draft appears here, with what the AI assumed. You decide what to do with it.
              </p>
            )
          )}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button data-cy="describe-cancel" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          data-cy="describe-submit"
          loading={loading}
          disabled={!result || ask.loading}
          onClick={() => result && draft && onImport(applyTo(result), draft.summary)}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}

function DraftNotes({ draft }: { draft: ModelDraft }) {
  return (
    <section className="space-y-2">
      {draft.summary && <p>{draft.summary}</p>}
      {draft.imagesIgnored && <Notice tone="warn">{draft.model} could not read your files, so this draft uses only the text.</Notice>}
      {draft.assumptions.length > 0 && (
        <Notice tone="warn">
          <b className="font-semibold">Check what was assumed</b>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {draft.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Notice>
      )}
      <p className="text-[13px] text-fg-faint">
        Drafted by {draft.model}
        {draft.creditsCharged > 0 && `, ${tokens(draft.creditsCharged)}`}
      </p>
    </section>
  )
}

function FollowUp({ questions, onSend }: { questions: string[]; onSend: (answers: { question: string; answer: string }[]) => void }) {
  const [text, setText] = useState<Record<string, string>>({})
  const answers = questions.flatMap((question) => (text[question]?.trim() ? [{ question, answer: text[question].trim() }] : []))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (answers.length > 0) onSend(answers)
  }
  return (
    <form onSubmit={submit} className="space-y-3 border-t pt-4">
      <h3 className="text-[13px] font-semibold">Questions that would improve it</h3>
      {questions.map((q) => (
        <Field key={q} label={q}>
          {(p) => (
            <Input
              {...p}
              data-cy="describe-answer"
              maxLength={1000}
              value={text[q] ?? ""}
              onChange={(e) => setText((all) => ({ ...all, [q]: e.target.value }))}
            />
          )}
        </Field>
      ))}
      <Button type="submit" size="sm" data-cy="describe-update" disabled={answers.length === 0}>
        Update the draft
      </Button>
    </form>
  )
}

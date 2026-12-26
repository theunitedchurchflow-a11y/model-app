import { ExternalLink } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useAiKeyForm } from "../../hooks/useAi"
import { AI_PROVIDERS, OLLAMA_CLOUD, type AiKey, type AiKeyScope, type AiModel, type AiProviderId } from "../../types/ai.types"
import { Button } from "../shared/Button"
import { Notice } from "../shared/Display"
import { Field, Input, Select, Switch } from "../shared/Field"
import { ModelSelect } from "./ModelSelect"

const PREFERRED = "claude-opus-5-6"

interface AiKeyEditorProps {
  scope: AiKeyScope
  /** The key to change. Left out to add one. */
  saved?: AiKey
  /** An owner's first key is in use from the start, so there is nothing to ask. */
  first: boolean
  onDone: () => void
  onCancel?: () => void
}

/** Mount with a `key`, so that nothing typed for one key is left over for another. */
export function AiKeyEditor({ scope, saved, first, onDone, onCancel }: AiKeyEditorProps) {
  const [provider, setProvider] = useState<AiProviderId>(saved?.provider ?? "anthropic")
  const [name, setName] = useState(saved?.name ?? "")
  const [apiKey, setApiKey] = useState("")
  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? OLLAMA_CLOUD)
  const [model, setModel] = useState(saved?.model ?? "")
  const [chatModel, setChatModel] = useState(saved?.chatModel ?? "")
  const [makeActive, setMakeActive] = useState(false)
  const [models, setModels] = useState<AiModel[]>([])
  const { check, save } = useAiKeyForm(scope, saved?.id ?? null, onDone)

  const isOllama = provider === "ollama"
  const isCloud = isOllama && baseUrl.trim().replace(/\/+$/, "") === OLLAMA_CLOUD
  const keyless = isOllama && !isCloud
  const about = AI_PROVIDERS.find((p) => p.id === provider)!
  const connection = { provider, apiKey: apiKey.trim(), baseUrl: isOllama ? baseUrl.trim() : null }
  const errors = { ...check.fieldErrors, ...save.fieldErrors }
  const failure = save.error ?? check.error

  /** What was found belongs to the key and address it was found with. */
  const forget = () => {
    setModels([])
    check.reset()
    save.reset()
    if (!saved) setModel("")
  }
  const runCheck = () => {
    save.reset()
    void check
      .runAsync(connection)
      .then((found) => {
        setModels(found)
        setModel((now) => (found.some((m) => m.id === now) ? now : (found.find((m) => m.id === PREFERRED)?.id ?? found[0]?.id ?? "")))
      })
      .catch(() => undefined) // shown below
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!model) return runCheck()
    save.run({ ...connection, name: name.trim() || null, model, chatModel: chatModel || null, makeActive })
  }

  return (
    <form noValidate onSubmit={submit} data-cy="ai-key-form" className="space-y-4 rounded-lg border p-4">
      <h3 className="font-semibold">{saved ? "Change this key" : "Add a key"}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {!saved && (
          <Field label="Provider">
            {(p) => (
              <Select
                {...p}
                data-cy="ai-provider"
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value as AiProviderId)
                  setApiKey("")
                  forget()
                }}
              >
                {AI_PROVIDERS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label="Name (optional)" hint="To tell your keys apart, such as Work.">
          {(p) => <Input {...p} data-cy="ai-key-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        {isOllama && (
          <Field
            className="sm:col-span-2"
            label="Server address"
            error={errors.baseUrl}
            hint={`Keep ${OLLAMA_CLOUD} for Ollama Cloud, or enter your own server’s https address.`}
          >
            {(p) => (
              <Input
                {...p}
                data-cy="ai-base-url"
                type="url"
                spellCheck={false}
                value={baseUrl}
                onChange={(e) => {
                  setBaseUrl(e.target.value)
                  forget()
                }}
              />
            )}
          </Field>
        )}
        <Field
          className="sm:col-span-2"
          label={keyless ? "API key (if your server needs one)" : "API key"}
          error={errors.apiKey}
          hint={
            <>
              {saved ? "Leave empty to keep the saved key. " : "Stored encrypted, and never shown again. "}
              <a href={about.keysUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-link hover:underline">
                Get a key from {about.label} <ExternalLink className="size-3" aria-hidden />
              </a>
            </>
          }
        >
          {(p) => (
            <Input
              {...p}
              data-cy="ai-api-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={saved?.keyLast4 ? `Saved key ending in ${saved.keyLast4}` : ""}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value)
                forget()
              }}
            />
          )}
        </Field>
        {(models.length > 0 || saved) && (
          <>
            <Field label="Model" hint="Writes model drafts and design reviews.">
              {(p) => (
                <ModelSelect
                  {...p}
                  data-cy="ai-model"
                  models={models}
                  favorites={saved?.favoriteModels ?? []}
                  keep={[model]}
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                />
              )}
            </Field>
            <Field label="Model for the tutor" hint="Questions are short and frequent, so a faster and cheaper model suits them.">
              {(p) => (
                <ModelSelect
                  {...p}
                  data-cy="ai-chat-model"
                  empty="Same as the model"
                  models={models}
                  favorites={saved?.favoriteModels ?? []}
                  keep={[chatModel]}
                  value={chatModel}
                  onChange={(e) => setChatModel(e.target.value)}
                />
              )}
            </Field>
          </>
        )}
      </div>
      {!saved && !first && <Switch label="Use this key now" checked={makeActive} onChange={setMakeActive} data-cy="ai-make-active" />}
      {failure && !errors.apiKey && !errors.baseUrl && (
        <Notice tone="danger">
          <span role="alert">{failure}</span>
        </Notice>
      )}
      {check.error === null && !check.loading && models.length === 0 && model === "" && (
        <p className="text-[13px] text-fg-muted">Check the key to see which models it can use.</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button data-cy="ai-key-cancel" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          data-cy="ai-key-check"
          variant={model ? "secondary" : "primary"}
          loading={check.loading}
          disabled={!saved && !keyless && !apiKey.trim()}
          onClick={runCheck}
        >
          {saved ? "Load models" : "Check key"}
        </Button>
        {model && (
          <Button type="submit" variant="primary" data-cy="ai-key-save" loading={save.loading}>
            Save
          </Button>
        )}
      </div>
    </form>
  )
}

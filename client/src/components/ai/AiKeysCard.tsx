import { Plus } from "lucide-react"
import { useState } from "react"
import { useAiKeys, useAiKeyUsage } from "../../hooks/useAi"
import type { AiKey, AiKeyScope } from "../../types/ai.types"
import { Button } from "../shared/Button"
import { Notice } from "../shared/Display"
import { ConfirmDialog } from "../shared/Modal"
import { QueryState, Skeleton } from "../shared/States"
import { AiFavorites } from "./AiFavorites"
import { AiFeatureModels } from "./AiFeatureModels"
import { AiKeyEditor } from "./AiKeyEditor"
import { AiKeyRow } from "./AiKeyRow"
import { keyTitle } from "./aiText"
import { SettingsCard } from "./SettingsCard"

const COPY: Record<AiKeyScope, { title: string; about: string }> = {
  app: {
    title: "Keys for everyone",
    about: "Anyone with an account can use AI on these keys, and you pay the provider. Tokens limit how much each person can use.",
  },
  own: { title: "Your keys", about: "Used instead of the app’s shared key. The provider bills you directly, and no tokens are counted." },
}
type Panel = { kind: "edit" | "stars"; id: string } | { kind: "add" } | null

export function AiKeysCard({ scope }: { scope: AiKeyScope }) {
  const { keys, activate, remove, setModel, setFavorites, setFeatureModel } = useAiKeys(scope)
  const usage = useAiKeyUsage(scope)
  const [panel, setPanel] = useState<Panel>(null)
  const [removing, setRemoving] = useState<AiKey | null>(null)
  const list = keys.data?.keys ?? []
  const ready = keys.data?.storageReady ?? true
  const close = () => setPanel(null)
  const toggle = (kind: "edit" | "stars", id: string) => setPanel((now) => (now && "id" in now && now.id === id && now.kind === kind ? null : { kind, id }))
  const adding = panel?.kind === "add" || list.length === 0

  return (
    <SettingsCard
      {...COPY[scope]}
      action={
        list.length > 0 && !adding && ready ? (
          <Button size="sm" data-cy="ai-key-add" icon={<Plus className="size-4" />} onClick={() => setPanel({ kind: "add" })}>
            Add a key
          </Button>
        ) : undefined
      }
    >
      <QueryState loading={keys.loading} error={keys.error} onRetry={keys.refresh} skeleton={<Skeleton className="h-24" />}>
        {!ready && (
          <Notice tone="warn">
            Keys cannot be saved yet. Whoever runs this server has to set <b className="font-semibold">AI_KEYS_SECRET</b> first, so that they can be encrypted.
          </Notice>
        )}
        {list.length > 0 && (
          <ul className="divide-y border-y">
            {list.map((k) => {
              const open = panel && "id" in panel && panel.id === k.id ? panel.kind : null
              return (
                <AiKeyRow
                  key={k.id}
                  saved={k}
                  title={keyTitle(k, list)}
                  usage={usage.data ?? []}
                  busy={activate.loading || remove.loading || setModel.loading}
                  onUse={() => activate.run(k.id)}
                  onEdit={() => toggle("edit", k.id)}
                  onStars={() => toggle("stars", k.id)}
                  onRemove={() => setRemoving(k)}
                  onModel={(model) => {
                    close() // an open form still holds the old model, and saving it would bring that back
                    setModel.run({ id: k.id, model })
                  }}
                >
                  {open === "edit" && <AiKeyEditor key={k.id} scope={scope} saved={k} first={false} onDone={close} onCancel={close} />}
                  {open === "stars" && (
                    <AiFavorites scope={scope} saved={k} saving={setFavorites.loading} onChange={(models) => setFavorites.run({ id: k.id, models })} />
                  )}
                </AiKeyRow>
              )
            })}
          </ul>
        )}
        {adding && ready && <AiKeyEditor key="new" scope={scope} first={list.length === 0} onDone={close} {...(list.length > 0 ? { onCancel: close } : {})} />}
        {list.length > 0 && (
          <AiFeatureModels
            scope={scope}
            keys={list}
            saving={setFeatureModel.loading}
            onChange={(feature, target) => setFeatureModel.run({ feature, target })}
          />
        )}
      </QueryState>
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (!removing) return
          remove.run(removing.id)
          setRemoving(null)
          close()
        }}
        title={removing ? `Remove ${keyTitle(removing, list)}?` : "Remove this key?"}
        description={`${
          !removing?.isActive
            ? "It is erased here. It still works with the provider until you revoke it there."
            : list.length > 1
              ? "It is in use now, so your oldest other key takes over."
              : scope === "app"
                ? "It is the only one, so AI stops for everyone without a key of their own."
                : "AI then runs on the app’s shared key, if there is one."
        }`}
        confirmLabel="Remove key"
        danger
      />
    </SettingsCard>
  )
}

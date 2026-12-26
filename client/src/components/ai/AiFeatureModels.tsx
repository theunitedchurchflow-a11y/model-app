import { useAiKeyModels } from "../../hooks/useAi"
import { AI_FEATURES, type AiFeature, type AiKey, type AiKeyScope } from "../../types/ai.types"
import { Select } from "../shared/Field"
import { keyTitle } from "./aiText"
import { ModelSelect } from "./ModelSelect"

interface AiFeatureModelsProps {
  scope: AiKeyScope
  keys: AiKey[]
  saving: boolean
  onChange: (feature: AiFeature, target: { keyId: string; model: string } | null) => void
}

export function AiFeatureModels(props: AiFeatureModelsProps) {
  return (
    <section>
      <h3 className="font-semibold">A different model for one feature</h3>
      <p className="text-fg-muted">Every feature uses the key that is in use, unless you choose another here.</p>
      <ul className="mt-2 divide-y border-y">
        {AI_FEATURES.map((f) => (
          <FeatureRow key={f.id} feature={f} {...props} />
        ))}
      </ul>
    </section>
  )
}

function FeatureRow({ feature, scope, keys, saving, onChange }: AiFeatureModelsProps & { feature: (typeof AI_FEATURES)[number] }) {
  const pinned = keys.find((k) => k.featureModels[feature.id])
  const models = useAiKeyModels(scope, pinned?.id ?? null)
  const model = pinned?.featureModels[feature.id] ?? ""
  return (
    <li className="grid gap-x-6 gap-y-2 py-3 sm:grid-cols-2">
      <div>
        <p className="font-medium">{feature.label}</p>
        <p className="text-[13px] text-fg-muted">{feature.about}</p>
      </div>
      <div className="space-y-2">
        <Select
          aria-label={`Key for: ${feature.label}`}
          data-cy={`ai-feature-key-${feature.id}`}
          disabled={saving}
          value={pinned?.id ?? ""}
          onChange={(e) => {
            const key = keys.find((k) => k.id === e.target.value)
            onChange(feature.id, key ? { keyId: key.id, model: key.model } : null)
          }}
        >
          <option value="">The key in use</option>
          {keys.map((k) => (
            <option key={k.id} value={k.id}>
              {keyTitle(k, keys)}
            </option>
          ))}
        </Select>
        {pinned && (
          <ModelSelect
            key={pinned.id}
            aria-label={`Model for: ${feature.label}`}
            data-cy={`ai-feature-model-${feature.id}`}
            disabled={saving}
            models={models.data ?? []}
            favorites={pinned.favoriteModels}
            keep={[model]}
            value={model}
            onChange={(e) => onChange(feature.id, { keyId: pinned.id, model: e.target.value })}
          />
        )}
        {models.error && <p className="text-[13px] text-danger">{models.error}</p>}
      </div>
    </li>
  )
}

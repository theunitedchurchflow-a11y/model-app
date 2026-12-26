import { AI_FEATURES, type AiFeature, type AiKey, type AiKeyUsage, type AiModel } from "../../types/ai.types"
import { count } from "../../utils/numbers"

export const featureLabel = (id: AiFeature | null): string => AI_FEATURES.find((f) => f.id === id)?.label ?? "AI"

/** A key's name, or its provider, with the end of the key when two would look the same. */
export function keyTitle(key: AiKey, all: AiKey[]): string {
  if (key.name) return key.name
  const twin = all.some((k) => k.id !== key.id && !k.name && k.provider === key.provider)
  return twin && key.keyLast4 ? `${key.providerLabel} …${key.keyLast4}` : key.providerLabel
}

const TIER = { capable: "most capable", balanced: "balanced", fast: "fast and cheap" }
export const modelLabel = (m: AiModel): string => (m.tier ? `${m.label} (${TIER[m.tier]})` : m.label)

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
export const usageNote = (u: AiKeyUsage | undefined): string | null =>
  !u ? null : u.limitedAt ? `reached its limit at ${clock(u.limitedAt)}` : `${count(u.requests)} today`

/** Starred models first. `keep` holds models that stay in the list although the provider did not name them. */
export function modelChoices(models: AiModel[], favorites: string[], keep: (string | null)[] = []): { starred: AiModel[]; others: AiModel[] } {
  const known = new Map(models.map((m) => [m.id, m]))
  const missing = [...new Set(keep)].filter((id): id is string => Boolean(id) && !known.has(id ?? "") && !favorites.includes(id ?? ""))
  return {
    starred: favorites.map((id) => known.get(id) ?? { id, label: id }),
    others: [...missing.map((id) => ({ id, label: id })), ...models.filter((m) => !favorites.includes(m.id))],
  }
}

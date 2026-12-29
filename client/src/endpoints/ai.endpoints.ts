import { ApiError, streamCall, wrapCall } from "../transport/http"
import type {
  AiCreditAccount,
  AiCreditEntry,
  AiCreditSummary,
  AiFeature,
  AiKey,
  AiKeyInput,
  AiKeyScope,
  AiKeyUsage,
  AiMessage,
  AiModel,
  AiProviderId,
  AiStatus,
  AiTopic,
  AiUsageReport,
  DesignReview,
  DesignReviewInput,
  ModelDraft,
  ModelDraftInput,
  UserStories,
  UserStoriesInput,
} from "../types/ai.types"

export interface AskInput {
  topic: AiTopic
  question: string
  facts: string
  history: AiMessage[]
}
export type AiKeyChanges = Partial<Omit<AiKeyInput, "provider" | "makeActive">>

const base = (scope: AiKeyScope) => (scope === "app" ? "/ai/app" : "/ai/me")
const key = (scope: AiKeyScope, id: string) => `${base(scope)}/credentials/${id}`
/** Longer than the server gives the provider, so that its own message arrives first. */
const SLOW = 200_000

export const AiEndpoints = {
  status: (feature?: AiFeature) => wrapCall<AiStatus>("GET", "/ai/status", { feature }),
  modelDraft: (input: ModelDraftInput, signal: AbortSignal) => wrapCall<ModelDraft>("POST", "/ai/model-draft", input, { timeout: SLOW, signal }),
  designReview: (input: DesignReviewInput) => wrapCall<DesignReview>("POST", "/ai/design-review", input, { timeout: SLOW }),
  userStories: (input: UserStoriesInput) => wrapCall<UserStories>("POST", "/ai/user-stories", input, { timeout: SLOW }),

  keys: (scope: AiKeyScope) => wrapCall<{ storageReady: boolean; keys: AiKey[] }>("GET", `${base(scope)}/credentials`),
  keyUsage: (scope: AiKeyScope, since: string) => wrapCall<AiKeyUsage[]>("GET", `${base(scope)}/key-usage`, { since }),
  addKey: (scope: AiKeyScope, input: AiKeyInput) => wrapCall<AiKey>("POST", `${base(scope)}/credentials`, input),
  updateKey: (scope: AiKeyScope, id: string, input: AiKeyChanges) => wrapCall<AiKey>("PUT", key(scope, id), input),
  removeKey: (scope: AiKeyScope, id: string) => wrapCall<null>("DELETE", key(scope, id)),
  activateKey: (scope: AiKeyScope, id: string) => wrapCall<null>("POST", `${key(scope, id)}/activate`),
  setModel: (scope: AiKeyScope, id: string, model: string) => wrapCall<AiKey>("PUT", `${key(scope, id)}/model`, { model }),
  setFavorites: (scope: AiKeyScope, id: string, models: string[]) => wrapCall<AiKey>("PUT", `${key(scope, id)}/favorite-models`, { models }),
  /** The models of a key that is not saved yet. */
  typedModels: (scope: AiKeyScope, input: { provider: AiProviderId; apiKey: string; baseUrl: string | null }) =>
    wrapCall<AiModel[]>("POST", `${base(scope)}/credentials/models`, input),
  savedModels: (scope: AiKeyScope, id: string, input: { apiKey?: string; baseUrl?: string | null } = {}) =>
    wrapCall<AiModel[]>("POST", `${key(scope, id)}/models`, input),
  /** Null puts the feature back on the key in use. */
  setFeatureModel: (scope: AiKeyScope, feature: AiFeature, target: { keyId: string; model: string } | null) =>
    target ? wrapCall<null>("PUT", `${base(scope)}/feature-models/${feature}`, target) : wrapCall<null>("DELETE", `${base(scope)}/feature-models/${feature}`),

  credits: () => wrapCall<{ metered: boolean; balance: number }>("GET", "/ai/me/credits"),
  creditHistory: (page: number) => wrapCall<AiCreditEntry[]>("GET", "/ai/me/credits/history", { page, limit: 10 }),
  clearCreditHistory: () => wrapCall<{ count: number }>("POST", "/ai/me/credits/clear-history", { dryRun: false }),
  creditSummary: () => wrapCall<AiCreditSummary>("GET", "/ai/app/credits/summary"),
  creditAccounts: (page: number, search: string) =>
    wrapCall<AiCreditAccount[]>("GET", "/ai/app/credits/accounts", { page, limit: 10, ...(search ? { search } : {}) }),
  grantCredits: (input: { userId: string; amount: number; note: string }) =>
    wrapCall<{ userId: string; balance: number }>("POST", "/ai/app/credits/grants", input),
  setMetering: (metered: boolean) => wrapCall<{ metered: boolean }>("PUT", "/ai/app/credits/metering", { metered }),
  usageReport: (days: number) => wrapCall<AiUsageReport>("GET", "/ai/app/usage", { days }),

  /** Resolves when the answer is complete. */
  async ask(input: AskInput, onText: (delta: string) => void, signal?: AbortSignal): Promise<void> {
    let finished = false
    await streamCall(
      "/ai/ask",
      input,
      (event, data) => {
        const payload = data as { text?: string; message?: string; reason?: string }
        if (event === "delta" && payload.text) onText(payload.text)
        if (event === "done") finished = true
        if (event === "error") throw new ApiError(payload.message ?? "The answer was interrupted.", 502, [], payload.reason ?? null)
      },
      signal,
    )
    if (!finished) throw new ApiError("The answer was interrupted. Try asking again.", 502)
  },
}

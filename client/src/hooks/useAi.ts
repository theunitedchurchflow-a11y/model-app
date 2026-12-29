import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef } from "react"
import { useAuth } from "../contexts/AuthContext"
import { AiEndpoints, type AiKeyChanges } from "../endpoints/ai.endpoints"
import type {
  AiFeature,
  AiKeyInput,
  AiKeyScope,
  AiProviderId,
  DesignReview,
  DesignReviewInput,
  ModelDraftInput,
  UserStories,
  UserStoriesInput,
} from "../types/ai.types"
import type { Permission } from "../types/domain.types"
import { tokens } from "../utils/numbers"
import { useApiMutation, useApiQuery, usePaginatedQuery } from "./useApi"

/** Every AI query starts with this, so one change to a key or a balance refreshes them all. */
const AI = ["ai"]
const invalidate = [AI]

export const useCan = (permission: Permission): boolean => useAuth().user?.permissions.includes(permission) ?? false

/** Whether AI can be used now, for this feature, and on whose key. */
export const useAiStatus = (feature?: AiFeature) => useApiQuery([...AI, "status", feature ?? "any"], () => AiEndpoints.status(feature), { staleTime: 60_000 })

/** For after a request that is not a mutation. It may have used tokens, or run out of them. */
export function useRefreshAi(): () => void {
  const client = useQueryClient()
  return useCallback(() => void client.invalidateQueries({ queryKey: AI }), [client])
}

export function useAiKeys(scope: AiKeyScope) {
  return {
    keys: useApiQuery([...AI, "keys", scope], () => AiEndpoints.keys(scope)),
    activate: useApiMutation((id: string) => AiEndpoints.activateKey(scope, id), { success: "AI key switched", invalidate }),
    remove: useApiMutation((id: string) => AiEndpoints.removeKey(scope, id), { success: "AI key removed", invalidate }),
    setModel: useApiMutation((v: { id: string; model: string }) => AiEndpoints.setModel(scope, v.id, v.model), {
      success: (_, v) => `Switched to ${v.model}`,
      invalidate,
    }),
    setFavorites: useApiMutation((v: { id: string; models: string[] }) => AiEndpoints.setFavorites(scope, v.id, v.models), { invalidate }),
    setFeatureModel: useApiMutation(
      (v: { feature: AiFeature; target: { keyId: string; model: string } | null }) => AiEndpoints.setFeatureModel(scope, v.feature, v.target),
      { success: "Saved", invalidate },
    ),
  }
}

/** For the form that adds or changes one key. Its errors are shown beside the fields. */
export function useAiKeyForm(scope: AiKeyScope, id: string | null, onSaved: () => void) {
  return {
    check: useApiMutation(
      (v: { provider: AiProviderId; apiKey: string; baseUrl: string | null }) =>
        id ? AiEndpoints.savedModels(scope, id, { apiKey: v.apiKey, baseUrl: v.baseUrl }) : AiEndpoints.typedModels(scope, v),
      { silentError: true },
    ),
    save: useApiMutation(
      ({ provider, makeActive, ...changes }: AiKeyInput) =>
        id ? AiEndpoints.updateKey(scope, id, changes satisfies AiKeyChanges) : AiEndpoints.addKey(scope, { provider, makeActive, ...changes }),
      { silentError: true, success: "AI key saved", invalidate: [AI, ["ai-models", scope]], onSuccess: onSaved },
    ),
  }
}

/** Asking costs a call to the provider, so the list is kept for a while, and a change to a key does not refresh it. */
export const useAiKeyModels = (scope: AiKeyScope, id: string | null) =>
  useApiQuery(["ai-models", scope, id], () => AiEndpoints.savedModels(scope, id ?? ""), { enabled: id !== null, staleTime: 10 * 60_000 })

export function useAiKeyUsage(scope: AiKeyScope) {
  const midnight = new Date()
  midnight.setHours(0, 0, 0, 0)
  const since = midnight.toISOString()
  return useApiQuery([...AI, "key-usage", scope, since], () => AiEndpoints.keyUsage(scope, since))
}

export const useAiCredits = () => ({
  balance: useApiQuery([...AI, "credits"], () => AiEndpoints.credits()),
  history: usePaginatedQuery([...AI, "credit-history"], (page) => AiEndpoints.creditHistory(page)),
  clear: useApiMutation(() => AiEndpoints.clearCreditHistory(), { success: "History cleared", invalidate }),
})

export const useAiCreditsAdmin = (search: string) => ({
  summary: useApiQuery([...AI, "credit-summary"], () => AiEndpoints.creditSummary()),
  accounts: usePaginatedQuery([...AI, "credit-accounts", search], (page) => AiEndpoints.creditAccounts(page, search)),
  setMetering: useApiMutation((on: boolean) => AiEndpoints.setMetering(on), {
    success: (r) => (r.metered ? "Tokens are counted" : "Tokens are no longer counted"),
    invalidate,
  }),
})

export const useGrantCredits = (onDone: () => void) =>
  useApiMutation((v: { userId: string; name: string; amount: number; note: string }) => AiEndpoints.grantCredits(v), {
    success: (r, v) => `${v.name} now has ${tokens(r.balance)}`,
    invalidate,
    silentError: true,
    onSuccess: onDone,
  })

export const useAiUsageReport = (days: number) => useApiQuery([...AI, "usage", days], () => AiEndpoints.usageReport(days))

/** Drafts models. Nothing is saved. Leaving stops the request, so that nobody pays for a draft they will not see. */
export function useModelDraft() {
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  return useApiMutation(
    (input: ModelDraftInput) => {
      abort.current = new AbortController()
      return AiEndpoints.modelDraft(input, abort.current.signal)
    },
    { silentError: true, invalidate },
  )
}

/** The last stories of a project, kept like its review. */
export function useUserStories(projectId: string | null) {
  const client = useQueryClient()
  const queryKey = ["user-stories", projectId]
  const saved = useQuery<{ result: UserStories; facts: string; about: string }>({ queryKey, queryFn: skipToken, staleTime: Infinity, gcTime: Infinity })
  const ask = useApiMutation((input: UserStoriesInput) => AiEndpoints.userStories(input), {
    silentError: true,
    invalidate,
    onSuccess: (result, { facts, about }) => client.setQueryData(queryKey, { result, facts, about }),
  })
  return { saved: saved.data ?? null, ask }
}

/** The last review of a project, kept while the app is open, because asking again costs tokens. */
export function useDesignReview(projectId: string | null) {
  const client = useQueryClient()
  const queryKey = ["design-review", projectId]
  const saved = useQuery<{ review: DesignReview; facts: string }>({ queryKey, queryFn: skipToken, staleTime: Infinity, gcTime: Infinity })
  const ask = useApiMutation((input: DesignReviewInput) => AiEndpoints.designReview(input), {
    silentError: true,
    invalidate,
    onSuccess: (review, { facts }) => client.setQueryData(queryKey, { review, facts }),
  })
  return { saved: saved.data ?? null, ask }
}

import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query"
import { useCallback, useState } from "react"
import { useToast } from "../contexts/ToastContext"
import { unwrap } from "../transport/http"
import type { ApiResponse, PaginationMeta } from "../types/api.types"
import { errorMessage, fieldErrorsOf } from "../utils/errors"

interface QueryOptions {
  enabled?: boolean
  staleTime?: number
  refetchOnMount?: boolean | "always"
  refetchOnWindowFocus?: boolean
  refetchInterval?: number
}

export function useApiQuery<T>(key: QueryKey, fn: () => Promise<ApiResponse<T>>, options: QueryOptions = {}) {
  const q = useQuery({ queryKey: key, queryFn: async () => unwrap(await fn()), staleTime: 30_000, ...options })
  const { refetch } = q
  const refresh = useCallback(() => void refetch(), [refetch])
  return { data: q.data ?? null, loading: q.isLoading, fetching: q.isFetching, error: q.error ? errorMessage(q.error) : null, cause: q.error, refresh }
}

export function usePaginatedQuery<T>(key: QueryKey, fn: (page: number) => Promise<ApiResponse<T[]>>, options: QueryOptions = {}) {
  const keyText = JSON.stringify(key)
  const [position, setPosition] = useState({ keyText, page: 1 })
  // A new filter starts again from the first page.
  const page = position.keyText === keyText ? position.page : 1
  const q = useQuery({
    queryKey: [...key, "page", page],
    queryFn: async (): Promise<{ items: T[]; meta: PaginationMeta | null }> => {
      const res = await fn(page)
      return { items: unwrap(res), meta: res.meta ?? null }
    },
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    ...options,
  })
  return {
    items: q.data?.items ?? [],
    meta: q.data?.meta ?? null,
    page,
    goToPage: (next: number) => setPosition({ keyText, page: next }),
    loading: q.isLoading,
    fetching: q.isFetching,
    error: q.error ? errorMessage(q.error) : null,
    refresh: () => void q.refetch(),
  }
}

interface MutationOptions<T, V> {
  success?: string | ((result: T, vars: V) => string)
  invalidate?: QueryKey[]
  /** The caller shows the error itself, for example beside a field. */
  silentError?: boolean
  onSuccess?: (result: T, vars: V) => void
}

export function useApiMutation<T, V = void>(fn: (vars: V) => Promise<ApiResponse<T>>, options: MutationOptions<T, V> = {}) {
  const client = useQueryClient()
  const { notify } = useToast()
  const m = useMutation({
    mutationFn: async (vars: V) => unwrap(await fn(vars)),
    onSuccess: async (result, vars) => {
      await Promise.all((options.invalidate ?? []).map((queryKey) => client.invalidateQueries({ queryKey })))
      if (options.success) notify(typeof options.success === "string" ? options.success : options.success(result, vars), "success")
      options.onSuccess?.(result, vars)
    },
    onError: (error) => {
      if (!options.silentError) notify(errorMessage(error), "error")
    },
  })
  return {
    run: m.mutate,
    runAsync: m.mutateAsync,
    loading: m.isPending,
    /** What the running call was given, to show it before the answer arrives. */
    variables: m.variables,
    error: m.error ? errorMessage(m.error) : null,
    fieldErrors: fieldErrorsOf(m.error),
    reset: m.reset,
  }
}

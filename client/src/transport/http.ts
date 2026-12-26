import axios, { type AxiosRequestConfig, type Method } from "axios"
import type { ApiResponse, ValidationError } from "../types/api.types"
import { session } from "./session"

const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000/api/v1"
const UNREACHABLE = "Can’t reach RelateDB right now. Check your connection and try again."

// The server may be asleep on a free host. Waking takes up to a minute, so this is longer than a healthy API needs.
export const http = axios.create({ baseURL: BASE_URL, timeout: 70_000, headers: { "Content-Type": "application/json" } })

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly errors: ValidationError[] = [],
    /** Which kind of failure it was, where the server says: `no_key`, `no_credits` and so on. */
    public readonly reason: string | null = null,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

http.interceptors.request.use((config) => {
  const token = session.token()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

http.interceptors.response.use(undefined, (error: unknown) => {
  const sentToken = axios.isAxiosError(error) && Boolean(error.config?.headers?.Authorization)
  const failure = normaliseError(error)
  if (failure.statusCode === 401 && sentToken) session.expire()
  return Promise.reject(failure)
})

type ErrorBody = Partial<ApiResponse<{ reason?: string }>> | null | undefined
const failed = (status: number, body: ErrorBody): ApiError =>
  new ApiError(body?.message ?? "Something went wrong. Try again.", status, body?.errors ?? [], body?.data?.reason ?? null)

export function normaliseError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (!axios.isAxiosError(error)) return new ApiError(error instanceof Error ? error.message : "Something went wrong.", 500)
  if (error.response) return failed(error.response.status, error.response.data as ErrorBody)
  if (error.code === "ECONNABORTED") return new ApiError("The server took too long to answer. Try again.", 408)
  return new ApiError(UNREACHABLE, 0)
}

export async function wrapCall<T>(method: Method, path: string, payload?: unknown, extra?: AxiosRequestConfig): Promise<ApiResponse<T>> {
  const isRead = method.toLowerCase() === "get"
  const res = await http.request<ApiResponse<T>>({ method, url: path, ...(isRead ? { params: payload } : { data: payload }), ...extra })
  return res.data
}

export function unwrap<T>(res: ApiResponse<T>): T {
  if (!res.success) throw new ApiError(res.message, res.statusCode, res.errors)
  return res.data as T
}

/** A POST answered with server-sent events. A failure before the stream starts throws like any other call. */
export async function streamCall(path: string, payload: unknown, onEvent: (event: string, data: unknown) => void, signal?: AbortSignal): Promise<void> {
  const token = session.token()
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(payload),
    ...(signal ? { signal } : {}),
  }).catch((err: unknown) => {
    if (signal?.aborted) throw err
    throw new ApiError(UNREACHABLE, 0)
  })
  if (!res.ok || !res.body) {
    const body = (await res.json().catch(() => null)) as ErrorBody
    if (res.status === 401) session.expire()
    throw failed(res.status, body)
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += value
    const blocks = buffer.split("\n\n")
    buffer = blocks.pop() ?? ""
    for (const block of blocks) {
      const event = /^event: (.+)$/m.exec(block)?.[1]
      const data = /^data: (.+)$/m.exec(block)?.[1]
      if (event && data) onEvent(event, JSON.parse(data))
    }
  }
}

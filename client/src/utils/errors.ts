import { ApiError } from "../transport/http"

export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : "Something went wrong. Try again.")

/** `body.email` → `email`, for showing server messages beside the right field. */
export const fieldErrorsOf = (error: unknown): Record<string, string> =>
  error instanceof ApiError
    ? Object.fromEntries(error.errors.filter((e) => e?.field).map((e) => [e.field.replace(/^(body|query|params)\./, ""), e.message]))
    : {}

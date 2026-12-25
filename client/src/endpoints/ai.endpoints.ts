import { ApiError, streamCall, wrapCall } from "../transport/http"
import type { AiMessage, AiTopic } from "../types/domain.types"

export interface AskInput {
  topic: AiTopic
  question: string
  facts: string
  history: AiMessage[]
}

export const AiEndpoints = {
  status: () => wrapCall<{ available: boolean; provider: string | null }>("GET", "/ai/status"),
  /** Resolves when the answer is complete. */
  async ask(input: AskInput, onText: (delta: string) => void, signal?: AbortSignal): Promise<void> {
    let finished = false
    await streamCall(
      "/ai/ask",
      input,
      (event, data) => {
        const payload = data as { text?: string; message?: string }
        if (event === "delta" && payload.text) onText(payload.text)
        if (event === "done") finished = true
        if (event === "error") throw new ApiError(payload.message ?? "The answer was interrupted.", 502)
      },
      signal,
    )
    if (!finished) throw new ApiError("The answer was interrupted. Try asking again.", 502)
  },
}

import { useCallback, useEffect, useRef, useState } from "react"
import { AiEndpoints } from "../endpoints/ai.endpoints"
import type { AiMessage, AiTopic } from "../types/ai.types"
import { errorMessage } from "../utils/errors"
import { useRefreshAi } from "./useAi"

const HISTORY = 8

/** One conversation with the tutor. Mount its component with a new `key` to start over, for example when another relationship is selected. */
export function useAsk(topic: AiTopic, facts: string) {
  const [messages, setMessages] = useState<AiMessage[]>([])
  const [answer, setAnswer] = useState("")
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const refreshAi = useRefreshAi()

  useEffect(() => () => abort.current?.abort(), [])

  const ask = useCallback(
    async (question: string): Promise<boolean> => {
      const controller = new AbortController()
      abort.current = controller
      setAsking(true)
      setError(null)
      setAnswer("")
      let text = ""
      try {
        await AiEndpoints.ask(
          { topic, question, facts, history: messages.slice(-HISTORY) },
          (delta) => {
            text += delta
            setAnswer(text)
          },
          controller.signal,
        )
        setMessages((m) => [...m, { role: "user", content: question }, { role: "assistant", content: text.slice(0, 12_000) }])
        setAnswer("")
        return true
      } catch (err) {
        if (!controller.signal.aborted) setError(errorMessage(err))
        setAnswer("")
        return false
      } finally {
        if (abort.current === controller) setAsking(false)
        refreshAi()
      }
    },
    [topic, facts, messages, refreshAi],
  )
  const stop = useCallback(() => {
    abort.current?.abort()
    setAsking(false)
  }, [])
  return { messages, answer, asking, error, ask, stop }
}

import { storage } from "../utils/storage"

const KEY = "rdb-session"
const listeners = new Set<() => void>()

/** The sign-in token. Only the transport and the auth context touch it. */
export const session = {
  token: (): string | null => storage.get(KEY),
  start: (token: string): void => storage.set(KEY, token),
  end: (): void => storage.remove(KEY),
  /** Called when the server says the session is over. */
  onExpired(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  expire(): void {
    session.end()
    listeners.forEach((l) => l())
  },
}

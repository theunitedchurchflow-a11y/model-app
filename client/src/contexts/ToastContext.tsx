import { AnimatePresence, motion } from "framer-motion"
import { CircleAlert, CircleCheck, Info, X } from "lucide-react"
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react"

type ToastKind = "success" | "error" | "info"
interface ToastAction {
  label: string
  run: () => void
}
interface Toast {
  id: number
  message: string
  kind: ToastKind
  action?: ToastAction
}

const ToastContext = createContext<{ notify: (message: string, kind?: ToastKind, action?: ToastAction) => void } | null>(null)
const ICON = {
  success: <CircleCheck className="size-4 text-ok" />,
  error: <CircleAlert className="size-4 text-danger" />,
  info: <Info className="size-4 text-fg-muted" />,
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), [])
  const notify = useCallback(
    (message: string, kind: ToastKind = "info", action?: ToastAction) => {
      const id = nextId.current++
      setToasts((all) => [...all.filter((t) => t.message !== message).slice(-2), { id, message, kind, ...(action ? { action } : {}) }])
      setTimeout(() => dismiss(id), kind === "error" || action ? 8000 : 4000)
    },
    [dismiss],
  )
  const value = useMemo(() => ({ notify }), [notify])
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-[100] flex flex-col items-center gap-2">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.16 }}
              className="pointer-events-auto flex max-w-md items-start gap-2.5 rounded-lg border bg-surface py-2.5 pl-3.5 pr-2 shadow-pop"
            >
              <span className="mt-0.5 shrink-0">{ICON[t.kind]}</span>
              <p className="min-w-0 flex-1 break-words">{t.message}</p>
              {t.action && (
                <button
                  type="button"
                  data-cy="toast-action"
                  className="shrink-0 rounded px-1.5 font-medium text-link hover:underline"
                  onClick={() => {
                    t.action?.run()
                    dismiss(t.id)
                  }}
                >
                  {t.action.label}
                </button>
              )}
              <button
                type="button"
                data-cy="toast-dismiss"
                aria-label="Dismiss"
                className="shrink-0 rounded p-0.5 text-fg-faint hover:text-fg"
                onClick={() => dismiss(t.id)}
              >
                <X className="size-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const value = useContext(ToastContext)
  if (!value) throw new Error("useToast needs ToastProvider")
  return value
}

import { X } from "lucide-react"
import { Dialog } from "radix-ui"
import { useState, type FormEvent, type ReactNode } from "react"
import { cn } from "../../utils/cn"
import { Button, IconButton } from "./Button"
import { Field, Input } from "./Field"

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  size?: "sm" | "md" | "lg"
  footer?: ReactNode
  children?: ReactNode
}
const WIDTH = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-4xl" }

export function Modal({ open, onClose, title, description, size = "sm", footer, children }: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade bg-black/45" />
        <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6">
          <Dialog.Content
            {...(description ? {} : { "aria-describedby": undefined })}
            // Without a field that takes the focus, the dialog itself does. Otherwise it would land on Close.
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              if (e.currentTarget instanceof HTMLElement) e.currentTarget.focus()
            }}
            // In a search box that holds something, Escape empties the box. The next one closes the dialog.
            onEscapeKeyDown={(e) => {
              if (e.target instanceof HTMLInputElement && e.target.dataset.search && e.target.value) e.preventDefault()
            }}
            className={cn(
              "pointer-events-auto flex max-h-[92dvh] w-full animate-pop flex-col rounded-t-xl border bg-surface shadow-pop focus:outline-none sm:max-h-[88dvh] sm:rounded-xl",
              WIDTH[size],
            )}
          >
            <header className="flex items-start gap-3 px-5 pb-3 pt-4">
              <div className="min-w-0 flex-1">
                <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
                {description && <Dialog.Description className="mt-1 text-fg-muted">{description}</Dialog.Description>}
              </div>
              <IconButton label="Close" data-cy="modal-close" className="-mr-1.5" onClick={onClose}>
                <X />
              </IconButton>
            </header>
            {children && <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1">{children}</div>}
            {footer && <footer className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">{footer}</footer>}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description: ReactNode
  confirmLabel: string
  danger?: boolean
  loading?: boolean
}

export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel, danger = false, loading = false }: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button data-cy="confirm-cancel" onClick={onClose}>
            Cancel
          </Button>
          <Button data-cy="confirm-accept" variant={danger ? "danger" : "primary"} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  )
}

interface PromptDialogProps {
  open: boolean
  onClose: () => void
  onSubmit: (value: string) => void
  title: string
  label: string
  initial?: string
  hint?: string
  submitLabel: string
  maxLength?: number
  loading?: boolean
}

export function PromptDialog(props: PromptDialogProps) {
  // Remounted for each opening, so the field always starts from the current value.
  return (
    <Modal open={props.open} onClose={props.onClose} title={props.title}>
      <PromptForm {...props} />
    </Modal>
  )
}

function PromptForm({ onClose, onSubmit, label, initial = "", hint, submitLabel, maxLength = 120, loading = false }: PromptDialogProps) {
  const [value, setValue] = useState(initial)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (value.trim()) onSubmit(value.trim())
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={label} hint={hint}>
        {(p) => (
          <Input
            {...p}
            data-cy="prompt-input"
            autoFocus
            value={value}
            maxLength={maxLength}
            onChange={(e) => setValue(e.target.value)}
            onFocus={(e) => e.target.select()}
          />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button data-cy="prompt-cancel" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" data-cy="prompt-submit" variant="primary" disabled={!value.trim()} loading={loading}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}

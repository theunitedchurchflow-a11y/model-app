import { ChevronDown } from "lucide-react"
import { Switch as RadixSwitch } from "radix-ui"
import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react"
import { cn } from "../../utils/cn"

const CONTROL =
  "w-full rounded-md border bg-surface px-3 text-fg placeholder:text-fg-faint transition-colors hover:border-line-strong focus:border-link focus:outline-none focus:ring-1 focus:ring-link disabled:opacity-60 aria-[invalid=true]:border-danger [fieldset:disabled_&]:opacity-100 [fieldset:disabled_&]:hover:border-line"

/** Fields that some people may only read. They stay easy to read, but do not react. */
export const Editable = ({ on, className, children }: { on: boolean; className?: string; children: ReactNode }) => (
  <fieldset disabled={!on} className={cn("min-w-0", className)}>
    {children}
  </fieldset>
)

interface FieldProps {
  label: string
  hint?: ReactNode
  error?: string | undefined
  className?: string
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => ReactNode
}

/** Ties a label, a hint and an error to whatever control is rendered inside. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId()
  const noteId = `${id}-note`
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-[13px] font-medium">
        {label}
      </label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": error || hint ? noteId : undefined })}
      {(error || hint) && (
        <p id={noteId} role={error ? "alert" : undefined} className={cn("text-[13px]", error ? "text-danger" : "text-fg-muted")}>
          {error ?? hint}
        </p>
      )}
    </div>
  )
}

export const Input = ({ className, ref, ...rest }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) => (
  <input ref={ref} className={cn(CONTROL, "h-9", className)} {...rest} />
)

export const Textarea = ({ className, ref, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) => (
  <textarea ref={ref} className={cn(CONTROL, "min-h-20 py-2", className)} {...rest} />
)

export function Select({ className, children, wrapperClassName, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string }) {
  return (
    <span className={cn("relative block", wrapperClassName)}>
      <select className={cn(CONTROL, "h-9 appearance-none truncate pr-8", className)} {...rest}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-faint" />
    </span>
  )
}

export function Switch({
  label,
  hint,
  checked,
  onChange,
  disabled,
  ...rest
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  "data-cy"?: string
}) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-3">
      <label htmlFor={id} className="min-w-0">
        <span className="block text-[13px] font-medium">{label}</span>
        {hint && <span className="block text-[13px] text-fg-muted">{hint}</span>}
      </label>
      <RadixSwitch.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors data-[state=checked]:bg-rel disabled:opacity-50"
        {...rest}
      >
        <RadixSwitch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-surface shadow transition-transform data-[state=checked]:translate-x-[18px]" />
      </RadixSwitch.Root>
    </div>
  )
}

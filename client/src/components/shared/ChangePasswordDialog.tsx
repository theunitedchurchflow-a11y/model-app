import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { AuthEndpoints } from "../../endpoints/auth.endpoints"
import { useApiMutation } from "../../hooks/useApi"
import { Button } from "./Button"
import { Notice } from "./Display"
import { Field, Input } from "./Field"
import { Modal } from "./Modal"

const schema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z.string().min(8, "Use at least 8 characters").max(200, "Use at most 200 characters"),
})
type Values = z.infer<typeof schema>

export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Change password" description="You stay signed in here. Every other device is signed out.">
      <ChangePasswordForm onDone={onClose} />
    </Modal>
  )
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { currentPassword: "", newPassword: "" } })
  const change = useApiMutation((v: Values) => AuthEndpoints.changePassword(v), { success: "Password changed", silentError: true, onSuccess: onDone })
  const { errors } = form.formState
  return (
    <form noValidate onSubmit={form.handleSubmit((v) => change.run(v))} className="space-y-4">
      {change.error && (
        <Notice tone="danger">
          <span role="alert">{change.error}</span>
        </Notice>
      )}
      <Field label="Current password" error={errors.currentPassword?.message}>
        {(p) => <Input {...p} type="password" autoComplete="current-password" data-cy="current-password" {...form.register("currentPassword")} />}
      </Field>
      <Field label="New password" hint="At least 8 characters." error={errors.newPassword?.message ?? change.fieldErrors.newPassword}>
        {(p) => <Input {...p} type="password" autoComplete="new-password" data-cy="new-password" {...form.register("newPassword")} />}
      </Field>
      <div className="flex justify-end gap-2">
        <Button data-cy="password-cancel" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" data-cy="password-save" loading={change.loading}>
          Change password
        </Button>
      </div>
    </form>
  )
}

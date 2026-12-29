import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { Link, useLocation } from "react-router-dom"
import { z } from "zod"
import { AuthShell } from "../../components/shared/AuthShell"
import { Button } from "../../components/shared/Button"
import { Notice } from "../../components/shared/Display"
import { Field, Input } from "../../components/shared/Field"
import { SlowNotice } from "../../components/shared/States"
import { useSignUp } from "../../hooks/useAuthActions"
import type { InvitedState } from "../../types/domain.types"

// Mirrors the server's registerSchema.
const schema = z
  .object({
    name: z.string().trim().min(1, "Enter your name").max(80, "Use at most 80 characters"),
    email: z.string().trim().email("Enter a valid email address"),
    password: z.string().min(8, "Use at least 8 characters").max(200, "Use at most 200 characters"),
  })
  .refine((v) => v.password.toLowerCase() !== v.email.toLowerCase(), { path: ["password"], message: "Your password cannot be your email address" })
type Values = z.infer<typeof schema>

export default function SignUpPage() {
  const location = useLocation()
  const invited = (location.state as InvitedState | null)?.invited
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: "", email: invited?.email ?? "", password: "" } })
  const signUp = useSignUp()
  const { errors } = form.formState
  return (
    <AuthShell
      title="Create your account"
      lead={invited ? `Then “${invited.projectName}” opens, which was shared with you.` : "Your projects and lesson progress are saved to it."}
    >
      <form noValidate onSubmit={form.handleSubmit((v) => signUp.run(v))} className="space-y-4">
        {signUp.error && (
          <Notice tone="danger">
            <span role="alert">{signUp.error}</span>
          </Notice>
        )}
        <Field label="Name" error={errors.name?.message ?? signUp.fieldErrors.name}>
          {(p) => <Input {...p} autoComplete="name" data-cy="name" {...form.register("name")} />}
        </Field>
        <Field label="Email" hint={invited && "The invitation was sent to this address."} error={errors.email?.message ?? signUp.fieldErrors.email}>
          {(p) => <Input {...p} type="email" autoComplete="email" readOnly={Boolean(invited)} data-cy="email" {...form.register("email")} />}
        </Field>
        <Field label="Password" hint="At least 8 characters." error={errors.password?.message ?? signUp.fieldErrors.password}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" data-cy="password" {...form.register("password")} />}
        </Field>
        <Button type="submit" variant="primary" className="w-full" data-cy="sign-up" loading={signUp.loading}>
          Create account
        </Button>
        {signUp.loading && <SlowNotice />}
      </form>
      <p className="mt-6 text-fg-muted">
        Already have an account?{" "}
        <Link to="/sign-in" state={location.state} data-cy="go-sign-in" className="font-medium text-link hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}

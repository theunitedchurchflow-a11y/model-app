import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { Link, useLocation } from "react-router-dom"
import { z } from "zod"
import { AuthShell } from "../../components/shared/AuthShell"
import { Button } from "../../components/shared/Button"
import { Notice } from "../../components/shared/Display"
import { Field, Input } from "../../components/shared/Field"
import { SlowNotice } from "../../components/shared/States"
import { useSignIn } from "../../hooks/useAuthActions"
import type { InvitedState } from "../../types/domain.types"

const schema = z.object({ email: z.string().trim().email("Enter a valid email address"), password: z.string().min(1, "Enter your password") })
type Values = z.infer<typeof schema>

export default function SignInPage() {
  const location = useLocation()
  const invited = (location.state as InvitedState | null)?.invited
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: invited?.email ?? "", password: "" } })
  const signIn = useSignIn()
  const { errors } = form.formState
  return (
    <AuthShell
      title="Sign in"
      lead={invited ? `Sign in, and then “${invited.projectName}” opens, which was shared with you.` : "Pick up your projects and lessons where you left them."}
    >
      <form noValidate onSubmit={form.handleSubmit((v) => signIn.run(v))} className="space-y-4">
        {signIn.error && (
          <Notice tone="danger">
            <span role="alert">{signIn.error}</span>
          </Notice>
        )}
        <Field label="Email" error={errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" data-cy="email" {...form.register("email")} />}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {(p) => <Input {...p} type="password" autoComplete="current-password" data-cy="password" {...form.register("password")} />}
        </Field>
        <Button type="submit" variant="primary" className="w-full" data-cy="sign-in" loading={signIn.loading}>
          Sign in
        </Button>
        {signIn.loading && <SlowNotice />}
      </form>
      <p className="mt-6 text-fg-muted">
        New here?{" "}
        <Link to="/sign-up" state={location.state} data-cy="go-sign-up" className="font-medium text-link hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  )
}

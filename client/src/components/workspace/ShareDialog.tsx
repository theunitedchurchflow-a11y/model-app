import { UserMinus, UserPlus, X } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useAuth } from "../../contexts/AuthContext"
import { usePendingInvitations, useWithdrawInvitation } from "../../hooks/useInvitations"
import { useAddMember, useChangeMember, useLeaveProject, useMembers, useRemoveMember } from "../../hooks/useMembers"
import { useWorkspace } from "../../stores/workspace.store"
import type { AddedPerson, MemberRole, ProjectInvitation, ProjectMember } from "../../types/domain.types"
import { canManage, MEMBER_ROLES, ROLE_LABEL } from "../../utils/roles"
import { Button, IconButton } from "../shared/Button"
import { Notice } from "../shared/Display"
import { Field, Input, Select } from "../shared/Field"
import { ConfirmDialog, Modal } from "../shared/Modal"
import { CopyButton } from "../shared/SqlBlock"
import { QueryState, Skeleton } from "../shared/States"

/** Who can open the project, and what each of them may do. */
export function ShareDialog({ projectId, open, onClose }: { projectId: string; open: boolean; onClose: () => void }) {
  const name = useWorkspace((s) => s.name)
  return (
    <Modal open={open} onClose={onClose} size="md" title={`Share ${name}`}>
      <People projectId={projectId} />
    </Modal>
  )
}

function People({ projectId }: { projectId: string }) {
  const role = useWorkspace((s) => s.role)
  const { user } = useAuth()
  const members = useMembers(projectId)
  const leave = useLeaveProject()
  const [leaving, setLeaving] = useState(false)
  const manage = canManage(role)
  const invitations = usePendingInvitations(projectId, manage)
  return (
    <div className="space-y-5">
      {manage ? <AddPerson projectId={projectId} /> : <p className="text-fg-muted">The owner and those who can manage it choose who has access.</p>}
      <section aria-label="People with access">
        <h3 className="mb-1.5 text-[13px] font-semibold">People with access</h3>
        <QueryState loading={members.loading} error={members.error} empty={false} onRetry={members.refresh} skeleton={<Skeleton className="h-12" />}>
          <ul className="divide-y rounded-lg border">
            {members.data?.map((m) => (
              <Person key={m.userId} projectId={projectId} member={m} me={m.userId === user?.id} manage={manage} />
            ))}
            {manage && invitations.data?.map((i) => <Invited key={i.id} projectId={projectId} invitation={i} />)}
          </ul>
        </QueryState>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-fg-muted">
        <span className="flex items-center gap-1">
          Link for people with access
          <CopyButton text={`${window.location.origin}/project/${projectId}`} label="Copy link" />
        </span>
        {role !== "owner" && (
          <Button size="sm" variant="ghost" className="text-danger hover:text-danger" data-cy="leave-project" onClick={() => setLeaving(true)}>
            Leave project
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        onConfirm={() => user && leave.run({ projectId, userId: user.id })}
        title="Leave this project?"
        description="You can no longer open it, until someone adds you again. The project itself stays as it is."
        confirmLabel="Leave project"
        danger
        loading={leave.loading}
      />
    </div>
  )
}

function AddPerson({ projectId }: { projectId: string }) {
  const add = useAddMember(projectId)
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<MemberRole>("editor")
  const [added, setAdded] = useState<AddedPerson | null>(null)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setAdded(null)
    add.run(
      { email: email.trim(), role },
      {
        onSuccess: (person) => {
          setAdded(person)
          setEmail("")
        },
      },
    )
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex flex-wrap items-start gap-2">
        <Field label="Email of the person" className="min-w-56 flex-1" error={add.fieldErrors.email ?? add.error ?? undefined}>
          {(p) => (
            <Input
              {...p}
              type="email"
              data-cy="share-email"
              autoFocus
              autoComplete="off"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (add.error) add.reset()
              }}
            />
          )}
        </Field>
        <Field label="Access" className="w-36">
          {(p) => (
            <Select {...p} data-cy="share-role" value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
              {MEMBER_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {ROLE_LABEL[r.value]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button
          type="submit"
          variant="primary"
          data-cy="share-add"
          className="mt-[25px]"
          icon={<UserPlus className="size-4" />}
          loading={add.loading}
          disabled={!email.trim()}
        >
          Add
        </Button>
      </div>
      <p className="text-[13px] text-fg-muted">
        <b className="font-medium text-fg">{ROLE_LABEL[role]}.</b> {MEMBER_ROLES.find((r) => r.value === role)?.about}
      </p>
      {added && (
        <Notice tone={added.emailed ? "ok" : "warn"}>
          <span role="status">{outcomeOf(added)}</span>
          {added.link && (
            <span className="mt-1 flex items-center gap-1 font-medium" data-cy="invite-link">
              Invitation link for {added.email}
              <CopyButton text={added.link} label="Copy invitation link" />
            </span>
          )}
        </Notice>
      )}
    </form>
  )
}

function outcomeOf({ name, email, emailed }: AddedPerson): string {
  if (name === null)
    return emailed
      ? `${email} has no account yet, so we emailed an invitation. Once they sign up through it, the project opens for them.`
      : `${email} has no account yet, and no email could be sent. Send them this link yourself. It lets them sign up and opens the project.`
  return emailed
    ? `${name} now has access. An email with the link is on its way to ${email}.`
    : `${name} now has access, but no email could be sent, so let them know yourself. They find the project in their list, or through the link below.`
}

/** Someone who has not signed up yet. Adding the same email again sends a new invitation. */
function Invited({ projectId, invitation: i }: { projectId: string; invitation: ProjectInvitation }) {
  const withdraw = useWithdrawInvitation(projectId)
  return (
    <li className="flex items-center gap-3 px-3 py-2.5" data-cy={`invited-${i.email}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{i.email}</p>
        <p className="truncate text-[13px] text-fg-muted">Invited, has not signed up yet</p>
      </div>
      <span className="shrink-0 text-[13px] text-fg-muted">{ROLE_LABEL[i.role]}</span>
      <IconButton label={`Withdraw the invitation of ${i.email}`} data-cy="invite-withdraw" disabled={withdraw.loading} onClick={() => withdraw.run(i.id)}>
        <X />
      </IconButton>
    </li>
  )
}

function Person({ projectId, member: m, me, manage }: { projectId: string; member: ProjectMember; me: boolean; manage: boolean }) {
  const change = useChangeMember(projectId)
  const remove = useRemoveMember(projectId)
  // Changing one's own access could not be taken back, so it is left to the others.
  const fixed = !manage || me || m.role === "owner"
  return (
    <li className="flex items-center gap-3 px-3 py-2.5" data-cy={`person-${m.email}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {m.name}
          {me && <span className="font-normal text-fg-muted"> (you)</span>}
        </p>
        <p className="truncate text-[13px] text-fg-muted">{m.email}</p>
      </div>
      {fixed ? (
        <span className="shrink-0 text-[13px] text-fg-muted">{ROLE_LABEL[m.role]}</span>
      ) : (
        <>
          <Select
            aria-label={`Access of ${m.name}`}
            data-cy="person-role"
            wrapperClassName="w-32 shrink-0"
            className="h-8"
            value={change.loading ? change.variables?.role : m.role}
            disabled={change.loading || remove.loading}
            onChange={(e) => change.run({ userId: m.userId, role: e.target.value as MemberRole })}
          >
            {MEMBER_ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {ROLE_LABEL[r.value]}
              </option>
            ))}
          </Select>
          <IconButton label={`Remove ${m.name}`} data-cy="person-remove" disabled={remove.loading} onClick={() => remove.run(m.userId)}>
            <UserMinus />
          </IconButton>
        </>
      )}
    </li>
  )
}

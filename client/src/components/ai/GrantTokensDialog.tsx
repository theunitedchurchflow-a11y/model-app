import { useState, type FormEvent } from "react"
import { useGrantCredits } from "../../hooks/useAi"
import type { AiCreditAccount } from "../../types/ai.types"
import { count, tokens } from "../../utils/numbers"
import { Button } from "../shared/Button"
import { Notice } from "../shared/Display"
import { Field, Input } from "../shared/Field"
import { Modal } from "../shared/Modal"

const AMOUNTS = [50_000, 200_000, 1_000_000]

export function GrantTokensDialog({ account, onClose }: { account: AiCreditAccount | null; onClose: () => void }) {
  return (
    <Modal
      open={account !== null}
      onClose={onClose}
      title={account ? `Tokens for ${account.name}` : "Tokens"}
      description={account ? `${account.email} has ${tokens(account.balance)}.` : undefined}
    >
      {account && <GrantForm key={account.userId} account={account} onClose={onClose} />}
    </Modal>
  )
}

function GrantForm({ account, onClose }: { account: AiCreditAccount; onClose: () => void }) {
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const grant = useGrantCredits(onClose)
  const value = Number(amount)
  const valid = amount.trim() !== "" && Number.isInteger(value) && value !== 0
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (valid) grant.run({ userId: account.userId, name: account.name, amount: value, note: note.trim() })
  }
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <Field
        label="How many"
        error={grant.fieldErrors.amount}
        hint={valid ? `New balance: ${tokens(account.balance + value)}` : "Start with a minus sign to take tokens back."}
      >
        {(p) => <Input {...p} data-cy="grant-amount" type="number" step={1} autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap gap-2">
        {AMOUNTS.map((n) => (
          <Button key={n} size="sm" data-cy={`grant-${n}`} onClick={() => setAmount(String(n))}>
            {count(n)}
          </Button>
        ))}
      </div>
      <Field label="Note (optional)" hint="They see it in their history.">
        {(p) => <Input {...p} data-cy="grant-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      {grant.error && !grant.fieldErrors.amount && (
        <Notice tone="danger">
          <span role="alert">{grant.error}</span>
        </Notice>
      )}
      <div className="flex justify-end gap-2">
        <Button data-cy="grant-cancel" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" data-cy="grant-submit" disabled={!valid} loading={grant.loading}>
          {value < 0 ? "Take back" : "Give tokens"}
        </Button>
      </div>
    </form>
  )
}

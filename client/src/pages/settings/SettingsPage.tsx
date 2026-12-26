import { useState } from "react"
import { AiKeysCard } from "../../components/ai/AiKeysCard"
import { AiTokensAdminCard } from "../../components/ai/AiTokensAdminCard"
import { AiTokensCard } from "../../components/ai/AiTokensCard"
import { AiUsageCard } from "../../components/ai/AiUsageCard"
import { Notice } from "../../components/shared/Display"
import { Tabs } from "../../components/shared/Navigation"
import { useAiStatus, useCan } from "../../hooks/useAi"

const TABS = [
  { value: "own", label: "For you" },
  { value: "app", label: "For everyone" },
] as const

export default function SettingsPage() {
  const isAdmin = useCan("ai.managekeys")
  const [tab, setTab] = useState<"own" | "app">("own")
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">AI settings</h1>
        <p className="mt-1.5 text-fg-muted">
          AI answers questions, drafts models and comments on designs. The checks, the diagrams and the code never depend on it.
        </p>
      </header>
      {isAdmin && <Tabs items={TABS} value={tab} onChange={setTab} label="Whose settings" name="settings" />}
      {isAdmin && tab === "app" ? (
        <>
          <AiKeysCard key="app" scope="app" />
          <AiTokensAdminCard />
          <AiUsageCard />
        </>
      ) : (
        <>
          <InUse />
          <AiKeysCard key="own" scope="own" />
          <AiTokensCard />
        </>
      )}
    </div>
  )
}

function InUse() {
  const { data } = useAiStatus()
  if (!data?.storageReady) return null
  return (
    <Notice>
      {data.available
        ? `AI now runs on ${data.source === "user" ? "your own" : "the app’s"} ${data.providerLabel} key, with ${data.model}.`
        : "AI is off for you, because no key is saved yet. Add one below to switch it on."}
    </Notice>
  )
}

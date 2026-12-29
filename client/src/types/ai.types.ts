import type { DataType, DeleteRule } from "../engine/types"

export type AiTopic = "relationship" | "model" | "lesson"
export interface AiMessage {
  role: "user" | "assistant"
  content: string
}

export const AI_PROVIDERS = [
  { id: "anthropic", label: "Anthropic (Claude)", keysUrl: "https://platform.claude.com/settings/keys" },
  { id: "openai", label: "OpenAI", keysUrl: "https://platform.openai.com/api-keys" },
  { id: "gemini", label: "Google Gemini", keysUrl: "https://aistudio.google.com/apikey" },
  { id: "ollama", label: "Ollama", keysUrl: "https://ollama.com/settings/keys" },
] as const
export type AiProviderId = (typeof AI_PROVIDERS)[number]["id"]
export const OLLAMA_CLOUD = "https://ollama.com"

/** Mirrors the server's `features.ts`. */
export const AI_FEATURES = [
  { id: "tutor", label: "Ask the tutor", about: "Answers questions about a relationship, a model or a lesson." },
  { id: "model_draft", label: "Draft models", about: "Turns a description or a picture into tables to review." },
  { id: "design_review", label: "Review a design", about: "Comments on whether a model fits its purpose." },
  { id: "user_stories", label: "Write user stories", about: "Turns the models of a project into a first backlog." },
] as const
export type AiFeature = (typeof AI_FEATURES)[number]["id"]

/** `app`: the shared keys, for admins. `own`: a person's own keys, which are used instead of the shared ones. */
export type AiKeyScope = "app" | "own"
export const MAX_FAVORITES = 8

export interface AiKey {
  id: string
  provider: AiProviderId
  providerLabel: string
  name: string | null
  model: string
  chatModel: string | null
  featureModels: Partial<Record<AiFeature, string>>
  favoriteModels: string[]
  baseUrl: string | null
  /** Empty for a very short key. */
  keyLast4: string
  isActive: boolean
}
export interface AiModel {
  id: string
  label: string
  tier?: "capable" | "balanced" | "fast" | null
}
export interface AiKeyInput {
  provider: AiProviderId
  apiKey: string
  name: string | null
  model: string
  chatModel: string | null
  baseUrl: string | null
  makeActive: boolean
}
export interface AiKeyUsage {
  keyId: string
  model: string
  requests: number
  tokens: number
  limitedAt: string | null
}
export interface AiStatus {
  available: boolean
  source: "user" | "app" | null
  providerLabel: string | null
  model: string | null
  storageReady: boolean
  /** Keys are saved, but this server cannot open them. Missing from an older server. */
  unreadable?: boolean
  /** Null when nothing is counted: on a personal key, or with metering off. */
  credits: { balance: number } | null
}

export interface AiCreditEntry {
  id: string
  type: "grant" | "adjustment" | "usage"
  amount: number
  balanceAfter: number
  feature: AiFeature | null
  note: string | null
  createdAt: string
}
export interface AiCreditAccount {
  userId: string
  name: string
  email: string
  balance: number
}
export interface AiCreditSummary {
  metered: boolean
  totalBalance: number
  usedThisMonth: number
  givenThisMonth: number
}
interface AiUsageMeasures {
  requests: number
  failed: number
  people: number
  tokens: number
  typicalMs: number | null
}
export interface AiUsageReport {
  totals: AiUsageMeasures
  features: (AiUsageMeasures & { feature: AiFeature })[]
  errors: { kind: string; count: number }[]
}

interface AiDraftMeta {
  model: string
  creditsCharged: number
}
export interface AiAttachment {
  mimeType: "image/jpeg" | "application/pdf"
  /** Base64. */
  data: string
  name: string
}
export interface ModelDraftInput {
  description: string
  images: AiAttachment[]
  existingTables: string[]
  currentDraft: string
  answers: { question: string; answer: string }[]
}
export interface ModelDraft extends AiDraftMeta {
  summary: string
  tables: {
    name: string
    description: string
    columns: { name: string; type: DataType; primaryKey: boolean; required: boolean; unique: boolean }[]
  }[]
  /** `table` holds the foreign key. */
  links: { table: string; column: string; references: string; oneToOne: boolean; onDelete: DeleteRule }[]
  assumptions: string[]
  followUpQuestions: string[]
  imagesIgnored: boolean
}
export interface UserStoriesInput {
  name: string
  notes: string
  about: string
  facts: string
  /** What the stories may be about. */
  tables: string[]
  /** Whether these were chosen out of a larger project. */
  focused: boolean
}
export interface UserStory {
  area: string
  title: string
  /** Without “As a”, and likewise for the next two, because `storySentence` adds them. */
  role: string
  want: string
  benefit: string
  acceptance: string[]
  tables: string[]
  /** `assumed` when the AI had to guess who wants it, or why. */
  basis: "model" | "assumed"
}
export interface UserStories extends AiDraftMeta {
  stories: UserStory[]
  questions: string[]
}
export interface DesignReviewInput {
  name: string
  notes: string
  facts: string
  tables: { name: string; columns: string[] }[]
  alreadyFound: string[]
}
export interface DesignReview extends AiDraftMeta {
  overall: string
  strengths: string[]
  findings: {
    title: string
    kind: "missing_table" | "relationship" | "repeated_data" | "missing_column" | "naming" | "rule" | "other"
    table: string | null
    column: string | null
    explanation: string
    suggestion: string
    certainty: "likely" | "worth_checking"
  }[]
  questions: string[]
}

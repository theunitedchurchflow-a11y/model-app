import { AI_PROVIDER_LABELS, type AiProviderId } from "../../../infrastructure/ai/aiProvider";
import type { AiKeySource } from "../domain/aiErrors";
import type { AiCreditType } from "../entities/aiCreditTransaction.entity";
import type { AiCredential } from "../entities/aiCredential.entity";

export const AI_TOPICS = ["relationship", "model", "lesson"] as const;
export type AiTopic = (typeof AI_TOPICS)[number];

/** A saved key as the client sees it. The key itself is never returned, only its last four characters. */
export interface AiCredentialDTO {
  id: string;
  provider: AiProviderId;
  providerLabel: string;
  name: string | null;
  model: string;
  chatModel: string | null;
  featureModels: Record<string, string>;
  favoriteModels: string[];
  baseUrl: string | null;
  keyLast4: string;
  isActive: boolean;
}

export const toCredentialDTO = (k: AiCredential): AiCredentialDTO => ({
  id: k.id,
  provider: k.provider,
  providerLabel: AI_PROVIDER_LABELS[k.provider],
  name: k.name,
  model: k.model,
  chatModel: k.chatModel,
  featureModels: k.featureModels,
  favoriteModels: k.favoriteModels,
  baseUrl: k.baseUrl,
  keyLast4: k.keyLast4,
  isActive: k.isActive,
});

export interface AiCredentialListDTO {
  /** False without AI_KEYS_SECRET: keys cannot be saved, and AI is off. */
  storageReady: boolean;
  keys: AiCredentialDTO[];
}

/** What one model did on one key since the viewer's midnight. */
export interface KeyUsageDTO {
  keyId: string;
  model: string;
  requests: number;
  tokens: number;
  /** When it reached its quota or rate limit, unless it has answered since. */
  limitedAt: Date | null;
}

export interface AiKeyStatus {
  available: boolean;
  source: AiKeySource | null;
  provider: AiProviderId | null;
  providerLabel: string | null;
  model: string | null;
  storageReady: boolean;
  /** Keys are saved, but none opens, because AI_KEYS_SECRET is not the one they were saved with. */
  unreadable: boolean;
}

export interface AiStatusDTO extends AiKeyStatus {
  /** The person's own balance. Null on a personal key, or when AI is not metered. */
  credits: { balance: number } | null;
}

/** Comes with every draft, so the person can see what wrote it. */
export interface AiDraftMeta {
  provider: AiProviderId;
  model: string;
  creditsCharged: number;
}

interface UsageMeasures {
  requests: number;
  failed: number;
  people: number;
  tokens: number;
  /** The median time of the requests that worked. */
  typicalMs: number | null;
}

export interface AiUsageReportDTO {
  totals: UsageMeasures;
  features: (UsageMeasures & { feature: string })[];
  errors: { kind: string; count: number }[];
}

export interface CreditEntryDTO {
  id: string;
  type: AiCreditType;
  amount: number;
  balanceAfter: number;
  feature: string | null;
  note: string | null;
  createdAt: Date;
}

export interface CreditAccountDTO {
  userId: string;
  name: string;
  email: string;
  balance: number;
}

export interface CreditSummaryDTO {
  metered: boolean;
  totalBalance: number;
  usedThisMonth: number;
  givenThisMonth: number;
}

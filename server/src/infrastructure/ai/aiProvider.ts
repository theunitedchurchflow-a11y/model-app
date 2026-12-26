/**
 * The one contract every AI vendor sits behind. Feature code calls AiService, which calls an adapter from `providers.ts`.
 * Adapters hold no state: the key belongs to whoever is asking, so each call builds its own SDK client.
 */
export const AI_PROVIDERS = ["anthropic", "openai", "gemini", "ollama"] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

export const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Google Gemini",
  ollama: "Ollama",
};

export const AI_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"] as const;

/** A picture or a PDF. Ollama reads pictures only. */
export interface AiImage {
  mimeType: (typeof AI_IMAGE_TYPES)[number];
  /** Base64, without a `data:` prefix. */
  data: string;
  name?: string;
}

interface AiCall {
  model: string;
  timeoutMs?: number;
  /** Ollama only. */
  baseUrl?: string;
  system: string;
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export interface AiGenerateRequest extends AiCall {
  prompt: string;
  /** A model that cannot see must fail with `invalid_request`, so that AiService can ask again without them. */
  images?: AiImage[];
  schemaName: string;
  /** Every property in `required`, and `additionalProperties: false`: OpenAI's strict mode needs both. */
  jsonSchema: Record<string, unknown>;
  /** One quick decision: an adapter that can turn thinking down does. */
  reasoning?: "low";
}

export interface AiGenerateResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiChatRequest extends AiCall {
  messages: AiChatMessage[];
}

export type AiModelTier = "capable" | "balanced" | "fast";

export interface AiModelInfo {
  id: string;
  label: string;
  tier?: AiModelTier | null;
}

export interface AiProvider {
  readonly id: AiProviderId;
  generate(apiKey: string, request: AiGenerateRequest): Promise<AiGenerateResult>;
  stream(apiKey: string, request: AiChatRequest, onText: (delta: string) => void): Promise<AiGenerateResult>;
  /** Doubles as the key check: a bad key must fail with kind `auth`. */
  listModels(apiKey: string, baseUrl?: string): Promise<AiModelInfo[]>;
}

export type AiErrorKind =
  | "auth"
  /** The plan, quota or balance of the account behind the key. */
  | "account"
  | "rate_limit"
  | "invalid_request"
  | "refused"
  | "truncated"
  /** Network, timeout, 5xx, and anything else. */
  | "unavailable";

/** Checked first, because providers report this as 400, 402, 403 or 429. */
export function isAccountProblem(status: number | undefined, message: string): boolean {
  return (
    status === 402 || /subscri|upgrade your|quota|billing|credit balance|insufficient (balance|credit|fund)|payment required|paid plan|free tier/i.test(message)
  );
}

/** The shared end of every adapter's `normalise`, after its own special cases. */
export function kindFromStatus(status: number | undefined, message: string): AiErrorKind {
  if (isAccountProblem(status, message)) return "account";
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate_limit";
  if (status !== undefined && status >= 400 && status < 500 && status !== 408) return "invalid_request";
  return "unavailable";
}

export class AiProviderError extends Error {
  constructor(
    public readonly kind: AiErrorKind,
    /** The vendor's own words. For server logs only. */
    public readonly detail: string,
    public readonly status?: number,
  ) {
    super(`AI provider error (${kind}): ${detail}`);
    this.name = "AiProviderError";
  }
}

export function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err) ?? String(err);
  } catch {
    return String(err);
  }
}

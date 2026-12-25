export type AiErrorKind = "auth" | "rate_limit" | "invalid_request" | "refused" | "truncated" | "unavailable";

/** Vendor errors normalised for the rest of the app. `detail` is for logs only. */
export class AiProviderError extends Error {
  constructor(
    public readonly kind: AiErrorKind,
    public readonly detail: string,
  ) {
    super(`AI provider error: ${kind}`);
  }
}

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiRequest {
  system: string;
  messages: AiMessage[];
  maxTokens: number;
  signal?: AbortSignal;
}

export interface AiResult {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/** Add a vendor by writing one adapter and adding one line to `providers.ts`. */
export interface AiProvider {
  readonly name: string;
  stream(request: AiRequest, onText: (delta: string) => void): Promise<AiResult>;
}

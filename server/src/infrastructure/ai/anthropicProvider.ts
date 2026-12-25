import Anthropic from "@anthropic-ai/sdk";
import { AiProviderError, type AiProvider, type AiRequest, type AiResult } from "./aiProvider";

export class AnthropicProvider implements AiProvider {
  readonly name = "Claude";
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string,
    timeout: number,
  ) {
    this.client = new Anthropic({ apiKey, timeout, maxRetries: 1 });
  }

  async stream({ system, messages, maxTokens, signal }: AiRequest, onText: (delta: string) => void): Promise<AiResult> {
    try {
      const stream = this.client.beta.messages.stream(
        {
          model: this.model,
          max_tokens: maxTokens,
          system,
          messages,
          thinking: { type: "adaptive" },
          output_config: { effort: "low" },
          // A policy decline is re-run on the recommended fallback model inside the same call.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        },
        { signal },
      );
      stream.on("text", onText);
      const message = await stream.finalMessage();
      if (message.stop_reason === "refusal")
        throw new AiProviderError("refused", message.stop_details?.type === "refusal" ? (message.stop_details.category ?? "refusal") : "refusal");
      if (message.stop_reason === "max_tokens") throw new AiProviderError("truncated", "max_tokens");
      const text = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      return { text, model: message.model, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens };
    } catch (err) {
      throw normalise(err);
    }
  }
}

function normalise(err: unknown): unknown {
  if (err instanceof AiProviderError || err instanceof Anthropic.APIUserAbortError) return err;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return new AiProviderError("auth", err.message);
  if (err instanceof Anthropic.RateLimitError) return new AiProviderError("rate_limit", err.message);
  if (err instanceof Anthropic.BadRequestError || err instanceof Anthropic.NotFoundError) return new AiProviderError("invalid_request", err.message);
  return new AiProviderError("unavailable", err instanceof Error ? err.message : String(err));
}

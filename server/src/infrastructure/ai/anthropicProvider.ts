import Anthropic from "@anthropic-ai/sdk";
import { env } from "../../config/env";
import {
  AiProviderError,
  kindFromStatus,
  messageOf,
  type AiGenerateRequest,
  type AiGenerateResult,
  type AiImage,
  type AiModelInfo,
  type AiProvider,
} from "./aiProvider";

const clientFor = (apiKey: string, timeout = env.ai.requestTimeoutMs) => new Anthropic({ apiKey, timeout, maxRetries: 1 });

export function normalise(err: unknown): AiProviderError {
  if (err instanceof AiProviderError) return err;
  const message = messageOf(err);
  if (err instanceof Anthropic.APIError) return new AiProviderError(kindFromStatus(err.status, message), message, err.status);
  return new AiProviderError("unavailable", message);
}

/** Pictures and PDFs go before the text. */
export function userContent(prompt: string, images: AiImage[] = []): Anthropic.ContentBlockParam[] {
  return [
    ...images.map((img): Anthropic.ContentBlockParam =>
      img.mimeType === "application/pdf"
        ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: img.data }, ...(img.name ? { title: img.name } : {}) }
        : { type: "image", source: { type: "base64", media_type: img.mimeType, data: img.data } },
    ),
    { type: "text", text: prompt },
  ];
}

type JsonSchema = AiGenerateRequest["jsonSchema"];
const PLAIN_KEYWORDS = new Set(["type", "enum", "const", "default", "title", "description", "format", "pattern", "required", "additionalProperties", "$ref"]);

/**
 * Keeps only the keywords Anthropic accepts: a limit such as `maxItems` gets the whole request refused.
 * Leaving one out only allows more, and each feature checks and trims the reply itself.
 */
export function supportedSchema(schema: JsonSchema): JsonSchema {
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === "properties" || key === "$defs") {
      out[key] = Object.fromEntries(Object.entries(value as Record<string, JsonSchema>).map(([name, s]) => [name, supportedSchema(s)]));
    } else if (key === "items") out[key] = supportedSchema(value as JsonSchema);
    else if (key === "anyOf" || key === "allOf") out[key] = (value as JsonSchema[]).map(supportedSchema);
    else if (PLAIN_KEYWORDS.has(key)) out[key] = value;
  }
  return out;
}

export function resultOf(message: Pick<Anthropic.Message, "content" | "stop_reason" | "usage">): AiGenerateResult {
  if (message.stop_reason === "refusal") throw new AiProviderError("refused", "stop_reason=refusal");
  if (message.stop_reason === "max_tokens") throw new AiProviderError("truncated", "stop_reason=max_tokens");
  const { usage: u } = message;
  return {
    text: message.content.map((b) => (b.type === "text" ? b.text : "")).join(""),
    // Cached input is still input.
    inputTokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    outputTokens: u.output_tokens,
  };
}

/** Sends no `thinking` or `effort`: the owner picks the model, and older ones reject settings that newer ones need. */
export const anthropicProvider: AiProvider = {
  id: "anthropic",

  async generate(apiKey, r) {
    try {
      const message = await clientFor(apiKey, r.timeoutMs).messages.create(
        {
          model: r.model,
          max_tokens: r.maxOutputTokens,
          system: r.system,
          messages: [{ role: "user", content: userContent(r.prompt, r.images) }],
          output_config: { format: { type: "json_schema", schema: supportedSchema(r.jsonSchema) } },
        },
        { signal: r.signal },
      );
      return resultOf(message);
    } catch (err) {
      throw normalise(err);
    }
  },

  async stream(apiKey, r, onText) {
    try {
      const stream = clientFor(apiKey, r.timeoutMs)
        .messages.stream(
          {
            model: r.model,
            max_tokens: r.maxOutputTokens,
            system: [{ type: "text", text: r.system, cache_control: { type: "ephemeral" } }],
            messages: r.messages.map((m) => ({ role: m.role, content: m.content })),
          },
          { signal: r.signal },
        )
        .on("text", (delta) => onText(delta));
      return resultOf(await stream.finalMessage());
    } catch (err) {
      throw normalise(err);
    }
  },

  async listModels(apiKey) {
    try {
      const models: AiModelInfo[] = [];
      for await (const m of clientFor(apiKey, 30_000).models.list()) models.push({ id: m.id, label: m.display_name || m.id });
      return models;
    } catch (err) {
      throw normalise(err);
    }
  },
};

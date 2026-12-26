import OpenAI from "openai";
import { env } from "../../config/env";
import { AiProviderError, kindFromStatus, messageOf, type AiImage, type AiProvider } from "./aiProvider";

const clientFor = (apiKey: string, timeout = env.ai.requestTimeoutMs) => new OpenAI({ apiKey, timeout, maxRetries: 1 });

export function normalise(err: unknown): AiProviderError {
  if (err instanceof AiProviderError) return err;
  const message = messageOf(err);
  if (err instanceof OpenAI.APIError) return new AiProviderError(kindFromStatus(err.status, message), message, err.status);
  return new AiProviderError("unavailable", message);
}

export function userContent(prompt: string, images: AiImage[] = []): OpenAI.ChatCompletionContentPart[] {
  return [
    { type: "text", text: prompt },
    ...images.map((img): OpenAI.ChatCompletionContentPart =>
      img.mimeType === "application/pdf"
        ? { type: "file", file: { filename: img.name || "document.pdf", file_data: `data:application/pdf;base64,${img.data}` } }
        : { type: "image_url", image_url: { url: `data:${img.mimeType};base64,${img.data}` } },
    ),
  ];
}

export function checkFinish(finishReason: string | null | undefined, refusal?: string | null): void {
  if (finishReason === "content_filter" || refusal) throw new AiProviderError("refused", refusal || "finish_reason=content_filter");
  if (finishReason === "length") throw new AiProviderError("truncated", "finish_reason=length");
}

const CHAT_MODEL = /^(gpt-|o\d|chatgpt-)/;
const NOT_CHAT = /(audio|realtime|tts|transcribe|image|embedding|instruct|search|moderation)/;
export const isChatModel = (id: string): boolean => CHAT_MODEL.test(id) && !NOT_CHAT.test(id);

export const openaiProvider: AiProvider = {
  id: "openai",

  async generate(apiKey, r) {
    try {
      const completion = await clientFor(apiKey, r.timeoutMs).chat.completions.create(
        {
          model: r.model,
          max_completion_tokens: r.maxOutputTokens,
          messages: [
            { role: "system", content: r.system },
            { role: "user", content: userContent(r.prompt, r.images) },
          ],
          response_format: { type: "json_schema", json_schema: { name: r.schemaName, schema: r.jsonSchema, strict: true } },
        },
        { signal: r.signal },
      );
      const choice = completion.choices[0];
      checkFinish(choice?.finish_reason, choice?.message?.refusal);
      return {
        text: choice?.message?.content ?? "",
        inputTokens: completion.usage?.prompt_tokens ?? 0,
        outputTokens: completion.usage?.completion_tokens ?? 0,
      };
    } catch (err) {
      throw normalise(err);
    }
  },

  async stream(apiKey, r, onText) {
    try {
      const stream = await clientFor(apiKey, r.timeoutMs).chat.completions.create(
        {
          model: r.model,
          max_completion_tokens: r.maxOutputTokens,
          stream: true,
          // The token counts arrive on a last chunk that has no choices.
          stream_options: { include_usage: true },
          messages: [{ role: "system", content: r.system }, ...r.messages.map((m) => ({ role: m.role, content: m.content }))],
        },
        { signal: r.signal },
      );
      const result = { text: "", inputTokens: 0, outputTokens: 0 };
      let finishReason: string | null = null;
      let refusal = "";
      for await (const chunk of stream) {
        const choice = chunk.choices[0];
        const delta = choice?.delta?.content;
        if (delta) {
          result.text += delta;
          onText(delta);
        }
        refusal += choice?.delta?.refusal ?? "";
        finishReason = choice?.finish_reason ?? finishReason;
        if (chunk.usage) {
          result.inputTokens = chunk.usage.prompt_tokens;
          result.outputTokens = chunk.usage.completion_tokens;
        }
      }
      checkFinish(finishReason, refusal);
      return result;
    } catch (err) {
      throw normalise(err);
    }
  },

  async listModels(apiKey) {
    try {
      const all: { id: string; created: number }[] = [];
      for await (const m of clientFor(apiKey, 30_000).models.list()) if (isChatModel(m.id)) all.push({ id: m.id, created: m.created });
      return all.sort((a, b) => b.created - a.created).map((m) => ({ id: m.id, label: m.id }));
    } catch (err) {
      throw normalise(err);
    }
  },
};

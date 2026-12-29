import { Ollama, type ChatResponse } from "ollama";
import { env } from "../../config/env";
import { AiProviderError, kindFromStatus, messageOf, type AiProvider } from "./aiProvider";
import { checkServerAddress, OLLAMA_CLOUD } from "./serverAddress";

const DEFAULT_CONTEXT = 4096;
/** Room for the longest prompt, a project of the largest size for user stories, and its reply. */
const MAX_CONTEXT = 65_536;
const TOKENS_PER_IMAGE = 1500;

/** The SDK has no timeout. A redirect is refused, because it could lead to an address that was never checked. */
const guardedFetch =
  (timeoutMs: number, caller?: AbortSignal): typeof fetch =>
  (input, init = {}) => {
    const signals = [AbortSignal.timeout(timeoutMs), init.signal, caller].filter((s): s is AbortSignal => Boolean(s));
    return fetch(input, { ...init, redirect: "error", signal: AbortSignal.any(signals) });
  };

function clientFor(apiKey: string, baseUrl?: string, timeoutMs = env.ai.requestTimeoutMs, signal?: AbortSignal): Ollama {
  // Checked again on every call: the rules may have tightened since the address was saved.
  const server = checkServerAddress(baseUrl || OLLAMA_CLOUD, !env.isProduction);
  if ("problem" in server) throw new AiProviderError("invalid_request", server.problem);
  return new Ollama({ host: server.url, ...(apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}), fetch: guardedFetch(timeoutMs, signal) });
}

export function normalise(err: unknown): AiProviderError {
  if (err instanceof AiProviderError) return err;
  const message = messageOf(err);
  // The SDK throws `ResponseError { status_code }` but does not export the class.
  const status = (err as { status_code?: unknown } | null)?.status_code;
  return typeof status === "number" ? new AiProviderError(kindFromStatus(status, message), message, status) : new AiProviderError("unavailable", message);
}

/**
 * Ollama silently drops the start of a prompt that is longer than its window, and the instructions are at the start.
 * Returns the window to ask for, or undefined when the default is enough.
 */
export function contextFor(promptChars: number, maxOutputTokens: number, imageCount = 0): number | undefined {
  const estimate = Math.ceil(promptChars / 3) + maxOutputTokens + imageCount * TOKENS_PER_IMAGE;
  return estimate <= DEFAULT_CONTEXT ? undefined : Math.min(MAX_CONTEXT, Math.ceil(estimate / 1024) * 1024);
}

/** Not every open model honours `format`, so the schema is also written out. */
export const systemWithSchema = (system: string, jsonSchema: Record<string, unknown>): string =>
  `${system}\n\nReply with one JSON object and nothing else: no explanation and no code fence. Include every field. It must match this JSON Schema:\n${JSON.stringify(jsonSchema)}`;

const optionsFor = (chars: number, maxOutputTokens: number, images = 0) => {
  const context = contextFor(chars, maxOutputTokens, images);
  return { num_predict: maxOutputTokens, ...(context ? { num_ctx: context } : {}) };
};

function checkDone(response: Pick<ChatResponse, "done_reason">): void {
  if (response.done_reason === "length") throw new AiProviderError("truncated", "done_reason=length");
}

/**
 * Ollama Cloud lists its models to anyone, so the list says nothing about the key.
 * It checks the key before it looks for the model, so asking for one that does not exist is a free test.
 */
async function checkCloudKey(client: Ollama): Promise<void> {
  try {
    await client.chat({ model: "relatedb-key-check", messages: [], stream: false });
  } catch (err) {
    const problem = normalise(err);
    if (problem.kind === "auth" || problem.kind === "unavailable") throw problem;
  }
}

export const ollamaProvider: AiProvider = {
  id: "ollama",

  async generate(apiKey, r) {
    try {
      const system = systemWithSchema(r.system, r.jsonSchema);
      const images = (r.images ?? []).filter((img) => img.mimeType.startsWith("image/")).map((img) => img.data);
      // Ollama cannot read PDFs. Saying so lets AiService tell the person that the file was ignored.
      if (images.length < (r.images ?? []).length) throw new AiProviderError("invalid_request", "Ollama cannot read a PDF document");
      const response = await clientFor(apiKey, r.baseUrl, r.timeoutMs, r.signal).chat({
        model: r.model,
        stream: false,
        format: r.jsonSchema,
        messages: [
          { role: "system", content: system },
          { role: "user", content: r.prompt, ...(images.length ? { images } : {}) },
        ],
        options: optionsFor(system.length + r.prompt.length, r.maxOutputTokens, images.length),
      });
      checkDone(response);
      return { text: response.message?.content ?? "", inputTokens: response.prompt_eval_count ?? 0, outputTokens: response.eval_count ?? 0 };
    } catch (err) {
      throw normalise(err);
    }
  },

  async stream(apiKey, r, onText) {
    try {
      const messages = [{ role: "system", content: r.system }, ...r.messages.map((m) => ({ role: m.role as string, content: m.content }))];
      const chars = messages.reduce((n, m) => n + m.content.length, 0);
      const stream = await clientFor(apiKey, r.baseUrl, r.timeoutMs, r.signal).chat({
        model: r.model,
        stream: true,
        messages,
        options: optionsFor(chars, r.maxOutputTokens),
      });
      const result = { text: "", inputTokens: 0, outputTokens: 0 };
      for await (const part of stream) {
        const delta = part.message?.content;
        if (delta) {
          result.text += delta;
          onText(delta);
        }
        if (!part.done) continue;
        checkDone(part);
        result.inputTokens = part.prompt_eval_count ?? 0;
        result.outputTokens = part.eval_count ?? 0;
      }
      return result;
    } catch (err) {
      throw normalise(err);
    }
  },

  async listModels(apiKey, baseUrl) {
    try {
      const client = clientFor(apiKey, baseUrl, 30_000);
      if (new URL(baseUrl || OLLAMA_CLOUD).host === new URL(OLLAMA_CLOUD).host) await checkCloudKey(client);
      const { models } = await client.list();
      return models.map((m) => ({ id: m.name, label: m.name }));
    } catch (err) {
      throw normalise(err);
    }
  },
};

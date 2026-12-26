import { ApiError, GoogleGenAI, ThinkingLevel, type GenerateContentResponse, type Part, type ThinkingConfig } from "@google/genai";
import { env } from "../../config/env";
import {
  AiProviderError,
  isAccountProblem,
  kindFromStatus,
  messageOf,
  type AiGenerateRequest,
  type AiGenerateResult,
  type AiImage,
  type AiModelInfo,
  type AiProvider,
} from "./aiProvider";

/** `attempts` counts the first request, so 2 is one retry, as with the other vendors. */
const clientFor = (apiKey: string, timeout = env.ai.requestTimeoutMs) => new GoogleGenAI({ apiKey, httpOptions: { timeout, retryOptions: { attempts: 2 } } });

export function normalise(err: unknown): AiProviderError {
  if (err instanceof AiProviderError) return err;
  const message = messageOf(err);
  if (!(err instanceof ApiError)) return new AiProviderError("unavailable", message);
  // Gemini reports a bad key as 400 "API key not valid", not 401.
  const badKey = err.status === 400 && /api[ _-]?key/i.test(message) && !isAccountProblem(err.status, message);
  return new AiProviderError(badKey ? "auth" : kindFromStatus(err.status, message), message, err.status);
}

export const userParts = (prompt: string, images: AiImage[] = []): Part[] => [
  { text: prompt },
  ...images.map((img): Part => ({ inlineData: { mimeType: img.mimeType, data: img.data } })),
];

const BLOCKED_FINISH = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"]);

export function checkResponse(response: Pick<GenerateContentResponse, "promptFeedback" | "candidates"> | undefined): void {
  const blockReason = response?.promptFeedback?.blockReason;
  if (blockReason) throw new AiProviderError("refused", `blockReason=${blockReason}`);
  const finish = response?.candidates?.[0]?.finishReason as string | undefined;
  if (finish && BLOCKED_FINISH.has(finish)) throw new AiProviderError("refused", `finishReason=${finish}`);
  if (finish === "MAX_TOKENS") throw new AiProviderError("truncated", "finishReason=MAX_TOKENS");
}

function tokensOf(response: GenerateContentResponse | undefined) {
  const u = response?.usageMetadata;
  // Thinking is billed as output.
  return { inputTokens: u?.promptTokenCount ?? 0, outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0) };
}

/** Models that are not recognised keep their own default, because a setting they do not take fails the request. */
export function thinkingFor(model: string, reasoning: AiGenerateRequest["reasoning"]): ThinkingConfig | undefined {
  const version = reasoning === "low" ? /^gemini-(\d+)(?:\.(\d+))?(?![\d.])/.exec(model) : null;
  if (!version) return undefined;
  const [major, minor] = [Number(version[1]), Number(version[2] ?? 0)];
  if (major >= 3) return { thinkingLevel: ThinkingLevel.LOW };
  return major === 2 && minor >= 5 ? { thinkingBudget: 1024 } : undefined;
}

async function generateOnce(apiKey: string, r: AiGenerateRequest, thinkingConfig?: ThinkingConfig): Promise<AiGenerateResult> {
  const response = await clientFor(apiKey, r.timeoutMs).models.generateContent({
    model: r.model,
    contents: [{ role: "user", parts: userParts(r.prompt, r.images) }],
    config: {
      systemInstruction: r.system,
      responseMimeType: "application/json",
      responseJsonSchema: r.jsonSchema,
      maxOutputTokens: r.maxOutputTokens,
      ...(r.signal ? { abortSignal: r.signal } : {}),
      ...(thinkingConfig ? { thinkingConfig } : {}),
    },
  });
  checkResponse(response);
  return { text: response.text ?? "", ...tokensOf(response) };
}

const NOT_CHAT = /(tts|image|audio|embedding|live|native-audio|robotics|computer-use)/;
export const isChatModel = (id: string, actions: string[] | undefined): boolean =>
  id.startsWith("gemini") && Boolean(actions?.includes("generateContent")) && !NOT_CHAT.test(id);

export const geminiProvider: AiProvider = {
  id: "gemini",

  async generate(apiKey, r) {
    const thinking = thinkingFor(r.model, r.reasoning);
    try {
      return await generateOnce(apiKey, r, thinking).catch((err: unknown) => {
        const rejected = thinking && err instanceof ApiError && err.status === 400 && /thinking/i.test(err.message);
        if (!rejected) throw err;
        return generateOnce(apiKey, r);
      });
    } catch (err) {
      throw normalise(err);
    }
  },

  async stream(apiKey, r, onText) {
    try {
      const stream = await clientFor(apiKey, r.timeoutMs).models.generateContentStream({
        model: r.model,
        contents: r.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        config: { systemInstruction: r.system, maxOutputTokens: r.maxOutputTokens, ...(r.signal ? { abortSignal: r.signal } : {}) },
      });
      let text = "";
      let last: GenerateContentResponse | undefined;
      for await (const chunk of stream) {
        last = chunk;
        checkResponse(chunk);
        if (chunk.text) {
          text += chunk.text;
          onText(chunk.text);
        }
      }
      // The counts are running totals, so the last chunk is the bill.
      return { text, ...tokensOf(last) };
    } catch (err) {
      throw normalise(err);
    }
  },

  async listModels(apiKey) {
    try {
      const models: AiModelInfo[] = [];
      for await (const m of await clientFor(apiKey, 30_000).models.list()) {
        const id = (m.name ?? "").replace(/^models\//, "");
        if (isChatModel(id, m.supportedActions)) models.push({ id, label: m.displayName || id });
      }
      return models;
    } catch (err) {
      throw normalise(err);
    }
  },
};

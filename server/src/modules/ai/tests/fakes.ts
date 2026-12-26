import { permissionsOf } from "../../../config/permissions";
import type { AiGenerateRequest, AiGenerateResult, AiProvider } from "../../../infrastructure/ai/aiProvider";
import type { Actor } from "../../../shared/http/request";
import type { AiCredential } from "../entities/aiCredential.entity";
import type { NewAiUsage } from "../repositories/aiUsage.repository";
import type { ResolvedCredential } from "../services/aiCredential.service";

export const person = (id = "u1", isAdmin = false): Actor => ({ id, email: `${id}@example.test`, name: id, permissions: permissionsOf(isAdmin) });

export const reply = (text: string, inputTokens = 100, outputTokens = 50): AiGenerateResult => ({ text, inputTokens, outputTokens });

type Step = AiGenerateResult | Error | ((req: AiGenerateRequest) => AiGenerateResult);

/** Answers each `generate` with the next step for that model, and keeps what it was sent. */
export function scriptedProvider(steps: Record<string, Step[]>) {
  const sent: AiGenerateRequest[] = [];
  const provider: AiProvider = {
    id: "openai",
    generate: async (_key, req) => {
      sent.push(req);
      const step = steps[req.model]?.shift();
      if (!step) throw new Error(`No step left for ${req.model}`);
      if (step instanceof Error) throw step;
      return typeof step === "function" ? step(req) : step;
    },
    stream: async () => reply(""),
    listModels: async () => [],
  };
  return { provider, sent };
}

export const resolved = (values: Partial<ResolvedCredential> = {}): ResolvedCredential => ({
  keyId: "k1",
  apiKey: "sk-secret-key-value",
  provider: "openai",
  model: "main",
  chatModel: null,
  baseUrl: null,
  source: "app",
  ...values,
});

export function usageLog() {
  const rows: NewAiUsage[] = [];
  return { rows, record: async (row: NewAiUsage) => void rows.push(row) };
}

export const storedKey = (values: Partial<AiCredential>): AiCredential =>
  ({
    id: "k1",
    userId: null,
    provider: "openai",
    name: null,
    model: "main",
    chatModel: null,
    featureModels: {},
    favoriteModels: [],
    baseUrl: null,
    keyCiphertext: "",
    keyLast4: "alue",
    isActive: true,
    updatedById: null,
    ...values,
  }) as AiCredential;

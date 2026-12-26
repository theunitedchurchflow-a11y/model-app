import type { AiProvider, AiProviderId } from "./aiProvider";
import { anthropicProvider } from "./anthropicProvider";
import { geminiProvider } from "./geminiProvider";
import { ollamaProvider } from "./ollamaProvider";
import { openaiProvider } from "./openaiProvider";

const providers: Record<AiProviderId, AiProvider> = { anthropic: anthropicProvider, openai: openaiProvider, gemini: geminiProvider, ollama: ollamaProvider };

/** Services take one of these in their constructor, so that a test can pass a fake vendor. */
export type AiProviderResolver = (id: AiProviderId) => AiProvider;
export const providerFor: AiProviderResolver = (id) => providers[id];

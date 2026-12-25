import { env } from "../../config/env";
import type { AiProvider } from "./aiProvider";
import { AnthropicProvider } from "./anthropicProvider";

let provider: AiProvider | null | undefined;

/** The configured provider, or null when no key is set. The app works fully without one. */
export function resolveProvider(): AiProvider | null {
  if (provider === undefined) provider = env.ai.anthropicKey ? new AnthropicProvider(env.ai.anthropicKey, env.ai.model, env.ai.timeoutMs) : null;
  return provider;
}

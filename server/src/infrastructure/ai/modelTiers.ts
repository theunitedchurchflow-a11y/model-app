import type { AiModelTier, AiProviderId } from "./aiProvider";

/** Read from the model's name, for advice in the settings only. Nothing else may depend on it. */
export function modelTier(provider: AiProviderId, modelId: string): AiModelTier | null {
  const id = modelId.toLowerCase();
  switch (provider) {
    case "anthropic":
      if (id.includes("haiku")) return "fast";
      if (id.includes("sonnet")) return "balanced";
      return /opus|fable|mythos/.test(id) ? "capable" : null;
    case "openai":
      if (/nano|mini/.test(id)) return "fast";
      return /^(gpt-|o\d)/.test(id) ? "capable" : null;
    case "gemini":
      if (/flash-(lite|8b)/.test(id)) return "fast";
      if (id.includes("flash")) return "balanced";
      return /pro|ultra/.test(id) ? "capable" : null;
    default:
      return null;
  }
}

import { AI_LIMITS } from "../../../config/constants";
import { AiProviderError, type AiErrorKind, type AiProvider } from "../../../infrastructure/ai/aiProvider";
import { resolveProvider } from "../../../infrastructure/ai/providers";
import { logger } from "../../../infrastructure/logger/logger";
import { AppError } from "../../../shared/errors/AppError";
import { TUTOR_SYSTEM, buildMessages } from "../domain/tutorPrompt";
import type { AiStatusDTO } from "../dto/ai.dto";
import type { AskInput } from "../validators/ai.schema";

const FRIENDLY: Record<AiErrorKind, AppError> = {
  auth: AppError.unavailable("The AI tutor is not set up correctly on the server."),
  rate_limit: AppError.tooMany("The AI tutor is busy. Try again in a minute."),
  invalid_request: AppError.badGateway("The AI tutor could not read that question. Try rephrasing it."),
  refused: AppError.unprocessable("The AI tutor cannot answer that question. Try asking about your model."),
  truncated: AppError.badGateway("The answer was too long to finish. Try a narrower question."),
  unavailable: AppError.badGateway("The AI tutor did not respond. Try again."),
};

/** The only door to an AI vendor. It explains; it never decides whether a model is correct. */
export class AiService {
  static Instance = new AiService();
  constructor(private readonly provider: () => AiProvider | null = resolveProvider) {}

  status(): AiStatusDTO {
    const provider = this.provider();
    return { available: provider !== null, provider: provider?.name ?? null };
  }

  async ask({ topic, facts, question, history }: AskInput, onText: (delta: string) => void, signal?: AbortSignal): Promise<void> {
    const provider = this.provider();
    if (!provider) throw AppError.unavailable("The AI tutor is not set up on this server.");
    const startedAt = Date.now();
    try {
      const result = await provider.stream(
        { system: TUTOR_SYSTEM, messages: buildMessages(topic, facts, question, history), maxTokens: AI_LIMITS.maxTokens, signal },
        onText,
      );
      // Usage only: questions and answers are never logged.
      logger.info({ topic, model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, ms: Date.now() - startedAt }, "ai answer");
    } catch (err) {
      if (signal?.aborted) return;
      if (!(err instanceof AiProviderError)) throw err;
      logger.warn({ topic, kind: err.kind, detail: err.detail, ms: Date.now() - startedAt }, "ai request failed");
      throw FRIENDLY[err.kind];
    }
  }
}

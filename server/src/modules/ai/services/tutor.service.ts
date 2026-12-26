import { AI_LIMITS } from "../../../config/constants";
import type { Actor } from "../../../shared/http/request";
import { buildMessages, TUTOR_SYSTEM } from "../domain/tutorPrompt";
import type { AskInput } from "../validators/ai.schema";
import { AiService } from "./ai.service";

/** It explains what the client's engine worked out. It never decides whether a model is correct. */
export class TutorService {
  static Instance = new TutorService();
  constructor(private readonly ai: Pick<AiService, "streamText"> = AiService.Instance) {}

  async ask(actor: Actor, { topic, facts, question, history }: AskInput, onText: (delta: string) => void, signal: AbortSignal): Promise<{ model: string }> {
    const { model } = await this.ai.streamText(
      actor,
      { feature: "tutor", system: TUTOR_SYSTEM, messages: buildMessages(topic, facts, question, history), maxOutputTokens: AI_LIMITS.answerTokens, signal },
      onText,
    );
    return { model };
  }
}

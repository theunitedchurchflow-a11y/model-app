import { AI_LIMITS } from "../../../config/constants";
import { AppError } from "../../../shared/errors/AppError";
import type { Actor } from "../../../shared/http/request";
import { buildModelDraftPrompt, MODEL_DRAFT_SYSTEM, modelDraftJsonSchema, modelDraftSchema, tidyModelDraft, type ModelDraft } from "../domain/modelDraft";
import type { AiDraftMeta } from "../dto/ai.dto";
import type { ModelDraftBody } from "../validators/ai.schema";
import { AiService } from "./ai.service";

export type ModelDraftDTO = ModelDraft & AiDraftMeta & { imagesIgnored: boolean };

/** Writes a draft and saves nothing: the person adds what they accept in the import preview. */
export class ModelDraftService {
  static Instance = new ModelDraftService();
  constructor(private readonly ai: Pick<AiService, "generateJson"> = AiService.Instance) {}

  async draft(actor: Actor, { description, images, existingTables, currentDraft, answers }: ModelDraftBody, signal?: AbortSignal): Promise<ModelDraftDTO> {
    if (description === "" && images.length === 0) throw AppError.unprocessable("Describe what your app keeps track of, or add a picture of the diagram.");
    const { data, provider, model, creditsCharged, imagesIgnored } = await this.ai.generateJson(actor, {
      feature: "model_draft",
      system: MODEL_DRAFT_SYSTEM,
      prompt: buildModelDraftPrompt({ description, attachments: images.length, existingTables, currentDraft, answers }),
      images,
      schema: modelDraftSchema,
      schemaName: "model_draft",
      jsonSchema: modelDraftJsonSchema,
      timeoutMs: AI_LIMITS.draftTimeoutMs,
      signal,
      rejectionHints: [
        { includes: "tables:", message: "The AI found nothing to turn into tables. Say which things your app keeps track of, and how they belong together." },
      ],
    });
    return { ...tidyModelDraft(data, existingTables), provider, model, creditsCharged, imagesIgnored };
  }
}

import type { Actor } from "../../../shared/http/request";
import {
  buildDesignReviewPrompt,
  DESIGN_REVIEW_SYSTEM,
  designReviewJsonSchema,
  designReviewSchema,
  tidyDesignReview,
  type DesignReview,
} from "../domain/designReview";
import type { AiDraftMeta } from "../dto/ai.dto";
import type { DesignReviewBody } from "../validators/ai.schema";
import { AiService } from "./ai.service";

export type DesignReviewDTO = DesignReview & AiDraftMeta;

/** Advice only. The client's rule engine alone decides what is an error. */
export class DesignReviewService {
  static Instance = new DesignReviewService();
  constructor(private readonly ai: Pick<AiService, "generateJson"> = AiService.Instance) {}

  async review(actor: Actor, { tables, ...input }: DesignReviewBody, signal?: AbortSignal): Promise<DesignReviewDTO> {
    const { data, provider, model, creditsCharged } = await this.ai.generateJson(actor, {
      feature: "design_review",
      system: DESIGN_REVIEW_SYSTEM,
      prompt: buildDesignReviewPrompt(input),
      schema: designReviewSchema,
      schemaName: "design_review",
      jsonSchema: designReviewJsonSchema,
      signal,
    });
    return { ...tidyDesignReview(data, tables), provider, model, creditsCharged };
  }
}

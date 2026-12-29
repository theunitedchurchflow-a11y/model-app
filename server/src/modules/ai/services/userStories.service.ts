import { AI_LIMITS } from "../../../config/constants";
import type { Actor } from "../../../shared/http/request";
import { AiRequestError } from "../domain/aiErrors";
import {
  buildUserStoriesPrompt,
  tidyUserStories,
  USER_STORIES_SYSTEM,
  userStoriesJsonSchema,
  userStoriesSchema,
  type UserStories,
} from "../domain/userStories";
import type { AiDraftMeta } from "../dto/ai.dto";
import type { UserStoriesBody } from "../validators/ai.schema";
import { AiService } from "./ai.service";

export type UserStoriesDTO = UserStories & AiDraftMeta;

/** Writes a first backlog and saves nothing: the person copies or downloads what they want. */
export class UserStoriesService {
  static Instance = new UserStoriesService();
  constructor(private readonly ai: Pick<AiService, "generateJson"> = AiService.Instance) {}

  async write(actor: Actor, { tables, focused, ...input }: UserStoriesBody, signal?: AbortSignal): Promise<UserStoriesDTO> {
    const { data, provider, model, creditsCharged } = await this.ai.generateJson(actor, {
      feature: "user_stories",
      system: USER_STORIES_SYSTEM,
      prompt: buildUserStoriesPrompt({ ...input, focus: focused ? tables : [] }),
      schema: userStoriesSchema,
      schemaName: "user_stories",
      jsonSchema: userStoriesJsonSchema,
      timeoutMs: AI_LIMITS.draftTimeoutMs,
      signal,
    });
    const tidy = tidyUserStories(data, tables, focused);
    if (tidy.stories.length === 0)
      throw new AiRequestError("The AI wrote no story that fits your models. Say who uses the app, then try again.", 502, "bad_output");
    return { ...tidy, provider, model, creditsCharged };
  }
}

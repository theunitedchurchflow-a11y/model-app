import { Router } from "express";
import type { Permission } from "../../../config/permissions";
import { authorise } from "../../../shared/middleware/authorise.middleware";
import { aiRateLimiter } from "../../../shared/middleware/rateLimiter.middleware";
import { validate } from "../../../shared/middleware/validate.middleware";
import { AiController as A } from "../controllers/ai.controller";
import { AiCreditsController as C } from "../controllers/aiCredits.controller";
import { aiKeysController } from "../controllers/aiKeys.controller";
import type { AiKeyScope } from "../services/aiCredential.service";
import * as s from "../validators/ai.schema";
import * as c from "../validators/aiCredits.schema";
import * as k from "../validators/aiKeys.schema";

/** Mounted after the auth middleware. Every route that calls a provider also has `aiRateLimiter`. */
export const aiRoutes = Router();
const use = authorise("ai.use");

aiRoutes.get("/ai/status", use, validate(s.statusSchema), A.status);
aiRoutes.post("/ai/ask", use, aiRateLimiter, validate(s.askSchema), A.ask);
aiRoutes.post("/ai/model-draft", use, aiRateLimiter, validate(s.modelDraftBodySchema), A.modelDraft);
aiRoutes.post("/ai/design-review", use, aiRateLimiter, validate(s.designReviewBodySchema), A.designReview);
aiRoutes.post("/ai/user-stories", use, aiRateLimiter, validate(s.userStoriesBodySchema), A.userStories);

function keyRoutes(base: string, permission: Permission, scope: AiKeyScope): void {
  const K = aiKeysController(scope);
  const allowed = authorise(permission);
  aiRoutes.get(`${base}/credentials`, allowed, K.list);
  aiRoutes.get(`${base}/key-usage`, allowed, validate(k.keyUsageSchema), K.usage);
  aiRoutes.post(`${base}/credentials`, allowed, aiRateLimiter, validate(k.addKeySchema), K.add);
  aiRoutes.post(`${base}/credentials/models`, allowed, aiRateLimiter, validate(k.keyModelsSchema), K.models);
  aiRoutes.put(`${base}/credentials/:id`, allowed, aiRateLimiter, validate(k.updateKeySchema), K.update);
  aiRoutes.delete(`${base}/credentials/:id`, allowed, validate(k.keyIdSchema), K.remove);
  aiRoutes.post(`${base}/credentials/:id/models`, allowed, aiRateLimiter, validate(k.savedKeyModelsSchema), K.savedModels);
  aiRoutes.post(`${base}/credentials/:id/activate`, allowed, validate(k.keyIdSchema), K.activate);
  aiRoutes.put(`${base}/credentials/:id/model`, allowed, validate(k.keyModelSchema), K.setModel);
  aiRoutes.put(`${base}/credentials/:id/favorite-models`, allowed, validate(k.favoriteModelsSchema), K.setFavorites);
  aiRoutes.put(`${base}/feature-models/:feature`, allowed, validate(k.featureModelSchema), K.pinFeature);
  aiRoutes.delete(`${base}/feature-models/:feature`, allowed, validate(k.featureSchema), K.unpinFeature);
}
keyRoutes("/ai/app", "ai.managekeys", "app");
keyRoutes("/ai/me", "ai.ownkey", "own");

aiRoutes.get("/ai/me/credits", use, C.mine);
aiRoutes.get("/ai/me/credits/history", use, validate(c.historySchema), C.history);
aiRoutes.post("/ai/me/credits/clear-history", use, validate(c.clearHistorySchema), C.clearHistory);

const manageCredits = authorise("ai.managecredits");
aiRoutes.get("/ai/app/credits/summary", manageCredits, C.summary);
aiRoutes.get("/ai/app/credits/accounts", manageCredits, validate(c.accountsSchema), C.accounts);
aiRoutes.post("/ai/app/credits/grants", manageCredits, validate(c.grantSchema), C.grant);
aiRoutes.put("/ai/app/credits/metering", manageCredits, validate(c.meteringSchema), C.setMetering);
aiRoutes.get("/ai/app/usage", authorise("ai.managekeys"), validate(c.reportSchema), C.report);

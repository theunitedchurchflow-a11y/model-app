import { Router } from "express";
import { aiRateLimiter } from "../../../shared/middleware/rateLimiter.middleware";
import { validate } from "../../../shared/middleware/validate.middleware";
import { AiController } from "../controllers/ai.controller";
import { askSchema } from "../validators/ai.schema";

export const aiRoutes = Router();

aiRoutes.get("/ai/status", AiController.status);
aiRoutes.post("/ai/ask", aiRateLimiter, validate(askSchema), AiController.ask);

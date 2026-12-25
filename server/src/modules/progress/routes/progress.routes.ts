import { Router } from "express";
import { validate } from "../../../shared/middleware/validate.middleware";
import { ProgressController as C } from "../controllers/progress.controller";
import { emptySchema, saveProgressSchema } from "../validators/progress.schema";

export const progressRoutes = Router();

progressRoutes.get("/progress", validate(emptySchema), C.list);
progressRoutes.put("/progress/:lessonId", validate(saveProgressSchema), C.save);

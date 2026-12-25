import { Router } from "express";
import { validate } from "../../../shared/middleware/validate.middleware";
import { ProjectController as P } from "../controllers/project.controller";
import * as s from "../validators/project.schema";

export const projectRoutes = Router();

projectRoutes.get("/projects", validate(s.listProjectsSchema), P.list);
projectRoutes.post("/projects", validate(s.createProjectSchema), P.create);
projectRoutes.get("/projects/:id", validate(s.projectIdSchema), P.detail);
projectRoutes.put("/projects/:id", validate(s.saveProjectSchema), P.save);
projectRoutes.delete("/projects/:id", validate(s.projectIdSchema), P.remove);
projectRoutes.post("/projects/:id/duplicate", validate(s.projectIdSchema), P.duplicate);

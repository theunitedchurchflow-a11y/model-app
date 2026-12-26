import { Router } from "express";
import { invitationRateLimiter } from "../../../shared/middleware/rateLimiter.middleware";
import { validate } from "../../../shared/middleware/validate.middleware";
import { ProjectController as P } from "../controllers/project.controller";
import { ProjectMemberController as M } from "../controllers/projectMember.controller";
import * as s from "../validators/project.schema";
import * as m from "../validators/projectMember.schema";

export const projectRoutes = Router();

projectRoutes.get("/projects", validate(s.listProjectsSchema), P.list);
projectRoutes.post("/projects", validate(s.createProjectSchema), P.create);
projectRoutes.get("/projects/:id", validate(s.projectIdSchema), P.detail);
projectRoutes.put("/projects/:id", validate(s.saveProjectSchema), P.save);
projectRoutes.delete("/projects/:id", validate(s.projectIdSchema), P.remove);
projectRoutes.post("/projects/:id/duplicate", validate(s.projectIdSchema), P.duplicate);
projectRoutes.get("/projects/:id/access", validate(s.projectIdSchema), P.access);

projectRoutes.get("/projects/:id/members", validate(s.projectIdSchema), M.list);
projectRoutes.post("/projects/:id/members", invitationRateLimiter, validate(m.addMemberSchema), M.add);
projectRoutes.patch("/projects/:id/members/:userId", validate(m.changeMemberSchema), M.changeRole);
projectRoutes.delete("/projects/:id/members/:userId", validate(m.memberIdSchema), M.remove);

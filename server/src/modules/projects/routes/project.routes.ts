import { Router } from "express";
import { credentialRateLimiter, invitationRateLimiter } from "../../../shared/middleware/rateLimiter.middleware";
import { validate } from "../../../shared/middleware/validate.middleware";
import { ProjectController as P } from "../controllers/project.controller";
import { ProjectInvitationController as I } from "../controllers/projectInvitation.controller";
import { ProjectMemberController as M } from "../controllers/projectMember.controller";
import * as s from "../validators/project.schema";
import * as i from "../validators/projectInvitation.schema";
import * as m from "../validators/projectMember.schema";

/** Mounted before the auth middleware: someone who was invited has no account yet. */
export const publicInvitationRoutes = Router();
publicInvitationRoutes.post("/invitations/preview", credentialRateLimiter, validate(i.invitationTokenSchema), I.preview);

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

projectRoutes.get("/projects/:id/invitations", validate(s.projectIdSchema), I.list);
projectRoutes.delete("/projects/:id/invitations/:invitationId", validate(i.invitationIdSchema), I.withdraw);
projectRoutes.post("/invitations/accept", validate(i.invitationTokenSchema), I.accept);

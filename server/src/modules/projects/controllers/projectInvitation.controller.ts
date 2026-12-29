import type { Request, Response } from "express";
import { actorOf, input } from "../../../shared/http/request";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { ProjectInvitationService } from "../services/projectInvitation.service";
import { ProjectMemberService } from "../services/projectMember.service";
import { projectIdSchema } from "../validators/project.schema";
import { invitationIdSchema, invitationTokenSchema } from "../validators/projectInvitation.schema";

export class ProjectInvitationController {
  static async preview(req: Request, res: Response): Promise<void> {
    const { body } = input(req, invitationTokenSchema);
    res.json(ApiResponse.ok("Invitation fetched", await ProjectInvitationService.Instance.preview(body.token)));
  }

  static async accept(req: Request, res: Response): Promise<void> {
    const { body } = input(req, invitationTokenSchema);
    res.json(ApiResponse.ok("Invitation accepted", await ProjectInvitationService.Instance.accept(actorOf(req), body.token)));
  }

  static async list(req: Request, res: Response): Promise<void> {
    const { params } = input(req, projectIdSchema);
    res.json(ApiResponse.ok("Invitations fetched", await ProjectMemberService.Instance.invitations(actorOf(req), params.id)));
  }

  static async withdraw(req: Request, res: Response): Promise<void> {
    const { params } = input(req, invitationIdSchema);
    await ProjectMemberService.Instance.withdraw(actorOf(req), params.id, params.invitationId);
    res.json(ApiResponse.ok("Invitation withdrawn", null));
  }
}

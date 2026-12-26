import type { Request, Response } from "express";
import { actorOf, input } from "../../../shared/http/request";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { ProjectMemberService } from "../services/projectMember.service";
import { projectIdSchema } from "../validators/project.schema";
import { addMemberSchema, changeMemberSchema, memberIdSchema } from "../validators/projectMember.schema";

export class ProjectMemberController {
  static async list(req: Request, res: Response): Promise<void> {
    const { params } = input(req, projectIdSchema);
    res.json(ApiResponse.ok("People fetched", await ProjectMemberService.Instance.list(actorOf(req), params.id)));
  }

  static async add(req: Request, res: Response): Promise<void> {
    const { params, body } = input(req, addMemberSchema);
    res.status(201).json(ApiResponse.created("Person added", await ProjectMemberService.Instance.add(actorOf(req), params.id, body)));
  }

  static async changeRole(req: Request, res: Response): Promise<void> {
    const { params, body } = input(req, changeMemberSchema);
    await ProjectMemberService.Instance.changeRole(actorOf(req), params.id, params.userId, body.role);
    res.json(ApiResponse.ok("Access changed", null));
  }

  static async remove(req: Request, res: Response): Promise<void> {
    const { params } = input(req, memberIdSchema);
    await ProjectMemberService.Instance.remove(actorOf(req), params.id, params.userId);
    res.json(ApiResponse.ok("Person removed", null));
  }
}

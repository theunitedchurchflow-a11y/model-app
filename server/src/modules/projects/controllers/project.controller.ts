import type { Request, Response } from "express";
import { actorOf, input } from "../../../shared/http/request";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { ProjectService } from "../services/project.service";
import { createProjectSchema, listProjectsSchema, projectIdSchema, saveProjectSchema } from "../validators/project.schema";

export class ProjectController {
  static async list(req: Request, res: Response): Promise<void> {
    const { query } = input(req, listProjectsSchema);
    const result = await ProjectService.Instance.list(actorOf(req), query);
    res.json(ApiResponse.ok("Projects fetched", result.data, result.meta));
  }

  static async detail(req: Request, res: Response): Promise<void> {
    const { params } = input(req, projectIdSchema);
    res.json(ApiResponse.ok("Project fetched", await ProjectService.Instance.detail(actorOf(req), params.id)));
  }

  static async access(req: Request, res: Response): Promise<void> {
    const { params } = input(req, projectIdSchema);
    res.json(ApiResponse.ok("Access fetched", await ProjectService.Instance.access(actorOf(req), params.id)));
  }

  static async create(req: Request, res: Response): Promise<void> {
    const { body } = input(req, createProjectSchema);
    res.status(201).json(ApiResponse.created("Project created", await ProjectService.Instance.create(actorOf(req), body)));
  }

  static async save(req: Request, res: Response): Promise<void> {
    const { params, body } = input(req, saveProjectSchema);
    res.json(ApiResponse.ok("Project saved", await ProjectService.Instance.save(actorOf(req), params.id, body)));
  }

  static async duplicate(req: Request, res: Response): Promise<void> {
    const { params } = input(req, projectIdSchema);
    res.status(201).json(ApiResponse.created("Project duplicated", await ProjectService.Instance.duplicate(actorOf(req), params.id)));
  }

  static async remove(req: Request, res: Response): Promise<void> {
    const { params } = input(req, projectIdSchema);
    await ProjectService.Instance.remove(actorOf(req), params.id);
    res.json(ApiResponse.ok("Project deleted", null));
  }
}

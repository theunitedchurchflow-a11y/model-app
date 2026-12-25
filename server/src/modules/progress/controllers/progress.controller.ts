import type { Request, Response } from "express";
import { actorOf, input } from "../../../shared/http/request";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { ProgressService } from "../services/progress.service";
import { saveProgressSchema } from "../validators/progress.schema";

export class ProgressController {
  static async list(req: Request, res: Response): Promise<void> {
    res.json(ApiResponse.ok("Progress fetched", await ProgressService.Instance.list(actorOf(req))));
  }

  static async save(req: Request, res: Response): Promise<void> {
    const { params, body } = input(req, saveProgressSchema);
    res.json(ApiResponse.ok("Progress saved", await ProgressService.Instance.save(actorOf(req), params.lessonId, body)));
  }
}

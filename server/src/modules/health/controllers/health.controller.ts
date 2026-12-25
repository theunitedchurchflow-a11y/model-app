import type { Request, Response } from "express";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { HealthService } from "../services/health.service";

export class HealthController {
  /** Always 200 while the process is up: restarting the API would not bring the database back. */
  static async check(_req: Request, res: Response): Promise<void> {
    res.json(ApiResponse.ok("Service status", await HealthService.Instance.check()));
  }
}

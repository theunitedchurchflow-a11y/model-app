import type { Request, Response } from "express";
import { actorOf, bearerToken, input } from "../../../shared/http/request";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { AuthService } from "../services/auth.service";
import { changePasswordSchema, loginSchema, registerSchema } from "../validators/auth.schema";

export class AuthController {
  static async register(req: Request, res: Response): Promise<void> {
    const { body } = input(req, registerSchema);
    res.status(201).json(ApiResponse.created("Account created", await AuthService.Instance.register(body)));
  }

  static async login(req: Request, res: Response): Promise<void> {
    const { body } = input(req, loginSchema);
    res.json(ApiResponse.ok("Signed in", await AuthService.Instance.login(body)));
  }

  static me(req: Request, res: Response): void {
    res.json(ApiResponse.ok("Account fetched", actorOf(req)));
  }

  static async logout(req: Request, res: Response): Promise<void> {
    await AuthService.Instance.logout(bearerToken(req));
    res.json(ApiResponse.ok("Signed out", null));
  }

  static async changePassword(req: Request, res: Response): Promise<void> {
    const { body } = input(req, changePasswordSchema);
    await AuthService.Instance.changePassword(actorOf(req), bearerToken(req), body);
    res.json(ApiResponse.ok("Password changed", null));
  }
}

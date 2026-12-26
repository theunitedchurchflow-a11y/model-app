import type { Request, Response } from "express";
import { actorOf, input } from "../../../shared/http/request";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { AiCreditService } from "../services/aiCredit.service";
import { AiUsageService } from "../services/aiUsage.service";
import * as s from "../validators/aiCredits.schema";

export class AiCreditsController {
  static async mine(req: Request, res: Response): Promise<void> {
    res.json(ApiResponse.ok("Tokens fetched", await AiCreditService.Instance.mine(actorOf(req))));
  }

  static async history(req: Request, res: Response): Promise<void> {
    const { query } = input(req, s.historySchema);
    const { data, meta } = await AiCreditService.Instance.history(actorOf(req), query.page, query.limit);
    res.json(ApiResponse.ok("History fetched", data, meta));
  }

  static async clearHistory(req: Request, res: Response): Promise<void> {
    const { body } = input(req, s.clearHistorySchema);
    res.json(ApiResponse.ok(body.dryRun ? "History counted" : "History cleared", await AiCreditService.Instance.clearHistory(actorOf(req), body.dryRun)));
  }

  static async summary(req: Request, res: Response): Promise<void> {
    res.json(ApiResponse.ok("Summary fetched", await AiCreditService.Instance.summary(actorOf(req))));
  }

  static async accounts(req: Request, res: Response): Promise<void> {
    const { data, meta } = await AiCreditService.Instance.accounts(actorOf(req), input(req, s.accountsSchema).query);
    res.json(ApiResponse.ok("Balances fetched", data, meta));
  }

  static async grant(req: Request, res: Response): Promise<void> {
    res.json(ApiResponse.ok("Balance changed", await AiCreditService.Instance.grant(actorOf(req), input(req, s.grantSchema).body)));
  }

  static async setMetering(req: Request, res: Response): Promise<void> {
    res.json(ApiResponse.ok("Metering changed", await AiCreditService.Instance.setMetering(actorOf(req), input(req, s.meteringSchema).body.metered)));
  }

  static async report(req: Request, res: Response): Promise<void> {
    res.json(ApiResponse.ok("Usage fetched", await AiUsageService.Instance.report(actorOf(req), input(req, s.reportSchema).query.days)));
  }
}

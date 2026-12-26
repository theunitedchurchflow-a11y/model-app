import { assertCan } from "../../../config/permissions";
import type { Actor } from "../../../shared/http/request";
import type { AiUsageReportDTO } from "../dto/ai.dto";
import { AiUsageRepository } from "../repositories/aiUsage.repository";

export class AiUsageService {
  static Instance = new AiUsageService();
  constructor(private readonly usage: Pick<AiUsageRepository, "report"> = AiUsageRepository.Instance) {}

  report(actor: Actor, days: number): Promise<AiUsageReportDTO> {
    assertCan(actor, "ai.managekeys");
    return this.usage.report(new Date(Date.now() - days * 86_400_000));
  }
}

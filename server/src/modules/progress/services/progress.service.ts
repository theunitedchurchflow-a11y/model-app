import type { Actor } from "../../../shared/http/request";
import type { LessonProgressDTO } from "../dto/progress.dto";
import { ProgressRepository } from "../repositories/progress.repository";
import type { SaveProgressInput } from "../validators/progress.schema";

export class ProgressService {
  static Instance = new ProgressService();
  private constructor(private readonly progress = ProgressRepository.Instance) {}

  list(actor: Actor): Promise<LessonProgressDTO[]> {
    return this.progress.listForUser(actor.id);
  }

  async save(actor: Actor, lessonId: string, { completed, ...rest }: SaveProgressInput): Promise<LessonProgressDTO> {
    const data = { ...rest, completedAt: completed ? new Date() : null };
    await this.progress.upsert(actor.id, lessonId, data);
    return { lessonId, ...data };
  }
}

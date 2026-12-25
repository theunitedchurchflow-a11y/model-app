import { PAGINATION } from "../../../config/constants";
import { BaseRepository } from "../../../shared/repositories/baseRepository";
import type { LessonProgressDTO } from "../dto/progress.dto";
import { LessonProgress } from "../entities/lessonProgress.entity";

export class ProgressRepository extends BaseRepository<LessonProgress> {
  static Instance = new ProgressRepository();
  private constructor() {
    super(LessonProgress);
  }

  /** Primary key prefix (user_id). One row per lesson, so the cap is far above the real count. */
  listForUser(userId: string): Promise<LessonProgressDTO[]> {
    return this.repo().find({
      where: { userId },
      select: { lessonId: true, exerciseDone: true, quizScore: true, quizTotal: true, completedAt: true },
      take: PAGINATION.maxLimit,
    });
  }

  async upsert(userId: string, lessonId: string, data: Omit<LessonProgressDTO, "lessonId">): Promise<void> {
    await this.repo().upsert({ userId, lessonId, ...data }, ["userId", "lessonId"]);
  }
}

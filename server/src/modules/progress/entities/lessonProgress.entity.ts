import { Column, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

@Entity("lesson_progress")
export class LessonProgress {
  @PrimaryColumn({ name: "user_id", type: "uuid" })
  userId: string;

  @PrimaryColumn({ name: "lesson_id", type: "varchar", length: 60 })
  lessonId: string;

  @Column({ name: "exercise_done", type: "boolean", default: false })
  exerciseDone: boolean;

  @Column({ name: "quiz_score", type: "integer", nullable: true })
  quizScore: number | null;

  @Column({ name: "quiz_total", type: "integer", nullable: true })
  quizTotal: number | null;

  @Column({ name: "completed_at", type: "timestamptz", nullable: true })
  completedAt: Date | null;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}

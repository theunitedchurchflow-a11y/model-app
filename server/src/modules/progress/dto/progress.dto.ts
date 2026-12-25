export interface LessonProgressDTO {
  lessonId: string;
  exerciseDone: boolean;
  quizScore: number | null;
  quizTotal: number | null;
  completedAt: Date | null;
}

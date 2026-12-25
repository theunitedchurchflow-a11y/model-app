import { Session } from "../../modules/auth/entities/session.entity";
import { User } from "../../modules/auth/entities/user.entity";
import { LessonProgress } from "../../modules/progress/entities/lessonProgress.entity";
import { Project } from "../../modules/projects/entities/project.entity";

/** Explicit list: globbing breaks under tsx. */
export const entities = [User, Session, Project, LessonProgress];

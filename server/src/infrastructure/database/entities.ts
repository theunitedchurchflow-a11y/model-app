import { AiCreditAccount } from "../../modules/ai/entities/aiCreditAccount.entity";
import { AiCreditTransaction } from "../../modules/ai/entities/aiCreditTransaction.entity";
import { AiCredential } from "../../modules/ai/entities/aiCredential.entity";
import { AiSettings } from "../../modules/ai/entities/aiSettings.entity";
import { AiUsageLog } from "../../modules/ai/entities/aiUsageLog.entity";
import { Session } from "../../modules/auth/entities/session.entity";
import { User } from "../../modules/auth/entities/user.entity";
import { LessonProgress } from "../../modules/progress/entities/lessonProgress.entity";
import { Project } from "../../modules/projects/entities/project.entity";
import { ProjectInvitation } from "../../modules/projects/entities/projectInvitation.entity";
import { ProjectMember } from "../../modules/projects/entities/projectMember.entity";

/** Explicit list: globbing breaks under tsx. */
export const entities = [
  User,
  Session,
  Project,
  ProjectMember,
  ProjectInvitation,
  LessonProgress,
  AiCredential,
  AiUsageLog,
  AiSettings,
  AiCreditAccount,
  AiCreditTransaction,
];

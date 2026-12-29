import type { EmailMessage } from "../../../infrastructure/email/emailProvider";
import { emailLayout, oneLine } from "../../../shared/utils/emailLayout";
import type { MemberRole } from "./roles";

export const MAY: Record<MemberRole, string> = {
  viewer: "You can view it, export it, and make a copy of your own.",
  editor: "You can view and edit it.",
  manager: "You can view and edit it, and choose who else has access.",
};

interface SharedProject {
  to: { name: string; email: string };
  from: { name: string; email: string };
  project: { id: string; name: string };
  role: MemberRole;
  appUrl: string;
}

/** Tells someone that a project was shared with them. */
export function sharedProjectEmail({ to, from, project, role, appUrl }: SharedProject): EmailMessage {
  const [sharer, title] = [oneLine(from.name), oneLine(project.name)];
  return {
    to: to.email,
    subject: `${sharer} shared “${title}” with you on RelateDB`,
    ...emailLayout({
      heading: `${sharer} shared a project with you`,
      paragraphs: [
        `Hi ${oneLine(to.name)},`,
        `${sharer} (${from.email}) added you to “${title}”. ${MAY[role]}`,
        `Sign in to RelateDB with ${to.email} to open it.`,
      ],
      button: { label: "Open the project", url: `${appUrl}/project/${project.id}` },
      footer:
        "You got this email because someone added your RelateDB account to a project. If you don't know them, you can ignore it, or leave the project in RelateDB.",
    }),
  };
}

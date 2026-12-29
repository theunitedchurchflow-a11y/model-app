import { INVITATION_DAYS } from "../../../config/constants";
import type { EmailMessage } from "../../../infrastructure/email/emailProvider";
import { emailLayout, oneLine } from "../../../shared/utils/emailLayout";
import type { MemberRole } from "./roles";
import { MAY } from "./sharedProjectEmail";

interface Invitation {
  to: string;
  from: { name: string; email: string };
  projectName: string;
  role: MemberRole;
  link: string;
}

/** Asks someone without an account to make one, and brings them to the project. */
export function invitationEmail({ to, from, projectName, role, link }: Invitation): EmailMessage {
  const [sharer, title] = [oneLine(from.name), oneLine(projectName)];
  return {
    to,
    subject: `${sharer} invited you to “${title}” on RelateDB`,
    ...emailLayout({
      heading: `${sharer} shared a project with you`,
      paragraphs: [
        `${sharer} (${from.email}) invited you to “${title}”. ${MAY[role]}`,
        `RelateDB is a place to design databases together. Create a free account with ${to}, and the project opens right after.`,
        `The link works for ${INVITATION_DAYS} days and is only for you.`,
      ],
      button: { label: "Create account and open the project", url: link },
      footer: "You got this email because someone entered your address to share a project with you. If you don't know them, you can ignore it.",
    }),
  };
}

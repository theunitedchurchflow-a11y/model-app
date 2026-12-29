import type { MemberRole } from "../domain/roles";

export interface ProjectInvitationDTO {
  id: string;
  email: string;
  role: MemberRole;
  expiresAt: Date;
}

export interface FoundInvitation {
  id: string;
  projectId: string;
  email: string;
  role: MemberRole;
  invitedById: string | null;
  acceptedAt: Date | null;
  projectName: string;
  inviterName: string | null;
}

/** What whoever holds the link sees before they sign in. */
export interface InvitationPreviewDTO {
  email: string;
  projectName: string;
  inviterName: string | null;
  /** Whether they have to sign in rather than sign up. */
  hasAccount: boolean;
}

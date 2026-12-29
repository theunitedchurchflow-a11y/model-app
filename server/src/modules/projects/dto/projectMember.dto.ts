import type { MemberRole, ProjectRole } from "../domain/roles";

export interface ProjectMemberDTO {
  userId: string;
  name: string;
  email: string;
  role: ProjectRole;
}

/** What came of sharing a project with an address. */
export interface AddedPersonDTO {
  /** Null for someone without an account, who was invited instead of added. */
  name: string | null;
  email: string;
  role: MemberRole;
  /** Whether an email telling them about it went out. */
  emailed: boolean;
  /** Their personal link, to pass on by hand when an invitation could not be emailed. */
  link: string | null;
}

/** What one person may do with a project, and which save is the newest. */
export interface ProjectAccessDTO {
  role: ProjectRole;
  revision: number;
}

/** A project someone else shared with the person asking. */
export interface SharedProject {
  projectId: string;
  role: ProjectRole;
  ownerName: string;
}

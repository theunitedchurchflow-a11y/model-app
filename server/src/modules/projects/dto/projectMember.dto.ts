import type { ProjectRole } from "../domain/roles";

export interface ProjectMemberDTO {
  userId: string;
  name: string;
  email: string;
  role: ProjectRole;
}

export interface AddedMemberDTO extends ProjectMemberDTO {
  /** Whether an email telling them about it went out. */
  emailed: boolean;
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

/** What a person who was added to a project may do. Each level includes the one before it. */
export const MEMBER_ROLES = ["viewer", "editor", "manager"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** The owner is the account that created the project. It is never a member row, so it cannot be removed or changed. */
export type ProjectRole = MemberRole | "owner";

/** The roles that may save, for use in SQL. */
export const EDITING_ROLES: readonly MemberRole[] = ["editor", "manager"];

export const canManage = (role: ProjectRole): boolean => role === "owner" || role === "manager";
export const canEdit = (role: ProjectRole): boolean => role === "owner" || EDITING_ROLES.includes(role);

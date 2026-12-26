import { AppError } from "../shared/errors/AppError";

/** Code asks for a permission and never for "is this an admin", so that who holds one can change here alone. */
const EVERYONE = [
  /** Use AI features and see your own token balance. */
  "ai.use",
  /** Save personal provider keys, which are used instead of the app's. */
  "ai.ownkey",
] as const;
const ADMIN = [
  /** Manage the app's provider keys and see the usage report. What runs on these keys is billed to the app's provider account. */
  "ai.managekeys",
  /** Switch metering on or off, see balances and grant tokens. */
  "ai.managecredits",
] as const;

export type Permission = (typeof EVERYONE)[number] | (typeof ADMIN)[number];

export const permissionsOf = (isAdmin: boolean): Permission[] => (isAdmin ? [...EVERYONE, ...ADMIN] : [...EVERYONE]);

type Holder = { permissions: readonly Permission[] };
export const can = (actor: Holder, permission: Permission): boolean => actor.permissions.includes(permission);

export function assertCan(actor: Holder, permission: Permission): void {
  if (!can(actor, permission)) throw new AppError("You do not have access to this", 403);
}

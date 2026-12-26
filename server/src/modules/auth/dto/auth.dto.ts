import type { Permission } from "../../../config/permissions";

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  permissions: readonly Permission[];
}

export interface AccountRow {
  id: string;
  email: string;
  name: string;
  isAdmin: boolean;
}

export interface UserWithHash extends AccountRow {
  passwordHash: string;
}

export interface SessionDTO {
  token: string;
  expiresAt: Date;
  user: UserDTO;
}

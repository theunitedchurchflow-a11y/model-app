export interface UserDTO {
  id: string;
  email: string;
  name: string;
}

export interface UserWithHash extends UserDTO {
  passwordHash: string;
}

export interface SessionDTO {
  token: string;
  expiresAt: Date;
  user: UserDTO;
}

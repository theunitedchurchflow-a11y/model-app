import { wrapCall } from "../transport/http"
import type { Session, User } from "../types/domain.types"

export interface Credentials {
  email: string
  password: string
}

export const AuthEndpoints = {
  register: (input: Credentials & { name: string }) => wrapCall<Session>("POST", "/auth/register", input),
  login: (input: Credentials) => wrapCall<Session>("POST", "/auth/login", input),
  me: () => wrapCall<User>("GET", "/auth/me"),
  logout: () => wrapCall<null>("POST", "/auth/logout"),
  changePassword: (input: { currentPassword: string; newPassword: string }) => wrapCall<null>("POST", "/auth/password", input),
}

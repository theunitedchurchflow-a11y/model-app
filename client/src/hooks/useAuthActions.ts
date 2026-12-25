import { useAuth } from "../contexts/AuthContext"
import { AuthEndpoints, type Credentials } from "../endpoints/auth.endpoints"
import { useApiMutation } from "./useApi"

export function useSignIn() {
  const { begin } = useAuth()
  return useApiMutation((v: Credentials) => AuthEndpoints.login(v), { silentError: true, onSuccess: begin })
}

export function useSignUp() {
  const { begin } = useAuth()
  return useApiMutation((v: Credentials & { name: string }) => AuthEndpoints.register(v), { silentError: true, onSuccess: begin })
}

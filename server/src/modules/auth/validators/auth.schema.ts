import { z } from "zod";
import { AUTH } from "../../../config/constants";
import { trimmed } from "../../../shared/utils/zod";

const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);
const newPassword = z
  .string()
  .min(AUTH.minPassword, `Use at least ${AUTH.minPassword} characters`)
  .max(AUTH.maxPassword, `Use at most ${AUTH.maxPassword} characters`);
const existingPassword = z.string().min(1, "Enter your password").max(AUTH.maxPassword);

export const registerSchema = z.object({
  body: z.object({ name: trimmed(1, 80), email, password: newPassword }).refine((b) => b.password.toLowerCase() !== b.email, {
    message: "Your password cannot be your email address",
    path: ["password"],
  }),
});

export const loginSchema = z.object({ body: z.object({ email, password: existingPassword }) });

export const changePasswordSchema = z.object({ body: z.object({ currentPassword: existingPassword, newPassword }) });

export type RegisterInput = z.infer<typeof registerSchema>["body"];
export type LoginInput = z.infer<typeof loginSchema>["body"];
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>["body"];

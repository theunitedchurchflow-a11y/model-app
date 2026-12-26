import { UserRepository } from "../../modules/auth/repositories/user.repository";
import { connectDatabase } from "./connect";
import { AppDataSource } from "./dataSource";

/** `npm run admin:grant -- person@example.com`, or `admin:revoke`. The only way to make someone an admin. */
async function main(): Promise<void> {
  const [action, email] = [process.argv[2], process.argv[3]?.trim().toLowerCase()];
  if (!email || (action !== "grant" && action !== "revoke")) throw new Error("Usage: npm --workspace server run admin:grant -- person@example.com");
  await connectDatabase();
  const found = await UserRepository.Instance.setAdmin(email, action === "grant");
  await AppDataSource.destroy();
  if (!found) throw new Error(`No account uses ${email}. Sign up with it first.`);
  console.info(action === "grant" ? `${email} is now an admin` : `${email} is no longer an admin`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

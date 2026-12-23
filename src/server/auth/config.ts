import "server-only";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDatabase } from "@/db";
import { account, session, user, verification } from "@/db/schema";

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = process.env.BETTER_AUTH_URL;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be configured with at least 32 characters");
  if (!baseURL) throw new Error("BETTER_AUTH_URL is not configured");
  const db = getDatabase();
  const options: BetterAuthOptions = {
    appName: "Twiggy Genie",
    baseURL,
    secret,
    database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification }, camelCase: true, transaction: false }),
    emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128 },
    session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
    trustedOrigins: [baseURL],
  };
  return betterAuth(options);
}

let authInstance: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  if (!authInstance) {
    authInstance = createAuth();
  }
  return authInstance;
}

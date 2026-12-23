import { neon } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const query = neon(connectionString);
  const [result] = await query`select 1 as connected`;
  if (result.connected !== 1) throw new Error("Database connectivity check returned an unexpected result");
  console.log("Neon connection succeeded.");
}

main().catch((error: unknown) => { console.error("Neon connection failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; });

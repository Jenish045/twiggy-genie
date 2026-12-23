import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { loadEnvConfig } from "@next/env";
import { schema } from "@/db/schema";

loadEnvConfig(process.cwd());

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required to apply migrations");
  const pool = new Pool({ connectionString, max: 1 });
  try {
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: "./drizzle/migrations" });
    console.log("Drizzle migrations applied successfully.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => { console.error("Migration failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; });

import { neon } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const query = neon(connectionString);
  const [result] = await query`select 1 as connected`;
  if (result.connected !== 1) throw new Error("Database connectivity check returned an unexpected result");
  const [counts] = await query`select (select count(*)::int from restaurants) as restaurants, (select count(*)::int from dishes) as dishes, (select count(*)::int from group_orders) as group_orders`;
  const plans = await query`explain (format text) select id, name, rating from restaurants where city = 'Bengaluru' and is_open = true order by rating desc, name`;
  const [indexCount] = await query`select count(*)::int as indexes from pg_indexes where schemaname = 'public' and tablename in ('restaurants','dishes','carts','cart_items','orders','group_orders','group_items','group_members','group_invitations')`;
  console.log(JSON.stringify({ connected: true, recordCounts: counts, reviewedIndexCount: indexCount.indexes, restaurantCityOpenPlan: plans.map((row) => Object.values(row)[0]) }));
}

main().catch((error: unknown) => { console.error("Neon connection failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; });

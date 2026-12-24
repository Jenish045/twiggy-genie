import { readFileSync } from "node:fs";
import { join } from "node:path";

export function GET() {
  let buildId = "development";
  try { buildId = readFileSync(join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim(); } catch { /* Next dev does not use a production build ID. */ }
  return Response.json({ service: "twiggy-genie", status: "ok", environment: process.env.NODE_ENV ?? "unknown", buildId, model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite" }, { headers: { "Cache-Control": "no-store" } });
}

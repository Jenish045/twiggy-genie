import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

const BASE_URL = "http://127.0.0.1:3000";
const healthUrl = `${BASE_URL}/api/health`;
const expectedBuild = existsSync(resolve(".next/BUILD_ID")) ? readFileSync(resolve(".next/BUILD_ID"), "utf8").trim() : "";
function healthy(data: unknown): data is { service: string; status: string; environment: string; buildId: string; model: string } {
  return !!data && typeof data === "object" && "service" in data && data.service === "twiggy-genie" && "status" in data && data.status === "ok" && "environment" in data && data.environment === "production" && "buildId" in data && data.buildId === expectedBuild && "model" in data && data.model === "gemini-3.5-flash-lite";
}
async function healthCheck(timeout = 3000) {
  try { const response = await fetch(healthUrl, { cache: "no-store", signal: AbortSignal.timeout(timeout) }); return response.ok ? await response.json() as unknown : null; }
  catch { return null; }
}
async function stableHealth() {
  const observations: unknown[] = [];
  for (let i = 0; i < 3; i++) { const value = await healthCheck(); observations.push(value); if (!healthy(value)) return { ok: false, observations }; await delay(250); }
  return { ok: true, observations };
}
async function portIsFree() {
  return await new Promise<boolean>((resolvePort) => {
    const server = createServer(); server.once("error", () => resolvePort(false));
    server.listen(3000, "127.0.0.1", () => server.close(() => resolvePort(true)));
  });
}
function portOwner() {
  if (process.platform !== "win32") return "process details unavailable on this platform";
  const result = spawnSync("powershell.exe", ["-NoProfile", "-Command", "$rows=Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; foreach($row in $rows){$p=Get-Process -Id $row.OwningProcess -ErrorAction SilentlyContinue; if($p){\"PID=$($p.Id) PROCESS=$($p.ProcessName) PATH=$($p.Path)\"}}"], { encoding: "utf8", windowsHide: true });
  return result.stdout?.trim() || "listener process could not be identified";
}
function runChild(child: ChildProcess, name: string, timeoutMs = 240_000) {
  return new Promise<number>((resolveChild, reject) => {
    const timeout = setTimeout(() => {
      if (child.pid) {
        if (process.platform === "win32") spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
        else child.kill("SIGKILL");
      }
      reject(new Error(`${name} exceeded ${Math.round(timeoutMs / 1000)} seconds; child test process was stopped.`));
    }, timeoutMs);
    child.once("error", (error) => { clearTimeout(timeout); reject(error); });
    child.once("exit", (code, signal) => { clearTimeout(timeout); if (signal) reject(new Error(`${name} ended from signal ${signal}`)); else resolveChild(code ?? 1); });
  });
}
async function stopOwnedServer(server: ChildProcess) {
  if (server.exitCode !== null) return;
  server.kill("SIGTERM");
  for (let i = 0; i < 30 && server.exitCode === null; i++) await delay(100);
  if (server.exitCode === null && server.pid) {
    if (process.platform === "win32") spawnSync("taskkill.exe", ["/PID", String(server.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    else server.kill("SIGKILL");
  }
}

async function main() {
  const initial = await stableHealth();
  if (initial.ok) console.log(`Verified existing Twiggy production build ${expectedBuild} on http://localhost:3000.`);
  let server: ChildProcess | undefined;
  try {
    if (!initial.ok) {
      if (!(await portIsFree())) throw new Error(`Port 3000 is occupied by a server that did not pass three responsive production/build/model health checks. ${portOwner()}. No process was stopped; a user-owned/dev session requires explicit permission to stop.`);
      const cli = resolve("node_modules/next/dist/bin/next");
      if (!expectedBuild) throw new Error("A production build is required. Run npm run build, then npm run test:mcp.");
      server = spawn(process.execPath, [cli, "start", "--hostname", "127.0.0.1", "--port", "3000"], { cwd: process.cwd(), env: { ...process.env, PORT: "3000", GEMINI_MODEL: "gemini-3.5-flash-lite" }, windowsHide: true, stdio: "inherit" });
      let ready = false;
      for (let attempt = 0; attempt < 60; attempt++) {
        if (server.exitCode !== null) throw new Error(`Owned Twiggy production server exited during startup (${server.exitCode}).`);
        const check = await stableHealth();
        if (check.ok) { ready = true; break; }
        await delay(500);
      }
      if (!ready) throw new Error("Owned production server did not become stably responsive at http://localhost:3000/api/health within 30 seconds.");
      console.log(`Started and verified owned Twiggy production build ${expectedBuild} on http://localhost:3000.`);
    }
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for authenticated MCP regression workflows.");
    const testCli = resolve("node_modules/tsx/dist/cli.mjs");
    const allSuites = ["scripts/smoke-mcp.ts", "scripts/smoke-groups.ts", "scripts/smoke-genie.ts"];
    const target = process.argv[2] ?? process.env.INTEGRATION_TARGET ?? "all";
    const files = target === "all" ? allSuites : target === "evaluate" ? ["scripts/evaluate-intents.ts"] : target === "weather" ? ["scripts/smoke-weather.ts"] : target === "inspector" ? ["scripts/smoke-inspector.ts"] : allSuites.filter((file) => file.includes(target));
    if (files.length !== 1 && target !== "all") throw new Error(`Unknown integration target ${target}; use mcp, groups, genie, weather, inspector, evaluate or all.`);
    for (const file of files) {
      const before = await stableHealth();
      if (!before.ok) throw new Error(`${file}: production health failed before scenario; observations=${JSON.stringify(before.observations)}; listener=${portOwner()}`);
      console.log(`Running ${file} against /mcp or application APIs...`);
      const test = spawn(process.execPath, [testCli, resolve(file)], { cwd: process.cwd(), env: { ...process.env, BASE_URL }, windowsHide: true, stdio: "inherit" });
      const code = await runChild(test, file, file.endsWith("evaluate-intents.ts") ? 2_400_000 : 240_000);
      if (code !== 0) throw new Error(`${file} failed with exit code ${code}.`);
      const after = await stableHealth();
      if (!after.ok) throw new Error(`${file}: health endpoint became unresponsive afterward; observations=${JSON.stringify(after.observations)}; listener=${portOwner()}`);
      console.log(`${file} completed; production health remained stable.`);
    }
    console.log("MCP SDK, group and Genie regression workflows completed through the local production app.");
  } finally { if (server) await stopOwnedServer(server); }
}
void main().catch((error: unknown) => { console.error("MCP integration runner failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; });

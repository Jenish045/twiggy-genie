import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for the auth smoke test");
const database = neon(databaseUrl);

async function main() {
  const email = `auth-smoke-${randomUUID()}@twiggy.test`;
  const password = `Tw!ggy-${randomUUID()}-Strong`;
  let userId: string | undefined;
  try {
    const signup = await fetch(`${baseUrl}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: baseUrl }, body: JSON.stringify({ name: "Auth smoke test", email, password }) });
    if (signup.status !== 200) throw new Error(`Signup returned ${signup.status}: ${await signup.text()}`);
    const signupData = await signup.json() as { user?: { id: string } };
    assert.ok(signupData.user?.id);
    userId = signupData.user.id;
    const cookie = signup.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    assert.ok(cookie, "signup should create a secure browser session cookie");
    const session = await fetch(`${baseUrl}/api/auth/get-session`, { headers: { Cookie: cookie } });
    assert.equal(session.status, 200);
    const profile = await fetch(`${baseUrl}/api/profile`, { headers: { Cookie: cookie } });
    assert.equal(profile.status, 200);
    const updated = await fetch(`${baseUrl}/api/profile`, { method: "PATCH", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ city: "Mumbai", diet: "eggetarian", allergens: ["peanut"], defaultBudget: 900, addressLine: "1 Smoke Test Road", latitude: 19.076, longitude: 72.8777 }) });
    assert.equal(updated.status, 200);
    const data = await updated.json() as { profile: { city: string; diet: string; allergens: string[]; defaultBudget: number; addressLine: string; latitude: number; longitude: number } };
    assert.equal(data.profile.city, "Mumbai");
    assert.equal(data.profile.diet, "eggetarian");
    assert.deepEqual(data.profile.allergens, ["peanut"]);
    assert.equal(data.profile.defaultBudget, 900);
    assert.equal(data.profile.latitude, 19.076);
    const tokenResponse = await fetch(`${baseUrl}/api/auth/tokens`, { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ label: "smoke" }) });
    assert.equal(tokenResponse.status, 201);
    const personalToken = await tokenResponse.json() as { id: string; token: string };
    assert.match(personalToken.token, /^twg_[A-Za-z0-9_-]{40,60}$/);
    const tokenProfile = await fetch(`${baseUrl}/api/profile`, { headers: { Authorization: `Bearer ${personalToken.token}` } });
    assert.equal(tokenProfile.status, 200);
    const revoke = await fetch(`${baseUrl}/api/auth/tokens/${personalToken.id}`, { method: "DELETE", headers: { Cookie: cookie } });
    assert.equal(revoke.status, 200);
    const revokedToken = await fetch(`${baseUrl}/api/profile`, { headers: { Authorization: `Bearer ${personalToken.token}` } });
    assert.equal(revokedToken.status, 401);
    const logout = await fetch(`${baseUrl}/api/auth/sign-out`, { method: "POST", headers: { Cookie: cookie, Origin: baseUrl } });
    assert.equal(logout.status, 200);
    const afterLogout = await fetch(`${baseUrl}/api/profile`, { headers: { Cookie: cookie } });
    assert.equal(afterLogout.status, 401);
    const login = await fetch(`${baseUrl}/api/auth/sign-in/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: baseUrl }, body: JSON.stringify({ email, password }) });
    if (login.status !== 200) throw new Error(`Login returned ${login.status}: ${await login.text()}`);
    const loginCookie = login.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    const restored = await fetch(`${baseUrl}/api/profile`, { headers: { Cookie: loginCookie } });
    assert.equal(restored.status, 200);
    console.log("Auth smoke passed: signup, session/profile access, profile update, bearer-token issuance/use/revocation, logout rejection, and login session restoration.");
  } finally {
    if (userId) await database`delete from "user" where id = ${userId}`;
  }
}

main().catch((error: unknown) => { console.error("Auth smoke failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; });

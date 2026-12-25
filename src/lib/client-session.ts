const TOKEN_KEY = "twiggy.genie.token";
let pendingToken: Promise<string> | undefined;

export function savedSessionToken() {
  return typeof window === "undefined" ? "" : localStorage.getItem(TOKEN_KEY) ?? "";
}

export function notifyCartChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("twiggy:cart"));
}

export async function updateDeliveryCity(city: string) {
  const token = await ensureSessionToken(city);
  const response = await fetch("/api/profile", {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ city }),
  });
  const data = await response.json() as { profile?: { city: string }; error?: string };
  if (!response.ok || data.profile?.city !== city) throw new Error(data.error ?? "Could not update your delivery city.");
  localStorage.setItem("twiggy.city", city);
  window.dispatchEvent(new CustomEvent("twiggy:city", { detail: city }));
}

export async function ensureSessionToken(city = "Bengaluru") {
  if (pendingToken) return pendingToken;
  const token = savedSessionToken(); if (token) return token;
  pendingToken = createSessionToken(city);
  try { return await pendingToken; } finally { pendingToken = undefined; }
}

async function createSessionToken(city: string) {
  // Prefer a bearer token tied to an authenticated Better Auth session.
  const accountToken = await fetch("/api/auth/tokens", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label: "Twiggy web app" }), signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (accountToken?.ok) {
    const data = await accountToken.json() as { token?: string };
    if (data.token) { localStorage.setItem(TOKEN_KEY, data.token); return data.token; }
  }
  const response = await fetch("/api/eval/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ city, diet: "veg", allergens: [] }), signal: AbortSignal.timeout(8000) });
  const data = await response.json() as { token?: string; error?: string };
  if (!response.ok || !data.token) throw new Error(data.error ?? "Could not start your Twiggy session.");
  localStorage.setItem(TOKEN_KEY, data.token); return data.token;
}

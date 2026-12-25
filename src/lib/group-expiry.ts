export function isGroupExpired(status: string, expiresAt: Date | string | null, now = new Date()) {
  if (status !== "open" || !expiresAt) return false;
  const expiry = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  return Number.isFinite(expiry.getTime()) && expiry.getTime() <= now.getTime();
}

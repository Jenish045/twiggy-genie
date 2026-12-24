export class TtlCache<T> {
  private readonly entries = new Map<string, { expires: number; value: T }>();
  get(key: string, now = Date.now(), includeExpired = false) { const item = this.entries.get(key); if (!item) return undefined; if (item.expires <= now && !includeExpired) { this.entries.delete(key); return undefined; } return item.value; }
  set(key: string, value: T, ttlMs: number, now = Date.now()) { this.entries.set(key, { value, expires: now + ttlMs }); }
}

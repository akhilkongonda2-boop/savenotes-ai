// Simple in-memory limiter for the public demo: each IP gets a few questions per minute.
// State lives in this process, so it resets on restart. That's fine for a single instance.
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 10;
const MAX_TRACKED_IPS = 10_000;

const hitsByKey = new Map<string, number[]>();

export function isDemoRateLimited(key: string, now = Date.now()): boolean {
  const recent = (hitsByKey.get(key) ?? []).filter((time) => now - time < WINDOW_MS);

  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    hitsByKey.set(key, recent);
    return true;
  }

  recent.push(now);
  hitsByKey.set(key, recent);

  // Keep memory bounded by dropping keys with no recent activity.
  if (hitsByKey.size > MAX_TRACKED_IPS) {
    for (const [storedKey, times] of hitsByKey) {
      if (times.every((time) => now - time >= WINDOW_MS)) {
        hitsByKey.delete(storedKey);
      }
    }
  }

  return false;
}

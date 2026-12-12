export function createMemoryRateLimiter({
  windowMs = 60_000,
  maxRequests = 20,
  maxEntries = 10_000,
  nowFn = () => Date.now(),
} = {}) {
  const buckets = new Map();

  function prune(now) {
    if (buckets.size < maxEntries) return;
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
    if (buckets.size >= maxEntries) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) {
        buckets.delete(oldestKey);
      }
    }
  }

  return {
    check(key) {
      const now = nowFn();
      const existing = buckets.get(key);
      if (!existing || existing.resetAt <= now) {
        prune(now);
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return { allowed: true, retryAfterSeconds: 0 };
      }
      if (existing.count >= maxRequests) {
        const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
        return { allowed: false, retryAfterSeconds };
      }
      existing.count += 1;
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

export async function acquireCooldown(db, key, cooldownSeconds, nowFn = () => Date.now()) {
  const now = nowFn();
  const nextAllowedAt = now + cooldownSeconds * 1000;
  return db.runTransaction(async (tx) => {
    const existing = await tx.get('rate_limits', key);
    if (existing && typeof existing.nextAllowedAt === 'number' && existing.nextAllowedAt > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.nextAllowedAt - now) / 1000)),
      };
    }
    tx.set('rate_limits', key, { nextAllowedAt, updatedAt: new Date(now).toISOString() });
    return { allowed: true, retryAfterSeconds: 0 };
  });
}

export async function releaseCooldown(db, key) {
  try {
    await db.runTransaction(async (tx) => {
      tx.delete('rate_limits', key);
    });
  } catch {
    // Best-effort cleanup so transient email errors do not lock out users.
  }
}

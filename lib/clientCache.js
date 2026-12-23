// lib/clientCache.js — halka in-memory client cache (L16).
//
// Sirf PUBLIC / sabke-liye-ek-jaisa data ke liye hai (leaderboard,
// question topics). Private data (balance, unlocks, history, profile)
// yahan KABHI mat rakho — woh har baar server se fresh aata hai.
// - TTL ke baad entry stale maani jaati hai aur dobara fetch hoti hai.
// - Ek hi key ki parallel calls dedupe hoti hain (in-flight promise).
// - Error cache nahi hota: fail hui call agle try par phir chalti hai.
// - Memory-only hai: page reload / logout (hard redirect) par saaf.

const entries = new Map(); // key -> { value, expiresAt }
const inFlight = new Map(); // key -> Promise

export async function cachedFetch(key, ttlMs, fetcher, { force = false, now = Date.now } = {}) {
  if (!force) {
    const hit = entries.get(key);
    if (hit && hit.expiresAt > now()) return hit.value;
    if (hit) entries.delete(key); // stale saaf
    const pending = inFlight.get(key);
    if (pending) return pending;
  }
  const promise = (async () => {
    const value = await fetcher();
    entries.set(key, { value, expiresAt: now() + ttlMs });
    return value;
  })();
  inFlight.set(key, promise);
  try {
    return await promise;
  } finally {
    if (inFlight.get(key) === promise) inFlight.delete(key);
  }
}

export function invalidateCache(key) {
  if (key === undefined) {
    entries.clear();
    return;
  }
  entries.delete(key);
}

// lib/clientCache.js — halka in-memory client cache (L16).
//
// Sirf PUBLIC / sabke-liye-ek-jaisa data ke liye hai (question topics).
// User-specific data (leaderboard ka isCurrentUser, balance, unlocks,
// history, profile) yahan key mein UID shamil kiye bina KABHI mat
// rakho, aur logout par invalidateCache() zaroor chalao
// (lib/sessionCleanup.js ye karta hai).
// - TTL ke baad entry stale maani jaati hai aur dobara fetch hoti hai.
// - Ek hi key ki parallel calls dedupe hoti hain (in-flight promise).
// - Error cache nahi hota: fail hui call agle try par phir chalti hai.
// - Bounded hai: MAX_ENTRIES se zyada par sabse purani (LRU) entry
//   bahar jaati hai, aur expired entries har fetch par sweep hoti hain.
// - Race-safe hai: force-refresh/invalidate ke baad purana in-flight
//   promise naya result overwrite nahi kar sakta (generation counter).

const MAX_ENTRIES = 50;
const entries = new Map(); // key -> { value, expiresAt } (insertion = LRU order)
const inFlight = new Map(); // key -> { promise, generation }
const generations = new Map(); // key -> number

function generationOf(key) {
  return generations.get(key) || 0;
}

function sweepExpired(nowMs) {
  for (const [key, entry] of entries) {
    if (entry.expiresAt <= nowMs) entries.delete(key);
  }
}

function setEntry(key, value, expiresAt) {
  entries.delete(key);
  entries.set(key, { value, expiresAt });
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    entries.delete(oldest);
  }
}

export async function cachedFetch(key, ttlMs, fetcher, { force = false, now = Date.now } = {}) {
  sweepExpired(now());
  if (!force) {
    const hit = entries.get(key);
    if (hit && hit.expiresAt > now()) {
      // LRU touch: haal mein use hui entry pehle bahar na jaaye.
      entries.delete(key);
      entries.set(key, hit);
      return hit.value;
    }
    if (hit) entries.delete(key);
    const pending = inFlight.get(key);
    if (pending) return pending.promise;
  } else {
    // Force-refresh purani generation ko invalid kar deta hai taaki
    // dheere wala purana promise baad mein cache overwrite na kare.
    generations.set(key, generationOf(key) + 1);
  }
  const generation = generationOf(key);
  const promise = (async () => {
    const value = await fetcher();
    if (generationOf(key) === generation) {
      setEntry(key, value, now() + ttlMs);
    }
    return value;
  })();
  inFlight.set(key, { promise, generation });
  try {
    return await promise;
  } finally {
    const current = inFlight.get(key);
    if (current && current.promise === promise) inFlight.delete(key);
  }
}

export function invalidateCache(key) {
  if (key === undefined) {
    entries.clear();
    // Saari generations badha do: in-flight purane results cache
    // mein wapas nahi aayenge (logout/account-switch safety).
    for (const k of inFlight.keys()) generations.set(k, generationOf(k) + 1);
    inFlight.clear();
    return;
  }
  entries.delete(key);
  generations.set(key, generationOf(key) + 1);
  inFlight.delete(key);
}

export const CLIENT_CACHE_MAX_ENTRIES = MAX_ENTRIES;
export function clientCacheSize() {
  return entries.size;
}

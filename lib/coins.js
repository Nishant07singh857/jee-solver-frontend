// lib/coins.js — JEE Coins balance ka ek hi sach.
//
// Dashboard balance aise padhta hai: server ke update-streak jawab
// ka newBalance, warna Firestore users/{uid}.jeeCoins. Store pehle
// catalog API ka jeeCoins dikhata tha aur load fail (purane backend
// par catalog 404) par default 0 — isliye dashboard 10 aur store 0
// ek saath dikhte the. Ab har jagah yahi do sanket, isi kram mein,
// aur balance na mile toh null (imaandaar "—"), nakli 0 kabhi nahi.

export function coinsFromUserDoc(data) {
  if (!data || typeof data !== 'object') return null;
  const value = data.jeeCoins;
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.trunc(value))
    : null;
}

// serverCoins (update-streak newBalance) jeet-ta hai, phir user doc.
export function resolveCoinBalance(serverCoins, userDocData) {
  if (typeof serverCoins === 'number' && Number.isFinite(serverCoins)) {
    return Math.max(0, Math.trunc(serverCoins));
  }
  return coinsFromUserDoc(userDocData);
}

export function coinBalanceLabel(coins, status) {
  if (typeof coins === 'number') return `${coins} Coins`;
  if (status === 'error') return 'Coins unavailable';
  return 'Loading coins…';
}

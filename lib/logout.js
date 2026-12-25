// lib/logout.js — logout ka ek hi sahi kram.
//
// Backend POST /api/v1/auth/logout token revoke karta hai, isliye
// woh client signOut se PEHLE jaana chahiye (signOut ke baad token
// milta hi nahi). Backend call fail ho (offline/500/route purana)
// toh bhi client signOut hamesha hota hai — user kabhi atka nahi
// rehta. signOut khud fail ho toh error caller ko jaata hai taaki
// UI imaandaar message dikha sake.

export async function logoutWithBackend({
  apiPost,
  apiBaseUrl,
  signOut,
  clearClientSessionData,
}) {
  try {
    await apiPost(
      `${apiBaseUrl}/auth/logout`,
      {},
      {},
      { redirectOnAuthRequired: false }
    );
  } catch {
    // Backend revoke best-effort hai; client logout rukna nahi chahiye.
  }
  await signOut();
  if (clearClientSessionData) await clearClientSessionData();
}

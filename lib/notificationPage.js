// lib/notificationPage.js — notifications pagination ke pure hisse.
//
// Backend cursor deta hai: GET /users/notifications?limit=20
// jawab mein nextCursor (aakhri item ka createdAtEpoch) aata hai,
// aur agli page ?cursor=<nextCursor> se milti hai. UI pehle sirf
// pehle 20 par ruk jaata tha (M-13).

export function mergeNotificationItems(existing, incoming) {
  const seen = new Set();
  const out = [];
  for (const item of [...(existing || []), ...(incoming || [])]) {
    if (!item || typeof item !== 'object') continue;
    const key = item.id !== null && item.id !== undefined
      ? String(item.id)
      : null;
    if (key !== null) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.push(item);
  }
  return out;
}

// Sirf asal numeric cursor hi agli page ka sanket hai; null/galat
// matlab aur page nahi hai (nakli "load more" button nahi).
export function validNextCursor(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null;
}

export function notificationsUrl(apiBaseUrl, cursor) {
  const base = `${apiBaseUrl}/users/notifications?limit=20`;
  const valid = validNextCursor(cursor);
  return valid === null ? base : `${base}&cursor=${encodeURIComponent(valid)}`;
}

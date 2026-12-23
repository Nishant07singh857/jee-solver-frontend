// lib/sanitize.js — P1: dangerouslySetInnerHTML ke liye shared sanitizer.
//
// Dono jagah (quiz.js AI explanation, revision.js mistake explanation)
// stored/AI-generated HTML render hota tha bina sanitization ke —
// stored-XSS chain. Ab dono yahan se guzarte hain.
//
// DOMPurify (plain, isomorphic nahi) kyun: dono usages client-side
// render hain — quiz explanation user ke answer ke baad state se aata
// hai, revision mistakes Firestore se useEffect mein load hote hain.
// SSR ke pehle render mein dono khaali hote hain, isliye server par
// DOMPurify ki zaroorat nahi. Phir bhi helper SSR-safe hai: server par
// (window na ho toh) HTML escape karke plain text deta hai, taaki kabhi
// server-render ho bhi jaye toh XSS na ho, sirf formatting ghate.

import DOMPurify from 'dompurify';

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
  'ul', 'ol', 'li', 'code', 'pre', 'sub', 'sup', 'span', 'div',
];

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHtml(html) {
  if (!html) return '';
  const text = String(html);
  if (typeof window === 'undefined') return escapeHtml(text);
  return DOMPurify.sanitize(text, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: [],
  });
}

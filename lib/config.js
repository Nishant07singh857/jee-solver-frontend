// lib/config.js — P1: backend base URL ki ek hi jagah.
//
// Pehle backend URL ke do alag env var naam chalte the aur 4 call
// sites par localhost hardcoded tha. Ab poora frontend sirf ek
// env var (NEXT_PUBLIC_API_URL) padhta hai, aur dev ke liye
// localhost fallback sirf yahin hai.
// Production deploy par NEXT_PUBLIC_API_URL zaroor set karo
// (frontend/.env.example dekho), warna calls localhost par jayengi.

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL;

export const API_BASE_URL = (
  rawApiUrl && rawApiUrl.trim() ? rawApiUrl.trim() : 'http://localhost:8000/api/v1'
).replace(/\/+$/, '');

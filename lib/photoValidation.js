// lib/photoValidation.js — photo upload ki asal client validation.
//
// Runtime audit M-4: copy "PNG, JPG, Max 10MB" thi lekin check koi
// nahi tha — GIF/WebP/HEIC/50MB sab backend tak jaata, rate budget
// khaata aur generic error deta tha. Ab file chunte hi yahin rukta
// hai, saaf wajah ke saath. Backend phir bhi bytes verify karta hai
// (ye uska badlaav nahi, sirf pehle imaandaar mana karna hai).

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10MB
export const PHOTO_ACCEPT = 'image/png,image/jpeg,.png,.jpg,.jpeg';

const HEIC_TYPES = new Set(['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence']);
const OK_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg']);
const OK_EXTENSIONS = ['.png', '.jpg', '.jpeg'];

function extensionOf(name) {
  const lower = String(name || '').toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot) : '';
}

// { ok: true } ya { ok: false, error: '<student ko dikhane layak>' }
export function validatePhotoFile(file) {
  if (!file) return { ok: false, error: 'Please choose a photo first.' };
  const type = String(file.type || '').toLowerCase();
  const ext = extensionOf(file.name);

  if (HEIC_TYPES.has(type) || ext === '.heic' || ext === '.heif') {
    return {
      ok: false,
      error:
        'HEIC photos are not supported yet. Please convert the photo to JPG or PNG (on iPhone: Settings → Camera → Formats → Most Compatible, or share the photo as JPG) and upload again.',
    };
  }
  // Kuch Android gallery apps type khaali bhejti hain; tab extension
  // se maan lo, backend bytes phir bhi check karega.
  const typeOk = OK_TYPES.has(type) || (type === '' && OK_EXTENSIONS.includes(ext));
  if (!typeOk) {
    return {
      ok: false,
      error: 'Only PNG or JPG photos are supported. Please upload a PNG or JPG image.',
    };
  }
  if (typeof file.size === 'number' && file.size > MAX_PHOTO_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      error: `This photo is ${mb}MB — the limit is 10MB. Please upload a smaller or compressed photo.`,
    };
  }
  if (typeof file.size === 'number' && file.size === 0) {
    return { ok: false, error: 'That file is empty. Please choose the photo again.' };
  }
  return { ok: true };
}

// Backend ka asal detail student ko dikhao (M-4: pehle detail phenk
// kar sirf "Failed to get solution" aata tha). FastAPI envelope
// {detail, code, requestId} hai; detail string ya validation array
// ho sakta hai.
export function backendErrorMessage(data, fallback) {
  const detail = data && typeof data === 'object' ? data.detail : null;
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  if (Array.isArray(detail) && detail.length > 0) {
    const msgs = detail
      .map((d) => (d && typeof d.msg === 'string' ? d.msg : null))
      .filter(Boolean);
    if (msgs.length) return msgs.join(' ');
  }
  if (data && typeof data.message === 'string' && data.message.trim()) {
    return data.message.trim();
  }
  return fallback;
}

export async function responseErrorMessage(response, fallback) {
  try {
    const data = await response.clone().json();
    return backendErrorMessage(data, fallback);
  } catch {
    return fallback;
  }
}

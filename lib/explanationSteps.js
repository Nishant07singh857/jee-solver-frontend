// lib/explanationSteps.js — explanation text ko proper step-wise
// structure mein todna (sirf display; bank ka content nahi badalta).
//
// Naye sawalon ka pakka format (admin import + backend jaanch):
//   Given: ... Concept/Formula: ... Step 1: ... Step 2: ...
//   Final answer: ... Common mistake: ...
// Purane bank explanations mein aksar sirf "Step 1:" markers ya
// "Common mistake:" hota hai, kuch sirf paragraph hain — parser
// teeno ko sambhalta hai:
//   - "Step N:" markers hon toh unhi par todo
//   - newline wali lines alag steps
//   - paragraph ho toh sentences steps banein (decimal 2.42,
//     e.g./i.e. jaise abbreviations aur formula ke '.' par
//     galat tod nahi)
// "Given:", "Concept/Formula:", "Final answer:" aur
// "Common mistake:" hisse alag blocks ke liye nikalte hain.
//
// Suraksha: output hamesha plain text hai. Stored HTML tags text
// mein badal jaate hain (content bachta hai, markup nahi), aur
// component React text rendering use karta hai — koi
// dangerouslySetInnerHTML nahi, isliye stored-XSS ka raasta band.

const ABBREVIATIONS = new Set([
  'e.g', 'i.e', 'etc', 'vs', 'approx', 'fig', 'eq', 'no', 'dr',
  'mr', 'mrs', 'ms', 'prof', 'st', 'al', 'resp', 'min', 'max',
  'avg', 'wt', 'vol', 'temp', 'conc', 'soln',
]);

// Section markers, do kism ke:
// - Aam markers (Given, Concept/Formula, Step N, akela Answer:)
//   tabhi maane jaate hain jab woh text ke shuru mein, nayi line
//   par, ya sentence khatm hone ke baad aayein — beech-sentence
//   ke shabdon par tod nahi hota.
// - Pakke markers (Final answer, Common mistake, pool ke
//   Hinglish "Aam galti:", "Aam galtiyaan:", "Common galti:",
//   "Dhyan do:", "Sahi jawab option 3 hai:", "Sahi option:")
//   itne saaf section naam hain ki woh comma, bracket ya dash
//   ke baad beech-step mein aayein toh bhi alag block bante
//   hain. Live check mein "Aam galti:" aakhri step ke andar
//   ghula reh gaya tha aur Common mistake block dikha hi nahi,
//   isliye inke liye seema naram hai. "**Given:**" jaisa
//   markdown bold bhi chalega, aur "Aam galti hai ki ..." bina
//   colon ke bhi pakda jaata hai.
const MARKER_RE =
  /(^|\n|[.!?;]\s+)\s*(?:\*\*)?\s*(Given|Concept\s*\/\s*Formula|Concept|Formula|Step\s*\d+|Answer)\s*(?:\*\*)?\s*(?:[:\-–—]\s*|,\s+)|(^|\n|[\s(,;—–-])\s*(?:\*\*)?\s*(Final\s+answer|Common\s+mistake|(?:Aam|Common)\s+galti(?:yaan)?(?:\s*\([^)]*\))?|Dhyaan\s+do|Dhyan\s+do|Sahi\s+jawab(?:\s+option\s*\[?\d+\]?)?(?:\s+hai)?|Sahi\s+option(?:\s+hai)?)\s*(?:\*\*)?\s*(?:[:\-–—]\s*|,\s+|\s+hai\s+(?:ki\s+)?)/gi;

function decodeEntities(text) {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (m, code) => {
      const n = Number(code);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    })
    .replace(/&amp;/gi, '&');
}

// HTML ko plain text banao: block tags newline, baaki tags gayab.
// "x < 5" jaisa maths '<' ke baad space/ank hai, tag nahi banta.
function htmlToText(text) {
  return decodeEntities(
    text
      .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '\n')
      .replace(/<\s*br\s*\/?\s*>/gi, '\n')
      .replace(/<\s*\/\s*(p|div|li|ol|ul|h[1-6]|tr)\s*>/gi, '\n')
      .replace(/<\s*li[^>]*>/gi, '\n')
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
  );
}

function cleanLines(text) {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+$/g, ''))
    .filter((line) => {
      const t = line.trim();
      if (!t) return false;
      if (/^-{3,}$/.test(t)) return false;
      // Sirf heading wali line ("Solution:", "**Explanation**")
      // structure nahi hai; asal content agli lines mein hai.
      if (/^#{0,6}\s*(?:\*\*)?\s*(solution|explanation|step-by-step solution)\s*(?:\*\*)?\s*:?$/i.test(t)) {
        return false;
      }
      return true;
    })
    .join('\n');
}

function normalize(text) {
  if (text === null || text === undefined) return '';
  return cleanLines(htmlToText(String(text).replace(/\r\n?/g, '\n'))).trim();
}

// Ek paragraph ko sentences mein todo. Decimal (2.42), abbreviation
// (e.g., approx.), initial (A. P. J.) aur ellipsis (...) par tod
// nahi hota; tod tabhi jab '.', '!' ya '?' ke baad space aur naya
// sentence shuru ho.
export function splitSentences(paragraph) {
  const text = String(paragraph || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const sentences = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;
    const next = text[i + 1];
    if (next !== undefined && next !== ' ') continue;
    // Sentence ke baad naya sentence capital/ank/bracket se shuru
    // hota hai; chhota akshar matlab wahi sentence jaari hai.
    const after = text.slice(i + 2, i + 3);
    if (next === ' ' && after && !/[A-Z0-9(\["'₹]/.test(after)) continue;
    if (ch === '.') {
      const prev = text[i - 1] || '';
      const following = text[i + 2] || '';
      // Decimal: 2.42 — '.' ke dono taraf ank (space wala case
      // upar hi ruk gaya, ye "0.5. Then" jaisi suraksha hai).
      if (/\d/.test(prev) && /\d/.test(following)) continue;
      // Ellipsis: "..." ke beech wale bindu.
      if (prev === '.' || text[i + 1] === '.') continue;
      // Abbreviation ya initial: "e.g." / "approx." / "A."
      const wordMatch = text.slice(start, i).match(/([A-Za-z]+(?:\.[A-Za-z]+)*)$/);
      const word = wordMatch ? wordMatch[1].toLowerCase() : '';
      if (ABBREVIATIONS.has(word)) continue;
      if (/^[A-Z]$/.test(prev) && (i < 2 || text[i - 2] === ' ')) continue;
    }
    const sentence = text.slice(start, i + 1).trim();
    if (sentence) sentences.push(sentence);
    start = i + 1;
    while (text[start] === ' ') start += 1;
    i = start - 1;
  }
  const rest = text.slice(start).trim();
  if (rest) sentences.push(rest);
  return sentences;
}

// Bina markers wala hissa steps mein: newline lines alag steps,
// ek hi paragraph ho toh sentences steps. Line ke shuru ka bullet
// ya "1." number hata do (badge wahi kaam karega).
function textToSteps(text) {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line
      .replace(/^[-•*]\s+/, '')
      .replace(/^\d{1,2}[.)]\s+/, '')
      .trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  if (lines.length > 1) return lines;
  return splitSentences(lines[0]);
}

function tidy(segment) {
  return segment
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim()
    // Pakka marker bracket/comma ke baad aaya ho toh woh nishaan
    // pichhle step ke aakhir mein latka reh jaata hai, hata do.
    .replace(/[\s(,;—–-]+$/g, '')
    .trim();
}

// parseExplanation(text) -> {
//   intro: string[],          // markers se pehle ka hissa (paragraphs)
//   given: string|null,
//   concept: string|null,     // Concept/Formula block
//   steps: string[],          // numbered steps
//   finalAnswer: string|null,
//   commonMistake: string|null,
//   isEmpty: boolean,
// }
export function parseExplanation(text) {
  const empty = {
    intro: [], given: null, concept: null, steps: [],
    finalAnswer: null, commonMistake: null, isEmpty: true,
  };
  const source = normalize(text);
  if (!source) return empty;

  const markers = [];
  MARKER_RE.lastIndex = 0;
  let match;
  while ((match = MARKER_RE.exec(source)) !== null) {
    const label = match[2] || match[4];
    const prefix = match[1] !== undefined ? match[1] : match[3];
    markers.push({
      label: label.replace(/\s+/g, ' ').toLowerCase(),
      contentStart: match.index + match[0].length,
      markerStart: match.index + prefix.length,
    });
  }

  if (markers.length === 0) {
    return { ...empty, steps: textToSteps(source), isEmpty: false };
  }

  const result = { ...empty, intro: [], steps: [], isEmpty: false };
  const lead = tidy(source.slice(0, markers[0].markerStart));
  if (lead) result.intro = textToSteps(lead);

  const merge = (key, segment) => {
    if (!segment) return;
    result[key] = result[key] ? `${result[key]}\n${segment}` : segment;
  };

  markers.forEach((marker, i) => {
    const end = i + 1 < markers.length ? markers[i + 1].markerStart : source.length;
    const segment = tidy(source.slice(marker.contentStart, end));
    if (!segment) return;
    if (marker.label === 'given') merge('given', segment);
    else if (marker.label === 'concept' || marker.label === 'formula'
      || marker.label === 'concept / formula' || marker.label === 'concept/formula') {
      merge('concept', segment);
    } else if (marker.label.startsWith('step')) {
      result.steps.push(segment);
    } else if (marker.label === 'common mistake'
      || marker.label.includes('galti')
      || marker.label.startsWith('dhyaan do')
      || marker.label.startsWith('dhyan do')) {
      merge('commonMistake', segment);
    } else {
      // "Final answer", akela "Answer:", ya pool ka
      // "Sahi jawab option N hai:" / "Sahi option:"
      merge('finalAnswer', segment);
    }
  });

  return result;
}

// Naye sawal ke explanation ka pakka format. Admin import yahi
// jaanch chalata hai taaki galti server par jaane se pehle, field
// ke paas hi saaf dikhe; backend bhi yahi format maangta hai.
// -> { ok, missing: string[], outOfOrder: boolean }
export const EXPLANATION_FORMAT =
  'Given: … Concept/Formula: … Step 1: … Step 2: … Final answer: … Common mistake: …';

export function validateExplanationFormat(text) {
  const source = normalize(text);
  const parsed = parseExplanation(source);
  const missing = [];
  if (!parsed.given) missing.push('Given');
  if (!parsed.concept) missing.push('Concept/Formula');
  if (!/\bstep\s*1\s*(?:\*\*)?\s*[:\-–—]/i.test(source)) missing.push('Step 1');
  if (!/\bstep\s*2\s*(?:\*\*)?\s*[:\-–—]/i.test(source)) missing.push('Step 2');
  if (missing.length === 0 && parsed.steps.length < 2) {
    missing.push('Step 1 / Step 2 content');
  }
  if (!/\bfinal\s+answer\s*(?:\*\*)?\s*[:\-–—]/i.test(source) || !parsed.finalAnswer) {
    missing.push('Final answer');
  }
  if (!parsed.commonMistake) missing.push('Common mistake');

  let outOfOrder = false;
  if (missing.length === 0) {
    const at = (re) => source.search(re);
    const positions = [
      at(/\bgiven\s*(?:\*\*)?\s*[:\-–—]/i),
      at(/\b(?:concept\s*\/\s*formula|concept|formula)\s*(?:\*\*)?\s*[:\-–—]/i),
      at(/\bstep\s*1\s*(?:\*\*)?\s*[:\-–—]/i),
      at(/\bstep\s*2\s*(?:\*\*)?\s*[:\-–—]/i),
      at(/\bfinal\s+answer\s*(?:\*\*)?\s*[:\-–—]/i),
      at(/\bcommon\s+mistake\s*(?:\*\*)?\s*[:\-–—]/i),
    ];
    outOfOrder = positions.some((pos, i) => i > 0 && pos <= positions[i - 1]);
  }

  return { ok: missing.length === 0 && !outOfOrder, missing, outOfOrder };
}

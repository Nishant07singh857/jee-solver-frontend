// scripts/check-secrets.mjs — secret-scan guard (leak audit F5).
//
// Stdlib-only pattern scan, koi dependency nahi. Teen jagah chalta
// hai: npm test ke andar (tests/no-secrets.test.mjs, existing CI
// mein free), .githooks/pre-commit se staged files par, aur haath
// se `node scripts/check-secrets.mjs` poore tree par.
//
// Report mein sirf file:line + rule id aata hai — matched value
// kabhi print nahi hoti. Allowlist jaan-boojh kar tang hai: sirf
// exact path + rule id (synthetic test fixtures), kabhi tests/**
// jaisi blanket chhoot nahi, warna asli key test folder mein
// girne par guard andha ho jaayega.
//
// Yeh pattern scan hai, entropy scanner (gitleaks) nahi; GitHub
// secret scanning + push protection iske upar ki parat hai.

import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SECRET_RULES = [
  { id: 'pem-private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/ },
  { id: 'gcp-service-account', re: /"type"\s*:\s*"service_account"/ },
  { id: 'gcp-private-key-field', re: /"private_key"\s*:/ },
  { id: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { id: 'github-pat', re: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
  { id: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: 'groq-key', re: /\bgsk_[A-Za-z0-9]{20,}\b/ },
  { id: 'openai-key', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/ },
  { id: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'stripe-live-key', re: /\b[sr]k_live_[A-Za-z0-9]{16,}\b/ },
  { id: 'razorpay-live-key', re: /\brzp_live_[A-Za-z0-9]{10,}\b/ },
  { id: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/ },
  {
    id: 'literal-secret-assignment',
    re: /\b(?:API_KEY|CLIENT_SECRET|SECRET|PASSWORD|TOKEN|PRIVATE_KEY)\s*[:=]\s*['"`]([^'"`\s]{12,})['"`]/,
    valueGroup: 1,
  },
  {
    id: 'url-embedded-credentials',
    re: /:\/\/([^/\s:'"]+):([^@\s'"]+)@/,
    valueGroup: 2,
  },
  { id: 'bearer-literal', re: /\bBearer\s+([A-Za-z0-9._-]{20,})\b/, valueGroup: 1 },
];

// Exact path + rule id wali chhoot — sirf jaane-pehchane synthetic
// fixtures. Naya fixture jodo toh yahan ek line, path ke saath.
export const SECRET_ALLOWLIST = [
  // Scrubber test ka synthetic JWT (leak audit F3).
  { path: 'tests/sweep-frontend-fixes.test.mjs', rule: 'jwt' },
];

const PLACEHOLDER_RE = /^(your[-_]|example|placeholder|change[-_]?me|xxx+|test[-_]|fake[-_]|dummy)/i;

function isPlaceholder(value) {
  return !value || PLACEHOLDER_RE.test(value);
}

// Ek file ka text scan karo. Returns [{path, line, rule}] —
// matched value kabhi return nahi hoti.
export function scanText(text, relPath) {
  const findings = [];
  const lines = String(text).split('\n');
  lines.forEach((lineText, idx) => {
    for (const rule of SECRET_RULES) {
      const match = rule.re.exec(lineText);
      if (!match) continue;
      if (rule.valueGroup && isPlaceholder(match[rule.valueGroup])) continue;
      if (SECRET_ALLOWLIST.some((a) => a.path === relPath && a.rule === rule.id)) continue;
      findings.push({ path: relPath, line: idx + 1, rule: rule.id });
    }
  });
  return findings;
}

// Credential file ke naam tree mein hona hi finding hai, content
// khole bina (leak audit F4 wale shapes).
const FORBIDDEN_NAME_RE = /(^|\/)(serviceAccountKey\.json|[^/]*firebase-adminsdk[^/]*\.json|[^/]*service-account[^/]*\.json|credentials[^/]*\.json|id_rsa[^/]*|id_ed25519[^/]*|[^/]*\.(?:pem|key|p12|pfx|ppk))$/i;
const ENV_FILE_RE = /(^|\/)\.env(\..+)?$/;

export function forbiddenFilename(relPath) {
  if (FORBIDDEN_NAME_RE.test(relPath)) return true;
  if (ENV_FILE_RE.test(relPath) && !relPath.endsWith('.env.example')) return true;
  return false;
}

const SKIP_DIRS = new Set(['node_modules', '.next', '.git', 'coverage', '.vercel']);
const BINARY_EXT_RE = /\.(?:png|jpe?g|gif|webp|ico|pdf|woff2?|ttf|eot|mp4|mp3|zip|gz)$/i;
// next-pwa ke generated, gitignored build output — committed tree
// ka hissa nahi hain.
const GENERATED_RE = /^public\/(?:sw\.js|workbox-[^/]+\.js)$/;
const MAX_FILE_BYTES = 3 * 1024 * 1024;

function scanFile(root, relPath) {
  if (forbiddenFilename(relPath)) {
    return [{ path: relPath, line: 0, rule: 'forbidden-credential-filename' }];
  }
  const abs = join(root, relPath);
  let stat;
  try {
    stat = statSync(abs);
  } catch {
    return [];
  }
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES || BINARY_EXT_RE.test(relPath)) return [];
  let buf;
  try {
    buf = readFileSync(abs);
  } catch {
    return [];
  }
  if (buf.subarray(0, 8192).includes(0)) return []; // binary
  return scanText(buf.toString('utf8'), relPath);
}

export function scanTree(root) {
  const findings = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = join(dir, entry.name);
      const relPath = relative(root, abs).split(sep).join('/');
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(abs);
      } else if (entry.isFile() && !GENERATED_RE.test(relPath)) {
        findings.push(...scanFile(root, relPath));
      }
    }
  };
  walk(root);
  return findings;
}

export function scanStaged(root) {
  const out = execFileSync('git', ['diff', '--cached', '--name-only', '-z'], {
    cwd: root,
    encoding: 'utf8',
  });
  const findings = [];
  for (const relPath of out.split('\0').filter(Boolean)) {
    if (existsSync(join(root, relPath))) findings.push(...scanFile(root, relPath));
  }
  return findings;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = process.cwd();
  const findings = process.argv.includes('--staged') ? scanStaged(root) : scanTree(root);
  if (findings.length > 0) {
    console.error('Secret scan failed — possible credential material (values not shown):');
    for (const f of findings) console.error(`  ${f.path}:${f.line} [${f.rule}]`);
    console.error('Remove the credential, rotate it if it was ever committed, and see SECURITY.md.');
    process.exit(1);
  }
  console.log('Secret scan clean.');
}

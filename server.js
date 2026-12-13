import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envPath);
  } catch {}
}

// --- Static Allowlist & Security Headers ---
const STATIC_FILE_ALLOWLIST = new Map([
  ['/', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/app.js', { file: 'app.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/style.css', { file: 'style.css', contentType: 'text/css; charset=utf-8' }],
  ['/sw.js', { file: 'sw.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/download.html', { file: 'download.html', contentType: 'text/html; charset=utf-8' }],
  ['/icon-512.png', { file: 'icon-512.png', contentType: 'image/png' }],
  ['/favicon.ico', { file: 'icon-512.png', contentType: 'image/png' }]
]);

const DEFAULT_ORIGINS = new Set([
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
]);

// --- Crypto, TOTP & Validation Helpers ---
function safeTimingEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sha256Hex(val) {
  return crypto.createHash('sha256').update(String(val ?? '')).digest('hex');
}

function decodeBase32(base32Str) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = String(base32Str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  if (!cleaned) return Buffer.alloc(0);
  let bits = 0;
  let value = 0;
  const out = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = alphabet.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secretBase32, timestampMs = Date.now(), stepSec = 30, digits = 6) {
  const key = decodeBase32(secretBase32);
  if (!key.length) return '';
  const counter = Math.floor(timestampMs / 1000 / stepSec);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

function verifyTotpCode(secretBase32, code, timestampMs = Date.now(), windowSteps = 1) {
  const cleanCode = String(code ?? '').trim();
  if (!/^\d{6}$/.test(cleanCode)) return { valid: false, step: null };
  const key = decodeBase32(secretBase32);
  if (key.length < 10) return { valid: false, step: null };
  const baseStep = Math.floor(timestampMs / 1000 / 30);
  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const step = baseStep + offset;
    const expected = generateTotpCode(secretBase32, step * 30 * 1000, 30, 6);
    if (safeTimingEqual(cleanCode, expected)) {
      return { valid: true, step };
    }
  }
  return { valid: false, step: null };
}

function isValidUsername(username) {
  return typeof username === 'string' && /^[a-z0-9._-]{3,40}$/.test(username);
}

function normalizeUsername(raw) {
  return String(raw ?? '').trim().toLowerCase();
}

function isValidFirestoreId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{3,128}$/.test(id);
}

function hasValidTeam(teamName) {
  const t = String(teamName ?? '').trim();
  return Boolean(t && t !== 'بدون فريق');
}

function validatePasswordStrength(pwd, username = '') {
  const p = String(pwd ?? '');
  if (p.length < 8 || p.length > 128) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
  if (/\s/.test(p)) return 'كلمة المرور يجب ألا تحتوي على مسافات.';
  if (username && p.toLowerCase() === username.toLowerCase()) {
    return 'لا يمكن استخدام اسم المستخدم ككلمة مرور.';
  }
  return null;
}

function detectImageType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) return 'image/png';
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) return 'image/webp';
  return null;
}

function sanitizeNotificationText(raw, maxLen = 400) {
  let text = String(raw ?? '').trim();
  text = text.replace(/https?:\/\/\S+/gi, '[link-removed]');
  text = text.replace(/\b(pin|password|secret|token|totp)\s*[:=]\s*\S+/gi, '[redacted]');
  return text.slice(0, maxLen);
}

function toFcmTopicName(type, teamName = '') {
  if (type === 'all') return 'shine_all';
  const normalized = String(teamName || '').trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `shine_team_${(hash >>> 0).toString(16)}`;
}

// --- Firestore Value <-> JS Object Converters ---
function jsToFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(jsToFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = jsToFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== undefined) fields[k] = jsToFirestoreValue(v);
  }
  return fields;
}

function firestoreValueToJs(val) {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values || [];
    return arr.map(firestoreValueToJs);
  }
  if ('mapValue' in val) {
    return fromFirestoreFields(val.mapValue?.fields || {});
  }
  return undefined;
}

function fromFirestoreFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) {
    out[k] = firestoreValueToJs(v);
  }
  return out;
}

// --- App Factory (supports real Firebase/GCS or deterministic in-memory test adapters) ---
export function createShineApp(options = {}) {
  const env = options.env || process.env;
  const projectId = (options.projectId || env.FIREBASE_PROJECT_ID || 'shine-test-project').trim();
  const allowProd = String(options.allowProdProject ?? env.ALLOW_PROD_PROJECT ?? 'false') === 'true';

  if (projectId === 'e3dadi-e3dadi' && !allowProd) {
    throw new Error('Refusing to bind server to production project "e3dadi-e3dadi" without ALLOW_PROD_PROJECT=true.');
  }

  const getServiceAccountConfig = () => {
    if (options.serviceAccount) return options.serviceAccount;
    const raw = (env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
    if (!raw) return null;
    try {
      const parsed = raw.startsWith('{')
        ? JSON.parse(raw)
        : JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
      if (parsed && parsed.client_email && parsed.private_key) {
        if (parsed.project_id === 'e3dadi-e3dadi' && !allowProd) {
          throw new Error('Service account belongs to production project "e3dadi-e3dadi". Blocked in test mode.');
        }
        return parsed;
      }
    } catch (e) {
      if (e.message?.includes('production project')) throw e;
      return null;
    }
    return null;
  };

  const sessionSecret = (options.sessionSecret || env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
  const superTotpSecret = (options.superTotpSecret ?? env.SUPER_ADMIN_TOTP_SECRET ?? '').trim();
  const firebaseApiKey = (options.firebaseApiKey ?? env.FIREBASE_API_KEY ?? '').trim();
  const storageBucket = (options.storageBucket ?? env.FIREBASE_STORAGE_BUCKET ?? '').trim();
  const storageBackendMode = (options.storageBackendMode ?? env.PRIVATE_STORAGE_BACKEND ?? '').trim();
  const isTestOrDevLocalStorage =
    Boolean(options.storageAdapter) ||
    (storageBackendMode === 'local-dev' && (env.NODE_ENV === 'test' || env.NODE_ENV === 'development'));

  const localProofDir = options.localProofDir || path.join(__dirname, '.local-private-proofs');
  const MAX_PROOF_BYTES = 460800; // 450 KB hard limit
  const DAILY_CHILD_PROOF_QUOTA = 10;

  // Replay prevention & rate limiting state (complemented by Firestore AuthRateLimits when available)
  const memRateLimits = new Map();
  const usedTotpSteps = new Map(); // uid -> last used step number
  const cachedOAuthTokens = new Map();
  let cachedGoogleCerts = { fetchedAt: 0, certs: {} };

  function signServerJwt(payloadObj) {
    const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
    const sig = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyServerJwt(tokenStr) {
    if (!tokenStr || typeof tokenStr !== 'string') return null;
    const parts = tokenStr.trim().split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
    if (!safeTimingEqual(sig, expectedSig)) return null;
    try {
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (!decoded || !decoded.exp || decoded.exp < Date.now()) return null;
      return decoded;
    } catch {
      return null;
    }
  }

  async function getGoogleAccessToken(scopes) {
    const sa = getServiceAccountConfig();
    if (!sa) return null;
    const scopeKey = scopes.join(' ');
    const cached = cachedOAuthTokens.get(scopeKey);
    if (cached && cached.expiresAt > Date.now() + 60000) return cached.token;

    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const claims = Buffer.from(JSON.stringify({
      iss: sa.client_email,
      scope: scopeKey,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3500
    })).toString('base64url');

    const signingInput = `${header}.${claims}`;
    const signature = crypto.createSign('RSA-SHA256').update(signingInput).sign(sa.private_key, 'base64url');
    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(`${signingInput}.${signature}`)}`
    });
    if (!resp.ok) throw new Error(`OAuth token exchange failed (${resp.status})`);
    const data = await resp.json();
    cachedOAuthTokens.set(scopeKey, {
      token: data.access_token,
      expiresAt: Date.now() + ((Number(data.expires_in) || 3500) * 1000)
    });
    return data.access_token;
  }

  // --- Pluggable Storage / Firestore / Auth Adapters (Real vs Test Harness) ---
  async function defaultFirestoreGet(collectionName, docId) {
    const sa = getServiceAccountConfig();
    if (!sa) throw new Error('Firestore Service Account not configured');
    const token = await getGoogleAccessToken(['https://www.googleapis.com/auth/datastore']);
    const activeProject = sa.project_id || projectId;
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(activeProject)}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Firestore GET failed (${res.status})`);
    const json = await res.json();
    return { id: docId, ...fromFirestoreFields(json.fields || {}) };
  }

  async function defaultFirestoreSet(collectionName, docId, data, merge = true) {
    const sa = getServiceAccountConfig();
    if (!sa) throw new Error('Firestore Service Account not configured');
    const token = await getGoogleAccessToken(['https://www.googleapis.com/auth/datastore']);
    const activeProject = sa.project_id || projectId;
    const params = merge
      ? Object.keys(data || {}).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&')
      : '';
    const suffix = params ? `?${params}` : '';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(activeProject)}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}${suffix}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ fields: toFirestoreFields(data) })
    });
    if (!res.ok) throw new Error(`Firestore SET failed (${res.status})`);
    const json = await res.json();
    return { id: docId, ...fromFirestoreFields(json.fields || {}) };
  }

  async function defaultFirestoreAdd(collectionName, data) {
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    await defaultFirestoreSet(collectionName, id, data, false);
    return { id, ...data };
  }

  async function defaultFirestoreQuery(collectionName, filters = [], maxRows = 100) {
    const sa = getServiceAccountConfig();
    if (!sa) throw new Error('Firestore Service Account not configured');
    const token = await getGoogleAccessToken(['https://www.googleapis.com/auth/datastore']);
    const activeProject = sa.project_id || projectId;
    const structuredQuery = {
      from: [{ collectionId: collectionName }],
      limit: maxRows
    };
    if (filters.length === 1) {
      structuredQuery.where = {
        fieldFilter: {
          field: { fieldPath: filters[0].field },
          op: filters[0].op || 'EQUAL',
          value: jsToFirestoreValue(filters[0].value)
        }
      };
    } else if (filters.length > 1) {
      structuredQuery.where = {
        compositeFilter: {
          op: 'AND',
          filters: filters.map(f => ({
            fieldFilter: {
              field: { fieldPath: f.field },
              op: f.op || 'EQUAL',
              value: jsToFirestoreValue(f.value)
            }
          }))
        }
      };
    }
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(activeProject)}/databases/(default)/documents:runQuery`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ structuredQuery })
    });
    if (!res.ok) throw new Error(`Firestore query failed (${res.status})`);
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows
      .filter(r => r && r.document)
      .map(r => {
        const parts = String(r.document.name || '').split('/');
        return {
          id: parts[parts.length - 1],
          ...fromFirestoreFields(r.document.fields || {})
        };
      });
  }

  const dbAdapter = options.dbAdapter || {
    getDoc: defaultFirestoreGet,
    setDoc: defaultFirestoreSet,
    addDoc: defaultFirestoreAdd,
    queryDocs: defaultFirestoreQuery
  };

  async function verifyFirebaseIdTokenDefault(idToken) {
    const parts = String(idToken || '').split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const sa = getServiceAccountConfig();
    const expectedProject = sa?.project_id || projectId;
    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== expectedProject) return null;
    if (payload.iss !== `https://securetoken.google.com/${expectedProject}`) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec || !payload.sub) return null;

    if (Date.now() - cachedGoogleCerts.fetchedAt > 3600 * 1000 || !cachedGoogleCerts.certs[header.kid]) {
      const certsRes = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
      if (!certsRes.ok) return null;
      cachedGoogleCerts = { fetchedAt: Date.now(), certs: await certsRes.json() };
    }
    const cert = cachedGoogleCerts.certs[header.kid];
    if (!cert) return null;
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    const sigOk = verifier.verify(cert, parts[2], 'base64url');
    if (!sigOk) return null;
    return payload;
  }

  const authAdapter = options.authAdapter || {
    async verifyPassword(email, password) {
      if (!firebaseApiKey) throw new Error('FIREBASE_API_KEY not configured');
      const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseApiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: false })
      });
      if (!res.ok) return null;
      const data = await res.json();
      return { uid: data.localId, email: data.email };
    },
    async createUser({ email, password, displayName }) {
      const sa = getServiceAccountConfig();
      if (!sa) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON not configured');
      const token = await getGoogleAccessToken(['https://www.googleapis.com/auth/identitytoolkit']);
      const activeProject = sa.project_id || projectId;
      const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(activeProject)}/accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ email, password, displayName, disabled: false })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Auth user creation failed');
      return { uid: json.localId, email: json.email };
    },
    async updateUser(uid, updates = {}) {
      const sa = getServiceAccountConfig();
      if (!sa) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON not configured');
      const token = await getGoogleAccessToken(['https://www.googleapis.com/auth/identitytoolkit']);
      const activeProject = sa.project_id || projectId;
      const body = { localId: uid };
      if (typeof updates.password === 'string') body.password = updates.password;
      if (typeof updates.displayName === 'string') body.displayName = updates.displayName;
      if (typeof updates.disabled === 'boolean') body.disableUser = updates.disabled;
      if (updates.revokeTokens) body.validSince = Math.floor(Date.now() / 1000);
      if (updates.customClaims) body.customAttributes = JSON.stringify(updates.customClaims);
      const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(activeProject)}/accounts:update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message || 'Auth user update failed');
      }
      return true;
    },
    async createCustomToken(uid, claims = {}) {
      const sa = getServiceAccountConfig();
      if (!sa) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON not configured');
      const now = Math.floor(Date.now() / 1000);
      const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({
        iss: sa.client_email,
        sub: sa.client_email,
        aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
        iat: now,
        exp: now + 3600,
        uid,
        claims
      })).toString('base64url');
      const signingInput = `${header}.${payload}`;
      const sig = crypto.createSign('RSA-SHA256').update(signingInput).sign(sa.private_key, 'base64url');
      return `${signingInput}.${sig}`;
    },
    verifyIdToken: verifyFirebaseIdTokenDefault
  };

  function isPrivateStorageConfigured() {
    if (options.storageAdapter) return true;
    if (storageBucket && getServiceAccountConfig()) return true;
    if (isTestOrDevLocalStorage) return true;
    return false;
  }

  const proofStorage = options.storageAdapter || {
    async put(key, buffer, contentType) {
      if (storageBucket && getServiceAccountConfig()) {
        const token = await getGoogleAccessToken(['https://www.googleapis.com/auth/devstorage.read_write']);
        const res = await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(storageBucket)}/o?uploadType=media&name=${encodeURIComponent(key)}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': contentType
          },
          body: buffer
        });
        if (!res.ok) throw new Error(`GCS upload failed (${res.status})`);
        return true;
      }
      if (isTestOrDevLocalStorage) {
        const fullPath = path.resolve(localProofDir, key);
        if (!fullPath.startsWith(path.resolve(localProofDir) + path.sep)) {
          throw new Error('Invalid proof storage key');
        }
        fs.mkdirSync(path.dirname(fullPath), { recursive: true, mode: 0o700 });
        fs.writeFileSync(fullPath, buffer, { mode: 0o600 });
        return true;
      }
      throw new Error('Private proof storage is not configured');
    },
    async get(key) {
      if (storageBucket && getServiceAccountConfig()) {
        const token = await getGoogleAccessToken(['https://www.googleapis.com/auth/devstorage.read_only']);
        const res = await fetch(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(storageBucket)}/o/${encodeURIComponent(key)}?alt=media`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`GCS read failed (${res.status})`);
        return Buffer.from(await res.arrayBuffer());
      }
      if (isTestOrDevLocalStorage) {
        const fullPath = path.resolve(localProofDir, key);
        if (!fullPath.startsWith(path.resolve(localProofDir) + path.sep)) return null;
        if (!fs.existsSync(fullPath)) return null;
        return fs.readFileSync(fullPath);
      }
      return null;
    }
  };

  const fcmAdapter = options.fcmAdapter || {
    async send(targetPayload) {
      const sa = getServiceAccountConfig();
      if (!sa) return { configured: false };
      const accessToken = await getGoogleAccessToken(['https://www.googleapis.com/auth/firebase.messaging']);
      const activeProject = sa.project_id || projectId;
      const fcmRes = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(activeProject)}/messages:send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({ message: targetPayload })
      });
      if (!fcmRes.ok) {
        const errTxt = await fcmRes.text();
        throw new Error(`FCM error (${fcmRes.status}): ${errTxt.slice(0, 120)}`);
      }
      const fcmOut = await fcmRes.json();
      return { configured: true, messageId: fcmOut.name || null };
    },
    async syncTopics(token, actualTeam, oldTeamName) {
      const sa = getServiceAccountConfig();
      if (!sa) return { configured: false, topics: [] };
      const accessToken = await getGoogleAccessToken(['https://www.googleapis.com/auth/firebase.messaging']);
      const subscribeTopic = async (topic, methodPath) => {
        if (!/^(shine_all|shine_team_[a-z0-9]{1,32})$/.test(topic)) return false;
        const r = await fetch(`https://iid.googleapis.com/iid/v1:${methodPath}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
            access_token_auth: 'true'
          },
          body: JSON.stringify({ to: `/topics/${topic}`, registration_tokens: [token] })
        });
        return r.ok;
      };
      const topics = ['shine_all'];
      await subscribeTopic('shine_all', 'batchAdd');
      if (hasValidTeam(actualTeam)) {
        const tTopic = toFcmTopicName('team', actualTeam);
        await subscribeTopic(tTopic, 'batchAdd');
        topics.push(tTopic);
      }
      if (oldTeamName && oldTeamName !== actualTeam && hasValidTeam(oldTeamName)) {
        await subscribeTopic(toFcmTopicName('team', oldTeamName), 'batchRemove');
      }
      return { configured: true, topics };
    }
  };

  // --- Audit Logger (Strictly NO passwords, PINs, TOTP secrets, or tokens) ---
  async function writeAuditLog(eventType, details = {}) {
    try {
      const safeDetails = {};
      for (const [k, v] of Object.entries(details || {})) {
        if (/(password|pin|secret|token|totp|key|authorization)/i.test(k)) continue;
        safeDetails[k] = typeof v === 'string' ? v.slice(0, 200) : v;
      }
      await dbAdapter.addDoc('AuditLogs', {
        eventType: String(eventType),
        ...safeDetails,
        timestamp: new Date()
      });
    } catch {}
  }

  // --- Brute-force Lockout Helper (Memory + Firestore Persistent Counter) ---
  async function checkAndConsumeRateLimit(bucketKey, maxAttempts = 5, windowMs = 15 * 60 * 1000, dryCheck = false) {
    const now = Date.now();
    const docKey = sha256Hex(bucketKey);
    let entry = memRateLimits.get(docKey);
    if (!entry) {
      try {
        const persisted = await dbAdapter.getDoc('AuthRateLimits', docKey);
        if (persisted && persisted.resetAt > now) {
          entry = { count: Number(persisted.count) || 0, resetAt: Number(persisted.resetAt) };
        }
      } catch {}
    }
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
    }
    if (entry.count >= maxAttempts) {
      memRateLimits.set(docKey, entry);
      return { allowed: false, remaining: 0, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
    }
    if (!dryCheck) {
      entry.count += 1;
      memRateLimits.set(docKey, entry);
      try {
        await dbAdapter.setDoc('AuthRateLimits', docKey, { count: entry.count, resetAt: entry.resetAt }, true);
      } catch {}
    }
    return { allowed: true, remaining: Math.max(0, maxAttempts - entry.count), retryAfterSec: 0 };
  }

  async function resetRateLimit(bucketKey) {
    const docKey = sha256Hex(bucketKey);
    memRateLimits.delete(docKey);
    try {
      await dbAdapter.setDoc('AuthRateLimits', docKey, { count: 0, resetAt: 0 }, true);
    } catch {}
  }

  // --- Super Admin TOTP Secret Resolution ---
  async function getSuperTotpSecretForUser(authUserDoc) {
    if (authUserDoc?.totpSecretId) {
      try {
        const secDoc = await dbAdapter.getDoc('PrivateAdminSecrets', authUserDoc.totpSecretId);
        if (secDoc && secDoc.totpSecret) return String(secDoc.totpSecret).trim();
      } catch {}
    }
    if (superTotpSecret) return superTotpSecret;
    try {
      const globalSec = await dbAdapter.getDoc('PrivateAdminSecrets', 'super_totp_default');
      if (globalSec && globalSec.totpSecret) return String(globalSec.totpSecret).trim();
    } catch {}
    return '';
  }

  function validateTotpWithAntiReplay(uid, secret, totpCode) {
    const res = verifyTotpCode(secret, totpCode, Date.now(), 1);
    if (!res.valid) return false;
    const prevStep = usedTotpSteps.get(uid);
    if (prevStep !== undefined && prevStep >= res.step) {
      return false;
    }
    usedTotpSteps.set(uid, res.step);
    return true;
  }

  // --- Auth Middleware Helpers ---
  async function authenticateCaller(req, res) {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ ok: false, error: 'يجب تسجيل الدخول أولاً.' });
      return null;
    }
    const idToken = authHeader.slice(7).trim();
    let decoded = null;
    try {
      decoded = await authAdapter.verifyIdToken(idToken);
    } catch {
      decoded = null;
    }
    if (!decoded) {
      res.status(401).json({ ok: false, error: 'انتهت الجلسة أو الرمز غير صالح.' });
      return null;
    }
    const role = decoded.role;
    const active = decoded.active === true;
    const team = String(decoded.team || '');
    const childId = String(decoded.childId || '');
    const mfaVerified = decoded.mfaVerified === true;
    if (!active || !['child', 'leader', 'super'].includes(role)) {
      res.status(403).json({ ok: false, error: 'الحساب غير مفعّل أو ليست له صلاحية.' });
      return null;
    }
    if (role === 'super' && !mfaVerified) {
      res.status(403).json({ ok: false, error: 'حساب القائد الأعلى يتطلب إتمام التحقق الثنائي (2FA).' });
      return null;
    }
    return {
      uid: decoded.sub || decoded.uid,
      username: decoded.username || '',
      role,
      team,
      childId,
      active,
      mfaVerified
    };
  }

  async function requireSuperWithStepUp(req, res) {
    const caller = await authenticateCaller(req, res);
    if (!caller) return null;
    if (caller.role !== 'super' || !caller.mfaVerified) {
      res.status(403).json({ ok: false, error: 'هذه العملية متاحة للقائد الأعلى فقط.' });
      return null;
    }
    const stepUpRaw = req.headers['x-shine-stepup'] || req.body?.stepUpToken || '';
    const stepUp = verifyServerJwt(stepUpRaw);
    if (!stepUp || stepUp.purpose !== 'super_step_up' || stepUp.uid !== caller.uid) {
      res.status(403).json({
        ok: false,
        stepUpRequired: true,
        error: 'تتطلب هذه العملية الحساسة إدخال رمز التحقق الثنائي (TOTP 2FA) الآن.'
      });
      return null;
    }
    return caller;
  }

  // --- Express App Setup ---
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global Security Headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https' || env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' https://www.gstatic.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' blob: data:",
        "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://fcmregistrations.googleapis.com https://api.github.com https://www.gstatic.com",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        "form-action 'self'"
      ].join('; ')
    );
    next();
  });

  // Strict Origin CORS & No-Cache for /api/*
  const allowedOrigins = new Set(DEFAULT_ORIGINS);
  for (const extra of String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)) {
    allowedOrigins.add(extra);
  }

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && (allowedOrigins.has(origin) || /^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Shine-StepUp');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  app.use('/api', express.json({ limit: '750kb' }));

  // --- Public Non-Secret Runtime Config ---
  app.get('/api/public-config', (req, res) => {
    const sa = getServiceAccountConfig();
    const activeProject = sa?.project_id || projectId;
    const webConfig = firebaseApiKey ? {
      apiKey: firebaseApiKey,
      authDomain: env.FIREBASE_AUTH_DOMAIN || `${activeProject}.firebaseapp.com`,
      projectId: activeProject,
      storageBucket: storageBucket || `${activeProject}.firebasestorage.app`,
      messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID || '',
      appId: env.FIREBASE_APP_ID || ''
    } : null;

    res.json({
      ok: true,
      projectId: activeProject,
      firebaseConfig: webConfig,
      vapidKeyConfigured: Boolean((env.FIREBASE_VAPID_KEY || '').trim()),
      proofsConfigured: isPrivateStorageConfigured(),
      maxProofBytes: MAX_PROOF_BYTES,
      dailyProofQuota: DAILY_CHILD_PROOF_QUOTA,
      super2faConfigured: Boolean(superTotpSecret)
    });
  });

  // --- Unified Login (Child, Leader, Super Admin — NO role tabs) ---
  app.post('/api/auth/login', async (req, res) => {
    const genericAuthFail = () =>
      res.status(401).json({ ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });

    try {
      const username = normalizeUsername(req.body?.username);
      const password = String(req.body?.password ?? '');
      const totp = String(req.body?.totp ?? '').trim();

      if (!isValidUsername(username) || !password || password.length > 128) {
        return res.status(400).json({ ok: false, error: 'أدخل اسم مستخدم وكلمة مرور صالحين.' });
      }

      const ipLimitKey = `login_ip:${req.ip}`;
      const userLimitKey = `login_user:${username}`;

      const ipCheck = await checkAndConsumeRateLimit(ipLimitKey, 15, 15 * 60 * 1000, true);
      const userCheck = await checkAndConsumeRateLimit(userLimitKey, 5, 15 * 60 * 1000, true);
      if (!ipCheck.allowed || !userCheck.allowed) {
        await writeAuditLog('auth_rate_limited', { username, ipHash: sha256Hex(req.ip).slice(0, 12) });
        return res.status(429).json({
          ok: false,
          locked: true,
          error: 'محاولات دخول متكررة. تم قفل المحاولة مؤقتاً، حاول بعد 15 دقيقة.'
        });
      }

      const consumeFail = async () => {
        await Promise.all([
          checkAndConsumeRateLimit(ipLimitKey, 15, 15 * 60 * 1000, false),
          checkAndConsumeRateLimit(userLimitKey, 5, 15 * 60 * 1000, false)
        ]);
      };

      const authUser = await dbAdapter.getDoc('AuthUsers', username);
      if (!authUser || authUser.active !== true || !['child', 'leader', 'super'].includes(authUser.role)) {
        await consumeFail();
        await writeAuditLog('login_failed_unknown_or_inactive', { username });
        return genericAuthFail();
      }

      const authEmail = authUser.authEmail || `${username}@shine.local`;
      const verifiedCred = await authAdapter.verifyPassword(authEmail, password).catch(() => null);
      if (!verifiedCred || !verifiedCred.uid) {
        await consumeFail();
        await writeAuditLog('login_failed_bad_password', { username, uid: authUser.uid || '' });
        return genericAuthFail();
      }

      const uid = verifiedCred.uid;
      let role = authUser.role;
      let team = String(authUser.team || '');
      let childId = String(authUser.childId || '');
      let displayName = String(authUser.displayName || username);

      if (role === 'child') {
        if (!isValidFirestoreId(childId)) {
          await consumeFail();
          return genericAuthFail();
        }
        const childDoc = await dbAdapter.getDoc('Children', childId);
        if (!childDoc || childDoc.active === false) {
          await consumeFail();
          await writeAuditLog('login_denied_inactive_child', { username, childId });
          return genericAuthFail();
        }
        team = String(childDoc.team || '');
        displayName = String(childDoc.name || displayName);
      } else if (role === 'leader') {
        if (!team) {
          await consumeFail();
          return genericAuthFail();
        }
      } else if (role === 'super') {
        team = 'All';
        const secret = await getSuperTotpSecretForUser(authUser);
        if (!secret) {
          await writeAuditLog('super_login_blocked_no_2fa', { username, uid });
          return res.status(503).json({
            ok: false,
            twoFactorConfigured: false,
            error: 'تعذر تسجيل دخول القائد الأعلى: التحقق الثنائي (TOTP 2FA) غير مضبوط على الخادم.'
          });
        }
        if (!totp) {
          const challengeToken = signServerJwt({
            purpose: 'super_login_2fa',
            uid,
            username,
            displayName,
            jti: crypto.randomUUID(),
            exp: Date.now() + 5 * 60 * 1000
          });
          return res.json({ ok: true, requires2FA: true, challengeToken });
        }
        if (!validateTotpWithAntiReplay(uid, secret, totp)) {
          await consumeFail();
          await writeAuditLog('super_2fa_failed', { username, uid });
          return res.status(401).json({ ok: false, error: 'رمز التحقق الثنائي (2FA) غير صحيح أو مستخدم مسبقاً.' });
        }
      }

      const claims = {
        role,
        team,
        childId,
        active: true,
        mfaVerified: role === 'super',
        username
      };
      await authAdapter.updateUser(uid, { customClaims: claims });
      const customToken = await authAdapter.createCustomToken(uid, claims);
      await Promise.all([resetRateLimit(ipLimitKey), resetRateLimit(userLimitKey)]);

      const responsePayload = {
        ok: true,
        customToken,
        role,
        team,
        childId,
        displayName,
        username
      };
      if (role === 'super') {
        responsePayload.stepUpToken = signServerJwt({
          purpose: 'super_step_up',
          uid,
          exp: Date.now() + 5 * 60 * 1000
        });
      }

      await writeAuditLog('login_success', { username, uid, role, team });
      return res.json(responsePayload);
    } catch (e) {
      return res.status(500).json({ ok: false, error: 'حدث خطأ أثناء تسجيل الدخول.' });
    }
  });

  // --- Super Admin Login 2FA Challenge Verification ---
  app.post('/api/auth/verify-2fa', async (req, res) => {
    try {
      const challenge = verifyServerJwt(req.body?.challengeToken);
      const totp = String(req.body?.totp ?? '').trim();
      if (!challenge || challenge.purpose !== 'super_login_2fa' || !challenge.username) {
        return res.status(401).json({ ok: false, error: 'انتهت جلسة التحقق، أعد تسجيل الدخول.' });
      }
      const limitKey = `totp:${challenge.uid}:${req.ip}`;
      const rl = await checkAndConsumeRateLimit(limitKey, 5, 10 * 60 * 1000, true);
      if (!rl.allowed) {
        return res.status(429).json({ ok: false, locked: true, error: 'محاولات 2FA كثيرة، انتظر 10 دقائق.' });
      }

      const authUser = await dbAdapter.getDoc('AuthUsers', challenge.username);
      if (!authUser || authUser.active !== true || authUser.role !== 'super') {
        return res.status(403).json({ ok: false, error: 'الحساب غير مفعّل.' });
      }
      const secret = await getSuperTotpSecretForUser(authUser);
      if (!secret) {
        return res.status(503).json({ ok: false, error: 'التحقق الثنائي غير مهيأ على الخادم.' });
      }
      if (!validateTotpWithAntiReplay(challenge.uid, secret, totp)) {
        await checkAndConsumeRateLimit(limitKey, 5, 10 * 60 * 1000, false);
        await writeAuditLog('super_2fa_failed', { username: challenge.username, uid: challenge.uid });
        return res.status(401).json({ ok: false, error: 'رمز التحقق الثنائي (2FA) غير صحيح.' });
      }

      await resetRateLimit(limitKey);
      const claims = {
        role: 'super',
        team: 'All',
        childId: '',
        active: true,
        mfaVerified: true,
        username: challenge.username
      };
      await authAdapter.updateUser(challenge.uid, { customClaims: claims });
      const customToken = await authAdapter.createCustomToken(challenge.uid, claims);
      const stepUpToken = signServerJwt({
        purpose: 'super_step_up',
        uid: challenge.uid,
        exp: Date.now() + 5 * 60 * 1000
      });

      await writeAuditLog('login_success_2fa', { username: challenge.username, uid: challenge.uid });
      return res.json({
        ok: true,
        customToken,
        stepUpToken,
        role: 'super',
        team: 'All',
        displayName: challenge.displayName || 'القائد الأعلى',
        username: challenge.username
      });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر إتمام التحقق الثنائي.' });
    }
  });

  // --- Super Admin Step-Up 2FA Re-Verification Before Sensitive Actions ---
  app.post('/api/auth/step-up-2fa', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'super') {
      return res.status(403).json({ ok: false, error: 'متاح للقائد الأعلى فقط.' });
    }
    const totp = String(req.body?.totp ?? '').trim();
    const limitKey = `stepup:${caller.uid}:${req.ip}`;
    const rl = await checkAndConsumeRateLimit(limitKey, 5, 10 * 60 * 1000, true);
    if (!rl.allowed) {
      return res.status(429).json({ ok: false, error: 'تم تجاوز محاولات 2FA مؤقتاً.' });
    }
    const authUser = caller.username ? await dbAdapter.getDoc('AuthUsers', caller.username) : null;
    const secret = await getSuperTotpSecretForUser(authUser);
    if (!secret) {
      return res.status(503).json({ ok: false, error: 'التحقق الثنائي غير مضبوط على الخادم.' });
    }
    if (!validateTotpWithAntiReplay(caller.uid, secret, totp)) {
      await checkAndConsumeRateLimit(limitKey, 5, 10 * 60 * 1000, false);
      await writeAuditLog('super_stepup_failed', { uid: caller.uid, username: caller.username });
      return res.status(401).json({ ok: false, error: 'رمز التحقق غير صحيح أو منتهي الصلاحية.' });
    }
    await resetRateLimit(limitKey);
    const stepUpToken = signServerJwt({
      purpose: 'super_step_up',
      uid: caller.uid,
      exp: Date.now() + 5 * 60 * 1000
    });
    await writeAuditLog('super_stepup_verified', { uid: caller.uid, username: caller.username });
    return res.json({ ok: true, stepUpToken, expiresInSec: 300 });
  });

  // --- Self-Service Password Change (Zero Firestore Password Storage) ---
  app.post('/api/auth/change-password', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    try {
      const currentPassword = String(req.body?.currentPassword ?? '');
      const newPassword = String(req.body?.newPassword ?? '');
      const strengthErr = validatePasswordStrength(newPassword, caller.username);
      if (!currentPassword || strengthErr) {
        return res.status(400).json({ ok: false, error: strengthErr || 'أدخل كلمة المرور الحالية والجديدة.' });
      }
      const authUser = await dbAdapter.getDoc('AuthUsers', caller.username);
      if (!authUser || authUser.active !== true) {
        return res.status(403).json({ ok: false, error: 'الحساب غير مفعّل.' });
      }
      const authEmail = authUser.authEmail || `${caller.username}@shine.local`;
      const verified = await authAdapter.verifyPassword(authEmail, currentPassword).catch(() => null);
      if (!verified) {
        return res.status(401).json({ ok: false, error: 'كلمة المرور الحالية غير صحيحة.' });
      }
      await authAdapter.updateUser(caller.uid, { password: newPassword, revokeTokens: true });
      await writeAuditLog('password_changed', { uid: caller.uid, username: caller.username, role: caller.role });
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر تغيير كلمة المرور.' });
    }
  });

  // --- Super Admin Trusted User Provisioning & Recovery (Step-Up 2FA Required) ---
  app.post('/api/admin/users/create', async (req, res) => {
    const superAdmin = await requireSuperWithStepUp(req, res);
    if (!superAdmin) return;
    try {
      const username = normalizeUsername(req.body?.username);
      const password = String(req.body?.password ?? '');
      const role = req.body?.role;
      const displayName = String(req.body?.displayName || '').trim().slice(0, 80);
      const team = String(req.body?.team || '').trim().slice(0, 80);
      const dob = String(req.body?.dob || '').trim().slice(0, 30);
      const phone = String(req.body?.phone || '').trim().slice(0, 30);
      const address = String(req.body?.address || '').trim().slice(0, 120);

      if (!isValidUsername(username)) {
        return res.status(400).json({ ok: false, error: 'اسم المستخدم يجب أن يكون من 3 إلى 40 حرف إنجليزي أو رقم أو (._-).' });
      }
      if (!['child', 'leader'].includes(role)) {
        return res.status(400).json({ ok: false, error: 'الدور المسموح للإنشاء من اللوحة هو child أو leader فقط.' });
      }
      if (!displayName) {
        return res.status(400).json({ ok: false, error: 'الاسم مطلوب.' });
      }
      if (role === 'leader' && !team) {
        return res.status(400).json({ ok: false, error: 'الفريق مطلوب للقائد.' });
      }
      const pwdErr = validatePasswordStrength(password, username);
      if (pwdErr) return res.status(400).json({ ok: false, error: pwdErr });

      const existing = await dbAdapter.getDoc('AuthUsers', username);
      if (existing) {
        return res.status(409).json({ ok: false, error: 'اسم المستخدم مستخدم بالفعل.' });
      }

      const authEmail = `${username}@shine.local`;
      const created = await authAdapter.createUser({ email: authEmail, password, displayName });
      const uid = created.uid;
      let childId = '';

      if (role === 'child') {
        childId = `child_${uid}`;
        await dbAdapter.setDoc('Children', childId, {
          uid,
          username,
          name: displayName,
          team,
          dob,
          phone,
          address,
          xp: 0,
          coins: 0,
          active: true,
          deviceId: '',
          deviceLabel: '',
          createdAt: new Date()
        }, false);
        await dbAdapter.setDoc('LeaderboardPublic', childId, {
          name: displayName,
          team,
          xp: 0
        }, false);
      } else {
        await dbAdapter.setDoc('Leaders', uid, {
          uid,
          username,
          name: displayName,
          team,
          active: true,
          createdAt: new Date()
        }, false);
      }

      const claims = { role, team, childId, active: true, mfaVerified: false, username };
      await authAdapter.updateUser(uid, { customClaims: claims });
      await dbAdapter.setDoc('AuthUsers', username, {
        uid,
        username,
        authEmail,
        role,
        team,
        childId,
        displayName,
        active: true,
        createdAt: new Date()
      }, false);

      await writeAuditLog('admin_user_created', {
        actorUid: superAdmin.uid,
        targetUsername: username,
        targetRole: role,
        targetTeam: team,
        childId
      });
      return res.json({ ok: true, uid, childId, username, role, team });
    } catch (e) {
      return res.status(500).json({ ok: false, error: 'تعذر إنشاء الحساب.' });
    }
  });

  app.post('/api/admin/users/update', async (req, res) => {
    const superAdmin = await requireSuperWithStepUp(req, res);
    if (!superAdmin) return;
    try {
      const username = normalizeUsername(req.body?.username);
      if (!isValidUsername(username)) {
        return res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح.' });
      }
      const authUser = await dbAdapter.getDoc('AuthUsers', username);
      if (!authUser || !authUser.uid) {
        return res.status(404).json({ ok: false, error: 'المستخدم غير موجود.' });
      }
      if (authUser.role === 'super') {
        return res.status(403).json({ ok: false, error: 'لا يمكن تعطيل أو تغيير دور القائد الأعلى من هذه الواجهة.' });
      }

      const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : authUser.active === true;
      const nextRole = ['child', 'leader'].includes(req.body?.role) ? req.body.role : authUser.role;
      const nextTeam = req.body?.team !== undefined ? String(req.body.team).trim().slice(0, 80) : String(authUser.team || '');
      const nextName = req.body?.displayName !== undefined ? String(req.body.displayName).trim().slice(0, 80) : String(authUser.displayName || '');

      const claims = {
        role: nextRole,
        team: nextTeam,
        childId: String(authUser.childId || ''),
        active: nextActive,
        mfaVerified: false,
        username
      };
      await authAdapter.updateUser(authUser.uid, {
        customClaims: claims,
        disabled: !nextActive,
        revokeTokens: !nextActive,
        displayName: nextName
      });
      await dbAdapter.setDoc('AuthUsers', username, {
        role: nextRole,
        team: nextTeam,
        displayName: nextName,
        active: nextActive,
        updatedAt: new Date()
      }, true);

      if (nextRole === 'child' && authUser.childId) {
        const childPatch = { team: nextTeam, active: nextActive, name: nextName };
        if (req.body?.phone !== undefined) childPatch.phone = String(req.body.phone).trim().slice(0, 30);
        if (req.body?.address !== undefined) childPatch.address = String(req.body.address).trim().slice(0, 120);
        if (req.body?.dob !== undefined) childPatch.dob = String(req.body.dob).trim().slice(0, 30);
        await dbAdapter.setDoc('Children', authUser.childId, childPatch, true);
        await dbAdapter.setDoc('LeaderboardPublic', authUser.childId, { name: nextName, team: nextTeam }, true);
      } else if (nextRole === 'leader') {
        await dbAdapter.setDoc('Leaders', authUser.uid, { name: nextName, team: nextTeam, active: nextActive }, true);
      }

      await writeAuditLog('admin_user_updated', {
        actorUid: superAdmin.uid,
        targetUsername: username,
        targetRole: nextRole,
        targetTeam: nextTeam,
        active: nextActive
      });
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر تحديث المستخدم.' });
    }
  });

  app.post('/api/admin/users/recover', async (req, res) => {
    const superAdmin = await requireSuperWithStepUp(req, res);
    if (!superAdmin) return;
    try {
      const username = normalizeUsername(req.body?.username);
      const tempPassword = String(req.body?.tempPassword ?? '');
      const unlockDevice = Boolean(req.body?.unlockDevice);
      if (!isValidUsername(username)) {
        return res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح.' });
      }
      const pwdErr = validatePasswordStrength(tempPassword, username);
      if (pwdErr) return res.status(400).json({ ok: false, error: pwdErr });

      const authUser = await dbAdapter.getDoc('AuthUsers', username);
      if (!authUser || !authUser.uid) {
        return res.status(404).json({ ok: false, error: 'الحساب غير موجود.' });
      }
      await authAdapter.updateUser(authUser.uid, { password: tempPassword, revokeTokens: true });

      if (unlockDevice && authUser.childId) {
        await dbAdapter.setDoc('Children', authUser.childId, {
          deviceId: '',
          deviceLabel: '',
          deviceUnlockedAt: new Date()
        }, true);
      }

      await writeAuditLog('admin_user_recovered', {
        actorUid: superAdmin.uid,
        targetUsername: username,
        unlockDevice
      });
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر استرجاع الحساب.' });
    }
  });

  app.post('/api/admin/device-requests/resolve', async (req, res) => {
    const superAdmin = await requireSuperWithStepUp(req, res);
    if (!superAdmin) return;
    try {
      const requestId = String(req.body?.requestId || '').trim();
      const childId = String(req.body?.childId || '').trim();
      const action = req.body?.action;
      if (!['approve', 'reject', 'unlock-direct'].includes(action)) {
        return res.status(400).json({ ok: false, error: 'إجراء غير صالح.' });
      }

      if (action === 'unlock-direct') {
        if (!isValidFirestoreId(childId)) return res.status(400).json({ ok: false, error: 'معرف الطفل غير صالح.' });
        await dbAdapter.setDoc('Children', childId, { deviceId: '', deviceLabel: '', deviceUnlockedAt: new Date() }, true);
        await writeAuditLog('device_unlocked_direct', { actorUid: superAdmin.uid, childId });
        return res.json({ ok: true });
      }

      if (!isValidFirestoreId(requestId)) return res.status(400).json({ ok: false, error: 'معرف الطلب غير صالح.' });
      const reqDoc = await dbAdapter.getDoc('DeviceRequests', requestId);
      if (!reqDoc) return res.status(404).json({ ok: false, error: 'الطلب غير موجود.' });

      if (action === 'approve') {
        await dbAdapter.setDoc('Children', reqDoc.childId, { deviceId: '', deviceLabel: '', deviceUnlockedAt: new Date() }, true);
        await dbAdapter.setDoc('DeviceRequests', requestId, { status: 'approved', resolvedAt: new Date() }, true);
        await dbAdapter.addDoc('Notifications', {
          childId: reqDoc.childId,
          message: 'تمت الموافقة على طلب فتح حسابك على الجهاز الجديد! تقدر تسجل دخول دلوقتي 🔓📱',
          read: false,
          timestamp: new Date()
        });
      } else {
        await dbAdapter.setDoc('DeviceRequests', requestId, { status: 'rejected', resolvedAt: new Date() }, true);
      }

      await writeAuditLog(`device_request_${action}`, { actorUid: superAdmin.uid, requestId, childId: reqDoc.childId });
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر معالجة طلب الجهاز.' });
    }
  });

  app.get('/api/admin/audit-logs', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'super') {
      return res.status(403).json({ ok: false, error: 'متاح للقائد الأعلى فقط.' });
    }
    try {
      const logs = await dbAdapter.queryDocs('AuditLogs', [], 100);
      logs.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
      return res.json({ ok: true, logs });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر تحميل سجل التدقيق.' });
    }
  });

  // --- Child Protected Mutations (Device Bind, Buy, Donate, Team Vote, Envelope Claim) ---
  app.post('/api/child/bind-device', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'child' || !caller.childId) {
      return res.status(403).json({ ok: false, error: 'هذه العملية متاحة للطفل فقط.' });
    }
    try {
      const deviceId = String(req.body?.deviceId || '').trim().slice(0, 128);
      const deviceLabel = String(req.body?.deviceLabel || 'جهاز').trim().slice(0, 80);
      if (!deviceId || deviceId.length < 6) {
        return res.status(400).json({ ok: false, error: 'معرف الجهاز غير صالح.' });
      }
      const childDoc = await dbAdapter.getDoc('Children', caller.childId);
      if (!childDoc || childDoc.active === false) {
        return res.status(403).json({ ok: false, error: 'الحساب غير مفعّل.' });
      }
      const existing = String(childDoc.deviceId || '').trim();
      if (!existing) {
        await dbAdapter.setDoc('Children', caller.childId, {
          deviceId,
          deviceLabel,
          deviceBoundAt: new Date(),
          lastLogin: new Date()
        }, true);
        return res.json({ ok: true, allowed: true, deviceId, deviceLabel });
      }
      if (existing === deviceId) {
        await dbAdapter.setDoc('Children', caller.childId, { lastLogin: new Date() }, true);
        return res.json({ ok: true, allowed: true, deviceId, deviceLabel: childDoc.deviceLabel || deviceLabel });
      }
      return res.status(403).json({
        ok: false,
        allowed: false,
        deviceLocked: true,
        oldDeviceLabel: childDoc.deviceLabel || 'جهاز مسجل مسبقاً',
        myDeviceId: deviceId,
        myDeviceLabel: deviceLabel
      });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر التحقق من ربط الجهاز.' });
    }
  });

  app.post('/api/child/device-request', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'child' || !caller.childId) {
      return res.status(403).json({ ok: false, error: 'متاح للطفل فقط.' });
    }
    try {
      const childDoc = await dbAdapter.getDoc('Children', caller.childId);
      if (!childDoc) return res.status(404).json({ ok: false, error: 'الحساب غير موجود.' });
      const newDeviceId = String(req.body?.newDeviceId || '').trim().slice(0, 128);
      const newDeviceLabel = String(req.body?.newDeviceLabel || '').trim().slice(0, 80);
      const reason = String(req.body?.reason || 'تسجيل الدخول من جهاز جديد').trim().slice(0, 150);
      if (!newDeviceId) return res.status(400).json({ ok: false, error: 'معرف الجهاز مطلوب.' });

      const existingReqs = await dbAdapter.queryDocs('DeviceRequests', [
        { field: 'childId', op: 'EQUAL', value: caller.childId },
        { field: 'status', op: 'EQUAL', value: 'pending' }
      ], 10);
      if (existingReqs.some(r => r.newDeviceId === newDeviceId)) {
        return res.json({ ok: true, alreadyPending: true });
      }

      await dbAdapter.addDoc('DeviceRequests', {
        childId: caller.childId,
        childName: childDoc.name || '',
        team: childDoc.team || 'بدون فريق',
        oldDeviceLabel: childDoc.deviceLabel || '',
        newDeviceId,
        newDeviceLabel,
        reason,
        status: 'pending',
        timestamp: new Date()
      });
      await writeAuditLog('device_change_requested', { childId: caller.childId, team: childDoc.team || '' });
      return res.json({ ok: true, alreadyPending: false });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر إرسال طلب تغيير الجهاز.' });
    }
  });

  app.post('/api/child/buy', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'child' || !caller.childId) {
      return res.status(403).json({ ok: false, error: 'متاح للطفل فقط.' });
    }
    try {
      const itemId = String(req.body?.itemId || '').trim();
      if (!isValidFirestoreId(itemId)) return res.status(400).json({ ok: false, error: 'المنتج غير صالح.' });
      const [itemDoc, childDoc] = await Promise.all([
        dbAdapter.getDoc('StoreItems', itemId),
        dbAdapter.getDoc('Children', caller.childId)
      ]);
      if (!itemDoc) return res.status(404).json({ ok: false, error: 'المنتج غير موجود.' });
      if (!childDoc || childDoc.active === false) return res.status(403).json({ ok: false, error: 'الحساب غير مفعّل.' });

      const price = Number(itemDoc.price);
      if (!Number.isFinite(price) || price < 0) return res.status(400).json({ ok: false, error: 'سعر غير صالح.' });
      const currentCoins = Number(childDoc.coins) || 0;
      if (currentCoins < price) return res.status(400).json({ ok: false, error: 'معكش شوكولاتة كفاية!' });

      const nextCoins = currentCoins - price;
      await dbAdapter.setDoc('Children', caller.childId, { coins: nextCoins }, true);
      await dbAdapter.addDoc('Purchases', {
        childId: caller.childId,
        childName: childDoc.name || '',
        team: childDoc.team || '',
        itemId,
        itemName: itemDoc.name || '',
        price,
        timestamp: new Date(),
        delivered: false
      });
      await dbAdapter.addDoc('Notifications', {
        childId: caller.childId,
        message: `مبروك! اشتريت ${itemDoc.name}. تقدر تلاقيه في المستودع. 🎁`,
        read: false,
        timestamp: new Date()
      });
      if (hasValidTeam(childDoc.team)) {
        await dbAdapter.addDoc('LeaderNotifications', {
          message: `الطفل ${childDoc.name} اشترى ${itemDoc.name} من السوق الشخصي.`,
          teamName: childDoc.team,
          read: false,
          timestamp: new Date()
        });
      }
      return res.json({ ok: true, coins: nextCoins });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر إتمام الشراء.' });
    }
  });

  app.post('/api/child/donate', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'child' || !caller.childId) {
      return res.status(403).json({ ok: false, error: 'متاح للطفل فقط.' });
    }
    try {
      const amount = Number(req.body?.amount);
      if (!Number.isInteger(amount) || amount <= 0 || amount > 100000) {
        return res.status(400).json({ ok: false, error: 'اكتب عدد شوكولاتة صحيح!' });
      }
      const childDoc = await dbAdapter.getDoc('Children', caller.childId);
      if (!childDoc || childDoc.active === false) return res.status(403).json({ ok: false, error: 'الحساب غير مفعّل.' });
      if (!hasValidTeam(childDoc.team)) return res.status(400).json({ ok: false, error: 'مش منضم لفريق مسجل حالياً!' });

      const currentCoins = Number(childDoc.coins) || 0;
      if (currentCoins < amount) return res.status(400).json({ ok: false, error: 'معكش شوكولاتة كفاية!' });

      const teams = await dbAdapter.queryDocs('Teams', [{ field: 'name', op: 'EQUAL', value: childDoc.team }], 1);
      if (!teams.length) return res.status(404).json({ ok: false, error: 'بيانات الفريق غير موجودة.' });
      const teamDoc = teams[0];
      const nextCoins = currentCoins - amount;
      const nextTeamCoins = (Number(teamDoc.teamCoins) || 0) + amount;

      await dbAdapter.setDoc('Children', caller.childId, { coins: nextCoins }, true);
      await dbAdapter.setDoc('Teams', teamDoc.id, { teamCoins: nextTeamCoins }, true);
      await dbAdapter.addDoc('LeaderNotifications', {
        message: `الطفل ${childDoc.name} تبرع بـ ${amount} شوكولاتة للفريق.`,
        teamName: childDoc.team,
        read: false,
        timestamp: new Date()
      });
      return res.json({ ok: true, coins: nextCoins, teamCoins: nextTeamCoins });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر التبرع.' });
    }
  });

  app.post('/api/child/buy-team', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'child' || !caller.childId) {
      return res.status(403).json({ ok: false, error: 'متاح للطفل فقط.' });
    }
    try {
      const itemId = String(req.body?.itemId || '').trim();
      if (!isValidFirestoreId(itemId)) return res.status(400).json({ ok: false, error: 'المنتج غير صالح.' });
      const [itemDoc, childDoc] = await Promise.all([
        dbAdapter.getDoc('TeamStoreItems', itemId),
        dbAdapter.getDoc('Children', caller.childId)
      ]);
      if (!itemDoc) return res.status(404).json({ ok: false, error: 'المنتج غير موجود.' });
      if (!childDoc || !hasValidTeam(childDoc.team)) return res.status(400).json({ ok: false, error: 'لازم تكون منضم لفريق!' });

      const teams = await dbAdapter.queryDocs('Teams', [{ field: 'name', op: 'EQUAL', value: childDoc.team }], 1);
      if (!teams.length) return res.status(404).json({ ok: false, error: 'بيانات الفريق غير مسجلة!' });
      const teamDoc = teams[0];
      const price = Number(itemDoc.price) || 0;
      if ((Number(teamDoc.teamCoins) || 0) < price) {
        return res.status(400).json({ ok: false, error: 'حصالة الفريق مفيهاش شوكولاتة كفاية!' });
      }

      const purchase = await dbAdapter.addDoc('TeamPurchases', {
        teamId: teamDoc.id,
        teamName: childDoc.team,
        itemId,
        itemName: itemDoc.name || '',
        price,
        boughtBy: childDoc.name || '',
        boughtById: caller.childId,
        votes: [caller.childId],
        status: 'voting',
        delivered: false,
        timestamp: new Date()
      });

      const members = await dbAdapter.queryDocs('Children', [{ field: 'team', op: 'EQUAL', value: childDoc.team }], 100);
      for (const m of members) {
        if (m.id !== caller.childId && m.active !== false) {
          await dbAdapter.addDoc('Notifications', {
            childId: m.id,
            message: `طلب شراء جديد للفريق: ${itemDoc.name} بـ ${price} شوكولاتة. محتاج موافقتك!`,
            read: false,
            timestamp: new Date()
          });
        }
      }
      await dbAdapter.addDoc('LeaderNotifications', {
        message: `الطفل ${childDoc.name} طلب شراء جماعي: ${itemDoc.name} لفريق ${childDoc.team}.`,
        teamName: childDoc.team,
        read: false,
        timestamp: new Date()
      });
      return res.json({ ok: true, purchaseId: purchase.id });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر إرسال طلب شراء الفريق.' });
    }
  });

  app.post('/api/child/vote-team-purchase', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'child' || !caller.childId) {
      return res.status(403).json({ ok: false, error: 'متاح للطفل فقط.' });
    }
    try {
      const purchaseId = String(req.body?.purchaseId || '').trim();
      const vote = Boolean(req.body?.vote);
      if (!isValidFirestoreId(purchaseId)) return res.status(400).json({ ok: false, error: 'معرف الطلب غير صالح.' });

      const [purchaseDoc, childDoc] = await Promise.all([
        dbAdapter.getDoc('TeamPurchases', purchaseId),
        dbAdapter.getDoc('Children', caller.childId)
      ]);
      if (!purchaseDoc) return res.status(404).json({ ok: false, error: 'الطلب غير موجود.' });
      if (!childDoc || !hasValidTeam(childDoc.team) || childDoc.team !== purchaseDoc.teamName) {
        return res.status(403).json({ ok: false, error: 'هذا التصويت خاص بأعضاء الفريق فقط.' });
      }
      if (purchaseDoc.status !== 'voting') {
        return res.status(400).json({ ok: false, error: 'تم حسم هذا الطلب بالفعل!' });
      }

      const members = await dbAdapter.queryDocs('Children', [{ field: 'team', op: 'EQUAL', value: purchaseDoc.teamName }], 100);
      const activeMembers = members.filter(m => m.active !== false);

      if (!vote) {
        await dbAdapter.setDoc('TeamPurchases', purchaseId, { status: 'rejected' }, true);
        for (const m of activeMembers) {
          await dbAdapter.addDoc('Notifications', {
            childId: m.id,
            message: `تم رفض شراء ${purchaseDoc.itemName} للفريق من قبل ${childDoc.name}. ❌`,
            read: false,
            timestamp: new Date()
          });
        }
        await dbAdapter.addDoc('LeaderNotifications', {
          message: `الطفل ${childDoc.name} رفض شراء ${purchaseDoc.itemName} لفريق ${purchaseDoc.teamName}.`,
          teamName: purchaseDoc.teamName,
          read: false,
          timestamp: new Date()
        });
        return res.json({ ok: true, status: 'rejected' });
      }

      const votesSet = new Set(Array.isArray(purchaseDoc.votes) ? purchaseDoc.votes : []);
      votesSet.add(caller.childId);
      const nextVotes = Array.from(votesSet);
      const totalMembers = activeMembers.length;

      if (totalMembers > 0 && nextVotes.length >= totalMembers) {
        const teamDoc = await dbAdapter.getDoc('Teams', purchaseDoc.teamId);
        const avail = Number(teamDoc?.teamCoins) || 0;
        const price = Number(purchaseDoc.price) || 0;
        if (avail < price) {
          return res.status(400).json({ ok: false, error: 'رصيد حصالة الفريق لم يعد كافياً!' });
        }
        await dbAdapter.setDoc('Teams', purchaseDoc.teamId, { teamCoins: avail - price }, true);
        await dbAdapter.setDoc('TeamPurchases', purchaseId, { votes: nextVotes, status: 'approved' }, true);
        await dbAdapter.addDoc('LeaderNotifications', {
          message: `فريق ${purchaseDoc.teamName} اشترى ${purchaseDoc.itemName}.`,
          teamName: purchaseDoc.teamName,
          read: false,
          timestamp: new Date()
        });
        for (const m of activeMembers) {
          await dbAdapter.addDoc('Notifications', {
            childId: m.id,
            message: `مبروك! تمت الموافقة على شراء ${purchaseDoc.itemName} للفريق. 🎁`,
            read: false,
            timestamp: new Date()
          });
        }
        return res.json({ ok: true, status: 'approved', votesCount: nextVotes.length, totalMembers });
      }

      await dbAdapter.setDoc('TeamPurchases', purchaseId, { votes: nextVotes }, true);
      return res.json({ ok: true, status: 'voting', votesCount: nextVotes.length, totalMembers });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر تسجيل التصويت.' });
    }
  });

  app.post('/api/child/claim-envelope', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'child' || !caller.childId) {
      return res.status(403).json({ ok: false, error: 'متاح للطفل فقط.' });
    }
    try {
      const envelopeId = String(req.body?.envelopeId || '').trim();
      if (!isValidFirestoreId(envelopeId)) return res.status(400).json({ ok: false, error: 'معرف الظرف غير صالح.' });

      const [envDoc, childDoc] = await Promise.all([
        dbAdapter.getDoc('Envelopes', envelopeId),
        dbAdapter.getDoc('Children', caller.childId)
      ]);
      if (!envDoc) return res.status(404).json({ ok: false, error: 'الظرف غير موجود.' });
      if (!childDoc || childDoc.active === false) return res.status(403).json({ ok: false, error: 'الحساب غير مفعّل.' });

      if (envDoc.target === 'team') {
        const matchesTeam = hasValidTeam(childDoc.team) && (envDoc.teamName === childDoc.team || envDoc.teamName === 'All');
        if (!matchesTeam) return res.status(403).json({ ok: false, error: 'هذا الظرف ليس لفرقتك.' });
        const openedBy = Array.isArray(envDoc.openedBy) ? envDoc.openedBy : [];
        if (openedBy.includes(caller.childId)) return res.status(400).json({ ok: false, error: 'تم استلام هذا الظرف بالفعل.' });
        openedBy.push(caller.childId);
        await dbAdapter.setDoc('Envelopes', envelopeId, { openedBy }, true);
      } else {
        if (envDoc.childId !== caller.childId) return res.status(403).json({ ok: false, error: 'هذا الظرف ليس مخصصاً لك.' });
        if (envDoc.read || envDoc.claimed) return res.status(400).json({ ok: false, error: 'تم استلام هذا الظرف بالفعل.' });
        await dbAdapter.setDoc('Envelopes', envelopeId, { read: true, claimed: true, claimedAt: new Date() }, true);
      }

      const amt = Number(envDoc.amount) || 0;
      if (envDoc.type === 'xp') {
        const nextXp = Math.max(0, (Number(childDoc.xp) || 0) + amt);
        await dbAdapter.setDoc('Children', caller.childId, { xp: nextXp }, true);
        await dbAdapter.setDoc('LeaderboardPublic', caller.childId, { name: childDoc.name || '', team: childDoc.team || '', xp: nextXp }, true);
        if (hasValidTeam(childDoc.team)) {
          const teams = await dbAdapter.queryDocs('Teams', [{ field: 'name', op: 'EQUAL', value: childDoc.team }], 1);
          if (teams.length) {
            await dbAdapter.setDoc('Teams', teams[0].id, { totalXP: Math.max(0, (Number(teams[0].totalXP) || 0) + amt) }, true);
          }
        }
      } else if (envDoc.type === 'coins') {
        const nextCoins = Math.max(0, (Number(childDoc.coins) || 0) + amt);
        await dbAdapter.setDoc('Children', caller.childId, { coins: nextCoins }, true);
      } else if (envDoc.type === 'item') {
        await dbAdapter.addDoc('Purchases', {
          childId: caller.childId,
          childName: childDoc.name || '',
          team: childDoc.team || '',
          itemName: envDoc.itemName || 'هدية خاصة',
          price: 0,
          timestamp: new Date(),
          delivered: false
        });
      }

      const senderLabel = envDoc.senderRole === 'super' ? 'القائد الأعلى' : (envDoc.senderName ? `القائد (${envDoc.senderName})` : 'القائد');
      const isDeduction = amt < 0;
      const safeEnvMsg = sanitizeNotificationText(envDoc.message || '', 200);
      const notifMsg = envDoc.type === 'item'
        ? `🎁 استلمت ظرف كريسماس بهدية (${envDoc.itemName}) من ${senderLabel}!`
        : (isDeduction
            ? `⚠️ تم خصم (${Math.abs(amt)} ${envDoc.type === 'xp' ? 'نجوم 🌟' : 'شوكولاتة 🍫'}) من ${senderLabel}${safeEnvMsg ? `: ${safeEnvMsg}` : ''}`
            : `🎁 استلمت ظرف كريسماس بـ (+${amt} ${envDoc.type === 'xp' ? 'نجوم 🌟' : 'شوكولاتة 🍫'}) من ${senderLabel}!`);

      await dbAdapter.addDoc('Notifications', {
        childId: caller.childId,
        message: notifMsg,
        read: false,
        timestamp: new Date()
      });

      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر استلام الظرف.' });
    }
  });

  // --- Private Proof Upload, Submission, Review & Strict ACL Streaming ---
  app.get('/api/proofs/status', (req, res) => {
    res.json({
      ok: true,
      configured: isPrivateStorageConfigured(),
      maxUploadBytes: MAX_PROOF_BYTES,
      dailyChildQuota: DAILY_CHILD_PROOF_QUOTA
    });
  });

  app.post('/api/proofs/upload', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'child' || !caller.childId) {
      return res.status(403).json({ ok: false, error: 'رفع إثبات المهمة متاح لحساب الطفل فقط.' });
    }
    if (!isPrivateStorageConfigured()) {
      return res.status(503).json({
        ok: false,
        configured: false,
        error: 'التخزين الخاص لإثباتات المهام غير مهيأ على الخادم، لا يمكن رفع الصور حالياً.'
      });
    }
    try {
      const imageBase64 = String(req.body?.imageBase64 || '').trim();
      const thumbBase64 = String(req.body?.thumbBase64 || '').trim();
      if (!imageBase64) return res.status(400).json({ ok: false, error: 'ملف الصورة مطلوب.' });

      const cleanB64 = imageBase64.replace(/^data:image\/[a-z]+;base64,/i, '');
      const fileBuf = Buffer.from(cleanB64, 'base64');
      if (!fileBuf.length || fileBuf.length > MAX_PROOF_BYTES) {
        return res.status(400).json({ ok: false, error: `حجم الصورة يتجاوز الحد المسموح (${Math.round(MAX_PROOF_BYTES / 1024)} KB).` });
      }
      const detectedMime = detectImageType(fileBuf);
      if (!detectedMime) {
        return res.status(400).json({ ok: false, error: 'نوع الملف غير مدعوم. يُسمح فقط بصور JPEG / PNG / WEBP.' });
      }

      // Enforce per-child daily quota on server
      const todayKey = new Date().toISOString().slice(0, 10);
      const quotaDocId = `${caller.childId}_${todayKey}`;
      const quotaDoc = await dbAdapter.getDoc('ProofUploadQuotas', quotaDocId);
      const usedToday = Number(quotaDoc?.count) || 0;
      if (usedToday >= DAILY_CHILD_PROOF_QUOTA) {
        return res.status(429).json({ ok: false, error: `وصلت للحد اليومي لرفع الصور (${DAILY_CHILD_PROOF_QUOTA} صور يومياً).` });
      }

      const childDoc = await dbAdapter.getDoc('Children', caller.childId);
      if (!childDoc || childDoc.active === false) {
        return res.status(403).json({ ok: false, error: 'الحساب غير مفعّل.' });
      }

      const ext = detectedMime === 'image/png' ? 'png' : (detectedMime === 'image/webp' ? 'webp' : 'jpg');
      const proofId = crypto.randomUUID().replace(/-/g, '');
      const objectKey = `proofs/${caller.childId}/${proofId}.${ext}`;
      await proofStorage.put(objectKey, fileBuf, detectedMime);

      let thumbKey = '';
      if (thumbBase64) {
        const cleanThumb = thumbBase64.replace(/^data:image\/[a-z]+;base64,/i, '');
        const thumbBuf = Buffer.from(cleanThumb, 'base64');
        const thumbMime = detectImageType(thumbBuf);
        if (thumbBuf.length > 0 && thumbBuf.length <= 80 * 1024 && thumbMime) {
          thumbKey = `proofs/${caller.childId}/${proofId}_thumb.jpg`;
          await proofStorage.put(thumbKey, thumbBuf, thumbMime);
        }
      }

      await dbAdapter.setDoc('ProofObjects', proofId, {
        proofId,
        objectKey,
        thumbKey: thumbKey || objectKey,
        childId: caller.childId,
        team: String(childDoc.team || ''),
        mimeType: detectedMime,
        bytes: fileBuf.length,
        createdAt: new Date()
      }, false);

      await dbAdapter.setDoc('ProofUploadQuotas', quotaDocId, {
        childId: caller.childId,
        date: todayKey,
        count: usedToday + 1,
        updatedAt: new Date()
      }, true);

      await writeAuditLog('proof_uploaded', {
        childId: caller.childId,
        team: String(childDoc.team || ''),
        proofId,
        bytes: fileBuf.length
      });

      return res.json({ ok: true, proofId, proofKey: proofId, bytes: fileBuf.length });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر حفظ صورة الإثبات في التخزين الخاص.' });
    }
  });

  app.post('/api/tasks/submit', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (caller.role !== 'child' || !caller.childId) {
      return res.status(403).json({ ok: false, error: 'متاح للطفل فقط.' });
    }
    try {
      const taskId = String(req.body?.taskId || '').trim();
      const proofId = String(req.body?.proofKey || '').trim();
      if (!isValidFirestoreId(taskId) || !isValidFirestoreId(proofId)) {
        return res.status(400).json({ ok: false, error: 'بيانات المهمة أو الإثبات غير صالحة.' });
      }
      const [taskDoc, proofDoc, childDoc] = await Promise.all([
        dbAdapter.getDoc('Tasks', taskId),
        dbAdapter.getDoc('ProofObjects', proofId),
        dbAdapter.getDoc('Children', caller.childId)
      ]);
      if (!taskDoc) return res.status(404).json({ ok: false, error: 'المهمة غير موجودة.' });
      if (!proofDoc || proofDoc.childId !== caller.childId) {
        return res.status(403).json({ ok: false, error: 'ملف الإثبات غير صالح أو لا يخص هذا الحساب.' });
      }
      if (!childDoc || childDoc.active === false) {
        return res.status(403).json({ ok: false, error: 'الحساب غير مفعّل.' });
      }

      const sub = await dbAdapter.addDoc('Submissions', {
        childId: caller.childId,
        childName: childDoc.name || '',
        team: String(childDoc.team || ''),
        taskId,
        taskName: taskDoc.name || '',
        xpReward: Number(taskDoc.xp) || 0,
        coinsReward: Number(taskDoc.coins) || 0,
        proofKey: proofId,
        status: 'pending',
        timestamp: new Date(),
        warningSent: false
      });

      await dbAdapter.addDoc('Notifications', {
        childId: caller.childId,
        message: `تم رفع صورة مهمة (${taskDoc.name}). ⏳`,
        read: false,
        timestamp: new Date()
      });
      await dbAdapter.addDoc('LeaderNotifications', {
        message: `الطفل ${childDoc.name} رفع إثباتاً لمهمة (${taskDoc.name}).`,
        teamName: hasValidTeam(childDoc.team) ? childDoc.team : 'All',
        read: false,
        timestamp: new Date()
      });
      return res.json({ ok: true, submissionId: sub.id });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر تسجيل تسليم المهمة.' });
    }
  });

  app.post('/api/tasks/review', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (!['leader', 'super'].includes(caller.role)) {
      return res.status(403).json({ ok: false, error: 'مراجعة المهام متاحة للقادة والقائد الأعلى فقط.' });
    }
    try {
      const submissionId = String(req.body?.submissionId || '').trim();
      const decision = req.body?.decision;
      if (!isValidFirestoreId(submissionId) || !['approve', 'reject'].includes(decision)) {
        return res.status(400).json({ ok: false, error: 'بيانات المراجعة غير صالحة.' });
      }
      const subDoc = await dbAdapter.getDoc('Submissions', submissionId);
      if (!subDoc) return res.status(404).json({ ok: false, error: 'الطلب غير موجود.' });
      if (subDoc.status !== 'pending') {
        return res.status(409).json({ ok: false, error: 'تمت مراجعة هذه المهمة بالفعل!' });
      }

      const subTeam = String(subDoc.team || '').trim();
      if (caller.role === 'leader') {
        if (!hasValidTeam(subTeam)) {
          return res.status(403).json({ ok: false, error: 'مهام الأطفال بدون فريق يراجعها القائد الأعلى فقط.' });
        }
        if (caller.team !== 'All' && caller.team !== subTeam) {
          return res.status(403).json({ ok: false, error: 'يمكنك مراجعة مهام أطفال فرقتك فقط.' });
        }
      }

      if (decision === 'reject') {
        await dbAdapter.setDoc('Submissions', submissionId, { status: 'rejected', reviewedAt: new Date(), reviewedBy: caller.uid }, true);
        await dbAdapter.addDoc('Notifications', {
          childId: subDoc.childId,
          message: `تم رفض صورة مهمة (${subDoc.taskName}). ❌`,
          read: false,
          timestamp: new Date()
        });
        await dbAdapter.addDoc('Archives', {
          action: 'رفض مهمة',
          details: `تم رفض مهمة (${subDoc.taskName}) للطفل ${subDoc.childName || ''}`,
          teamName: subTeam || 'All',
          timestamp: new Date()
        });
        await writeAuditLog('submission_rejected', { actorUid: caller.uid, actorRole: caller.role, submissionId, team: subTeam });
        return res.json({ ok: true, status: 'rejected' });
      }

      const xpReward = Number.isFinite(Number(subDoc.xpReward)) ? Number(subDoc.xpReward) : 10;
      const coinsReward = Number.isFinite(Number(subDoc.coinsReward)) ? Number(subDoc.coinsReward) : 10;
      await dbAdapter.setDoc('Submissions', submissionId, { status: 'approved', reviewedAt: new Date(), reviewedBy: caller.uid }, true);

      const childDoc = await dbAdapter.getDoc('Children', subDoc.childId);
      if (childDoc) {
        const nextXp = (Number(childDoc.xp) || 0) + xpReward;
        const nextCoins = (Number(childDoc.coins) || 0) + coinsReward;
        await dbAdapter.setDoc('Children', subDoc.childId, { xp: nextXp, coins: nextCoins }, true);
        await dbAdapter.setDoc('LeaderboardPublic', subDoc.childId, { name: childDoc.name || '', team: childDoc.team || '', xp: nextXp }, true);
        if (hasValidTeam(childDoc.team)) {
          const teams = await dbAdapter.queryDocs('Teams', [{ field: 'name', op: 'EQUAL', value: childDoc.team }], 1);
          if (teams.length) {
            await dbAdapter.setDoc('Teams', teams[0].id, { totalXP: (Number(teams[0].totalXP) || 0) + xpReward }, true);
          }
        }
      }
      await dbAdapter.addDoc('Notifications', {
        childId: subDoc.childId,
        message: `تمت الموافقة على مهمة (${subDoc.taskName})! 🎉`,
        read: false,
        timestamp: new Date()
      });
      await dbAdapter.addDoc('Archives', {
        action: 'قبول مهمة',
        details: `تم قبول مهمة (${subDoc.taskName}) للطفل ${childDoc?.name || subDoc.childName || ''}`,
        teamName: subTeam || 'All',
        timestamp: new Date()
      });
      await writeAuditLog('submission_approved', { actorUid: caller.uid, actorRole: caller.role, submissionId, team: subTeam });
      return res.json({ ok: true, status: 'approved' });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر اعتماد المهمة.' });
    }
  });

  // Strict Server-Gated Proof Image Download / Preview
  app.get('/api/proofs/file', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;

    // Even the child who uploaded it CANNOT read/fetch the stored file after upload
    if (caller.role === 'child') {
      await writeAuditLog('proof_access_denied_child', { uid: caller.uid, childId: caller.childId });
      return res.status(403).json({ ok: false, error: 'غير مسموح بعرض ملفات الإثبات للطفل.' });
    }
    if (!['leader', 'super'].includes(caller.role)) {
      return res.status(403).json({ ok: false, error: 'غير مصرح.' });
    }

    const proofId = String(req.query?.key || '').trim();
    const wantThumb = req.query?.thumb === '1';
    if (!isValidFirestoreId(proofId)) {
      return res.status(400).json({ ok: false, error: 'مفتاح الصورة غير صالح.' });
    }
    if (!isPrivateStorageConfigured()) {
      return res.status(503).json({ ok: false, error: 'التخزين الخاص غير مهيأ.' });
    }

    try {
      const proofDoc = await dbAdapter.getDoc('ProofObjects', proofId);
      if (!proofDoc) return res.status(404).json({ ok: false, error: 'الصورة غير موجودة.' });

      const proofTeam = String(proofDoc.team || '').trim();
      if (caller.role === 'leader') {
        // Child with NO team -> Super Admin ONLY
        if (!hasValidTeam(proofTeam)) {
          await writeAuditLog('proof_access_denied_noteam_leader', { uid: caller.uid, proofId });
          return res.status(403).json({ ok: false, error: 'إثباتات الأطفال بدون فريق متاحة للقائد الأعلى فقط.' });
        }
        if (caller.team !== 'All' && caller.team !== proofTeam) {
          await writeAuditLog('proof_access_denied_cross_team', { uid: caller.uid, callerTeam: caller.team, proofTeam, proofId });
          return res.status(403).json({ ok: false, error: 'غير مصرح بعرض صور أطفال فرق أخرى.' });
        }
      }

      const targetKey = (wantThumb && proofDoc.thumbKey) ? proofDoc.thumbKey : proofDoc.objectKey;
      const bytes = await proofStorage.get(targetKey);
      if (!bytes) return res.status(404).json({ ok: false, error: 'تعذر العثور على الملف في التخزين الخاص.' });

      res.setHeader('Content-Type', proofDoc.mimeType || 'image/jpeg');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'private, no-store, no-cache');
      return res.send(bytes);
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر جلب الصورة.' });
    }
  });

  // --- Dry-Run Image Retention Cleanup (Super Admin + Step-Up 2FA, Deletes Nothing) ---
  app.post('/api/admin/proofs/retention-dry-run', async (req, res) => {
    const superAdmin = await requireSuperWithStepUp(req, res);
    if (!superAdmin) return;
    try {
      const retentionDays = Math.min(90, Math.max(1, Number(req.body?.retentionDays) || 14));
      const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
      const proofDocs = await dbAdapter.queryDocs('ProofObjects', [], 500);
      const candidates = [];
      let totalBytes = 0;
      for (const p of proofDocs) {
        const tsMs = p.createdAt ? new Date(p.createdAt).getTime() : 0;
        if (tsMs && tsMs < cutoffMs) {
          candidates.push({ proofId: p.proofId || p.id, createdAt: p.createdAt, bytes: Number(p.bytes) || 0 });
          totalBytes += Number(p.bytes) || 0;
        }
      }
      await writeAuditLog('retention_dry_run', {
        actorUid: superAdmin.uid,
        retentionDays,
        candidatesCount: candidates.length,
        totalBytes
      });
      return res.json({
        ok: true,
        dryRun: true,
        retentionDays,
        candidatesCount: candidates.length,
        totalBytes,
        sampleKeys: candidates.slice(0, 20)
      });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر فحص التنظيف التجريبي.' });
    }
  });

  // --- Authenticated FCM Topic Subscription (Child Self-Only) ---
  app.post('/api/push/subscribe-topic', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    try {
      const { token, childId, oldTeamName } = req.body || {};
      if (caller.role !== 'child' || caller.childId !== childId) {
        return res.status(403).json({ ok: false, error: 'غير مصرح بربط إشعارات لحساب آخر.' });
      }
      if (typeof token !== 'string' || token.length < 20 || token.length > 512 || /\s/.test(token)) {
        return res.status(400).json({ ok: false, error: 'Invalid FCM token' });
      }
      if (!isValidFirestoreId(childId)) {
        return res.status(400).json({ ok: false, error: 'Invalid childId' });
      }
      const childDoc = await dbAdapter.getDoc('Children', childId);
      if (!childDoc || childDoc.active === false) {
        return res.status(404).json({ ok: false, error: 'Child not found' });
      }
      await dbAdapter.setDoc('Children', childId, { fcmToken: token }, true);
      const result = await fcmAdapter.syncTopics(token, childDoc.team || '', oldTeamName);
      return res.json({ ok: true, ...result });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to sync topic subscription' });
    }
  });

  // --- Authenticated Push Notification Send (Leader / Super Only) ---
  app.post('/api/push/send', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (!['leader', 'super'].includes(caller.role)) {
      return res.status(403).json({ ok: false, error: 'غير مصرح بإرسال الإشعارات.' });
    }
    try {
      const rl = await checkAndConsumeRateLimit(`push:${caller.uid}:${req.ip}`, 25, 60000, false);
      if (!rl.allowed) {
        return res.status(429).json({ ok: false, error: 'تم إرسال إشعارات كثيرة بسرعة، انتظر لحظة.' });
      }

      const { targetType, teamName, childId, category, title, body } = req.body || {};
      const cleanTitle = sanitizeNotificationText(title, 100);
      const cleanBody = sanitizeNotificationText(body, 400);
      const cleanCategory = ['gift', 'deduction', 'general'].includes(category) ? category : 'general';

      if (!cleanTitle || !cleanBody) {
        return res.status(400).json({ ok: false, error: 'اكتب عنوان ونص الإشعار.' });
      }
      if (!['all', 'team', 'child'].includes(targetType)) {
        return res.status(400).json({ ok: false, error: 'وجهة الإشعار غير صالحة.' });
      }

      const isUnscoped = caller.role === 'super' || caller.team === 'All';
      if (!isUnscoped) {
        if (targetType === 'all') {
          return res.status(403).json({ ok: false, error: 'إرسال إشعار للجميع متاح فقط للقائد الأعلى.' });
        }
        if (targetType === 'team' && String(teamName || '').trim() !== caller.team) {
          return res.status(403).json({ ok: false, error: 'يمكنك الإرسال لأعضاء فرقتك فقط.' });
        }
      }

      const fcmMessage = {
        notification: { title: cleanTitle, body: cleanBody },
        data: {
          category: cleanCategory,
          targetType: String(targetType),
          teamName: String(teamName || ''),
          sentAt: String(Date.now())
        },
        android: {
          priority: 'high',
          notification: {
            channel_id: 'shine_push_alerts',
            sound: 'default',
            color: cleanCategory === 'deduction' ? '#e63946' : (cleanCategory === 'gift' ? '#ffb703' : '#2a9d8f')
          }
        },
        webpush: {
          notification: {
            icon: '/icon-512.png',
            badge: '/icon-512.png',
            dir: 'rtl',
            lang: 'ar'
          }
        }
      };

      if (targetType === 'all') {
        fcmMessage.topic = 'shine_all';
      } else if (targetType === 'team') {
        const cleanTeam = String(teamName || '').trim();
        if (!hasValidTeam(cleanTeam)) return res.status(400).json({ ok: false, error: 'اختر فرقة صالحة.' });
        fcmMessage.topic = toFcmTopicName('team', cleanTeam);
      } else {
        if (!isValidFirestoreId(childId)) return res.status(400).json({ ok: false, error: 'معرف الطفل غير صالح.' });
        const childDoc = await dbAdapter.getDoc('Children', childId);
        if (!childDoc) return res.status(404).json({ ok: false, error: 'حساب الطفل غير موجود.' });
        if (!isUnscoped && childDoc.team !== caller.team) {
          return res.status(403).json({ ok: false, error: 'هذا الطفل ليس ضمن فرقتك.' });
        }
        await dbAdapter.addDoc('Notifications', {
          childId,
          message: `${cleanTitle}: ${cleanBody}`,
          read: false,
          timestamp: new Date()
        });
        if (!childDoc.fcmToken) {
          return res.json({
            ok: false,
            configured: true,
            noDeviceToken: true,
            reason: 'الطفل لم يفعل إشعارات الجهاز بعد (تم حفظ الإشعار داخل التطبيق فقط).'
          });
        }
        fcmMessage.token = childDoc.fcmToken;
      }

      const sendRes = await fcmAdapter.send(fcmMessage);
      if (!sendRes.configured) {
        return res.json({ ok: false, configured: false, reason: 'FIREBASE_SERVICE_ACCOUNT_JSON غير مضبوط على الخادم بعد.' });
      }
      await writeAuditLog('push_sent', { actorUid: caller.uid, targetType, teamName: teamName || '' });
      return res.json({ ok: true, configured: true, messageId: sendRes.messageId || null, topic: fcmMessage.topic || null });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر إرسال الإشعار عبر FCM.' });
    }
  });

  // --- Usage & Quota API (Authenticated Leader / Super Only) ---
  app.get('/api/usage', async (req, res) => {
    const caller = await authenticateCaller(req, res);
    if (!caller) return;
    if (!['leader', 'super'].includes(caller.role)) {
      return res.status(403).json({ ok: false, error: 'غير مصرح.' });
    }
    const sa = getServiceAccountConfig();
    return res.json({
      ok: true,
      projectId: sa?.project_id || projectId,
      proofStorage: {
        configured: isPrivateStorageConfigured(),
        backend: options.storageAdapter ? 'custom' : (storageBucket ? 'gcs-private' : (isTestOrDevLocalStorage ? 'local-dev' : 'unconfigured')),
        maxUploadBytes: MAX_PROOF_BYTES,
        dailyChildQuota: DAILY_CHILD_PROOF_QUOTA
      },
      push: {
        configured: Boolean(sa),
        projectId: sa?.project_id || projectId,
        vapidConfigured: Boolean((env.FIREBASE_VAPID_KEY || '').trim())
      }
    });
  });

  // --- Strict Static Asset Allowlist (Rejects .git, .env, server.js, keystores, etc.) ---
  app.use((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return res.status(404).send('Not Found');
    }
    const reqPath = req.path;
    const allowEntry = STATIC_FILE_ALLOWLIST.get(reqPath);
    if (allowEntry) {
      const target = path.join(__dirname, allowEntry.file);
      if (fs.existsSync(target)) {
        res.setHeader('Content-Type', allowEntry.contentType);
        return res.sendFile(target);
      }
    }
    if (reqPath.startsWith('/assets/aistudio/') && /\.(png|jpe?g|webp)$/i.test(reqPath) && !reqPath.includes('..')) {
      const safeRel = reqPath.replace(/^\/+/, '');
      const target = path.resolve(__dirname, 'public', safeRel);
      const allowedBase = path.resolve(__dirname, 'public', 'assets', 'aistudio') + path.sep;
      if (target.startsWith(allowedBase) && fs.existsSync(target)) {
        return res.sendFile(target);
      }
    }
    return res.status(404).send('Not Found');
  });

  return app;
}

// Start HTTP listener when run directly
const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMainModule) {
  const PORT = Number(process.env.PORT) || 3000;
  const app = createShineApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SHINE server listening on http://0.0.0.0:${PORT}`);
  });
}

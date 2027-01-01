/**
 * SHINE - Cloudflare Worker Backend (Full Security Parity with server.js)
 * Zero dependencies, pure Web Crypto API + Cloudflare R2 (PROOF_BUCKET binding).
 *
 * Required Cloudflare Secrets / Environment Variables:
 *   FIREBASE_SERVICE_ACCOUNT_JSON  -> Full JSON content (or base64) of Firebase Service Account
 *   FIREBASE_API_KEY               -> Firebase Web API key (Identity Toolkit password verify)
 *   SESSION_SECRET                 -> Random HMAC secret (min 32 chars) for 2FA challenge & step-up tokens
 *   SUPER_ADMIN_TOTP_SECRET        -> Base32 TOTP secret for Super Admin 2FA (mandatory for super login/step-up)
 *
 * Required Cloudflare Secrets (Cloudinary private authenticated storage):
 *   CLOUDINARY_CLOUD_NAME          -> Cloudinary cloud name
 *   CLOUDINARY_API_KEY             -> Cloudinary API key
 *   CLOUDINARY_API_SECRET          -> Cloudinary API secret
 *
 * Admin proof maintenance routes:
 *   GET /api/admin/proofs/stats
 *   GET /api/admin/proofs/list
 *   GET /api/admin/proofs/usage
 *   POST /api/admin/proofs/purge
 *
 * Optional Environment Variables:
 *   FIREBASE_PROJECT_ID            -> Defaults to service account project_id (or "shine-test-project")
 *   FIREBASE_AUTH_DOMAIN / FIREBASE_STORAGE_BUCKET / FIREBASE_MESSAGING_SENDER_ID / FIREBASE_APP_ID / FIREBASE_VAPID_KEY
 *   ALLOW_PROD_PROJECT             -> Must be "true" to ever bind to "e3dadi-e3dadi"
 *   ALLOWED_ORIGINS                -> Comma-separated extra allowed origins
 */

const DEFAULT_FIREBASE_PROJECT_ID = 'shine-test-project';
const MAX_PROOF_BYTES = 460800; // 450 KB hard cap
const DAILY_CHILD_PROOF_QUOTA = 10;

const STATIC_ALLOWED_ORIGINS = new Set([
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
]);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const cachedOAuthTokens = new Map();
const memRateLimits = new Map();
const usedTotpSteps = new Map();
let cachedJwks = { fetchedAt: 0, keys: [] };

// --- Encoding & Crypto Helpers ---
function base64UrlEncodeBytes(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlEncodeString(str) {
  return base64UrlEncodeBytes(textEncoder.encode(str));
}

function base64UrlDecodeBytes(b64u) {
  const b64 = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function base64ToBytes(b64Raw) {
  const clean = String(b64Raw || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function safeTimingEqual(a, b) {
  const bytesA = textEncoder.encode(String(a ?? ''));
  const bytesB = textEncoder.encode(String(b ?? ''));
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) diff |= bytesA[i] ^ bytesB[i];
  return diff === 0;
}

async function sha256Hex(val) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(String(val ?? '')));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function cloudinaryUpload(env, dataUri, publicId) {
  const cloud = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET || '').trim();
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image/upload`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(apiKey + ':' + apiSecret) },
    body: (() => {
      const fd = new FormData();
      fd.append('file', dataUri);
      fd.append('public_id', publicId);
      fd.append('type', 'authenticated');
      return fd;
    })()
  });
  const raw = await res.text();
  let json = {};
  try {
    json = JSON.parse(raw);
  } catch {}
  if (!res.ok || !json.public_id) {
    throw new Error('HTTP ' + res.status + ' | URL: ' + url + ' | ' + (json.error?.message || raw.slice(0, 200)));
  }
  return json;
}

async function cloudinaryDestroy(env, publicId, format) {
  const cloud = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET || '').trim();
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image/destroy`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(apiKey + ':' + apiSecret) },
    body: (() => {
      const fd = new FormData();
      fd.append('public_id', publicId);
      fd.append('type', 'authenticated');
      return fd;
    })()
  });
  const raw = await res.text();
  let json = {};
  try {
    json = JSON.parse(raw);
  } catch {}
  return json.result;
}

async function cloudinarySignedUrl(env, publicId, format, version) {
  const cloud = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET || '').trim();
  const toSign = publicId + '.' + (format || 'jpg');
  const digest = await crypto.subtle.digest('SHA-1', textEncoder.encode(toSign + apiSecret));
  const sig = base64UrlEncodeBytes(digest).slice(0, 8);
  return 'https://res.cloudinary.com/' + encodeURIComponent(cloud) + '/image/authenticated/s--' + sig + '--/' + (version ? 'v' + version + '/' : '') + toSign;
}

function decodeBase32(base32Str) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = String(base32Str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  if (!cleaned) return new Uint8Array(0);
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
  return new Uint8Array(out);
}

async function generateTotpCode(secretBase32, timestampMs = Date.now(), stepSec = 30, digits = 6) {
  const keyBytes = decodeBase32(secretBase32);
  if (!keyBytes.length) return '';
  const counter = Math.floor(timestampMs / 1000 / stepSec);
  const msg = new Uint8Array(8);
  const view = new DataView(msg.buffer);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);

  const hmacKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, msg));
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % (10 ** digits)).padStart(digits, '0');
}

async function verifyTotpWithAntiReplay(uid, secretBase32, totpCode) {
  const cleanCode = String(totpCode ?? '').trim();
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const keyBytes = decodeBase32(secretBase32);
  if (keyBytes.length < 10) return false;

  const baseStep = Math.floor(Date.now() / 1000 / 30);
  let matchedStep = null;
  for (let offset = -1; offset <= 1; offset++) {
    const step = baseStep + offset;
    const expected = await generateTotpCode(secretBase32, step * 30 * 1000, 30, 6);
    if (safeTimingEqual(cleanCode, expected)) {
      matchedStep = step;
      break;
    }
  }
  if (matchedStep === null) return false;
  const prevStep = usedTotpSteps.get(uid);
  if (prevStep !== undefined && prevStep >= matchedStep) return false;
  usedTotpSteps.set(uid, matchedStep);
  return true;
}

// --- Validation Helpers ---
function normalizeUsername(raw) {
  return String(raw ?? '').trim().toLowerCase();
}
function isValidUsername(u) {
  return typeof u === 'string' && /^[a-z0-9._-]{3,40}$/.test(u);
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
  if (username && p.toLowerCase() === username.toLowerCase()) return 'لا يمكن استخدام اسم المستخدم ككلمة مرور.';
  return null;
}
function validateAccountRequestPassword(pwd, username = '') {
  const p = String(pwd ?? '');
  if (p.length < 6 || p.length > 128) return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.';
  if (/\s/.test(p)) return 'كلمة المرور يجب ألا تحتوي على مسافات.';
  if (username && p.toLowerCase() === username.toLowerCase()) return 'لا يمكن استخدام اسم المستخدم ككلمة مرور.';
  return null;
}
function detectImageType(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 16) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return 'image/png';
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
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

// --- Security Headers & CORS ---
function isAllowedOrigin(origin, env) {
  if (!origin) return false;
  if (STATIC_ALLOWED_ORIGINS.has(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origin)) return true;
  const extra = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  return extra.includes(origin);
}

function buildSecurityAndCorsHeaders(request, env, extra = {}) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Pragma': 'no-cache',
    ...extra
  };
  const origin = request?.headers?.get('Origin') || '';
  if (isAllowedOrigin(origin, env)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-Shine-StepUp';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
  }
  return headers;
}

function jsonResponse(data, status = 200, request = null, env = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: buildSecurityAndCorsHeaders(request, env, {
      'Content-Type': 'application/json; charset=utf-8'
    })
  });
}

// --- Firebase Service Account & Project Guard ---
function getServiceAccountConfig(env) {
  const allowProd = String(env.ALLOW_PROD_PROJECT || 'false') === 'true';
  const configuredProject = (env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
  if (configuredProject === 'e3dadi-e3dadi' && !allowProd) {
    throw new Error('Blocked production project e3dadi-e3dadi without ALLOW_PROD_PROJECT=true.');
  }

  const raw = (env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    const parsed = raw.startsWith('{')
      ? JSON.parse(raw)
      : JSON.parse(textDecoder.decode(base64ToBytes(raw)));
    if (parsed && parsed.client_email && parsed.private_key) {
      if (parsed.project_id === 'e3dadi-e3dadi' && !allowProd) {
        throw new Error('Service account belongs to e3dadi-e3dadi. Blocked in test mode.');
      }
      return parsed;
    }
  } catch (e) {
    if (e.message?.includes('e3dadi-e3dadi')) throw e;
    return null;
  }
  return null;
}

function getActiveProjectId(env) {
  const sa = getServiceAccountConfig(env);
  return sa?.project_id || (env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
}

function pemToArrayBuffer(pem) {
  const cleanPem = String(pem || '')
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  return base64ToBytes(cleanPem).buffer;
}

async function getGoogleAccessToken(env, scopes) {
  const sa = getServiceAccountConfig(env);
  if (!sa) return null;
  const scopeKey = scopes.join(' ');
  const cached = cachedOAuthTokens.get(scopeKey);
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.token;

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncodeString(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64UrlEncodeString(JSON.stringify({
    iss: sa.client_email,
    scope: scopeKey,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3500
  }));

  const signingInput = `${header}.${claims}`;
  const privateKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, textEncoder.encode(signingInput));
  const assertion = `${signingInput}.${base64UrlEncodeBytes(sigBuf)}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(assertion)}`
  });
  if (!resp.ok) throw new Error(`OAuth token exchange failed (${resp.status})`);
  const data = await resp.json();
  cachedOAuthTokens.set(scopeKey, {
    token: data.access_token,
    expiresAt: Date.now() + ((Number(data.expires_in) || 3500) * 1000)
  });
  return data.access_token;
}

// --- Firestore Conversion & REST Helpers ---
function jsToFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(jsToFirestoreValue) } };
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
  if ('arrayValue' in val) return (val.arrayValue?.values || []).map(firestoreValueToJs);
  if ('mapValue' in val) return fromFirestoreFields(val.mapValue?.fields || {});
  return undefined;
}

function fromFirestoreFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) out[k] = firestoreValueToJs(v);
  return out;
}

async function fsGet(env, collectionName, docId) {
  const token = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/datastore']);
  const proj = getActiveProjectId(env);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(proj)}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore GET failed (${res.status})`);
  const json = await res.json();
  return { id: docId, ...fromFirestoreFields(json.fields || {}) };
}

async function fsSet(env, collectionName, docId, data, merge = true) {
  const token = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/datastore']);
  const proj = getActiveProjectId(env);
  const mask = merge ? Object.keys(data || {}).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&') : '';
  const suffix = mask ? `?${mask}` : '';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(proj)}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}${suffix}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ fields: toFirestoreFields(data) })
  });
  if (!res.ok) throw new Error(`Firestore SET failed (${res.status})`);
  const json = await res.json();
  return { id: docId, ...fromFirestoreFields(json.fields || {}) };
}

async function fsDelete(env, collectionName, docId) {
  const token = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/datastore']);
  const proj = getActiveProjectId(env);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(proj)}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok && res.status !== 404) throw new Error(`Firestore DELETE failed (${res.status})`);
}

async function fsAdd(env, collectionName, data) {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  await fsSet(env, collectionName, id, data, false);
  return { id, ...data };
}

function newDocId() {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

async function fsCommit(env, writes) {
  if (!writes || !writes.length) return;
  const token = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/datastore']);
  const proj = getActiveProjectId(env);
  const base = `projects/${proj}/databases/(default)/documents`;
  const body = {
    writes: writes.map(w => ({
      update: { name: `${base}/${w.collection}/${w.docId}`, fields: toFirestoreFields(w.data) }
    }))
  };
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(proj)}/databases/(default)/documents:commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`Firestore COMMIT failed (${res.status})`);
}

async function batchUpdateTopicTokens(env, method, topic, tokens) {
  const list = [...new Set((tokens || []).filter(t => typeof t === 'string' && t.trim().length >= 20 && t.trim().length <= 512 && !/\s/.test(t.trim())).map(t => t.trim()))];
  if (!list.length) return { ok: true, targeted: 0, count: 0, failedCount: 0, status: 0, error: null };
  if (!['batchAdd', 'batchRemove'].includes(method)) {
    return { ok: false, targeted: list.length, count: 0, failedCount: list.length, status: 400, error: 'invalid_method' };
  }
  if (!/^(shine_all|shine_team_[a-z0-9]{1,32})$/.test(topic)) {
    return { ok: false, targeted: list.length, count: 0, failedCount: list.length, status: 400, error: 'invalid_topic' };
  }
  const accessToken = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/firebase.messaging']);
  if (!accessToken) return { ok: false, targeted: list.length, count: 0, failedCount: list.length, status: 0, error: 'no_access_token' };
  let updated = 0;
  let failedCount = 0;
  let lastStatus = 0;
  let lastError = null;
  for (let i = 0; i < list.length; i += 1000) {
    const chunk = list.slice(i, i + 1000);
    try {
      const r = await fetch(`https://iid.googleapis.com/iid/v1:${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, access_token_auth: 'true' },
        body: JSON.stringify({ to: `/topics/${topic}`, registration_tokens: chunk })
      });
      lastStatus = r.status;
      if (!r.ok) {
        failedCount += chunk.length;
        lastError = await r.text().catch(() => `HTTP ${r.status}`);
        continue;
      }
      const out = await r.json().catch(() => ({}));
      const chunkFailed = Array.isArray(out.results) ? out.results.filter(x => x && x.error).length : 0;
      failedCount += chunkFailed;
      updated += Math.max(0, chunk.length - chunkFailed);
    } catch (err) {
      failedCount += chunk.length;
      lastError = err?.message || 'network_error';
    }
  }
  return { ok: failedCount === 0, targeted: list.length, count: updated, failedCount, status: lastStatus, error: lastError ? String(lastError).slice(0, 200) : null };
}

async function subscribeTokensToTopic(env, topic, tokens) {
  return batchUpdateTopicTokens(env, 'batchAdd', topic, tokens);
}

async function unsubscribeTokensFromTopic(env, topic, tokens) {
  return batchUpdateTopicTokens(env, 'batchRemove', topic, tokens);
}

async function unsubscribeChildTokensFromTopics(env, childDoc, tokens) {
  const list = [...new Set((tokens || []).filter(t => typeof t === 'string' && t.trim().length >= 20 && t.trim().length <= 512 && !/\s/.test(t.trim())).map(t => t.trim()))];
  if (!list.length) return { ok: true, topics: [], targeted: 0, removedCount: 0, failedCount: 0, error: null };
  const topics = ['shine_all'];
  if (childDoc && hasValidTeam(childDoc.team)) {
    const teamTopic = toFcmTopicName('team', childDoc.team);
    if (teamTopic && !topics.includes(teamTopic)) topics.push(teamTopic);
  }
  let removedCount = 0;
  let failedCount = 0;
  const errors = [];
  const results = await Promise.all(topics.map(async (topic) => {
    try {
      return await unsubscribeTokensFromTopic(env, topic, list);
    } catch (err) {
      return { ok: false, targeted: list.length, count: 0, failedCount: list.length, error: err?.message || 'unsubscribe_error' };
    }
  }));
  for (const r of results) {
    removedCount += r.count || 0;
    failedCount += r.failedCount || 0;
    if (r.error) errors.push(String(r.error).slice(0, 120));
  }
  return {
    ok: failedCount === 0,
    topics,
    targeted: list.length,
    removedCount,
    failedCount,
    error: errors.length ? errors.join(' | ').slice(0, 200) : null
  };
}

async function fsQuery(env, collectionName, filters = [], maxRows = 100, orderBy = null) {
  const token = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/datastore']);
  const proj = getActiveProjectId(env);
  const structuredQuery = { from: [{ collectionId: collectionName }], limit: maxRows };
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
  if (orderBy?.field) {
    structuredQuery.orderBy = [{
      field: { fieldPath: orderBy.field },
      direction: orderBy.direction === 'ASCENDING' ? 'ASCENDING' : 'DESCENDING'
    }];
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(proj)}/databases/(default)/documents:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ structuredQuery })
  });
  if (!res.ok) throw new Error(`Firestore query failed (${res.status})`);
  const rows = await res.json();
  if (!Array.isArray(rows)) return [];
  return rows.filter(r => r && r.document).map(r => {
    const parts = String(r.document.name || '').split('/');
    return { id: parts[parts.length - 1], ...fromFirestoreFields(r.document.fields || {}) };
  });
}

// --- Server-Signed Tokens (Challenge & Step-Up) ---
async function getHmacKey(env) {
  const rawSecret = (env.SESSION_SECRET || '').trim();
  if (!rawSecret) return null;
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(rawSecret));
  return crypto.subtle.importKey('raw', digest, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signServerJwt(env, payloadObj) {
  const key = await getHmacKey(env);
  if (!key) throw new Error('SESSION_SECRET not configured');
  const payload = base64UrlEncodeString(JSON.stringify(payloadObj));
  const sigBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payload));
  return `${payload}.${base64UrlEncodeBytes(sigBuf)}`;
}

async function verifyServerJwt(env, tokenStr) {
  if (!tokenStr || typeof tokenStr !== 'string') return null;
  const key = await getHmacKey(env);
  if (!key) return null;
  const parts = tokenStr.trim().split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payload));
  if (!safeTimingEqual(sig, base64UrlEncodeBytes(expectedBuf))) return null;
  try {
    const decoded = JSON.parse(textDecoder.decode(base64UrlDecodeBytes(payload)));
    if (!decoded || !decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

// --- Firebase Auth REST & ID Token Verification ---
async function verifyFirebaseIdToken(env, idToken) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) return null;
  const header = JSON.parse(textDecoder.decode(base64UrlDecodeBytes(parts[0])));
  const payload = JSON.parse(textDecoder.decode(base64UrlDecodeBytes(parts[1])));
  const proj = getActiveProjectId(env);
  if (header.alg !== 'RS256' || !header.kid) return null;
  if (payload.aud !== proj) return null;
  if (payload.iss !== `https://securetoken.google.com/${proj}`) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec || !payload.sub) return null;

  let jwk = cachedJwks.keys.find(k => k.kid === header.kid);
  if (!jwk || Date.now() - cachedJwks.fetchedAt > 3600 * 1000) {
    const jwksRes = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
    if (!jwksRes.ok) return null;
    const jwksJson = await jwksRes.json();
    cachedJwks = { fetchedAt: Date.now(), keys: jwksJson.keys || [] };
    jwk = cachedJwks.keys.find(k => k.kid === header.kid);
  }
  if (!jwk) return null;
  const pubKey = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const sigBytes = base64UrlDecodeBytes(parts[2]);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pubKey, sigBytes, textEncoder.encode(`${parts[0]}.${parts[1]}`));
  return ok ? payload : null;
}

async function createFirebaseCustomToken(env, uid, claims = {}) {
  const sa = getServiceAccountConfig(env);
  if (!sa) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON required');
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncodeString(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncodeString(JSON.stringify({
    iss: sa.client_email,
    sub: sa.client_email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now,
    exp: now + 3600,
    uid,
    claims
  }));
  const signingInput = `${header}.${payload}`;
  const privateKey = await crypto.subtle.importKey('pkcs8', pemToArrayBuffer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sigBuf = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, textEncoder.encode(signingInput));
  return `${signingInput}.${base64UrlEncodeBytes(sigBuf)}`;
}

async function verifyPasswordWithFirebase(env, email, password) {
  const apiKey = (env.FIREBASE_API_KEY || '').trim();
  if (!apiKey) throw new Error('FIREBASE_API_KEY not configured');
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: false })
  });
  if (!res.ok) return null;
  const data = await res.json();
  return { uid: data.localId, email: data.email };
}

async function createFirebaseAuthUser(env, { email, password, displayName }) {
  const token = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/identitytoolkit']);
  const proj = getActiveProjectId(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(proj)}/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ email, password, displayName, disabled: false })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error?.message || 'Create Auth user failed');
  return { uid: json.localId, email: json.email };
}

async function updateFirebaseAuthUser(env, uid, updates = {}) {
  const token = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/identitytoolkit']);
  const proj = getActiveProjectId(env);
  const body = { localId: uid };
  if (typeof updates.password === 'string') body.password = updates.password;
  if (typeof updates.displayName === 'string') body.displayName = updates.displayName;
  if (typeof updates.disabled === 'boolean') body.disableUser = updates.disabled;
  if (updates.revokeTokens) body.validSince = Math.floor(Date.now() / 1000);
  if (updates.customClaims) body.customAttributes = JSON.stringify(updates.customClaims);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(proj)}/accounts:update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error('Update Auth user failed');
  return true;
}

async function renameAuthUser(env, authUser, oldUsername, newUsername, extraAuthUpdates = {}) {
  const role = authUser.role;
  const team = String(authUser.team || '');
  const childId = String(authUser.childId || '');
  const active = authUser.active === true;
  const authEmail = authUser.authEmail || `${oldUsername}@shine.local`;
  await updateFirebaseAuthUser(env, authUser.uid, {
    ...extraAuthUpdates,
    customClaims: { role, team, childId, active, mfaVerified: false, username: newUsername },
    revokeTokens: true
  });
  const existingRenameTeams = Array.isArray(authUser.teams) && authUser.teams.length
    ? authUser.teams
    : (team ? [team] : []);
  const nextAuthDoc = {
    uid: authUser.uid,
    username: newUsername,
    authEmail,
    role,
    team,
    ...(role === 'leader' ? { teams: existingRenameTeams } : {}),
    childId,
    displayName: String(authUser.displayName || ''),
    active,
    createdAt: authUser.createdAt || new Date(),
    renamedFrom: oldUsername,
    renamedAt: new Date()
  };
  if (Array.isArray(authUser.devices)) nextAuthDoc.devices = authUser.devices;
  if (typeof authUser.deviceId === 'string') nextAuthDoc.deviceId = authUser.deviceId;
  if (typeof authUser.deviceLabel === 'string') nextAuthDoc.deviceLabel = authUser.deviceLabel;
  await fsSet(env, 'AuthUsers', newUsername, nextAuthDoc, false);
  if (role === 'child' && childId) await fsSet(env, 'Children', childId, { username: newUsername }, true);
  else if (role === 'leader') await fsSet(env, 'Leaders', authUser.uid, { username: newUsername }, true);
  await fsDelete(env, 'AuthUsers', oldUsername);
  return { authEmail, role, team, childId };
}

// --- Audit Logging & Rate Limiting ---
async function writeAuditLog(env, eventType, details = {}) {
  try {
    const safeDetails = {};
    for (const [k, v] of Object.entries(details || {})) {
      if (/(password|pin|secret|token|totp|key|authorization)/i.test(k)) continue;
      safeDetails[k] = typeof v === 'string' ? v.slice(0, 200) : v;
    }
    await fsAdd(env, 'AuditLogs', { eventType: String(eventType), ...safeDetails, timestamp: new Date() });
  } catch {}
}

async function checkAndConsumeRateLimit(env, bucketKey, maxAttempts = 5, windowMs = 15 * 60 * 1000, dryCheck = false) {
  const now = Date.now();
  const docKey = await sha256Hex(bucketKey);
  let entry = memRateLimits.get(docKey);
  if (!entry) {
    try {
      const persisted = await fsGet(env, 'AuthRateLimits', docKey);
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
    return { allowed: false, remaining: 0 };
  }
  if (!dryCheck) {
    entry.count += 1;
    memRateLimits.set(docKey, entry);
    try {
      await fsSet(env, 'AuthRateLimits', docKey, { count: entry.count, resetAt: entry.resetAt }, true);
    } catch {}
  }
  return { allowed: true, remaining: Math.max(0, maxAttempts - entry.count) };
}

async function resetRateLimit(env, bucketKey) {
  const docKey = await sha256Hex(bucketKey);
  memRateLimits.delete(docKey);
  try {
    await fsSet(env, 'AuthRateLimits', docKey, { count: 0, resetAt: 0 }, true);
  } catch {}
}

async function getSuperTotpSecretForUser(env, authUserDoc) {
  if (authUserDoc?.totpSecretId) {
    try {
      const secDoc = await fsGet(env, 'PrivateAdminSecrets', authUserDoc.totpSecretId);
      if (secDoc?.totpSecret) return String(secDoc.totpSecret).trim();
    } catch {}
  }
  if ((env.SUPER_ADMIN_TOTP_SECRET || '').trim()) return String(env.SUPER_ADMIN_TOTP_SECRET).trim();
  try {
    const globalSec = await fsGet(env, 'PrivateAdminSecrets', 'super_totp_default');
    if (globalSec?.totpSecret) return String(globalSec.totpSecret).trim();
  } catch {}
  return '';
}

async function authenticateCaller(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { error: jsonResponse({ ok: false, error: 'يجب تسجيل الدخول أولاً.' }, 401, request, env) };
  }
  const decoded = await verifyFirebaseIdToken(env, authHeader.slice(7).trim()).catch(() => null);
  if (!decoded) {
    return { error: jsonResponse({ ok: false, error: 'انتهت الجلسة أو الرمز غير صالح.' }, 401, request, env) };
  }
  const role = decoded.role;
  const active = decoded.active === true;
  const mfaVerified = decoded.mfaVerified === true;
  if (!active || !['child', 'leader', 'super'].includes(role)) {
    return { error: jsonResponse({ ok: false, error: 'الحساب غير مفعّل أو ليست له صلاحية.' }, 403, request, env) };
  }
  if (role === 'super' && !mfaVerified) {
    return { error: jsonResponse({ ok: false, error: 'يتطلب القائد الأعلى إتمام التحقق الثنائي (2FA).' }, 403, request, env) };
  }
  return {
    caller: {
      uid: decoded.sub || decoded.uid,
      username: decoded.username || '',
      role,
      team: String(decoded.team || ''),
      childId: String(decoded.childId || ''),
      active,
      mfaVerified
    }
  };
}

async function requireSuperWithStepUp(request, env, body = null) {
  const auth = await authenticateCaller(request, env);
  if (auth.error) return auth;
  const caller = auth.caller;
  if (caller.role !== 'super' || !caller.mfaVerified) {
    return { error: jsonResponse({ ok: false, error: 'متاح للقائد الأعلى فقط.' }, 403, request, env) };
  }
  const stepUpRaw = request.headers.get('X-Shine-StepUp') || body?.stepUpToken || '';
  const stepUp = await verifyServerJwt(env, stepUpRaw);
  if (!stepUp || stepUp.purpose !== 'super_step_up' || stepUp.uid !== caller.uid) {
    return {
      error: jsonResponse({
        ok: false,
        stepUpRequired: true,
        error: 'تتطلب هذه العملية الحساسة إعادة إدخال رمز التحقق الثنائي (2FA).'
      }, 403, request, env)
    };
  }
  return { caller };
}

async function readJsonBody(request, maxChars = 750000) {
  try {
    const text = await request.text();
    if (!text || text.length > maxChars) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const MAX_ACCOUNT_DEVICES = 5;

function normalizeAccountDevices(doc) {
  const list = Array.isArray(doc?.devices)
    ? doc.devices
        .filter((d) => d && typeof d.id === 'string' && d.id.trim().length >= 6)
        .map((d) => {
          const entry = {
            id: String(d.id).trim().slice(0, 128),
            label: String(d.label || 'جهاز مسجل').trim().slice(0, 80),
            boundAt: d.boundAt || d.lastLogin || null,
            lastLogin: d.lastLogin || d.boundAt || null,
            disabled: Boolean(d.disabled)
          };
          if (typeof d.fcmToken === 'string' && d.fcmToken.length >= 20 && d.fcmToken.length <= 512 && !/\s/.test(d.fcmToken)) {
            entry.fcmToken = d.fcmToken;
          }
          if (d.webPushUpdatedAt) {
            entry.webPushUpdatedAt = String(d.webPushUpdatedAt).slice(0, 64);
          }
          return entry;
        })
    : [];
  const legacyId = String(doc?.deviceId || '').trim().slice(0, 128);
  if (!list.length && legacyId.length >= 6) {
    list.push({
      id: legacyId,
      label: String(doc?.deviceLabel || 'جهاز مسجل').trim().slice(0, 80),
      boundAt: doc?.deviceBoundAt || doc?.lastLogin || new Date().toISOString(),
      lastLogin: doc?.lastLogin || doc?.deviceBoundAt || new Date().toISOString(),
      disabled: false
    });
  }
  return list;
}

function legacyDeviceFieldsFromList(devices) {
  const first = Array.isArray(devices) && devices.length ? devices[0] : null;
  return {
    deviceId: first ? first.id : '',
    deviceLabel: first ? first.label : ''
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildSecurityAndCorsHeaders(request, env) });
    }

    try {
      const sa = getServiceAccountConfig(env);
      const projectId = getActiveProjectId(env);
      const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
      const r2Configured = Boolean(
        String(env.CLOUDINARY_CLOUD_NAME || '').trim() &&
        String(env.CLOUDINARY_API_KEY || '').trim() &&
        String(env.CLOUDINARY_API_SECRET || '').trim()
      );

      // Health check
      if (request.method === 'GET' && (pathname === '/' || pathname === '/health')) {
        return jsonResponse({ ok: true, service: 'SHINE Secure Worker', configured: Boolean(sa), projectId, proofsConfigured: r2Configured }, 200, request, env);
      }

      // Public non-secret config
      if (request.method === 'GET' && pathname === '/api/public-config') {
        const apiKey = (env.FIREBASE_API_KEY || '').trim();
        const vapidKey = (env.FIREBASE_VAPID_KEY || '').trim();
        const cfgPayload = {
          ok: true,
          projectId,
          firebaseConfig: apiKey ? {
            apiKey,
            authDomain: env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
            projectId,
            storageBucket: env.FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
            messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID || '',
            appId: env.FIREBASE_APP_ID || ''
          } : null,
          vapidKeyConfigured: Boolean(vapidKey),
          proofsConfigured: r2Configured,
          maxProofBytes: MAX_PROOF_BYTES,
          dailyProofQuota: DAILY_CHILD_PROOF_QUOTA,
          super2faConfigured: Boolean((env.SUPER_ADMIN_TOTP_SECRET || '').trim())
        };
        if (vapidKey) cfgPayload.vapidKey = vapidKey;
        return jsonResponse(cfgPayload, 200, request, env);
      }

      // Authenticated bootstrap bundle for static/shared collections
      if (request.method === 'GET' && pathname === '/api/bootstrap') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const rawV = url.searchParams.get('v');
        const clientV = rawV !== null && rawV !== '' && /^\d+$/.test(rawV.trim()) ? Number(rawV.trim()) : null;
        const verDoc = await fsGet(env, 'Settings', 'AppDataVersion').catch(() => null);
        const parsedServerV = Number(verDoc?.v);
        const serverV = Number.isFinite(parsedServerV) && parsedServerV > 0 ? Math.floor(parsedServerV) : 1;
        if (clientV !== null && clientV === serverV) {
          return jsonResponse({ ok: true, unchanged: true, v: serverV }, 200, request, env);
        }
        const [tasks, storeItems, teamStoreItems, teams, levelConfigs] = await Promise.all([
          fsQuery(env, 'Tasks', [], 300),
          fsQuery(env, 'StoreItems', [], 200),
          fsQuery(env, 'TeamStoreItems', [], 200),
          fsQuery(env, 'Teams', [], 100),
          fsQuery(env, 'LevelConfigs', [], 100)
        ]);
        const teamsPublic = (teams || []).map(t => ({
          id: t.id,
          name: t.name || '',
          leaderName: t.leaderName || '',
          leaders: Array.isArray(t.leaders) ? t.leaders : [],
          primaryLeaderUid: t.primaryLeaderUid || ''
        }));
        return jsonResponse({
          ok: true,
          unchanged: false,
          v: serverV,
          tasks,
          storeItems,
          teamStoreItems,
          teams: teamsPublic,
          levelConfigs
        }, 200, request, env);
      }

      // Unified Login
      if (request.method === 'POST' && pathname === '/api/auth/login') {
        const genericFail = () => jsonResponse({ ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' }, 401, request, env);
        const body = (await readJsonBody(request, 8192)) || {};
        const username = normalizeUsername(body.username);
        const password = String(body.password ?? '');
        const totp = String(body.totp ?? '').trim();

        if (!isValidUsername(username) || !password || password.length > 128) {
          return jsonResponse({ ok: false, error: 'أدخل اسم مستخدم وكلمة مرور صالحين.' }, 400, request, env);
        }

        const ipKey = `login_ip:${clientIp}`;
        const userKey = `login_user:${username}`;
        const [ipCheck, userCheck] = await Promise.all([
          checkAndConsumeRateLimit(env, ipKey, 15, 15 * 60 * 1000, true),
          checkAndConsumeRateLimit(env, userKey, 5, 15 * 60 * 1000, true)
        ]);
        if (!ipCheck.allowed || !userCheck.allowed) {
          await writeAuditLog(env, 'auth_rate_limited', { username });
          return jsonResponse({ ok: false, locked: true, error: 'محاولات دخول متكررة. حاول بعد 15 دقيقة.' }, 429, request, env);
        }

        const consumeFail = async () => Promise.all([
          checkAndConsumeRateLimit(env, ipKey, 15, 15 * 60 * 1000, false),
          checkAndConsumeRateLimit(env, userKey, 5, 15 * 60 * 1000, false)
        ]);

        const authUser = await fsGet(env, 'AuthUsers', username);
        if (!authUser || authUser.active !== true || !['child', 'leader', 'super'].includes(authUser.role)) {
          await consumeFail();
          await writeAuditLog(env, 'login_failed_unknown_or_inactive', { username });
          return genericFail();
        }

        const authEmail = authUser.authEmail || `${username}@shine.local`;
        const verified = await verifyPasswordWithFirebase(env, authEmail, password).catch(() => null);
        if (!verified || !verified.uid) {
          await consumeFail();
          await writeAuditLog(env, 'login_failed_bad_password', { username });
          return genericFail();
        }

        const uid = verified.uid;
        let role = authUser.role;
        let team = String(authUser.team || '');
        let childId = String(authUser.childId || '');
        let displayName = String(authUser.displayName || username);

        let leaderTeams = [];
        if (role === 'child') {
          const childDoc = isValidFirestoreId(childId) ? await fsGet(env, 'Children', childId) : null;
          if (!childDoc || childDoc.active === false) {
            await consumeFail();
            return genericFail();
          }
          team = String(childDoc.team || '');
          displayName = String(childDoc.name || displayName);
        } else if (role === 'leader') {
          leaderTeams = Array.isArray(authUser.teams) && authUser.teams.length
            ? authUser.teams.map(t => String(t || '').trim()).filter(Boolean)
            : (team ? [team] : []);
          if (!leaderTeams.length) {
            await consumeFail();
            return genericFail();
          }
          team = leaderTeams[0];
          const reqDeviceId = String(body.deviceId || '').trim().slice(0, 128);
          const reqDeviceLabel = String(body.deviceLabel || 'جهاز').trim().slice(0, 80);
          if (reqDeviceId.length >= 6) {
            const devices = normalizeAccountDevices(authUser);
            const idx = devices.findIndex((d) => d.id === reqDeviceId);
            const nowIso = new Date().toISOString();
            if (idx >= 0) {
              if (devices[idx].disabled) {
                return jsonResponse({ ok: false, allowed: false, deviceDisabled: true, error: 'الجهاز ده موقوف. كلّم القائد الأعلى.' }, 403, request, env);
              }
              devices[idx].lastLogin = nowIso;
              if (reqDeviceLabel && !devices[idx].label) devices[idx].label = reqDeviceLabel;
            } else if (devices.length >= 1) {
              return jsonResponse({
                ok: false,
                allowed: false,
                deviceLocked: true,
                error: 'الحساب مفتوح على جهاز تاني. ابعت طلب للقائد الأعلى عشان يفتحه على الجهاز ده.',
                oldDeviceLabel: devices[0]?.label || 'أجهزة مسجلة',
                myDeviceId: reqDeviceId,
                myDeviceLabel: reqDeviceLabel
              }, 403, request, env);
            } else {
              devices.push({ id: reqDeviceId, label: reqDeviceLabel, boundAt: nowIso, lastLogin: nowIso, disabled: false });
            }
            const legacy = legacyDeviceFieldsFromList(devices);
            await fsSet(env, 'AuthUsers', username, { devices, ...legacy }, true);
          }
        } else if (role === 'super') {
          team = 'All';
          const secret = await getSuperTotpSecretForUser(env, authUser);
          if (!secret) {
            return jsonResponse({ ok: false, twoFactorConfigured: false, error: 'التحقق الثنائي (TOTP 2FA) غير مضبوط على الخادم.' }, 503, request, env);
          }
          if (!totp) {
            const challengeToken = await signServerJwt(env, {
              purpose: 'super_login_2fa',
              uid,
              username,
              displayName,
              jti: crypto.randomUUID(),
              exp: Date.now() + 5 * 60 * 1000
            });
            return jsonResponse({ ok: true, requires2FA: true, challengeToken }, 200, request, env);
          }
          if (!(await verifyTotpWithAntiReplay(uid, secret, totp))) {
            await consumeFail();
            await writeAuditLog(env, 'super_2fa_failed', { username, uid });
            return jsonResponse({ ok: false, error: 'رمز التحقق الثنائي غير صحيح.' }, 401, request, env);
          }
        }

        const claims = { role, team, childId, active: true, mfaVerified: role === 'super', username };
        await updateFirebaseAuthUser(env, uid, { customClaims: claims });
        const customToken = await createFirebaseCustomToken(env, uid, claims);
        await Promise.all([resetRateLimit(env, ipKey), resetRateLimit(env, userKey)]);

        const payload = { ok: true, customToken, role, team, childId, displayName, username };
        if (role === 'leader') {
          payload.teams = Array.isArray(authUser.teams) && authUser.teams.length ? authUser.teams : (authUser.team ? [authUser.team] : []);
        }
        if (role === 'super') {
          payload.stepUpToken = await signServerJwt(env, { purpose: 'super_step_up', uid, exp: Date.now() + 5 * 60 * 1000 });
        }
        await writeAuditLog(env, 'login_success', { username, uid, role, team });
        return jsonResponse(payload, 200, request, env);
      }

      // Super 2FA challenge verification
      if (request.method === 'POST' && pathname === '/api/auth/verify-2fa') {
        const body = (await readJsonBody(request, 8192)) || {};
        const challenge = await verifyServerJwt(env, body.challengeToken);
        const totp = String(body.totp ?? '').trim();
        if (!challenge || challenge.purpose !== 'super_login_2fa' || !challenge.username) {
          return jsonResponse({ ok: false, error: 'انتهت جلسة التحقق.' }, 401, request, env);
        }
        const limitKey = `totp:${challenge.uid}:${clientIp}`;
        const rl = await checkAndConsumeRateLimit(env, limitKey, 5, 10 * 60 * 1000, true);
        if (!rl.allowed) return jsonResponse({ ok: false, locked: true, error: 'محاولات 2FA كثيرة.' }, 429, request, env);

        const authUser = await fsGet(env, 'AuthUsers', challenge.username);
        if (!authUser || authUser.active !== true || authUser.role !== 'super') {
          return jsonResponse({ ok: false, error: 'الحساب غير مفعّل.' }, 403, request, env);
        }
        const secret = await getSuperTotpSecretForUser(env, authUser);
        if (!secret) return jsonResponse({ ok: false, error: '2FA غير مضبوط.' }, 503, request, env);
        if (!(await verifyTotpWithAntiReplay(challenge.uid, secret, totp))) {
          await checkAndConsumeRateLimit(env, limitKey, 5, 10 * 60 * 1000, false);
          return jsonResponse({ ok: false, error: 'رمز التحقق الثنائي غير صحيح.' }, 401, request, env);
        }
        await resetRateLimit(env, limitKey);
        const claims = { role: 'super', team: 'All', childId: '', active: true, mfaVerified: true, username: challenge.username };
        await updateFirebaseAuthUser(env, challenge.uid, { customClaims: claims });
        const customToken = await createFirebaseCustomToken(env, challenge.uid, claims);
        const stepUpToken = await signServerJwt(env, { purpose: 'super_step_up', uid: challenge.uid, exp: Date.now() + 5 * 60 * 1000 });
        await writeAuditLog(env, 'login_success_2fa', { username: challenge.username, uid: challenge.uid });
        return jsonResponse({ ok: true, customToken, stepUpToken, role: 'super', team: 'All', displayName: challenge.displayName || 'القائد الأعلى', username: challenge.username }, 200, request, env);
      }

      // Super Step-Up 2FA
      if (request.method === 'POST' && pathname === '/api/auth/step-up-2fa') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'super') return jsonResponse({ ok: false, error: 'متاح للقائد الأعلى فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 4096)) || {};
        const limitKey = `stepup:${caller.uid}:${clientIp}`;
        const rl = await checkAndConsumeRateLimit(env, limitKey, 5, 10 * 60 * 1000, true);
        if (!rl.allowed) return jsonResponse({ ok: false, error: 'محاولات 2FA كثيرة.' }, 429, request, env);
        const authUser = caller.username ? await fsGet(env, 'AuthUsers', caller.username) : null;
        const secret = await getSuperTotpSecretForUser(env, authUser);
        if (!secret) return jsonResponse({ ok: false, error: 'التحقق الثنائي غير مضبوط.' }, 503, request, env);
        if (!(await verifyTotpWithAntiReplay(caller.uid, secret, body.totp))) {
          await checkAndConsumeRateLimit(env, limitKey, 5, 10 * 60 * 1000, false);
          return jsonResponse({ ok: false, error: 'رمز التحقق غير صحيح.' }, 401, request, env);
        }
        await resetRateLimit(env, limitKey);
        const stepUpToken = await signServerJwt(env, { purpose: 'super_step_up', uid: caller.uid, exp: Date.now() + 5 * 60 * 1000 });
        await writeAuditLog(env, 'super_stepup_verified', { uid: caller.uid, username: caller.username });
        return jsonResponse({ ok: true, stepUpToken, expiresInSec: 300 }, 200, request, env);
      }

      // Change password
      if (request.method === 'POST' && pathname === '/api/auth/change-password') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        const body = (await readJsonBody(request, 8192)) || {};
        const currentPassword = String(body.currentPassword ?? '');
        const newPassword = String(body.newPassword ?? '');
        const pwdErr = validatePasswordStrength(newPassword, caller.username);
        if (!currentPassword || pwdErr) return jsonResponse({ ok: false, error: pwdErr || 'كلمة المرور مطلوبة.' }, 400, request, env);
        const authUser = await fsGet(env, 'AuthUsers', caller.username);
        if (!authUser || authUser.active !== true) return jsonResponse({ ok: false, error: 'الحساب غير مفعّل.' }, 403, request, env);
        const verified = await verifyPasswordWithFirebase(env, authUser.authEmail || `${caller.username}@shine.local`, currentPassword).catch(() => null);
        if (!verified) return jsonResponse({ ok: false, error: 'كلمة المرور الحالية غير صحيحة.' }, 401, request, env);
        await updateFirebaseAuthUser(env, caller.uid, { password: newPassword, revokeTokens: true });
        await writeAuditLog(env, 'password_changed', { uid: caller.uid, username: caller.username, role: caller.role });
        return jsonResponse({ ok: true }, 200, request, env);
      }

      // Admin create user
      if (request.method === 'POST' && pathname === '/api/admin/users/create') {
        const body = (await readJsonBody(request, 16384)) || {};
        const guard = await requireSuperWithStepUp(request, env, body);
        if (guard.error) return guard.error;
        const username = normalizeUsername(body.username);
        const password = String(body.password ?? '');
        const role = body.role;
        const displayName = String(body.displayName || '').trim().slice(0, 80);
        const rawTeamsInput = Array.isArray(body.teams)
          ? [...new Set(body.teams.map(t => String(t || '').trim().slice(0, 80)).filter(Boolean))].slice(0, 20)
          : [];
        const singleTeamInput = String(body.team || '').trim().slice(0, 80);
        const teams = role === 'leader'
          ? (rawTeamsInput.length ? rawTeamsInput : (singleTeamInput ? [singleTeamInput] : []))
          : [];
        const team = role === 'leader' ? (teams[0] || '') : singleTeamInput;
        if (!isValidUsername(username) || !['child', 'leader'].includes(role) || !displayName) {
          return jsonResponse({ ok: false, error: 'بيانات الحساب غير صالحة.' }, 400, request, env);
        }
        if (role === 'leader' && !team) return jsonResponse({ ok: false, error: 'الفريق مطلوب للقائد.' }, 400, request, env);
        const pwdErr = validatePasswordStrength(password, username);
        if (pwdErr) return jsonResponse({ ok: false, error: pwdErr }, 400, request, env);
        if (await fsGet(env, 'AuthUsers', username)) return jsonResponse({ ok: false, error: 'اسم المستخدم مستخدم بالفعل.' }, 409, request, env);

        const authEmail = `${username}@shine.local`;
        const created = await createFirebaseAuthUser(env, { email: authEmail, password, displayName });
        const uid = created.uid;
        let childId = '';
        if (role === 'child') {
          childId = `child_${uid}`;
          await fsSet(env, 'Children', childId, {
            uid, username, name: displayName, team,
            dob: String(body.dob || '').trim().slice(0, 30),
            phone: String(body.phone || '').trim().slice(0, 30),
            address: String(body.address || '').trim().slice(0, 120),
            xp: 0, coins: 0, active: true, deviceId: '', deviceLabel: '', devices: [], createdAt: new Date()
          }, false);
          await fsSet(env, 'LeaderboardPublic', childId, { name: displayName, team, xp: 0 }, false);
        } else {
          await fsSet(env, 'Leaders', uid, { uid, username, name: displayName, team, teams, active: true, createdAt: new Date() }, false);
        }
        const claims = { role, team, childId, active: true, mfaVerified: false, username };
        await updateFirebaseAuthUser(env, uid, { customClaims: claims });
        await fsSet(env, 'AuthUsers', username, { uid, username, authEmail, role, team, ...(role === 'leader' ? { teams } : {}), childId, displayName, active: true, deviceId: '', deviceLabel: '', devices: [], createdAt: new Date() }, false);
        await writeAuditLog(env, 'admin_user_created', { actorUid: guard.caller.uid, targetUsername: username, targetRole: role, targetTeam: team, childId });
        return jsonResponse({ ok: true, uid, childId, username, role, team, ...(role === 'leader' ? { teams } : {}) }, 200, request, env);
      }

      // Admin update user
      if (request.method === 'POST' && pathname === '/api/admin/users/update') {
        const body = (await readJsonBody(request, 16384)) || {};
        const guard = await requireSuperWithStepUp(request, env, body);
        if (guard.error) return guard.error;
        const username = normalizeUsername(body.username);
        if (!isValidUsername(username)) return jsonResponse({ ok: false, error: 'اسم المستخدم غير صالح.' }, 400, request, env);
        const authUser = await fsGet(env, 'AuthUsers', username);
        if (!authUser || !authUser.uid) return jsonResponse({ ok: false, error: 'المستخدم غير موجود.' }, 404, request, env);
        if (authUser.role === 'super') return jsonResponse({ ok: false, error: 'لا يمكن تعديل القائد الأعلى.' }, 403, request, env);

        const nextActive = typeof body.active === 'boolean' ? body.active : authUser.active === true;
        const nextRole = ['child', 'leader'].includes(body.role) ? body.role : authUser.role;
        const existingLeaderTeams = Array.isArray(authUser.teams) && authUser.teams.length
          ? authUser.teams.map(t => String(t || '').trim()).filter(Boolean)
          : (authUser.team ? [String(authUser.team).trim()] : []);
        const rawNextTeams = Array.isArray(body.teams)
          ? [...new Set(body.teams.map(t => String(t || '').trim().slice(0, 80)).filter(Boolean))].slice(0, 20)
          : null;
        const nextTeams = nextRole === 'leader'
          ? (rawNextTeams !== null
            ? (rawNextTeams.length ? rawNextTeams : (body.team !== undefined && String(body.team).trim() ? [String(body.team).trim().slice(0, 80)] : existingLeaderTeams))
            : (body.team !== undefined ? (String(body.team).trim() ? [String(body.team).trim().slice(0, 80)] : []) : existingLeaderTeams))
          : [];
        const nextTeam = nextRole === 'leader'
          ? (nextTeams[0] || '')
          : (body.team !== undefined ? String(body.team).trim().slice(0, 80) : String(authUser.team || ''));
        const nextName = body.displayName !== undefined ? String(body.displayName).trim().slice(0, 80) : String(authUser.displayName || '');
        if (nextRole === 'leader' && !nextTeam) {
          return jsonResponse({ ok: false, error: 'الفريق مطلوب للقائد.' }, 400, request, env);
        }
        await updateFirebaseAuthUser(env, authUser.uid, {
          customClaims: { role: nextRole, team: nextTeam, childId: String(authUser.childId || ''), active: nextActive, mfaVerified: false, username },
          disabled: !nextActive, revokeTokens: !nextActive, displayName: nextName
        });
        await fsSet(env, 'AuthUsers', username, { role: nextRole, team: nextTeam, ...(nextRole === 'leader' ? { teams: nextTeams } : {}), displayName: nextName, active: nextActive, updatedAt: new Date() }, true);
        if (nextRole === 'child' && authUser.childId) {
          const patch = { team: nextTeam, active: nextActive, name: nextName };
          if (body.phone !== undefined) patch.phone = String(body.phone).trim().slice(0, 30);
          if (body.address !== undefined) patch.address = String(body.address).trim().slice(0, 120);
          if (body.dob !== undefined) patch.dob = String(body.dob).trim().slice(0, 30);
          await fsSet(env, 'Children', authUser.childId, patch, true);
          await fsSet(env, 'LeaderboardPublic', authUser.childId, { name: nextName, team: nextTeam }, true);
        } else if (nextRole === 'leader') {
          await fsSet(env, 'Leaders', authUser.uid, { name: nextName, team: nextTeam, teams: nextTeams, active: nextActive }, true);
        }
        await writeAuditLog(env, 'admin_user_updated', { actorUid: guard.caller.uid, targetUsername: username, targetRole: nextRole, targetTeam: nextTeam, active: nextActive });
        return jsonResponse({ ok: true }, 200, request, env);
      }

      if (request.method === 'POST' && pathname === '/api/admin/users/rename') {
        const body = (await readJsonBody(request, 8192)) || {};
        const guard = await requireSuperWithStepUp(request, env, body);
        if (guard.error) return guard.error;
        const oldUsername = normalizeUsername(body.oldUsername);
        const newUsername = normalizeUsername(body.newUsername);
        if (!isValidUsername(oldUsername) || !isValidUsername(newUsername)) return jsonResponse({ ok: false, error: 'اسم المستخدم غير صالح.' }, 400, request, env);
        if (oldUsername === newUsername) return jsonResponse({ ok: false, error: 'الاسم الجديد هو نفسه القديم.' }, 400, request, env);
        const authUser = await fsGet(env, 'AuthUsers', oldUsername);
        if (!authUser || !authUser.uid) return jsonResponse({ ok: false, error: 'المستخدم غير موجود.' }, 404, request, env);
        if (authUser.role === 'super') return jsonResponse({ ok: false, error: 'لا يمكن تعديل القائد الأعلى.' }, 403, request, env);
        if (await fsGet(env, 'AuthUsers', newUsername)) return jsonResponse({ ok: false, error: 'اسم المستخدم ده مستخدم بالفعل.' }, 409, request, env);
        const { authEmail } = await renameAuthUser(env, authUser, oldUsername, newUsername);
        await writeAuditLog(env, 'admin_username_renamed', { actorUid: guard.caller.uid, oldUsername, newUsername, uid: authUser.uid });
        return jsonResponse({ ok: true, username: newUsername, authEmail }, 200, request, env);
      }

      // Admin recover user
      if (request.method === 'POST' && pathname === '/api/admin/users/recover') {
        const body = (await readJsonBody(request, 8192)) || {};
        const guard = await requireSuperWithStepUp(request, env, body);
        if (guard.error) return guard.error;
        const username = normalizeUsername(body.username);
        const tempPassword = String(body.tempPassword ?? '');
        const unlockDevice = Boolean(body.unlockDevice);
        const pwdErr = validatePasswordStrength(tempPassword, username);
        if (!isValidUsername(username) || pwdErr) return jsonResponse({ ok: false, error: pwdErr || 'بيانات غير صالحة.' }, 400, request, env);
        const authUser = await fsGet(env, 'AuthUsers', username);
        if (!authUser || !authUser.uid) return jsonResponse({ ok: false, error: 'الحساب غير موجود.' }, 404, request, env);
        await updateFirebaseAuthUser(env, authUser.uid, { password: tempPassword, revokeTokens: true });
        let topicUnsubscribe = null;
        if (unlockDevice && authUser.childId) {
          const prevChildDoc = await fsGet(env, 'Children', authUser.childId).catch(() => null);
          const prevTokens = prevChildDoc ? [
            ...normalizeAccountDevices(prevChildDoc).map(d => d.fcmToken),
            prevChildDoc.fcmToken
          ] : [];
          await fsSet(env, 'Children', authUser.childId, { deviceId: '', deviceLabel: '', devices: [], deviceUnlockedAt: new Date() }, true);
          if (prevTokens.some(Boolean)) {
            topicUnsubscribe = await unsubscribeChildTokensFromTopics(env, prevChildDoc, prevTokens);
          }
        }
        await writeAuditLog(env, 'admin_user_recovered', { actorUid: guard.caller.uid, targetUsername: username, unlockDevice, ...(topicUnsubscribe ? { topicUnsubscribe } : {}) });
        return jsonResponse({ ok: true }, 200, request, env);
      }

      // Admin resolve device requests
      if (request.method === 'POST' && pathname === '/api/admin/device-requests/resolve') {
        const body = (await readJsonBody(request, 8192)) || {};
        const guard = await requireSuperWithStepUp(request, env, body);
        if (guard.error) return guard.error;
        const action = body.action;
        if (!['approve', 'reject', 'unlock-direct'].includes(action)) return jsonResponse({ ok: false, error: 'إجراء غير صالح.' }, 400, request, env);
        if (action === 'unlock-direct') {
          const childId = String(body.childId || '').trim();
          if (!isValidFirestoreId(childId)) return jsonResponse({ ok: false, error: 'معرف الطفل غير صالح.' }, 400, request, env);
          const prevChildDoc = await fsGet(env, 'Children', childId).catch(() => null);
          const prevTokens = prevChildDoc ? [
            ...normalizeAccountDevices(prevChildDoc).map(d => d.fcmToken),
            prevChildDoc.fcmToken
          ] : [];
          await fsSet(env, 'Children', childId, { deviceId: '', deviceLabel: '', devices: [], deviceUnlockedAt: new Date() }, true);
          const topicUnsubscribe = prevTokens.some(Boolean)
            ? await unsubscribeChildTokensFromTopics(env, prevChildDoc, prevTokens)
            : null;
          await writeAuditLog(env, 'device_unlocked_direct', { actorUid: guard.caller.uid, childId, ...(topicUnsubscribe ? { topicUnsubscribe } : {}) });
          return jsonResponse({ ok: true }, 200, request, env);
        }
        const requestId = String(body.requestId || '').trim();
        if (!isValidFirestoreId(requestId)) return jsonResponse({ ok: false, error: 'معرف الطلب غير صالح.' }, 400, request, env);
        const reqDoc = await fsGet(env, 'DeviceRequests', requestId);
        if (!reqDoc) return jsonResponse({ ok: false, error: 'الطلب غير موجود.' }, 404, request, env);
        let topicUnsubscribe = null;
        let droppedDeviceId = '';
        let addedDevice = false;
        if (action === 'approve') {
          const prevChildDoc = await fsGet(env, 'Children', reqDoc.childId).catch(() => null);
          if (!prevChildDoc) return jsonResponse({ ok: false, error: 'الحساب غير موجود.' }, 404, request, env);
          const devices = normalizeAccountDevices(prevChildDoc);
          const newDeviceId = String(reqDoc.newDeviceId || '').trim().slice(0, 128);
          const newDeviceLabel = String(reqDoc.newDeviceLabel || 'جهاز مسجل').trim().slice(0, 80);
          const nowIso = new Date().toISOString();
          const updateFields = { deviceUnlockedAt: new Date() };
          if (newDeviceId.length >= 6 && !devices.some((d) => d.id === newDeviceId)) {
            if (devices.length >= MAX_ACCOUNT_DEVICES) {
              let oldestIdx = 0;
              let oldestTime = Infinity;
              devices.forEach((d, i) => {
                const parsed = Date.parse(d.boundAt || d.lastLogin || '');
                const t = Number.isFinite(parsed) ? parsed : 0;
                if (t < oldestTime) {
                  oldestTime = t;
                  oldestIdx = i;
                }
              });
              const [dropped] = devices.splice(oldestIdx, 1);
              if (dropped) {
                droppedDeviceId = dropped.id || '';
                const droppedToken = typeof dropped.fcmToken === 'string' ? dropped.fcmToken.trim() : '';
                const stillUsed = droppedToken && devices.some((d) => !d.disabled && typeof d.fcmToken === 'string' && d.fcmToken.trim() === droppedToken);
                if (droppedToken && !stillUsed) {
                  topicUnsubscribe = await unsubscribeChildTokensFromTopics(env, prevChildDoc, [droppedToken]);
                }
              }
            }
            devices.push({ id: newDeviceId, label: newDeviceLabel || 'جهاز مسجل', boundAt: nowIso, lastLogin: nowIso, disabled: false });
            addedDevice = true;
          }
          updateFields.devices = devices;
          if (!String(prevChildDoc.deviceId || '').trim() && newDeviceId.length >= 6) {
            updateFields.deviceId = newDeviceId;
          }
          if (!String(prevChildDoc.deviceLabel || '').trim() && newDeviceId.length >= 6) {
            updateFields.deviceLabel = newDeviceLabel || 'جهاز مسجل';
          }
          await fsSet(env, 'Children', reqDoc.childId, updateFields, true);
          await fsSet(env, 'DeviceRequests', requestId, { status: 'approved', resolvedAt: new Date() }, true);
          await fsAdd(env, 'Notifications', { childId: reqDoc.childId, message: 'تمت الموافقة على طلب فتح حسابك على الجهاز الجديد! 🔓📱', read: false, timestamp: new Date() });
        } else {
          await fsSet(env, 'DeviceRequests', requestId, { status: 'rejected', resolvedAt: new Date() }, true);
        }
        await writeAuditLog(env, `device_request_${action}`, {
          actorUid: guard.caller.uid,
          requestId,
          childId: reqDoc.childId,
          ...(action === 'approve' ? { addedDevice, ...(droppedDeviceId ? { droppedDeviceId } : {}) } : {}),
          ...(topicUnsubscribe ? { topicUnsubscribe } : {})
        });
        return jsonResponse({ ok: true }, 200, request, env);
      }

      // Admin resolve account-change requests (username/password)
      if (request.method === 'POST' && pathname === '/api/admin/account-requests/resolve') {
        const body = (await readJsonBody(request, 8192)) || {};
        const guard = await requireSuperWithStepUp(request, env, body);
        if (guard.error) return guard.error;
        const action = body.action;
        if (!['approve', 'reject'].includes(action)) {
          return jsonResponse({ ok: false, error: 'إجراء غير صالح.' }, 400, request, env);
        }
        const requestId = String(body.requestId || '').trim();
        if (!isValidFirestoreId(requestId)) {
          return jsonResponse({ ok: false, error: 'معرف الطلب غير صالح.' }, 400, request, env);
        }
        const reqDoc = await fsGet(env, 'AccountRequests', requestId);
        if (!reqDoc) {
          return jsonResponse({ ok: false, error: 'الطلب غير موجود.' }, 404, request, env);
        }
        if (reqDoc.status && reqDoc.status !== 'pending') {
          return jsonResponse({ ok: false, error: 'الطلب تمت مراجعته بالفعل.' }, 409, request, env);
        }
        const oldUsername = normalizeUsername(reqDoc.username);
        const requestedNewUsername = normalizeUsername(reqDoc.newUsername || '');
        const requestedNewPassword = String(reqDoc.newPassword ?? '');
        const wantsRename = Boolean(requestedNewUsername && requestedNewUsername !== oldUsername);
        const wantsPassword = Boolean(requestedNewPassword);

        if (action === 'reject') {
          await fsSet(env, 'AccountRequests', requestId, { status: 'rejected', newPassword: '', resolvedAt: new Date() }, true);
          const rejectMsg = 'تم رفض طلب تغيير بيانات الدخول. تواصل مع القائد الأعلى لو محتاج مساعدة.';
          try {
            if (reqDoc.role === 'child' && reqDoc.childId) {
              await fsAdd(env, 'Notifications', { childId: String(reqDoc.childId), message: rejectMsg, read: false, timestamp: new Date() });
            } else if (reqDoc.role === 'leader') {
              const leaderAuth = isValidUsername(oldUsername) ? await fsGet(env, 'AuthUsers', oldUsername).catch(() => null) : null;
              const teamName = String(leaderAuth?.team || (Array.isArray(leaderAuth?.teams) && leaderAuth.teams[0]) || (reqDoc.team && String(reqDoc.team).split('،')[0].trim()) || 'All');
              await fsAdd(env, 'LeaderNotifications', { message: `${rejectMsg} (${oldUsername})`, teamName, targetUsername: oldUsername, read: false, timestamp: new Date() });
            }
          } catch {}
          await writeAuditLog(env, 'account_request_rejected', {
            actorUid: guard.caller.uid,
            requestId,
            username: oldUsername,
            role: String(reqDoc.role || '')
          });
          return jsonResponse({ ok: true, action: 'reject' }, 200, request, env);
        }

        if (!wantsRename && !wantsPassword) {
          return jsonResponse({ ok: false, error: 'الطلب لا يحتوي على تغيير صالح.' }, 400, request, env);
        }
        if (!isValidUsername(oldUsername)) {
          return jsonResponse({ ok: false, error: 'اسم المستخدم الحالي غير صالح.' }, 400, request, env);
        }
        const authUser = await fsGet(env, 'AuthUsers', oldUsername);
        if (!authUser || !authUser.uid) {
          return jsonResponse({ ok: false, error: 'الحساب غير موجود.' }, 404, request, env);
        }
        if (authUser.role === 'super') {
          return jsonResponse({ ok: false, error: 'لا يمكن تعديل حساب القائد الأعلى.' }, 403, request, env);
        }
        const finalUsername = wantsRename ? requestedNewUsername : oldUsername;
        if (wantsRename) {
          if (!isValidUsername(requestedNewUsername)) {
            return jsonResponse({ ok: false, error: 'اسم المستخدم الجديد غير صالح.' }, 400, request, env);
          }
          if (await fsGet(env, 'AuthUsers', requestedNewUsername)) {
            return jsonResponse({ ok: false, error: 'اسم المستخدم الجديد مستخدم بالفعل.' }, 409, request, env);
          }
        }
        if (wantsPassword) {
          const pwdErr = validateAccountRequestPassword(requestedNewPassword, finalUsername);
          if (pwdErr) {
            return jsonResponse({ ok: false, error: pwdErr }, 400, request, env);
          }
        }

        if (wantsRename) {
          await renameAuthUser(env, authUser, oldUsername, requestedNewUsername, wantsPassword ? { password: requestedNewPassword } : {});
        } else {
          await updateFirebaseAuthUser(env, authUser.uid, { password: requestedNewPassword, revokeTokens: true });
        }

        await fsSet(env, 'AccountRequests', requestId, { status: 'approved', newPassword: '', resolvedAt: new Date() }, true);

        const approveMsg = wantsRename && wantsPassword
          ? `تمت الموافقة على طلب تغيير بيانات الدخول! اسم المستخدم الجديد: @${finalUsername} وتم تحديث كلمة المرور. يرجى تسجيل الدخول بالبيانات الجديدة.`
          : wantsRename
            ? `تمت الموافقة على طلب تغيير بيانات الدخول! اسم المستخدم الجديد: @${finalUsername}. يرجى تسجيل الدخول به.`
            : 'تمت الموافقة على طلب تغيير بيانات الدخول وتم تحديث كلمة المرور! يرجى تسجيل الدخول بكلمة المرور الجديدة.';
        try {
          if (authUser.role === 'child' && authUser.childId) {
            await fsAdd(env, 'Notifications', { childId: String(authUser.childId), message: approveMsg, read: false, timestamp: new Date() });
          } else if (authUser.role === 'leader') {
            const leaderTeam = String(authUser.team || (Array.isArray(authUser.teams) && authUser.teams[0]) || 'All');
            await fsAdd(env, 'LeaderNotifications', { message: approveMsg, teamName: leaderTeam, targetUsername: finalUsername, read: false, timestamp: new Date() });
          }
        } catch {}

        await writeAuditLog(env, 'account_request_approved', {
          actorUid: guard.caller.uid,
          requestId,
          oldUsername,
          newUsername: finalUsername,
          role: String(authUser.role || ''),
          changedUsername: wantsRename,
          changedPassword: wantsPassword
        });

        return jsonResponse({
          ok: true,
          action: 'approve',
          username: finalUsername,
          oldUsername,
          role: String(authUser.role || ''),
          name: String(authUser.displayName || reqDoc.name || finalUsername),
          changedUsername: wantsRename,
          changedPassword: wantsPassword
        }, 200, request, env);
      }

      // Admin audit logs
      if (request.method === 'GET' && pathname === '/api/admin/audit-logs') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        if (auth.caller.role !== 'super') return jsonResponse({ ok: false, error: 'متاح للقائد الأعلى فقط.' }, 403, request, env);
        const logs = await fsQuery(env, 'AuditLogs', [], 100);
        logs.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
        return jsonResponse({ ok: true, logs }, 200, request, env);
      }

      // Admin list child or leader devices
      if (request.method === 'GET' && pathname === '/api/admin/devices/list') {
        const guard = await requireSuperWithStepUp(request, env, null);
        if (guard.error) return guard.error;
        const sanitizeDevicesForAdmin = (list) => list.map(({ fcmToken, ...rest }) => ({
          ...rest,
          hasWebPush: Boolean(fcmToken)
        }));
        const rawUsername = String(url.searchParams.get('username') || '').trim();
        if (rawUsername) {
          const username = normalizeUsername(rawUsername);
          if (!isValidUsername(username)) return jsonResponse({ ok: false, error: 'اسم المستخدم غير صالح.' }, 400, request, env);
          const authUser = await fsGet(env, 'AuthUsers', username);
          if (!authUser) return jsonResponse({ ok: false, error: 'الحساب غير موجود.' }, 404, request, env);
          if (authUser.role === 'super') return jsonResponse({ ok: false, error: 'ممنوع أي إجراء على حساب القائد الأعلى.' }, 403, request, env);
          if (authUser.role !== 'leader') return jsonResponse({ ok: false, error: 'هذا المعامل مخصص لحسابات القادة فقط.' }, 400, request, env);
          const devices = sanitizeDevicesForAdmin(normalizeAccountDevices(authUser));
          return jsonResponse({ ok: true, username, devices }, 200, request, env);
        }
        const childId = String(url.searchParams.get('childId') || '').trim();
        if (!isValidFirestoreId(childId)) return jsonResponse({ ok: false, error: 'معرف الطفل غير صالح.' }, 400, request, env);
        const childDoc = await fsGet(env, 'Children', childId);
        if (!childDoc) return jsonResponse({ ok: false, error: 'الطفل غير موجود.' }, 404, request, env);
        const devices = sanitizeDevicesForAdmin(normalizeAccountDevices(childDoc));
        return jsonResponse({ ok: true, childId, devices }, 200, request, env);
      }

      // Admin toggle single device disabled status (child or leader) or reset all leader devices
      if (request.method === 'POST' && pathname === '/api/admin/devices/toggle') {
        const body = (await readJsonBody(request, 4096)) || {};
        const guard = await requireSuperWithStepUp(request, env, body);
        if (guard.error) return guard.error;
        const sanitizeDevicesForAdmin = (list) => list.map(({ fcmToken, ...rest }) => ({
          ...rest,
          hasWebPush: Boolean(fcmToken)
        }));
        const resetAll = Boolean(body.resetAll);
        const rawUsername = String(body.username || '').trim();
        if (rawUsername) {
          const username = normalizeUsername(rawUsername);
          if (!isValidUsername(username)) return jsonResponse({ ok: false, error: 'اسم المستخدم غير صالح.' }, 400, request, env);
          const authUser = await fsGet(env, 'AuthUsers', username);
          if (!authUser) return jsonResponse({ ok: false, error: 'الحساب غير موجود.' }, 404, request, env);
          if (authUser.role === 'super') return jsonResponse({ ok: false, error: 'ممنوع أي إجراء على حساب القائد الأعلى.' }, 403, request, env);
          if (authUser.role !== 'leader') return jsonResponse({ ok: false, error: 'هذا المعامل مخصص لحسابات القادة فقط.' }, 400, request, env);
          if (resetAll) {
            await fsSet(env, 'AuthUsers', username, { devices: [], deviceId: '', deviceLabel: '' }, true);
            await writeAuditLog(env, 'admin_leader_devices_reset', { actorUid: guard.caller.uid, username });
            return jsonResponse({ ok: true, username, devices: [] }, 200, request, env);
          }
          const deviceId = String(body.deviceId || '').trim().slice(0, 128);
          const disabled = Boolean(body.disabled);
          if (deviceId.length < 6) return jsonResponse({ ok: false, error: 'بيانات الجهاز غير صالحة.' }, 400, request, env);
          const devices = normalizeAccountDevices(authUser);
          const idx = devices.findIndex((d) => d.id === deviceId);
          if (idx < 0) return jsonResponse({ ok: false, error: 'الجهاز غير موجود في قائمة الحساب.' }, 404, request, env);
          devices[idx].disabled = disabled;
          const legacy = legacyDeviceFieldsFromList(devices);
          await fsSet(env, 'AuthUsers', username, { devices, ...legacy }, true);
          await writeAuditLog(env, 'admin_device_toggled', { actorUid: guard.caller.uid, username, targetRole: 'leader', deviceId, disabled });
          return jsonResponse({ ok: true, username, devices: sanitizeDevicesForAdmin(devices) }, 200, request, env);
        }
        const childId = String(body.childId || '').trim();
        const deviceId = String(body.deviceId || '').trim().slice(0, 128);
        const disabled = Boolean(body.disabled);
        if (!isValidFirestoreId(childId) || deviceId.length < 6) {
          return jsonResponse({ ok: false, error: 'بيانات الجهاز غير صالحة.' }, 400, request, env);
        }
        const childDoc = await fsGet(env, 'Children', childId);
        if (!childDoc) return jsonResponse({ ok: false, error: 'الطفل غير موجود.' }, 404, request, env);
        const devices = normalizeAccountDevices(childDoc);
        const idx = devices.findIndex((d) => d.id === deviceId);
        if (idx < 0) return jsonResponse({ ok: false, error: 'الجهاز غير موجود في قائمة الحساب.' }, 404, request, env);
        devices[idx].disabled = disabled;
        const legacy = legacyDeviceFieldsFromList(devices);
        await fsSet(env, 'Children', childId, { devices, ...legacy }, true);
        let topicUnsubscribe = null;
        if (disabled) {
          const targetToken = typeof devices[idx].fcmToken === 'string' ? devices[idx].fcmToken.trim() : '';
          const stillUsedByActive = targetToken && devices.some((d, i) => i !== idx && !d.disabled && typeof d.fcmToken === 'string' && d.fcmToken.trim() === targetToken);
          if (targetToken && !stillUsedByActive) {
            topicUnsubscribe = await unsubscribeChildTokensFromTopics(env, childDoc, [targetToken]);
          }
        }
        await writeAuditLog(env, 'admin_device_toggled', { actorUid: guard.caller.uid, childId, deviceId, disabled, ...(topicUnsubscribe ? { topicUnsubscribe } : {}) });
        return jsonResponse({ ok: true, childId, devices: sanitizeDevicesForAdmin(devices) }, 200, request, env);
      }

      // Child device bind (multi-device, up to 5)
      if (request.method === 'POST' && pathname === '/api/child/bind-device') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) return jsonResponse({ ok: false, error: 'متاح للطفل فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 4096)) || {};
        const deviceId = String(body.deviceId || '').trim().slice(0, 128);
        const deviceLabel = String(body.deviceLabel || 'جهاز').trim().slice(0, 80);
        if (deviceId.length < 6) return jsonResponse({ ok: false, error: 'معرف الجهاز غير صالح.' }, 400, request, env);
        const childDoc = await fsGet(env, 'Children', caller.childId);
        if (!childDoc || childDoc.active === false) return jsonResponse({ ok: false, error: 'الحساب غير مفعّل.' }, 403, request, env);
        const devices = normalizeAccountDevices(childDoc);
        const idx = devices.findIndex((d) => d.id === deviceId);
        const nowIso = new Date().toISOString();
        if (idx >= 0) {
          if (devices[idx].disabled) {
            return jsonResponse({ ok: false, allowed: false, deviceDisabled: true, error: 'الجهاز ده موقوف. كلّم القائد الأعلى.' }, 403, request, env);
          }
          devices[idx].lastLogin = nowIso;
          if (deviceLabel && !devices[idx].label) devices[idx].label = deviceLabel;
          const legacy = legacyDeviceFieldsFromList(devices);
          await fsSet(env, 'Children', caller.childId, { devices, ...legacy, lastLogin: new Date() }, true);
          return jsonResponse({ ok: true, allowed: true, deviceId, deviceLabel: devices[idx].label || deviceLabel, devices }, 200, request, env);
        }
        if (devices.length >= 1) {
          return jsonResponse({
            ok: false,
            allowed: false,
            deviceLocked: true,
            error: 'الحساب مفتوح على جهاز تاني. ابعت طلب للقائد الأعلى عشان يفتحه على الجهاز ده.',
            oldDeviceLabel: devices[0]?.label || 'أجهزة مسجلة',
            myDeviceId: deviceId,
            myDeviceLabel: deviceLabel
          }, 403, request, env);
        }
        devices.push({ id: deviceId, label: deviceLabel, boundAt: nowIso, lastLogin: nowIso, disabled: false });
        const legacy = legacyDeviceFieldsFromList(devices);
        await fsSet(env, 'Children', caller.childId, { devices, ...legacy, deviceBoundAt: childDoc.deviceBoundAt || new Date(), lastLogin: new Date() }, true);
        return jsonResponse({ ok: true, allowed: true, deviceId, deviceLabel, devices }, 200, request, env);
      }

      // Child Web Push token registration (stores latest token on child doc & matching device)
      if (request.method === 'POST' && pathname === '/api/child/web-push-token') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) {
          return jsonResponse({ ok: false, error: 'متاح للطفل فقط.' }, 403, request, env);
        }
        const body = (await readJsonBody(request, 4096)) || {};
        const token = typeof body.token === 'string' ? body.token.trim() : '';
        const deviceId = String(body.deviceId || '').trim().slice(0, 128);
        const deviceLabel = String(body.deviceLabel || 'متصفح ويب').trim().slice(0, 80);
        if (token.length < 20 || token.length > 512 || /\s/.test(token)) {
          return jsonResponse({ ok: false, error: 'رمز الإشعارات غير صالح.' }, 400, request, env);
        }
        if (deviceId.length < 6) {
          return jsonResponse({ ok: false, error: 'معرف الجهاز غير صالح.' }, 400, request, env);
        }
        const childDoc = await fsGet(env, 'Children', caller.childId);
        if (!childDoc || childDoc.active === false) {
          return jsonResponse({ ok: false, error: 'الحساب غير مفعّل.' }, 403, request, env);
        }
        const nowIso = new Date().toISOString();
        const devices = normalizeAccountDevices(childDoc).map((d) => {
          if (d.id !== deviceId && d.fcmToken === token) {
            const copy = { ...d };
            delete copy.fcmToken;
            delete copy.webPushUpdatedAt;
            return copy;
          }
          return d;
        });
        const idx = devices.findIndex((d) => d.id === deviceId);
        if (idx >= 0) {
          if (devices[idx].disabled) {
            return jsonResponse({ ok: false, error: 'الجهاز موقوف.' }, 403, request, env);
          }
          devices[idx] = {
            ...devices[idx],
            lastLogin: nowIso,
            fcmToken: token,
            webPushUpdatedAt: nowIso
          };
          if (deviceLabel && !devices[idx].label) devices[idx].label = deviceLabel;
        } else {
          if (devices.length >= MAX_ACCOUNT_DEVICES) {
            return jsonResponse({ ok: false, error: `وصلت للحد الأقصى للأجهزة (${MAX_ACCOUNT_DEVICES}).` }, 403, request, env);
          }
          devices.push({
            id: deviceId,
            label: deviceLabel || 'متصفح ويب',
            boundAt: nowIso,
            lastLogin: nowIso,
            disabled: false,
            fcmToken: token,
            webPushUpdatedAt: nowIso
          });
        }
        const legacy = legacyDeviceFieldsFromList(devices);
        await fsSet(env, 'Children', caller.childId, { fcmToken: token, devices, ...legacy }, true);
        return jsonResponse({ ok: true }, 200, request, env);
      }

      // Child device request
      if (request.method === 'POST' && pathname === '/api/child/device-request') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) return jsonResponse({ ok: false, error: 'متاح للطفل فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 4096)) || {};
        const newDeviceId = String(body.newDeviceId || '').trim().slice(0, 128);
        const newDeviceLabel = String(body.newDeviceLabel || '').trim().slice(0, 80);
        const reason = String(body.reason || 'تسجيل الدخول من جهاز جديد').trim().slice(0, 150);
        if (!newDeviceId) return jsonResponse({ ok: false, error: 'معرف الجهاز مطلوب.' }, 400, request, env);
        const childDoc = await fsGet(env, 'Children', caller.childId);
        if (!childDoc) return jsonResponse({ ok: false, error: 'الحساب غير موجود.' }, 404, request, env);
        const existing = await fsQuery(env, 'DeviceRequests', [
          { field: 'childId', op: 'EQUAL', value: caller.childId },
          { field: 'status', op: 'EQUAL', value: 'pending' }
        ], 10);
        if (existing.some(r => r.newDeviceId === newDeviceId)) return jsonResponse({ ok: true, alreadyPending: true }, 200, request, env);
        await fsAdd(env, 'DeviceRequests', { childId: caller.childId, childName: childDoc.name || '', team: childDoc.team || 'بدون فريق', oldDeviceLabel: childDoc.deviceLabel || '', newDeviceId, newDeviceLabel, reason, status: 'pending', timestamp: new Date() });
        await writeAuditLog(env, 'device_change_requested', { childId: caller.childId, team: childDoc.team || '' });
        return jsonResponse({ ok: true, alreadyPending: false }, 200, request, env);
      }

      // Child buy item
      if (request.method === 'POST' && pathname === '/api/child/buy') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) return jsonResponse({ ok: false, error: 'متاح للطفل فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 4096)) || {};
        const itemId = String(body.itemId || '').trim();
        if (!isValidFirestoreId(itemId)) return jsonResponse({ ok: false, error: 'المنتج غير صالح.' }, 400, request, env);
        const [itemDoc, childDoc] = await Promise.all([fsGet(env, 'StoreItems', itemId), fsGet(env, 'Children', caller.childId)]);
        if (!itemDoc) return jsonResponse({ ok: false, error: 'المنتج غير موجود.' }, 404, request, env);
        if (!childDoc || childDoc.active === false) return jsonResponse({ ok: false, error: 'الحساب غير مفعّل.' }, 403, request, env);
        const price = Number(itemDoc.price);
        const currentCoins = Number(childDoc.coins) || 0;
        if (!Number.isFinite(price) || price < 0 || currentCoins < price) return jsonResponse({ ok: false, error: 'معكش REY كفاية!' }, 400, request, env);
        const nextCoins = currentCoins - price;
        await fsSet(env, 'Children', caller.childId, { coins: nextCoins }, true);
        await fsAdd(env, 'Purchases', { childId: caller.childId, childName: childDoc.name || '', team: childDoc.team || '', itemId, itemName: itemDoc.name || '', price, timestamp: new Date(), delivered: false });
        await fsAdd(env, 'Notifications', { childId: caller.childId, message: `مبروك! اشتريت ${itemDoc.name}. 🎁`, read: false, timestamp: new Date() });
        if (hasValidTeam(childDoc.team)) await fsAdd(env, 'LeaderNotifications', { message: `الطفل ${childDoc.name} اشترى ${itemDoc.name}.`, teamName: childDoc.team, read: false, timestamp: new Date() });
        return jsonResponse({ ok: true, coins: nextCoins }, 200, request, env);
      }

      // Child donate
      if (request.method === 'POST' && pathname === '/api/child/donate') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) return jsonResponse({ ok: false, error: 'متاح للطفل فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 4096)) || {};
        const amount = Number(body.amount);
        if (!Number.isInteger(amount) || amount <= 0 || amount > 100000) return jsonResponse({ ok: false, error: 'عدد غير صالح.' }, 400, request, env);
        const childDoc = await fsGet(env, 'Children', caller.childId);
        if (!childDoc || childDoc.active === false || !hasValidTeam(childDoc.team)) return jsonResponse({ ok: false, error: 'غير منضم لفريق.' }, 400, request, env);
        const currentCoins = Number(childDoc.coins) || 0;
        if (currentCoins < amount) return jsonResponse({ ok: false, error: 'معكش REY كفاية!' }, 400, request, env);
        const teams = await fsQuery(env, 'Teams', [{ field: 'name', op: 'EQUAL', value: childDoc.team }], 1);
        if (!teams.length) return jsonResponse({ ok: false, error: 'بيانات الفريق غير موجودة.' }, 404, request, env);
        const nextCoins = currentCoins - amount;
        const nextTeamCoins = (Number(teams[0].teamCoins) || 0) + amount;
        await fsSet(env, 'Children', caller.childId, { coins: nextCoins }, true);
        await fsSet(env, 'Teams', teams[0].id, { teamCoins: nextTeamCoins }, true);
        await fsAdd(env, 'LeaderNotifications', { message: `الطفل ${childDoc.name} تبرع بـ ${amount} REY للفريق.`, teamName: childDoc.team, read: false, timestamp: new Date() });
        return jsonResponse({ ok: true, coins: nextCoins, teamCoins: nextTeamCoins }, 200, request, env);
      }

      // Child buy team item
      if (request.method === 'POST' && pathname === '/api/child/buy-team') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) return jsonResponse({ ok: false, error: 'متاح للطفل فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 4096)) || {};
        const itemId = String(body.itemId || '').trim();
        if (!isValidFirestoreId(itemId)) return jsonResponse({ ok: false, error: 'المنتج غير صالح.' }, 400, request, env);
        const [itemDoc, childDoc] = await Promise.all([fsGet(env, 'TeamStoreItems', itemId), fsGet(env, 'Children', caller.childId)]);
        if (!itemDoc) return jsonResponse({ ok: false, error: 'المنتج غير موجود.' }, 404, request, env);
        if (!childDoc || !hasValidTeam(childDoc.team)) return jsonResponse({ ok: false, error: 'لازم تكون منضم لفريق!' }, 400, request, env);
        const teams = await fsQuery(env, 'Teams', [{ field: 'name', op: 'EQUAL', value: childDoc.team }], 1);
        if (!teams.length) return jsonResponse({ ok: false, error: 'الفريق غير مسجل.' }, 404, request, env);
        const price = Number(itemDoc.price) || 0;
        if ((Number(teams[0].teamCoins) || 0) < price) return jsonResponse({ ok: false, error: 'رصيد حصالة الفريق غير كافٍ!' }, 400, request, env);
        const purchase = await fsAdd(env, 'TeamPurchases', {
          teamId: teams[0].id, teamName: childDoc.team, itemId, itemName: itemDoc.name || '', price,
          boughtBy: childDoc.name || '', boughtById: caller.childId, votes: [caller.childId], status: 'voting', delivered: false, timestamp: new Date()
        });
        const members = await fsQuery(env, 'Children', [{ field: 'team', op: 'EQUAL', value: childDoc.team }], 100);
        for (const m of members) {
          if (m.id !== caller.childId && m.active !== false) {
            await fsAdd(env, 'Notifications', { childId: m.id, message: `طلب شراء جديد للفريق: ${itemDoc.name} بـ ${price} REY.`, read: false, timestamp: new Date() });
          }
        }
        await fsAdd(env, 'LeaderNotifications', { message: `طلب شراء جماعي: ${itemDoc.name} لفريق ${childDoc.team}.`, teamName: childDoc.team, read: false, timestamp: new Date() });
        return jsonResponse({ ok: true, purchaseId: purchase.id }, 200, request, env);
      }

      // Child vote team purchase
      if (request.method === 'POST' && pathname === '/api/child/vote-team-purchase') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) return jsonResponse({ ok: false, error: 'متاح للطفل فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 4096)) || {};
        const purchaseId = String(body.purchaseId || '').trim();
        const vote = Boolean(body.vote);
        if (!isValidFirestoreId(purchaseId)) return jsonResponse({ ok: false, error: 'معرف الطلب غير صالح.' }, 400, request, env);
        const [purchaseDoc, childDoc] = await Promise.all([fsGet(env, 'TeamPurchases', purchaseId), fsGet(env, 'Children', caller.childId)]);
        if (!purchaseDoc) return jsonResponse({ ok: false, error: 'الطلب غير موجود.' }, 404, request, env);
        if (!childDoc || !hasValidTeam(childDoc.team) || childDoc.team !== purchaseDoc.teamName) return jsonResponse({ ok: false, error: 'التصويت لأعضاء الفريق فقط.' }, 403, request, env);
        if (purchaseDoc.status !== 'voting') return jsonResponse({ ok: false, error: 'تم حسم الطلب بالفعل!' }, 400, request, env);
        const members = await fsQuery(env, 'Children', [{ field: 'team', op: 'EQUAL', value: purchaseDoc.teamName }], 100);
        const activeMembers = members.filter(m => m.active !== false);

        if (!vote) {
          await fsSet(env, 'TeamPurchases', purchaseId, { status: 'rejected' }, true);
          return jsonResponse({ ok: true, status: 'rejected' }, 200, request, env);
        }
        const votesSet = new Set(Array.isArray(purchaseDoc.votes) ? purchaseDoc.votes : []);
        votesSet.add(caller.childId);
        const nextVotes = Array.from(votesSet);
        if (activeMembers.length > 0 && nextVotes.length >= activeMembers.length) {
          const teamDoc = await fsGet(env, 'Teams', purchaseDoc.teamId);
          const avail = Number(teamDoc?.teamCoins) || 0;
          const price = Number(purchaseDoc.price) || 0;
          if (avail < price) return jsonResponse({ ok: false, error: 'رصيد حصالة الفريق لم يعد كافياً!' }, 400, request, env);
          await fsSet(env, 'Teams', purchaseDoc.teamId, { teamCoins: avail - price }, true);
          await fsSet(env, 'TeamPurchases', purchaseId, { votes: nextVotes, status: 'approved' }, true);
          return jsonResponse({ ok: true, status: 'approved' }, 200, request, env);
        }
        await fsSet(env, 'TeamPurchases', purchaseId, { votes: nextVotes }, true);
        return jsonResponse({ ok: true, status: 'voting' }, 200, request, env);
      }

      // Child claim envelope
      if (request.method === 'POST' && pathname === '/api/child/claim-envelope') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) return jsonResponse({ ok: false, error: 'متاح للطفل فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 4096)) || {};
        const envelopeId = String(body.envelopeId || '').trim();
        if (!isValidFirestoreId(envelopeId)) return jsonResponse({ ok: false, error: 'معرف الظرف غير صالح.' }, 400, request, env);
        const [envDoc, childDoc] = await Promise.all([fsGet(env, 'Envelopes', envelopeId), fsGet(env, 'Children', caller.childId)]);
        if (!envDoc) return jsonResponse({ ok: false, error: 'الظرف غير موجود.' }, 404, request, env);
        if (!childDoc || childDoc.active === false) return jsonResponse({ ok: false, error: 'الحساب غير مفعّل.' }, 403, request, env);

        if (envDoc.target === 'team') {
          if (!hasValidTeam(childDoc.team) || (envDoc.teamName !== childDoc.team && envDoc.teamName !== 'All')) {
            return jsonResponse({ ok: false, error: 'هذا الظرف ليس لفرقتك.' }, 403, request, env);
          }
          const openedBy = Array.isArray(envDoc.openedBy) ? envDoc.openedBy : [];
          if (openedBy.includes(caller.childId)) return jsonResponse({ ok: false, error: 'تم استلام هذا الظرف بالفعل.' }, 400, request, env);
          openedBy.push(caller.childId);
          await fsSet(env, 'Envelopes', envelopeId, { openedBy }, true);
        } else {
          if (envDoc.childId !== caller.childId) return jsonResponse({ ok: false, error: 'هذا الظرف ليس مخصصاً لك.' }, 403, request, env);
          if (envDoc.read || envDoc.claimed) return jsonResponse({ ok: false, error: 'تم استلام هذا الظرف بالفعل.' }, 400, request, env);
          await fsSet(env, 'Envelopes', envelopeId, { read: true, claimed: true, claimedAt: new Date() }, true);
        }

        const amt = Number(envDoc.amount) || 0;
        if (envDoc.type === 'xp') {
          const nextXp = Math.max(0, (Number(childDoc.xp) || 0) + amt);
          await fsSet(env, 'Children', caller.childId, { xp: nextXp }, true);
          await fsSet(env, 'LeaderboardPublic', caller.childId, { name: childDoc.name || '', team: childDoc.team || '', xp: nextXp }, true);
          if (hasValidTeam(childDoc.team)) {
            const teams = await fsQuery(env, 'Teams', [{ field: 'name', op: 'EQUAL', value: childDoc.team }], 1);
            if (teams.length) await fsSet(env, 'Teams', teams[0].id, { totalXP: Math.max(0, (Number(teams[0].totalXP) || 0) + amt) }, true);
          }
        } else if (envDoc.type === 'coins') {
          await fsSet(env, 'Children', caller.childId, { coins: Math.max(0, (Number(childDoc.coins) || 0) + amt) }, true);
        } else if (envDoc.type === 'item') {
          await fsAdd(env, 'Purchases', { childId: caller.childId, childName: childDoc.name || '', team: childDoc.team || '', itemName: envDoc.itemName || 'هدية خاصة', price: 0, timestamp: new Date(), delivered: false });
        }
        return jsonResponse({ ok: true }, 200, request, env);
      }

      // Proof storage status
      if (request.method === 'GET' && pathname === '/api/proofs/status') {
        return jsonResponse({ ok: true, configured: r2Configured, maxUploadBytes: MAX_PROOF_BYTES, dailyChildQuota: DAILY_CHILD_PROOF_QUOTA }, 200, request, env);
      }

      // Private R2 proof upload
      if (request.method === 'POST' && pathname === '/api/proofs/upload') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) return jsonResponse({ ok: false, error: 'متاح لحساب الطفل فقط.' }, 403, request, env);
        if (!r2Configured) {
          return jsonResponse({ ok: false, configured: false, error: 'التخزين الخاص (R2) غير مهيأ على الخادم.' }, 503, request, env);
        }
        const body = (await readJsonBody(request, 1200000)) || {};
        const cleanB64 = String(body.imageBase64 || '').trim().replace(/^data:image\/[a-z]+;base64,/i, '');
        if (!cleanB64) return jsonResponse({ ok: false, error: 'ملف الصورة مطلوب.' }, 400, request, env);
        const fileBytes = base64ToBytes(cleanB64);
        if (!fileBytes.length || fileBytes.length > MAX_PROOF_BYTES) {
          return jsonResponse({ ok: false, error: `حجم الصورة يتجاوز الحد المسموح (${Math.round(MAX_PROOF_BYTES / 1024)} KB).` }, 400, request, env);
        }
        const mime = detectImageType(fileBytes);
        if (!mime) return jsonResponse({ ok: false, error: 'يُسمح فقط بصور JPEG / PNG / WEBP.' }, 400, request, env);

        const todayKey = new Date().toISOString().slice(0, 10);
        const quotaDocId = `${caller.childId}_${todayKey}`;
        const quotaDoc = await fsGet(env, 'ProofUploadQuotas', quotaDocId);
        const usedToday = Number(quotaDoc?.count) || 0;
        if (usedToday >= DAILY_CHILD_PROOF_QUOTA) {
          return jsonResponse({ ok: false, error: `وصلت للحد اليومي (${DAILY_CHILD_PROOF_QUOTA} صور يومياً).` }, 429, request, env);
        }

        const childDoc = await fsGet(env, 'Children', caller.childId);
        if (!childDoc || childDoc.active === false) return jsonResponse({ ok: false, error: 'الحساب غير مفعّل.' }, 403, request, env);

        const ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg');
        const proofId = crypto.randomUUID().replace(/-/g, '');
        const mainPublicId = `proofs/${caller.childId}/${proofId}`;
        let mainUpload;
        try {
          mainUpload = await cloudinaryUpload(env, `data:${mime};base64,${cleanB64}`, mainPublicId);
        } catch (uploadErr) {
          const msg = uploadErr?.message || String(uploadErr);
          console.error('Cloudinary upload error:', msg);
          return jsonResponse({ ok: false, error: 'فشل رفع الصورة على التخزين: ' + msg }, 502, request, env);
        }
        const objectKey = mainUpload.public_id;
        const format = mainUpload.format || ext;
        const version = mainUpload.version ?? '';

        await fsSet(env, 'ProofObjects', proofId, {
          proofId,
          objectKey,
          thumbKey: objectKey,
          format,
          thumbFormat: format,
          version,
          thumbVersion: version,
          childId: caller.childId,
          childName: String(childDoc.name || childDoc.fullName || ''),
          team: String(childDoc.team || ''),
          mimeType: mime,
          bytes: fileBytes.length,
          createdAt: new Date()
        }, false);
        try {
          const maintenance = await fsGet(env, 'Settings', 'ProofMaintenance');
          const lastCleanupAtMs = maintenance?.lastCleanupAt ? new Date(maintenance.lastCleanupAt).getTime() : NaN;
          if (!Number.isFinite(lastCleanupAtMs) || Date.now() - lastCleanupAtMs >= 24 * 60 * 60 * 1000) {
            const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
            const oldProofs = await fsQuery(env, 'ProofObjects', [], 50);
            let cleanupAttempts = 0;
            for (const oldProof of oldProofs) {
              if (cleanupAttempts >= 10) break;
              const createdAtMs = oldProof.createdAt ? new Date(oldProof.createdAt).getTime() : NaN;
              if (!Number.isFinite(createdAtMs) || createdAtMs >= cutoffMs || oldProof.viewedAt || oldProof.deletedAt) continue;
              cleanupAttempts++;
              try {
                const objectResult = await cloudinaryDestroy(env, oldProof.objectKey, oldProof.format);
                if (!['ok', 'not found'].includes(objectResult)) console.error('Automatic proof cleanup failed:', oldProof.proofId || oldProof.id, objectResult);
              } catch (cleanupErr) {
                console.error('Automatic proof cleanup failed:', oldProof.proofId || oldProof.id, cleanupErr?.message || cleanupErr);
              }
              if (oldProof.thumbKey && oldProof.thumbKey !== oldProof.objectKey) {
                try {
                  const thumbResult = await cloudinaryDestroy(env, oldProof.thumbKey, oldProof.thumbFormat);
                  if (!['ok', 'not found'].includes(thumbResult)) console.error('Automatic proof thumbnail cleanup failed:', oldProof.proofId || oldProof.id, thumbResult);
                } catch (cleanupErr) {
                  console.error('Automatic proof thumbnail cleanup failed:', oldProof.proofId || oldProof.id, cleanupErr?.message || cleanupErr);
                }
              }
              try {
                await fsSet(env, 'ProofObjects', oldProof.proofId || oldProof.id, {
                  deletedAt: new Date().toISOString(),
                  autoDeleted: true
                }, true);
              } catch (cleanupErr) {
                console.error('Automatic proof metadata cleanup failed:', oldProof.proofId || oldProof.id, cleanupErr?.message || cleanupErr);
              }
            }
            try {
              const deleteCutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
              const deleteCutoffIso = new Date(deleteCutoffMs).toISOString();
              const staleDeletedProofs = await fsQuery(env, 'ProofObjects', [
                { field: 'deletedAt', op: 'LESS_THAN', value: deleteCutoffIso }
              ], 50, { field: 'deletedAt', direction: 'ASCENDING' });
              for (const staleProof of staleDeletedProofs) {
                const deletedAtMs = staleProof.deletedAt ? new Date(staleProof.deletedAt).getTime() : NaN;
                if (!Number.isFinite(deletedAtMs) || deletedAtMs >= deleteCutoffMs) continue;
                const staleDocId = staleProof.proofId || staleProof.id;
                if (!staleDocId) continue;
                try {
                  await fsDelete(env, 'ProofObjects', staleDocId);
                } catch (delErr) {
                  console.error('Automatic proof record deletion failed:', staleDocId, delErr?.message || delErr);
                }
              }
            } catch (delCleanupErr) {
              console.error('Automatic proof records cleanup failed:', delCleanupErr?.message || delCleanupErr);
            }
            try {
              const quotaCutoffDate = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
              const staleQuotas = await fsQuery(env, 'ProofUploadQuotas', [
                { field: 'date', op: 'LESS_THAN', value: quotaCutoffDate }
              ], 100, { field: 'date', direction: 'ASCENDING' });
              let deletedQuotaCount = 0;
              for (const quota of staleQuotas) {
                if (deletedQuotaCount >= 100) break;
                if (typeof quota.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(quota.date) || quota.date >= quotaCutoffDate) continue;
                if (!quota.id) continue;
                deletedQuotaCount++;
                try {
                  await fsDelete(env, 'ProofUploadQuotas', quota.id);
                } catch (quotaDelErr) {
                  console.error('Automatic proof quota deletion failed:', quota.id, quotaDelErr?.message || quotaDelErr);
                }
              }
            } catch (quotaCleanupErr) {
              console.error('Automatic proof quotas cleanup failed:', quotaCleanupErr?.message || quotaCleanupErr);
            }
            await fsSet(env, 'Settings', 'ProofMaintenance', { lastCleanupAt: new Date().toISOString() }, true);
          }
        } catch (cleanupErr) {
          console.error('Automatic proof cleanup failed:', cleanupErr?.message || cleanupErr);
        }
        await fsSet(env, 'ProofUploadQuotas', quotaDocId, { childId: caller.childId, date: todayKey, count: usedToday + 1, updatedAt: new Date() }, true);
        await writeAuditLog(env, 'proof_uploaded', { childId: caller.childId, team: String(childDoc.team || ''), proofId, bytes: fileBytes.length });
        return jsonResponse({ ok: true, proofId, proofKey: proofId, bytes: fileBytes.length }, 200, request, env);
      }

      // Submit task
      if (request.method === 'POST' && pathname === '/api/tasks/submit') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role !== 'child' || !caller.childId) return jsonResponse({ ok: false, error: 'متاح للطفل فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 8192)) || {};
        const taskId = String(body.taskId || '').trim();
        const proofId = String(body.proofKey || '').trim();
        if (!isValidFirestoreId(taskId) || !isValidFirestoreId(proofId)) return jsonResponse({ ok: false, error: 'بيانات غير صالحة.' }, 400, request, env);
        const [taskDoc, proofDoc, childDoc] = await Promise.all([
          fsGet(env, 'Tasks', taskId),
          fsGet(env, 'ProofObjects', proofId),
          fsGet(env, 'Children', caller.childId)
        ]);
        if (!taskDoc) return jsonResponse({ ok: false, error: 'المهمة غير موجودة.' }, 404, request, env);
        if (!proofDoc || proofDoc.childId !== caller.childId) return jsonResponse({ ok: false, error: 'ملف الإثبات غير صالح.' }, 403, request, env);
        if (!childDoc || childDoc.active === false) return jsonResponse({ ok: false, error: 'الحساب غير مفعّل.' }, 403, request, env);
        const sub = await fsAdd(env, 'Submissions', {
          childId: caller.childId, childName: childDoc.name || '', team: String(childDoc.team || ''),
          taskId, taskName: taskDoc.name || '', xpReward: Number(taskDoc.xp) || 0, coinsReward: Number(taskDoc.coins) || 0,
          proofKey: proofId, status: 'pending', timestamp: new Date(), warningSent: false
        });
        await fsAdd(env, 'Notifications', { childId: caller.childId, message: `تم رفع صورة مهمة (${taskDoc.name}). ⏳`, read: false, timestamp: new Date() });
        await fsAdd(env, 'LeaderNotifications', { message: `الطفل ${childDoc.name} رفع إثباتاً لمهمة (${taskDoc.name}).`, teamName: hasValidTeam(childDoc.team) ? childDoc.team : 'All', read: false, timestamp: new Date() });
        return jsonResponse({ ok: true, submissionId: sub.id }, 200, request, env);
      }

      // Review task
      if (request.method === 'POST' && pathname === '/api/tasks/review') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (!['leader', 'super'].includes(caller.role)) return jsonResponse({ ok: false, error: 'متاح للقادة فقط.' }, 403, request, env);
        const body = (await readJsonBody(request, 8192)) || {};
        const submissionId = String(body.submissionId || '').trim();
        const decision = body.decision;
        if (!isValidFirestoreId(submissionId) || !['approve', 'reject'].includes(decision)) return jsonResponse({ ok: false, error: 'بيانات غير صالحة.' }, 400, request, env);
        const subDoc = await fsGet(env, 'Submissions', submissionId);
        if (!subDoc) return jsonResponse({ ok: false, error: 'الطلب غير موجود.' }, 404, request, env);
        if (subDoc.status !== 'pending') return jsonResponse({ ok: false, error: 'تمت المراجعة بالفعل!' }, 409, request, env);

        const subTeam = String(subDoc.team || '').trim();
        if (caller.role === 'leader') {
          if (!hasValidTeam(subTeam)) return jsonResponse({ ok: false, error: 'مهام الأطفال بدون فريق يراجعها القائد الأعلى فقط.' }, 403, request, env);
          if (caller.team !== 'All' && caller.team !== subTeam) return jsonResponse({ ok: false, error: 'متاح لأطفال فرقتك فقط.' }, 403, request, env);
        }

        if (decision === 'reject') {
          await fsSet(env, 'Submissions', submissionId, { status: 'rejected', reviewedAt: new Date(), reviewedBy: caller.uid }, true);
          await fsAdd(env, 'Notifications', { childId: subDoc.childId, message: `تم رفض صورة مهمة (${subDoc.taskName}). ❌`, read: false, timestamp: new Date() });
          await fsAdd(env, 'Archives', { action: 'رفض مهمة', details: `تم رفض مهمة (${subDoc.taskName}) للطفل ${subDoc.childName || ''}`, teamName: subTeam || 'All', timestamp: new Date() });
          await writeAuditLog(env, 'submission_rejected', { actorUid: caller.uid, actorRole: caller.role, submissionId, team: subTeam });
          return jsonResponse({ ok: true, status: 'rejected' }, 200, request, env);
        }

        const xpReward = Number.isFinite(Number(subDoc.xpReward)) ? Number(subDoc.xpReward) : 10;
        const coinsReward = Number.isFinite(Number(subDoc.coinsReward)) ? Number(subDoc.coinsReward) : 10;
        await fsSet(env, 'Submissions', submissionId, { status: 'approved', reviewedAt: new Date(), reviewedBy: caller.uid }, true);
        const childDoc = await fsGet(env, 'Children', subDoc.childId);
        if (childDoc) {
          const nextXp = (Number(childDoc.xp) || 0) + xpReward;
          const nextCoins = (Number(childDoc.coins) || 0) + coinsReward;
          await fsSet(env, 'Children', subDoc.childId, { xp: nextXp, coins: nextCoins }, true);
          await fsSet(env, 'LeaderboardPublic', subDoc.childId, { name: childDoc.name || '', team: childDoc.team || '', xp: nextXp }, true);
          if (hasValidTeam(childDoc.team)) {
            const teams = await fsQuery(env, 'Teams', [{ field: 'name', op: 'EQUAL', value: childDoc.team }], 1);
            if (teams.length) await fsSet(env, 'Teams', teams[0].id, { totalXP: (Number(teams[0].totalXP) || 0) + xpReward }, true);
          }
        }
        await fsAdd(env, 'Notifications', { childId: subDoc.childId, message: `تمت الموافقة على مهمة (${subDoc.taskName})! 🎉`, read: false, timestamp: new Date() });
        await fsAdd(env, 'Archives', { action: 'قبول مهمة', details: `تم قبول مهمة (${subDoc.taskName}) للطفل ${childDoc?.name || subDoc.childName || ''}`, teamName: subTeam || 'All', timestamp: new Date() });
        await writeAuditLog(env, 'submission_approved', { actorUid: caller.uid, actorRole: caller.role, submissionId, team: subTeam });
        return jsonResponse({ ok: true, status: 'approved' }, 200, request, env);
      }

      // Strict Server-Gated Proof Image Download / Preview
      if (request.method === 'GET' && pathname === '/api/proofs/file') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (caller.role === 'child') return jsonResponse({ ok: false, error: 'غير مسموح بعرض ملفات الإثبات للطفل.' }, 403, request, env);
        if (!['leader', 'super'].includes(caller.role)) return jsonResponse({ ok: false, error: 'غير مصرح.' }, 403, request, env);
        if (!r2Configured) return jsonResponse({ ok: false, error: 'التخزين الخاص غير مهيأ.' }, 503, request, env);

        const proofId = String(url.searchParams.get('key') || '').trim();
        const wantThumb = url.searchParams.get('thumb') === '1';
        if (!isValidFirestoreId(proofId)) return jsonResponse({ ok: false, error: 'مفتاح غير صالح.' }, 400, request, env);
        const proofDoc = await fsGet(env, 'ProofObjects', proofId);
        if (!proofDoc) return jsonResponse({ ok: false, error: 'الصورة غير موجودة.' }, 404, request, env);

        const proofTeam = String(proofDoc.team || '').trim();
        if (caller.role === 'leader') {
          if (!hasValidTeam(proofTeam)) return jsonResponse({ ok: false, error: 'إثباتات الأطفال بدون فريق متاحة للقائد الأعلى فقط.' }, 403, request, env);
          if (caller.team !== 'All' && caller.team !== proofTeam) return jsonResponse({ ok: false, error: 'غير مصرح بعرض صور أطفال فرق أخرى.' }, 403, request, env);
        }

        const targetKey = proofDoc.objectKey;
        const targetFormat = proofDoc.format;
        const targetVersion = proofDoc.version;
        const signedUrl = await cloudinarySignedUrl(env, targetKey, targetFormat, targetVersion);
        const obj = await fetch(signedUrl);
        if (!obj.ok) return jsonResponse({ ok: false, error: 'الملف غير موجود في التخزين الخاص.' }, 404, request, env);
        const buf = await obj.arrayBuffer();
        if (!wantThumb && caller.role === 'leader') {
          const nowIso = new Date().toISOString();
          try {
            const objectResult = await cloudinaryDestroy(env, targetKey, targetFormat);
            if (!['ok', 'not found'].includes(objectResult)) {
              console.error('Proof image deletion failed after leader view:', proofId, objectResult);
            }
          } catch (destroyErr) {
            console.error('Proof image deletion failed after leader view:', proofId, destroyErr?.message || destroyErr);
          }
          if (proofDoc.thumbKey && proofDoc.thumbKey !== targetKey) {
            try {
              const thumbResult = await cloudinaryDestroy(env, proofDoc.thumbKey, proofDoc.thumbFormat);
              if (!['ok', 'not found'].includes(thumbResult)) {
                console.error('Proof thumbnail deletion failed after leader view:', proofId, thumbResult);
              }
            } catch (destroyErr) {
              console.error('Proof thumbnail deletion failed after leader view:', proofId, destroyErr?.message || destroyErr);
            }
          }
          try {
            await fsSet(env, 'ProofObjects', proofId, {
              viewedAt: nowIso,
              viewedBy: caller.uid,
              deletedAt: nowIso
            }, true);
          } catch (markErr) {
            console.error('Proof view tracking failed after leader view:', proofId, markErr?.message || markErr);
          }
        }
        return new Response(buf, {
          status: 200,
          headers: buildSecurityAndCorsHeaders(request, env, {
            'Content-Type': obj.headers.get('Content-Type') || proofDoc.mimeType || 'image/jpeg',
            'Content-Disposition': 'inline',
            'Cache-Control': 'private, no-store, no-cache'
          })
        });
      }

      // Super-admin proof storage statistics
      if (request.method === 'GET' && pathname === '/api/admin/proofs/stats') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        if (auth.caller.role !== 'super' || !auth.caller.mfaVerified) {
          return jsonResponse({ ok: false, error: 'متاح للقائد الأعلى فقط.' }, 403, request, env);
        }
        const proofDocs = await fsQuery(env, 'ProofObjects', [], 500);
        let viewed = 0;
        let totalBytes = 0;
        let viewedBytes = 0;
        let oldestCreatedAt = null;
        let oldestCreatedAtMs = Infinity;
        for (const proof of proofDocs) {
          const bytes = Number(proof.bytes) || 0;
          totalBytes += bytes;
          if (proof.viewedAt !== undefined && proof.viewedAt !== null) {
            viewed++;
            viewedBytes += bytes;
          }
          const createdAtMs = proof.createdAt ? new Date(proof.createdAt).getTime() : NaN;
          if (Number.isFinite(createdAtMs) && createdAtMs < oldestCreatedAtMs) {
            oldestCreatedAtMs = createdAtMs;
            oldestCreatedAt = proof.createdAt;
          }
        }
        return jsonResponse({
          ok: true,
          total: proofDocs.length,
          viewed,
          unviewed: proofDocs.length - viewed,
          totalBytes,
          viewedBytes,
          oldestCreatedAt
        }, 200, request, env);
      }

      // Super-admin proof records
      if (request.method === 'GET' && pathname === '/api/admin/proofs/list') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        if (auth.caller.role !== 'super' || !auth.caller.mfaVerified) {
          return jsonResponse({ ok: false, error: 'متاح للقائد الأعلى فقط.' }, 403, request, env);
        }
        const proofDocs = await fsQuery(env, 'ProofObjects', [], 100, { field: 'createdAt' });
        proofDocs.sort((a, b) => {
          const aMs = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const bMs = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
        });
        const childNames = new Map();
        const items = await Promise.all(proofDocs.map(async proof => {
          let childName = String(proof.childName || '');
          const childId = String(proof.childId || '');
          if (!childName && childId) {
            if (!childNames.has(childId)) {
              childNames.set(childId, fsGet(env, 'Children', childId).then(child => String(child?.name || child?.fullName || '')));
            }
            childName = await childNames.get(childId);
          }
          return {
            proofId: String(proof.proofId || proof.id || ''),
            childId,
            childName,
            team: String(proof.team || ''),
            createdAt: proof.createdAt || null,
            bytes: Number(proof.bytes) || 0,
            viewed: Boolean(proof.viewedAt),
            deleted: Boolean(proof.deletedAt)
          };
        }));
        return jsonResponse({ ok: true, items }, 200, request, env);
      }

      // Cloudinary account usage
      if (request.method === 'GET' && pathname === '/api/admin/proofs/usage') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        if (auth.caller.role !== 'super' || !auth.caller.mfaVerified) {
          return jsonResponse({ ok: false, error: 'متاح للقائد الأعلى فقط.' }, 403, request, env);
        }
        const cloud = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
        const apiKey = String(env.CLOUDINARY_API_KEY || '').trim();
        const apiSecret = String(env.CLOUDINARY_API_SECRET || '').trim();
        const usageUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/usage`;
        let usageRes;
        try {
          usageRes = await fetch(usageUrl, {
            headers: { Authorization: 'Basic ' + btoa(apiKey + ':' + apiSecret) }
          });
        } catch {
          return jsonResponse({ ok: false, status: 502 }, 502, request, env);
        }
        if (!usageRes.ok) {
          return jsonResponse({ ok: false, status: usageRes.status }, usageRes.status, request, env);
        }
        try {
          const usage = await usageRes.json();
          return jsonResponse({
            ok: true,
            credits: {
              used: usage.credits?.usage ?? null,
              limit: usage.credits?.limit ?? null
            },
            storageBytes: usage.storage?.usage ?? null,
            bandwidthBytes: usage.bandwidth?.usage ?? null
          }, 200, request, env);
        } catch {
          return jsonResponse({ ok: false, status: usageRes.status }, 502, request, env);
        }
      }

      // Permanently purge proof images selected by the super admin
      if (request.method === 'POST' && pathname === '/api/admin/proofs/purge') {
        const body = (await readJsonBody(request, 4096)) || {};
        const guard = await requireSuperWithStepUp(request, env, body);
        if (guard.error) return guard.error;
        const exactIdsProvided = Object.hasOwn(body, 'proofIds');
        let selected = [];
        let auditMode = body.mode;
        if (exactIdsProvided) {
          if (!Array.isArray(body.proofIds) || body.proofIds.length > 100 || body.proofIds.some(id => !isValidFirestoreId(String(id)))) {
            return jsonResponse({ ok: false, error: 'بيانات غير صالحة.' }, 400, request, env);
          }
          auditMode = 'proofIds';
          const uniqueIds = [...new Set(body.proofIds.map(String))];
          selected = (await Promise.all(uniqueIds.map(id => fsGet(env, 'ProofObjects', id)))).filter(Boolean);
        } else {
          if (!['viewed', 'olderThanDays'].includes(body.mode)) {
            return jsonResponse({ ok: false, error: 'بيانات غير صالحة.' }, 400, request, env);
          }
          const retentionDays = Math.min(90, Math.max(1, Number(body.retentionDays) || 14));
          const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
          const proofDocs = await fsQuery(env, 'ProofObjects', [], 500);
          selected = proofDocs.filter(proof => {
            if (body.mode === 'viewed') return proof.viewedAt !== undefined && proof.viewedAt !== null;
            const createdAtMs = proof.createdAt ? new Date(proof.createdAt).getTime() : NaN;
            return Number.isFinite(createdAtMs) && createdAtMs < cutoffMs;
          });
        }
        let deleted = 0;
        let failed = 0;
        let bytesFreed = 0;
        for (const proof of selected) {
          try {
            const objectResult = await cloudinaryDestroy(env, proof.objectKey, proof.format);
            if (!['ok', 'not found'].includes(objectResult)) throw new Error('Cloudinary deletion failed');
            if (proof.thumbKey && proof.thumbKey !== proof.objectKey) {
              const thumbResult = await cloudinaryDestroy(env, proof.thumbKey, proof.thumbFormat);
              if (!['ok', 'not found'].includes(thumbResult)) throw new Error('Cloudinary deletion failed');
            }
            await fsDelete(env, 'ProofObjects', proof.proofId || proof.id);
            deleted++;
            bytesFreed += Number(proof.bytes) || 0;
          } catch {
            failed++;
          }
        }
        await writeAuditLog(env, 'proofs_purged', {
          actorUid: guard.caller.uid,
          mode: auditMode,
          deleted,
          failed,
          bytesFreed
        });
        return jsonResponse({ ok: true, deleted, failed, bytesFreed }, 200, request, env);
      }

      // Dry-run image retention cleanup (deletes nothing!)
      if (request.method === 'POST' && pathname === '/api/admin/proofs/retention-dry-run') {
        const body = (await readJsonBody(request, 4096)) || {};
        const guard = await requireSuperWithStepUp(request, env, body);
        if (guard.error) return guard.error;
        const retentionDays = Math.min(90, Math.max(1, Number(body.retentionDays) || 14));
        const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
        const proofDocs = await fsQuery(env, 'ProofObjects', [], 500);
        const candidates = [];
        let totalBytes = 0;
        for (const p of proofDocs) {
          const tsMs = p.createdAt ? new Date(p.createdAt).getTime() : 0;
          if (tsMs && tsMs < cutoffMs) {
            candidates.push({ proofId: p.proofId || p.id, createdAt: p.createdAt, bytes: Number(p.bytes) || 0 });
            totalBytes += Number(p.bytes) || 0;
          }
        }
        await writeAuditLog(env, 'retention_dry_run', { actorUid: guard.caller.uid, retentionDays, candidatesCount: candidates.length, totalBytes });
        return jsonResponse({ ok: true, dryRun: true, retentionDays, candidatesCount: candidates.length, totalBytes, sampleKeys: candidates.slice(0, 20) }, 200, request, env);
      }

      // Authenticated FCM Topic Subscription (Child self-only)
      if (request.method === 'POST' && pathname === '/api/push/subscribe-topic') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        const body = (await readJsonBody(request, 8192)) || {};
        const { token, childId, oldTeamName } = body;
        if (caller.role !== 'child' || caller.childId !== childId) return jsonResponse({ ok: false, error: 'غير مصرح.' }, 403, request, env);
        if (typeof token !== 'string' || token.length < 20 || token.length > 512 || /\s/.test(token) || !isValidFirestoreId(childId)) {
          return jsonResponse({ ok: false, error: 'Invalid input' }, 400, request, env);
        }
        const childDoc = await fsGet(env, 'Children', childId);
        if (!childDoc || childDoc.active === false) return jsonResponse({ ok: false, error: 'Child not found' }, 404, request, env);
        await fsSet(env, 'Children', childId, { fcmToken: token }, true);

        const accessToken = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/firebase.messaging']);
        const subscribeTopic = async (topic, methodPath) => {
          if (!/^(shine_all|shine_team_[a-z0-9]{1,32})$/.test(topic)) return false;
          const r = await fetch(`https://iid.googleapis.com/iid/v1:${methodPath}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, access_token_auth: 'true' },
            body: JSON.stringify({ to: `/topics/${topic}`, registration_tokens: [token] })
          });
          return r.ok;
        };
        const topics = [];
        const results = [];
        const rAll = await subscribeTopic('shine_all', 'batchAdd');
        results.push({ topic: 'shine_all', ok: rAll });
        if (rAll) topics.push('shine_all');
        if (hasValidTeam(childDoc.team)) {
          const tTopic = toFcmTopicName('team', childDoc.team);
          const rTeam = await subscribeTopic(tTopic, 'batchAdd');
          results.push({ topic: tTopic, ok: rTeam });
          if (rTeam) topics.push(tTopic);
        }
        if (typeof oldTeamName === 'string' && oldTeamName.trim() && oldTeamName !== childDoc.team && hasValidTeam(oldTeamName)) {
          await subscribeTopic(toFcmTopicName('team', oldTeamName), 'batchRemove');
        }
        return jsonResponse({ ok: results.every(x => x.ok), configured: true, topics, results }, 200, request, env);
      }

      // Authenticated Push Send (Leader / Super Only)
      if (request.method === 'POST' && pathname === '/api/push/send') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        const caller = auth.caller;
        if (!['leader', 'super'].includes(caller.role)) return jsonResponse({ ok: false, error: 'غير مصرح.' }, 403, request, env);
        const body = (await readJsonBody(request, 16384)) || {};
        const cleanTitle = sanitizeNotificationText(body.title, 100);
        const cleanBody = sanitizeNotificationText(body.body, 400);
        const cleanCategory = ['gift', 'deduction', 'general'].includes(body.category) ? body.category : 'general';
        if (!cleanTitle || !cleanBody || !['all', 'team', 'child'].includes(body.targetType)) {
          return jsonResponse({ ok: false, error: 'بيانات الإشعار غير صالحة.' }, 400, request, env);
        }
        const isUnscoped = caller.role === 'super' || caller.team === 'All';
        if (!isUnscoped) {
          if (body.targetType === 'all') return jsonResponse({ ok: false, error: 'متاح للقائد الأعلى فقط.' }, 403, request, env);
          if (body.targetType === 'team' && String(body.teamName || '').trim() !== caller.team) return jsonResponse({ ok: false, error: 'متاح لفرقتك فقط.' }, 403, request, env);
        }
        if (!sa) return jsonResponse({ ok: false, configured: false, reason: 'FIREBASE_SERVICE_ACCOUNT_JSON غير مضبوط.' }, 200, request, env);

        const fcmMessage = {
          notification: { title: cleanTitle, body: cleanBody },
          data: { category: cleanCategory, targetType: String(body.targetType), teamName: String(body.teamName || ''), sentAt: String(Date.now()) },
          android: { priority: 'high', notification: { channel_id: 'shine_push_alerts', sound: 'default', color: cleanCategory === 'deduction' ? '#e63946' : (cleanCategory === 'gift' ? '#ffb703' : '#2a9d8f') } },
          webpush: { notification: { icon: '/icon-512.png', badge: '/icon-512.png', dir: 'rtl', lang: 'ar' } }
        };
        if (body.targetType === 'all') {
          fcmMessage.topic = 'shine_all';
        } else if (body.targetType === 'team') {
          const cleanTeam = String(body.teamName || '').trim();
          if (!hasValidTeam(cleanTeam)) return jsonResponse({ ok: false, error: 'اختر فرقة صالحة.' }, 400, request, env);
          fcmMessage.topic = toFcmTopicName('team', cleanTeam);
        } else {
          if (!isValidFirestoreId(body.childId)) return jsonResponse({ ok: false, error: 'معرف الطفل غير صالح.' }, 400, request, env);
          const childDoc = await fsGet(env, 'Children', body.childId);
          if (!childDoc) return jsonResponse({ ok: false, error: 'الطفل غير موجود.' }, 404, request, env);
          if (!isUnscoped && childDoc.team !== caller.team) return jsonResponse({ ok: false, error: 'ليس ضمن فرقتك.' }, 403, request, env);
          await fsAdd(env, 'Notifications', { childId: body.childId, message: `${cleanTitle}: ${cleanBody}`, read: false, timestamp: new Date() });

          const devices = normalizeAccountDevices(childDoc);
          const disabledTokens = new Set(devices.filter((d) => d.disabled && d.fcmToken).map((d) => d.fcmToken));
          const tokenSet = new Set();
          for (const d of devices) {
            if (!d.disabled && typeof d.fcmToken === 'string' && d.fcmToken.length >= 20 && d.fcmToken.length <= 512 && !/\s/.test(d.fcmToken)) {
              tokenSet.add(d.fcmToken);
            }
          }
          if (typeof childDoc.fcmToken === 'string' && childDoc.fcmToken.length >= 20 && childDoc.fcmToken.length <= 512 && !/\s/.test(childDoc.fcmToken) && !disabledTokens.has(childDoc.fcmToken)) {
            tokenSet.add(childDoc.fcmToken);
          }
          const tokensToSend = Array.from(tokenSet);
          if (!tokensToSend.length) {
            return jsonResponse({ ok: false, configured: true, noDeviceToken: true, reason: 'الطفل لم يفعل إشعارات الجهاز بعد.' }, 200, request, env);
          }

          const isInvalidFcmTokenError = (status, errText) => {
            const raw = String(errText || '');
            const upper = raw.toUpperCase();
            if (status === 404 || upper.includes('UNREGISTERED')) return true;
            if (upper.includes('SENDER_ID_MISMATCH')) return true;
            if (status === 400 && upper.includes('INVALID_ARGUMENT') && /registration[\s_-]*token|not a valid fcm/i.test(raw)) return true;
            return false;
          };

          const accessToken = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/firebase.messaging']);
          const sendUrl = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
          let sentCount = 0;
          let failedCount = 0;
          let lastMessageId = null;
          const invalidTokens = new Set();

          for (const tok of tokensToSend) {
            try {
              const singleMsg = { ...fcmMessage, token: tok };
              const fcmRes = await fetch(sendUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
                body: JSON.stringify({ message: singleMsg })
              });
              if (fcmRes.ok) {
                const fcmOut = await fcmRes.json().catch(() => ({}));
                sentCount++;
                if (fcmOut?.name) lastMessageId = fcmOut.name;
              } else {
                failedCount++;
                const errTxt = await fcmRes.text().catch(() => '');
                if (isInvalidFcmTokenError(fcmRes.status, errTxt)) {
                  invalidTokens.add(tok);
                }
              }
            } catch {
              failedCount++;
            }
          }

          if (invalidTokens.size > 0) {
            let devicesChanged = false;
            const cleanedDevices = devices.map((d) => {
              if (d.fcmToken && invalidTokens.has(d.fcmToken)) {
                devicesChanged = true;
                const copy = { ...d };
                delete copy.fcmToken;
                delete copy.webPushUpdatedAt;
                return copy;
              }
              return d;
            });
            const patch = {};
            if (devicesChanged) patch.devices = cleanedDevices;
            if (childDoc.fcmToken && invalidTokens.has(childDoc.fcmToken)) {
              const replacement = cleanedDevices.find((d) => !d.disabled && d.fcmToken);
              patch.fcmToken = replacement ? replacement.fcmToken : '';
            }
            if (Object.keys(patch).length > 0) {
              await fsSet(env, 'Children', body.childId, patch, true);
            }
          }

          await writeAuditLog(env, 'push_sent', {
            actorUid: caller.uid,
            targetType: 'child',
            childrenNotified: 1,
            devicesTargeted: tokensToSend.length,
            sentCount,
            failedCount,
            removedInvalidTokens: invalidTokens.size
          });

          if (sentCount === 0) {
            return jsonResponse({
              ok: false,
              configured: true,
              error: 'تعذر إرسال الإشعار لأي جهاز.',
              devicesTargeted: tokensToSend.length,
              sentCount: 0,
              failedCount,
              removedInvalidTokens: invalidTokens.size
            }, 502, request, env);
          }

          return jsonResponse({
            ok: true,
            configured: true,
            messageId: lastMessageId,
            targetType: 'child',
            childrenNotified: 1,
            devicesTargeted: tokensToSend.length,
            sentCount,
            failedCount,
            removedInvalidTokens: invalidTokens.size
          }, 200, request, env);
        }
        let targetChildren = [];
        let topicSub = { ok: true, targeted: 0, count: 0, failedCount: 0, status: 0, error: null };
        if (body.targetType === 'all' || body.targetType === 'team') {
          const teamFilter = String(body.teamName || '').trim();
          const filters = body.targetType === 'team' ? [{ field: 'team', op: 'EQUAL', value: teamFilter }] : [];
          const rows = await fsQuery(env, 'Children', filters, 500);
          targetChildren = rows.filter(c => c.active !== false);
          const tokenSet = new Set();
          for (const c of targetChildren) {
            const cDevices = normalizeAccountDevices(c);
            const disabledTokens = new Set(cDevices.filter((d) => d.disabled && d.fcmToken).map((d) => d.fcmToken));
            for (const d of cDevices) {
              if (!d.disabled && typeof d.fcmToken === 'string' && d.fcmToken.length >= 20 && d.fcmToken.length <= 512 && !/\s/.test(d.fcmToken)) {
                tokenSet.add(d.fcmToken);
              }
            }
            if (typeof c.fcmToken === 'string' && c.fcmToken.length >= 20 && c.fcmToken.length <= 512 && !/\s/.test(c.fcmToken) && !disabledTokens.has(c.fcmToken)) {
              tokenSet.add(c.fcmToken);
            }
          }
          const tokens = Array.from(tokenSet);
          topicSub = await subscribeTokensToTopic(env, fcmMessage.topic, tokens);
          const writes = targetChildren.map(c => ({
            collection: 'Notifications',
            docId: newDocId(),
            data: { childId: c.id, message: `${cleanTitle}: ${cleanBody}`, read: false, timestamp: new Date() }
          }));
          for (let i = 0; i < writes.length; i += 400) {
            await fsCommit(env, writes.slice(i, i + 400));
          }
        }
        const accessToken = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/firebase.messaging']);
        const fcmRes = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ message: fcmMessage })
        });
        if (!fcmRes.ok) return jsonResponse({ ok: false, configured: true, error: `FCM error (${fcmRes.status})` }, 502, request, env);
        const fcmOut = await fcmRes.json();
        await writeAuditLog(env, 'push_sent', {
          actorUid: caller.uid,
          targetType: body.targetType,
          childrenNotified: targetChildren.length,
          devicesTargeted: topicSub.targeted,
          devicesSubscribed: topicSub.count,
          failedCount: topicSub.failedCount
        });
        return jsonResponse({
          ok: true, configured: true, messageId: fcmOut.name || null,
          targetType: body.targetType,
          childrenNotified: targetChildren.length,
          devicesTargeted: topicSub.targeted,
          devicesSubscribed: topicSub.count,
          failedCount: topicSub.failedCount,
          topicSubscribed: topicSub.ok,
          warning: topicSub.ok ? null : `تعذر ربط بعض الأجهزة بالموضوع (فشل ${topicSub.failedCount} من ${topicSub.targeted}).`
        }, 200, request, env);
      }

      // Usage (Authenticated Leader / Super Only)
      if (request.method === 'GET' && pathname === '/api/usage') {
        const auth = await authenticateCaller(request, env);
        if (auth.error) return auth.error;
        if (!['leader', 'super'].includes(auth.caller.role)) return jsonResponse({ ok: false, error: 'غير مصرح.' }, 403, request, env);
        return jsonResponse({
          ok: true,
          projectId,
          proofStorage: {
            configured: r2Configured,
            backend: r2Configured ? 'cloudinary' : 'unconfigured',
            maxUploadBytes: MAX_PROOF_BYTES,
            dailyChildQuota: DAILY_CHILD_PROOF_QUOTA
          },
          push: {
            configured: Boolean(sa),
            projectId,
            vapidConfigured: Boolean((env.FIREBASE_VAPID_KEY || '').trim())
          }
        }, 200, request, env);
      }

      return jsonResponse({ ok: false, error: 'Not Found' }, 404, request, env);
    } catch (err) {
      return jsonResponse({ ok: false, error: 'حدث خطأ داخلي في الخادم.' }, 500, request, env);
    }
  }
};

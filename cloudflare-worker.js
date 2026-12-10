/**
 * SHINE - Cloudflare Worker (Free Push Notification Proxy for GitHub Pages + Capacitor APK)
 * Zero dependencies, pure Web Crypto API, works 100% on Cloudflare Workers Free Tier (100,000 req/day).
 *
 * Required Cloudflare Secret / Environment Variable:
 *   FIREBASE_SERVICE_ACCOUNT_JSON  -> Full JSON content of Firebase Service Account key
 *
 * Optional Environment Variables:
 *   FIREBASE_PROJECT_ID   -> Defaults to project_id inside FIREBASE_SERVICE_ACCOUNT_JSON (or "e3dadi-e3dadi")
 *   SUPER_ADMIN_PIN       -> Optional override; falls back to Firestore Settings/Config.superAdminPin
 *   SESSION_SECRET        -> Optional HMAC secret for admin tokens (auto-derived if omitted)
 *   ALLOWED_ORIGINS       -> Optional comma-separated extra origins
 */

const DEFAULT_FIREBASE_PROJECT_ID = 'e3dadi-e3dadi';

const STATIC_ALLOWED_ORIGINS = new Set([
  'https://samer-sergius.github.io',
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
]);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const rateLimitMap = new Map();

// In-memory isolate cache for Google OAuth2 access tokens (reduces token calls per isolate)
const cachedOAuthTokens = new Map();

function isAllowedOrigin(origin, env) {
  if (!origin) return false;
  if (STATIC_ALLOWED_ORIGINS.has(origin)) return true;
  const extra = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return extra.includes(origin);
}

function buildCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (!isAllowedOrigin(origin, env)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  };
}

function jsonResponse(data, status = 200, request = null, env = {}) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    ...(request ? buildCorsHeaders(request, env) : {})
  };
  return new Response(JSON.stringify(data), { status, headers });
}

function checkRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || entry.resetAt < now) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count++;
  return true;
}

function base64UrlEncodeBytes(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlEncodeString(str) {
  return base64UrlEncodeBytes(textEncoder.encode(str));
}

function base64UrlDecodeToString(b64u) {
  const b64 = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return textDecoder.decode(bytes);
}

function safeTimingEqual(a, b) {
  const bytesA = textEncoder.encode(String(a ?? ''));
  const bytesB = textEncoder.encode(String(b ?? ''));
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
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

function isValidFirestoreId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{4,128}$/.test(id);
}

function getServiceAccountConfig(env) {
  const raw = (env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    const parsed = raw.startsWith('{')
      ? JSON.parse(raw)
      : JSON.parse(textDecoder.decode(Uint8Array.from(atob(raw), c => c.charCodeAt(0))));
    if (parsed && parsed.client_email && parsed.private_key) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function pemToArrayBuffer(pem) {
  const cleanPem = String(pem || '')
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(cleanPem);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function getGoogleAccessToken(env, scopes) {
  const sa = getServiceAccountConfig(env);
  if (!sa) return null;

  const scopeKey = scopes.join(' ');
  const cached = cachedOAuthTokens.get(scopeKey);
  if (cached && cached.expiresAt > Date.now() + 60000) {
    return cached.token;
  }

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

  const signatureBuffer = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    textEncoder.encode(signingInput)
  );
  const assertion = `${signingInput}.${base64UrlEncodeBytes(signatureBuffer)}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(assertion)}`
  });

  if (!resp.ok) {
    throw new Error(`OAuth token exchange failed (${resp.status})`);
  }

  const data = await resp.json();
  cachedOAuthTokens.set(scopeKey, {
    token: data.access_token,
    expiresAt: Date.now() + ((Number(data.expires_in) || 3500) * 1000)
  });
  return data.access_token;
}

async function firestoreFetch(env, relPath, options = {}) {
  const sa = getServiceAccountConfig(env);
  const projectId = sa?.project_id || env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents${relPath}`;
  const headers = { ...(options.headers || {}) };
  try {
    const token = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/datastore']);
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {}
  return fetch(url, { ...options, headers });
}

async function getHmacKey(env) {
  const sa = getServiceAccountConfig(env);
  const rawSecret = (env.SESSION_SECRET || '').trim() ||
    (sa ? `${sa.client_email}::${sa.private_key}` : '');
  if (!rawSecret) return null;

  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(rawSecret));
  return crypto.subtle.importKey(
    'raw',
    digest,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signAdminToken(env, payloadObj) {
  const key = await getHmacKey(env);
  if (!key) throw new Error('Server secret not configured');
  const payload = base64UrlEncodeString(JSON.stringify(payloadObj));
  const sigBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payload));
  return `${payload}.${base64UrlEncodeBytes(sigBuf)}`;
}

async function verifyAdminToken(env, authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const key = await getHmacKey(env);
  if (!key) return null;

  const raw = authHeader.slice(7).trim();
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;

  const expectedBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payload));
  const expectedSig = base64UrlEncodeBytes(expectedBuf);
  if (!safeTimingEqual(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(base64UrlDecodeToString(payload));
    if (!decoded || !decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

async function readJsonBody(request) {
  try {
    const text = await request.text();
    if (!text || text.length > 65536) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
    }

    // Health check route when opening the Worker URL directly
    if (request.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      const sa = getServiceAccountConfig(env);
      return jsonResponse({
        ok: true,
        service: 'SHINE Push Notification Worker',
        configured: Boolean(sa),
        projectId: sa?.project_id || env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID
      }, 200, request, env);
    }

    // Usage status route (matches /api/usage in app.js)
    if (request.method === 'GET' && pathname === '/api/usage') {
      const adminSession = await verifyAdminToken(env, request.headers.get('Authorization'));
      if (!adminSession || adminSession.role !== 'super') {
        return jsonResponse({ ok: false, error: 'صلاحيات المشرف مطلوبة.' }, 401, request, env);
      }
      const sa = getServiceAccountConfig(env);
      const cloudName = env.CLOUDINARY_CLOUD_NAME || 'oiogzcfg';
      return jsonResponse({
        cloudinary: {
          configured: false,
          cloudName,
          message: 'مراقبة Cloudinary تعمل عند إضافة مفاتيحها؛ خادم الإشعارات السحابي متصل الآن.'
        },
        push: {
          configured: Boolean(sa),
          projectId: sa?.project_id || env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID,
          vapidConfigured: Boolean((env.FIREBASE_VAPID_KEY || '').trim())
        }
      }, 200, request, env);
    }

    // Admin / Leader authentication route -> issues Bearer token
    if (request.method === 'POST' && pathname === '/api/auth/admin-session') {
      try {
        const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
        if (!checkRateLimit(`auth:${ip}`, 10, 60000)) {
          return jsonResponse({ ok: false, error: 'محاولات كثيرة جداً، انتظر دقيقة.' }, 429, request, env);
        }
        const sa = getServiceAccountConfig(env);
        if (!sa && !(env.SESSION_SECRET || '').trim()) {
          return jsonResponse({ ok: false, error: 'FIREBASE_SERVICE_ACCOUNT_JSON غير مضبوط في Cloudflare Secrets.' }, 500, request, env);
        }

        const body = (await readJsonBody(request)) || {};
        const { role, pin } = body;
        if (typeof pin !== 'string' || !pin.trim() || pin.length > 64) {
          return jsonResponse({ ok: false, error: 'كود الدخول غير صالح.' }, 400, request, env);
        }
        const cleanPin = pin.trim();

        if (role === 'super') {
          let validSuperPin = (env.SUPER_ADMIN_PIN || '').trim();
          if (!validSuperPin) {
            const cfgRes = await firestoreFetch(env, '/Settings/Config');
            if (cfgRes.ok) {
              const cfgJson = await cfgRes.json();
              validSuperPin = cfgJson?.fields?.superAdminPin?.stringValue || '';
            }
          }

          // Change the super-admin PIN through a protected server route
          if (request.method === 'POST' && pathname === '/api/auth/super-pin') {
            try {
              const adminSession = await verifyAdminToken(env, request.headers.get('Authorization'));
              if (!adminSession || adminSession.role !== 'super') {
                return jsonResponse({ ok: false, error: 'صلاحيات المشرف مطلوبة.' }, 401, request, env);
              }
              const body = (await readJsonBody(request)) || {};
              const newPin = String(body.newPin || '').trim();
              if (!/^\d{6,10}$/.test(newPin) || ['1111', '104026'].includes(newPin)) {
                return jsonResponse({ ok: false, error: 'الكود الجديد لازم يكون 6 إلى 10 أرقام وغير ضعيف.' }, 400, request, env);
              }
              const updateRes = await firestoreFetch(env, '/Settings/Config?updateMask.fieldPaths=superAdminPin', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fields: { superAdminPin: { stringValue: newPin } } })
              });
              if (!updateRes.ok) {
                return jsonResponse({ ok: false, error: 'تعذر حفظ كود المشرف.' }, 502, request, env);
              }
              return jsonResponse({ ok: true }, 200, request, env);
            } catch {
              return jsonResponse({ ok: false, error: 'تعذر حفظ كود المشرف.' }, 500, request, env);
            }
          }
          if (!validSuperPin || !safeTimingEqual(cleanPin, validSuperPin)) {
            return jsonResponse({ ok: false, error: 'كود القائد الأعلى غير صحيح.' }, 401, request, env);
          }
          const token = await signAdminToken(env, {
            role: 'super',
            team: 'All',
            name: 'القائد الأعلى',
            exp: Date.now() + 6 * 60 * 60 * 1000
          });
          return jsonResponse({ ok: true, token, role: 'super', team: 'All' }, 200, request, env);
        }

        if (role === 'leader') {
          const qRes = await firestoreFetch(env, ':runQuery', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              structuredQuery: {
                from: [{ collectionId: 'Leaders' }],
                where: {
                  fieldFilter: {
                    field: { fieldPath: 'pin' },
                    op: 'EQUAL',
                    value: { stringValue: cleanPin }
                  }
                },
                limit: 1
              }
            })
          });

          if (!qRes.ok) {
            return jsonResponse({ ok: false, error: 'تعذر التحقق من بيانات القائد.' }, 502, request, env);
          }
          const rows = await qRes.json();
          const matched = Array.isArray(rows) ? rows.find(r => r && r.document) : null;
          if (!matched) {
            return jsonResponse({ ok: false, error: 'كود القائد غير صحيح.' }, 401, request, env);
          }
          const fields = matched.document.fields || {};
          const team = fields.team?.stringValue || 'All';
          const name = fields.name?.stringValue || 'القائد';
          const token = await signAdminToken(env, {
            role: 'leader',
            team,
            name,
            exp: Date.now() + 6 * 60 * 60 * 1000
          });
          return jsonResponse({ ok: true, token, role: 'leader', team, name }, 200, request, env);
        }

        return jsonResponse({ ok: false, error: 'نوع الحساب غير مدعوم.' }, 400, request, env);
      } catch {
        return jsonResponse({ ok: false, error: 'حدث خطأ أثناء التحقق من الصلاحية.' }, 500, request, env);
      }
    }

    // Topic subscription route for APK / Child FCM token (free FCM Topics)
    if (request.method === 'POST' && pathname === '/api/push/subscribe-topic') {
      try {
        const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
        if (!checkRateLimit(`sub:${ip}`, 30, 60000)) {
          return jsonResponse({ ok: false, error: 'Rate limit exceeded' }, 429, request, env);
        }
        const body = (await readJsonBody(request)) || {};
        const { token, childId, oldTeamName } = body;

        if (typeof token !== 'string' || token.length < 20 || token.length > 512 || /\s/.test(token)) {
          return jsonResponse({ ok: false, error: 'Invalid FCM token' }, 400, request, env);
        }
        if (!isValidFirestoreId(childId)) {
          return jsonResponse({ ok: false, error: 'Invalid childId' }, 400, request, env);
        }

        const sa = getServiceAccountConfig(env);
        if (!sa) {
          return jsonResponse({ ok: false, configured: false }, 200, request, env);
        }

        const childRes = await firestoreFetch(env, `/Children/${encodeURIComponent(childId)}`);
        if (!childRes.ok) {
          return jsonResponse({ ok: false, error: 'Child not found' }, 404, request, env);
        }
        const childJson = await childRes.json();
        const actualTeam = childJson?.fields?.team?.stringValue || '';

        const accessToken = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/firebase.messaging']);
        const subscribeTopic = async (topic, methodPath) => {
          if (!/^(shine_all|shine_team_[a-z0-9]{1,32})$/.test(topic)) return false;
          const r = await fetch(`https://iid.googleapis.com/iid/v1:${methodPath}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
              access_token_auth: 'true'
            },
            body: JSON.stringify({
              to: `/topics/${topic}`,
              registration_tokens: [token]
            })
          });
          return r.ok;
        };

        const topicsSubscribed = ['shine_all'];
        await subscribeTopic('shine_all', 'batchAdd');

        if (actualTeam && actualTeam !== 'بدون فريق') {
          const teamTopic = toFcmTopicName('team', actualTeam);
          await subscribeTopic(teamTopic, 'batchAdd');
          topicsSubscribed.push(teamTopic);
        }

        if (typeof oldTeamName === 'string' && oldTeamName.trim() && oldTeamName.trim() !== actualTeam && oldTeamName !== 'بدون فريق') {
          const oldTopic = toFcmTopicName('team', oldTeamName);
          await subscribeTopic(oldTopic, 'batchRemove');
        }

        return jsonResponse({ ok: true, configured: true, topics: topicsSubscribed }, 200, request, env);
      } catch {
        return jsonResponse({ ok: false, error: 'Failed to sync topic subscription' }, 500, request, env);
      }
    }

    // Send FCM HTTP v1 Push Notification (Protected by Bearer token + role/team checks)
    if (request.method === 'POST' && pathname === '/api/push/send') {
      try {
        const adminSession = await verifyAdminToken(env, request.headers.get('Authorization'));
        if (!adminSession) {
          return jsonResponse({ ok: false, error: 'يرجى إعادة تسجيل الدخول لتأكيد صلاحية الإرسال.' }, 401, request, env);
        }

        const reqBody = (await readJsonBody(request)) || {};
        const { targetType, teamName, childId, category, title, body } = reqBody;
        const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 100) : '';
        const cleanBody = typeof body === 'string' ? body.trim().slice(0, 400) : '';
        const cleanCategory = ['gift', 'deduction', 'general'].includes(category) ? category : 'general';

        if (!cleanTitle || !cleanBody) {
          return jsonResponse({ ok: false, error: 'اكتب عنوان ونص الإشعار.' }, 400, request, env);
        }
        if (!['all', 'team', 'child'].includes(targetType)) {
          return jsonResponse({ ok: false, error: 'وجهة الإشعار غير صالحة.' }, 400, request, env);
        }

        const isUnscoped = adminSession.role === 'super' || adminSession.team === 'All';
        if (!isUnscoped) {
          if (targetType === 'all') {
            return jsonResponse({ ok: false, error: 'إرسال إشعار للجميع متاح فقط للقائد الأعلى أو المشرف العام.' }, 403, request, env);
          }
          if (targetType === 'team' && String(teamName || '').trim() !== adminSession.team) {
            return jsonResponse({ ok: false, error: 'يمكنك الإرسال لأعضاء فرقتك فقط.' }, 403, request, env);
          }
        }

        const sa = getServiceAccountConfig(env);
        if (!sa) {
          return jsonResponse({
            ok: false,
            configured: false,
            reason: 'FIREBASE_SERVICE_ACCOUNT_JSON غير مضبوط في Cloudflare Secrets.'
          }, 200, request, env);
        }

        const fcmMessage = {
          notification: {
            title: cleanTitle,
            body: cleanBody
          },
          data: {
            category: cleanCategory,
            targetType: String(targetType),
            teamName: String(teamName || ''),
            sentBy: String(adminSession.name || 'القائد'),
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
          const cleanTeam = typeof teamName === 'string' ? teamName.trim() : '';
          if (!cleanTeam || cleanTeam === 'بدون فريق') {
            return jsonResponse({ ok: false, error: 'اختر فرقة صالحة.' }, 400, request, env);
          }
          fcmMessage.topic = toFcmTopicName('team', cleanTeam);
        } else if (targetType === 'child') {
          if (!isValidFirestoreId(childId)) {
            return jsonResponse({ ok: false, error: 'معرف الطفل غير صالح.' }, 400, request, env);
          }
          const childRes = await firestoreFetch(env, `/Children/${encodeURIComponent(childId)}`);
          if (!childRes.ok) {
            return jsonResponse({ ok: false, error: 'حساب الطفل غير موجود.' }, 404, request, env);
          }
          const childJson = await childRes.json();
          const childTeam = childJson?.fields?.team?.stringValue || '';
          if (!isUnscoped && childTeam !== adminSession.team) {
            return jsonResponse({ ok: false, error: 'هذا الطفل ليس ضمن فرقتك.' }, 403, request, env);
          }
          const fcmToken = childJson?.fields?.fcmToken?.stringValue || '';
          if (!fcmToken) {
            return jsonResponse({
              ok: false,
              configured: true,
              noDeviceToken: true,
              reason: 'الطفل لم يفعل إشعارات الجهاز بعد (تم حفظ الإشعار داخل التطبيق فقط).'
            }, 200, request, env);
          }
          fcmMessage.token = fcmToken;
        }

        const projectId = sa.project_id || env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID;
        const accessToken = await getGoogleAccessToken(env, ['https://www.googleapis.com/auth/firebase.messaging']);
        const fcmRes = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`
          },
          body: JSON.stringify({ message: fcmMessage })
        });

        if (!fcmRes.ok) {
          const errTxt = await fcmRes.text();
          return jsonResponse({
            ok: false,
            configured: true,
            error: `FCM error (${fcmRes.status})`,
            details: errTxt.slice(0, 180)
          }, 502, request, env);
        }

        const fcmOut = await fcmRes.json();
        return jsonResponse({
          ok: true,
          configured: true,
          messageId: fcmOut.name || null,
          topic: fcmMessage.topic || null
        }, 200, request, env);
      } catch {
        return jsonResponse({ ok: false, error: 'تعذر إرسال الإشعار عبر FCM.' }, 500, request, env);
      }
    }

    return jsonResponse({ ok: false, error: 'Not Found' }, 404, request, env);
  }
};

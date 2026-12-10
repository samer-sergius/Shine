import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'e3dadi-e3dadi';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const BLOCKED_FILES = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/metadata.json',
  '/.env',
  '/.env.example',
  '/.gitignore',
  '/shine-debug.keystore',
  '/service-account.json',
  '/cloudflare-worker.js'
]);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://res.cloudinary.com; connect-src 'self' https://*.googleapis.com https://*.gstatic.com https://api.cloudinary.com wss:");
  if (BLOCKED_FILES.has(req.path)) {
    return res.status(404).send('Not Found');
  }
  next();
});

// Strict origin allowlist for Capacitor mobile app & local preview calling /api/*
const ALLOWED_CAPACITOR_ORIGINS = new Set([
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  `http://localhost:${PORT}`
]);

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_CAPACITOR_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

app.use('/api', express.json({ limit: '64kb' }));

// --- Security & Firebase Helpers ---
function safeTimingEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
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

function getServiceAccountConfig() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    const parsed = raw.startsWith('{')
      ? JSON.parse(raw)
      : JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    if (parsed && parsed.client_email && parsed.private_key) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

const cachedOAuthTokens = new Map();
async function getGoogleAccessToken(scopes) {
  const sa = getServiceAccountConfig();
  if (!sa) return null;
  const scopeKey = scopes.join(' ');
  const cached = cachedOAuthTokens.get(scopeKey);
  if (cached && cached.expiresAt > Date.now() + 60000) {
    return cached.token;
  }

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
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(signingInput)
    .sign(sa.private_key, 'base64url');

  const assertion = `${signingInput}.${signature}`;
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

async function firestoreFetch(relPath, options = {}) {
  const projectId = getServiceAccountConfig()?.project_id || FIREBASE_PROJECT_ID;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents${relPath}`;
  const headers = { ...(options.headers || {}) };
  try {
    const token = await getGoogleAccessToken(['https://www.googleapis.com/auth/datastore']);
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {}
  return fetch(url, { ...options, headers });
}

function signAdminToken(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const raw = authHeader.slice(7).trim();
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!safeTimingEqual(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded || !decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

function isValidFirestoreId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{4,128}$/.test(id);
}

// Simple in-memory rate limit for API protection
const rateLimitMap = new Map();
function checkRateLimit(key, maxReq = 30, windowMs = 60000) {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || entry.resetAt < now) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxReq) return false;
  entry.count++;
  return true;
}

// --- Admin Session Auth Route (for Server-Side Push API) ---
app.post('/api/auth/admin-session', async (req, res) => {
  try {
    if (!checkRateLimit(`auth:${req.ip}`, 20, 60000)) {
      return res.status(429).json({ ok: false, error: 'محاولات كثيرة جداً، انتظر دقيقة.' });
    }
    const { role, pin } = req.body || {};
    if (typeof pin !== 'string' || !pin.trim() || pin.length > 64) {
      return res.status(400).json({ ok: false, error: 'كود الدخول غير صالح.' });
    }
    const cleanPin = pin.trim();

    if (role === 'super') {
      let validSuperPin = (process.env.SUPER_ADMIN_PIN || '').trim();
      if (!validSuperPin) {
        const cfgRes = await firestoreFetch('/Settings/Config');
        if (cfgRes.ok) {
          const cfgJson = await cfgRes.json();
          validSuperPin = cfgJson?.fields?.superAdminPin?.stringValue || '';
        }
      }
      if (!validSuperPin || !safeTimingEqual(cleanPin, validSuperPin)) {
        return res.status(401).json({ ok: false, error: 'كود غير صحيح.' });
      }
      const token = signAdminToken({
        role: 'super',
        team: 'All',
        name: 'القائد الأعلى',
        exp: Date.now() + 6 * 60 * 60 * 1000
      });

      app.post('/api/auth/super-pin', async (req, res) => {
        try {
          const adminSession = verifyAdminToken(req.headers.authorization);
          if (!adminSession || adminSession.role !== 'super') {
            return res.status(401).json({ ok: false, error: 'صلاحيات المشرف مطلوبة.' });
          }
          const newPin = String(req.body?.newPin || '').trim();
          if (!/^\d{6,10}$/.test(newPin) || ['1111', '104026'].includes(newPin)) {
            return res.status(400).json({ ok: false, error: 'الكود الجديد لازم يكون 6 إلى 10 أرقام وغير ضعيف.' });
          }
          const updateRes = await firestoreFetch('/Settings/Config?updateMask.fieldPaths=superAdminPin', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: { superAdminPin: { stringValue: newPin } } })
          });
          if (!updateRes.ok) {
            return res.status(502).json({ ok: false, error: 'تعذر حفظ كود المشرف.' });
          }
          return res.json({ ok: true });
        } catch {
          return res.status(500).json({ ok: false, error: 'تعذر حفظ كود المشرف.' });
        }
      });
      return res.json({ ok: true, token, role: 'super', team: 'All' });
    }

    if (role === 'leader') {
      const qRes = await firestoreFetch(':runQuery', {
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
        return res.status(502).json({ ok: false, error: 'تعذر التحقق من بيانات القائد.' });
      }
      const rows = await qRes.json();
      const matched = Array.isArray(rows) ? rows.find(r => r && r.document) : null;
      if (!matched) {
        return res.status(401).json({ ok: false, error: 'كود القائد غير صحيح.' });
      }
      const fields = matched.document.fields || {};
      const team = fields.team?.stringValue || 'All';
      const name = fields.name?.stringValue || 'القائد';
      const token = signAdminToken({
        role: 'leader',
        team,
        name,
        exp: Date.now() + 6 * 60 * 60 * 1000
      });
      return res.json({ ok: true, token, role: 'leader', team, name });
    }

    return res.status(400).json({ ok: false, error: 'نوع الحساب غير مدعوم.' });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'حدث خطأ أثناء التحقق.' });
  }
});

// --- Subscribe Child FCM Token to Global + Team Topics (Free FCM Topics API) ---
app.post('/api/push/subscribe-topic', async (req, res) => {
  try {
    if (!checkRateLimit(`sub:${req.ip}`, 30, 60000)) {
      return res.status(429).json({ ok: false, error: 'Rate limit exceeded' });
    }
    const { token, childId, oldTeamName } = req.body || {};
    if (typeof token !== 'string' || token.length < 20 || token.length > 512 || /\s/.test(token)) {
      return res.status(400).json({ ok: false, error: 'Invalid FCM token' });
    }
    if (!isValidFirestoreId(childId)) {
      return res.status(400).json({ ok: false, error: 'Invalid childId' });
    }

    const sa = getServiceAccountConfig();
    if (!sa) {
      return res.json({ ok: false, configured: false });
    }

    // Verify child exists and read authoritative team from Firestore
    const childRes = await firestoreFetch(`/Children/${encodeURIComponent(childId)}`);
    if (!childRes.ok) {
      return res.status(404).json({ ok: false, error: 'Child not found' });
    }
    const childJson = await childRes.json();
    const actualTeam = childJson?.fields?.team?.stringValue || '';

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

    return res.json({ ok: true, configured: true, topics: topicsSubscribed });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'Failed to sync topic subscription' });
  }
});

// --- Send Push Notification via FCM HTTP v1 (Authenticated Admin Only) ---
app.post('/api/push/send', async (req, res) => {
  try {
    const adminSession = verifyAdminToken(req.headers.authorization);
    if (!adminSession) {
      return res.status(401).json({ ok: false, error: 'يرجى إعادة تسجيل الدخول لتأكيد صلاحية الإرسال.' });
    }
    if (!checkRateLimit(`push:${adminSession.name}:${req.ip}`, 25, 60000)) {
      return res.status(429).json({ ok: false, error: 'تم إرسال إشعارات كثيرة بسرعة، انتظر لحظة.' });
    }

    const { targetType, teamName, childId, category, title, body } = req.body || {};
    const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 100) : '';
    const cleanBody = typeof body === 'string' ? body.trim().slice(0, 400) : '';
    const cleanCategory = ['gift', 'deduction', 'general'].includes(category) ? category : 'general';

    if (!cleanTitle || !cleanBody) {
      return res.status(400).json({ ok: false, error: 'اكتب عنوان ونص الإشعار.' });
    }
    if (!['all', 'team', 'child'].includes(targetType)) {
      return res.status(400).json({ ok: false, error: 'وجهة الإشعار غير صالحة.' });
    }

    // Scope enforcement for team leaders
    const isUnscoped = adminSession.role === 'super' || adminSession.team === 'All';
    if (!isUnscoped) {
      if (targetType === 'all') {
        return res.status(403).json({ ok: false, error: 'إرسال إشعار للجميع متاح فقط للقائد الأعلى أو المشرف العام.' });
      }
      if (targetType === 'team' && String(teamName || '').trim() !== adminSession.team) {
        return res.status(403).json({ ok: false, error: 'يمكنك الإرسال لأعضاء فرقتك فقط.' });
      }
    }

    const sa = getServiceAccountConfig();
    if (!sa) {
      return res.json({
        ok: false,
        configured: false,
        reason: 'FIREBASE_SERVICE_ACCOUNT_JSON غير مضبوط على الخادم بعد.'
      });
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
        return res.status(400).json({ ok: false, error: 'اختر فرقة صالحة.' });
      }
      fcmMessage.topic = toFcmTopicName('team', cleanTeam);
    } else if (targetType === 'child') {
      if (!isValidFirestoreId(childId)) {
        return res.status(400).json({ ok: false, error: 'معرف الطفل غير صالح.' });
      }
      const childRes = await firestoreFetch(`/Children/${encodeURIComponent(childId)}`);
      if (!childRes.ok) {
        return res.status(404).json({ ok: false, error: 'حساب الطفل غير موجود.' });
      }
      const childJson = await childRes.json();
      const childTeam = childJson?.fields?.team?.stringValue || '';
      if (!isUnscoped && childTeam !== adminSession.team) {
        return res.status(403).json({ ok: false, error: 'هذا الطفل ليس ضمن فرقتك.' });
      }
      const fcmToken = childJson?.fields?.fcmToken?.stringValue || '';
      if (!fcmToken) {
        return res.json({
          ok: false,
          configured: true,
          noDeviceToken: true,
          reason: 'الطفل لم يفعل إشعارات الجهاز بعد (تم حفظ الإشعار داخل التطبيق فقط).'
        });
      }
      fcmMessage.token = fcmToken;
    }

    const projectId = sa.project_id || FIREBASE_PROJECT_ID;
    const accessToken = await getGoogleAccessToken(['https://www.googleapis.com/auth/firebase.messaging']);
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
      return res.status(502).json({
        ok: false,
        configured: true,
        error: `FCM error (${fcmRes.status})`,
        details: errTxt.slice(0, 180)
      });
    }

    const fcmOut = await fcmRes.json();
    return res.json({
      ok: true,
      configured: true,
      messageId: fcmOut.name || null,
      topic: fcmMessage.topic || null
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'تعذر إرسال الإشعار عبر FCM.' });
  }
});

// --- Usage & Quota API ---
app.get('/api/usage', async (req, res) => {
  const adminSession = verifyAdminToken(req.headers.authorization);
  if (!adminSession || adminSession.role !== 'super') {
    return res.status(401).json({ ok: false, error: 'صلاحيات المشرف مطلوبة.' });
  }
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || 'oiogzcfg';
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const sa = getServiceAccountConfig();
  const pushInfo = {
    configured: Boolean(sa),
    projectId: sa?.project_id || FIREBASE_PROJECT_ID,
    vapidConfigured: Boolean((process.env.FIREBASE_VAPID_KEY || '').trim())
  };

  if (!apiKey || !apiSecret) {
    return res.json({
      cloudinary: {
        configured: false,
        cloudName,
        message: 'CLOUDINARY_API_KEY و CLOUDINARY_API_SECRET غير مضافين في متغيرات البيئة.'
      },
      push: pushInfo
    });
  }

  try {
    const auth = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/usage`, {
      headers: {
        Authorization: `Basic ${auth}`
      }
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(502).json({
        cloudinary: {
          configured: true,
          cloudName,
          error: `Cloudinary API error (${response.status})`,
          details: errText.slice(0, 200)
        },
        push: pushInfo
      });
    }

    const data = await response.json();
    const creditsLimit = data.credits?.limit ?? null;
    const creditsUsed = data.credits?.usage ?? null;
    const creditsRemaining = (creditsLimit !== null && creditsUsed !== null)
      ? Math.max(0, Number((creditsLimit - creditsUsed).toFixed(2)))
      : null;

    const storageUsedBytes = data.storage?.usage ?? 0;
    const storageLimitBytes = data.storage?.limit ?? (creditsLimit !== null ? creditsLimit * 1024 * 1024 * 1024 : null);
    const storageRemainingBytes = storageLimitBytes !== null
      ? Math.max(0, storageLimitBytes - storageUsedBytes)
      : null;

    return res.json({
      cloudinary: {
        configured: true,
        cloudName,
        plan: data.plan || 'Free',
        lastUpdated: data.last_updated || null,
        credits: {
          used: creditsUsed,
          limit: creditsLimit,
          remaining: creditsRemaining,
          usedPercent: data.credits?.used_percent ?? null
        },
        storage: {
          usedBytes: storageUsedBytes,
          limitBytes: storageLimitBytes,
          remainingBytes: storageRemainingBytes,
          usedPercent: data.storage?.used_percent ?? null
        },
        bandwidth: {
          usedBytes: data.bandwidth?.usage ?? 0,
          limitBytes: data.bandwidth?.limit ?? null
        },
        objectsCount: data.objects?.usage ?? null
      },
      push: pushInfo
    });
  } catch (error) {
    return res.status(500).json({
      cloudinary: {
        configured: true,
        cloudName,
        error: 'تعذر الاتصال بخادم Cloudinary'
      },
      push: pushInfo
    });
  }
});

app.use(express.static(__dirname, {
  index: 'index.html',
  dotfiles: 'deny',
  fallthrough: true
}));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`SHINE server listening on http://0.0.0.0:${PORT}`);
});

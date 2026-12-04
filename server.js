import express from 'express';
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

const BLOCKED_FILES = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/metadata.json',
  '/.env',
  '/.env.example',
  '/.gitignore',
  '/shine-debug.keystore'
]);

app.use((req, res, next) => {
  if (BLOCKED_FILES.has(req.path)) {
    return res.status(404).send('Not Found');
  }
  next();
});

app.get('/api/usage', async (req, res) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || 'oiogzcfg';
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!apiKey || !apiSecret) {
    return res.json({
      cloudinary: {
        configured: false,
        cloudName,
        message: 'CLOUDINARY_API_KEY و CLOUDINARY_API_SECRET غير مضافين في متغيرات البيئة.'
      }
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
        }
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
      }
    });
  } catch (error) {
    return res.status(500).json({
      cloudinary: {
        configured: true,
        cloudName,
        error: 'تعذر الاتصال بخادم Cloudinary'
      }
    });
  }
});

app.use(express.static(__dirname, {
  index: 'index.html',
  dotfiles: 'ignore'
}));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`SHINE server listening on http://0.0.0.0:${PORT}`);
});

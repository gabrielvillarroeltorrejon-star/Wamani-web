const DEFAULT_PROD_ORIGINS = [
  'https://wamani.cl',
  'https://www.wamani.cl'
];

const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174'
];

const rateLimitStore = new Map();

export function getAllowedOrigins() {
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  const siteUrl = (process.env.SITE_URL || process.env.VITE_SITE_URL || '').trim().replace(/\/$/, '');
  const list = [...DEFAULT_PROD_ORIGINS, ...extra];
  if (siteUrl) list.push(siteUrl);

  if (process.env.NODE_ENV !== 'production') {
    list.push(...DEV_ORIGINS);
  }

  return Array.from(new Set(list));
}

export function applyCors(req, res, methods = 'POST,OPTIONS', allowAuthHeader = false) {
  const allowed = getAllowedOrigins();
  const origin = req.headers?.origin;

  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader(
    'Access-Control-Allow-Headers',
    allowAuthHeader ? 'Content-Type, Authorization' : 'Content-Type'
  );

  if (origin) {
    if (allowed.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else {
      return false;
    }
  }
  return true;
}

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeSubject(value) {
  return String(value || '')
    .replace(/[\r\n\0]+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function validateReturnUrl(candidateUrl) {
  const fallbackBase = (process.env.SITE_URL || process.env.VITE_SITE_URL || 'https://wamani.cl').replace(/\/$/, '');
  const fallback = `${fallbackBase}/checkout`;

  if (!candidateUrl || typeof candidateUrl !== 'string') {
    return fallback;
  }

  try {
    const parsed = new URL(candidateUrl);
    const allowed = getAllowedOrigins();
    if (!allowed.includes(parsed.origin)) {
      return fallback;
    }
    return parsed.toString();
  } catch {
    return fallback;
  }
}

export function checkRateLimit(req, keyPrefix, maxRequests = 30, windowMs = 60 * 1000) {
  const forwarded = req.headers?.['x-forwarded-for'];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : String(forwarded || '')).split(',')[0].trim()
    || req.socket?.remoteAddress
    || 'unknown';
  const key = `${keyPrefix}:${ip}`;
  const now = Date.now();
  const record = rateLimitStore.get(key);

  if (!record || now > record.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1 };
  }

  if (record.count >= maxRequests) {
    return { allowed: false, remaining: 0, retryAfterSec: Math.ceil((record.resetAt - now) / 1000) };
  }

  record.count += 1;
  return { allowed: true, remaining: maxRequests - record.count };
}

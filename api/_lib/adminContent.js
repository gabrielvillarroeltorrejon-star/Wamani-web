export const ALLOWED_SITE_CONTENT_KEYS = [
  'main_content',
  'experiences_catalog',
  'gallery_images',
  'discount_codes',
  'tour_packages'
];

export const ALLOWED_MEDIA_MIME_TYPES = [
  'image/webp',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/avif'
];

export const MAX_MEDIA_UPLOAD_BYTES = 3_200_000;

const MIME_TO_EXT = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/avif': 'avif'
};

export function isAllowedSiteContentKey(key) {
  return typeof key === 'string' && ALLOWED_SITE_CONTENT_KEYS.includes(key);
}

export function sanitizeStorageFolder(folder) {
  const cleaned = String(folder || '').trim();
  if (/^[a-z0-9_-]{1,40}$/i.test(cleaned)) {
    return cleaned.toLowerCase();
  }
  return 'uploads';
}

export function sanitizeStorageFileName(fileName, contentType) {
  const ext = MIME_TO_EXT[String(contentType || '').toLowerCase()] || 'webp';
  const raw = String(fileName || 'imagen')
    .trim()
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const base = raw || 'imagen';
  return `${base}.${ext}`;
}

export function validateMediaUploadPayload({ folder, fileName, contentType, base64Data } = {}) {
  const normalizedMime = String(contentType || '').trim().toLowerCase();
  if (!ALLOWED_MEDIA_MIME_TYPES.includes(normalizedMime)) {
    return {
      ok: false,
      error: `Tipo de imagen no permitido (${normalizedMime || 'vacío'}). Usa WebP, JPEG, PNG, GIF o AVIF.`
    };
  }

  if (typeof base64Data !== 'string' || base64Data.trim().length === 0) {
    return { ok: false, error: 'Datos de imagen vacíos.' };
  }

  const stripped = base64Data.trim().replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(stripped)) {
    return { ok: false, error: 'Formato Base64 inválido para la imagen.' };
  }

  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    return { ok: false, error: 'El archivo de imagen decodificado está vacío.' };
  }
  if (buffer.length > MAX_MEDIA_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `La imagen comprimida supera el máximo permitido de ${Math.round(MAX_MEDIA_UPLOAD_BYTES / 100000) / 10} MB.`
    };
  }

  const safeFolder = sanitizeStorageFolder(folder);
  const safeFile = sanitizeStorageFileName(fileName, normalizedMime);
  const uniquePrefix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `${safeFolder}/${uniquePrefix}-${safeFile}`;

  return {
    ok: true,
    buffer,
    path,
    contentType: normalizedMime
  };
}

export function extractMissingColumnName(error) {
  if (!error) return null;
  const code = String(error.code || '');
  const msg = String(error.message || '');

  // PostgREST PGRST204: "Could not find the 'child_price' column of 'experiences' in the schema cache"
  const pgrstMatch = msg.match(/Could not find the '([^']+)' column/i);
  if (pgrstMatch && pgrstMatch[1]) {
    return pgrstMatch[1];
  }

  // Postgres 42703: column "child_price" of relation "experiences" does not exist
  const pgMatch = msg.match(/column\s+(?:[a-z0-9_]+\.)?"?([a-z0-9_]+)"?\s+(?:of relation\s+"?[a-z0-9_]+"?\s+)?does not exist/i);
  if ((code === '42703' || code === 'PGRST204' || pgMatch) && pgMatch && pgMatch[1]) {
    return pgMatch[1];
  }

  return null;
}

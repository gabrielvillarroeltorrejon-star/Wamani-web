import { supabase, isSupabaseConfigured } from '@/shared/api/supabaseClient';
import { compressImageBlob, type CompressOptions } from './imageCompressor';

export const MEDIA_BUCKET = 'wamani_media';

const MIME_TO_EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/avif': 'avif'
};

function sanitizeFolder(folder?: string): string {
  const cleaned = String(folder || 'tours').trim();
  if (/^[a-z0-9_-]{1,40}$/i.test(cleaned)) {
    return cleaned.toLowerCase();
  }
  return 'tours';
}

function buildCleanStoragePath(folder: string, fileName: string, contentType: string): string {
  const ext = MIME_TO_EXT[String(contentType || '').toLowerCase()] || 'webp';
  const baseName = String(fileName || 'imagen')
    .trim()
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'imagen';
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${sanitizeFolder(folder)}/${unique}-${baseName}.${ext}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo codificar la imagen para subirla.'));
    reader.readAsDataURL(blob);
  });
}

async function getSessionAccessToken(): Promise<string> {
  if (!supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || '';
  } catch {
    return '';
  }
}

async function uploadBlobViaAdminApi(
  blob: Blob,
  folder: string,
  fileName: string
): Promise<{ ok: boolean; publicUrl?: string; error?: string }> {
  const token = await getSessionAccessToken();
  if (!token) {
    return {
      ok: false,
      error: 'Tu sesión administrativa no está activa. Vuelve a iniciar sesión en /admin.'
    };
  }

  try {
    const base64Data = await blobToBase64(blob);
    const res = await fetch('/api/admin-content', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        action: 'upload_media',
        folder: sanitizeFolder(folder),
        fileName,
        contentType: blob.type || 'image/webp',
        base64Data
      })
    });
    const text = await res.text();
    let payload: any = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      payload = {};
    }
    if (res.ok && payload?.publicUrl) {
      return { ok: true, publicUrl: String(payload.publicUrl) };
    }
    return {
      ok: false,
      error: payload?.error || `Error del servidor al subir imagen (HTTP ${res.status}).`
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Error de red al subir la imagen al servidor.'
    };
  }
}

export async function uploadBlobToCloud(
  blob: Blob,
  options: { folder?: string; fileName?: string } = {}
): Promise<string> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase Storage no está configurado en este entorno.');
  }

  const folder = sanitizeFolder(options.folder);
  const fileName = options.fileName || 'imagen';
  const contentType = blob.type || 'image/webp';
  const path = buildCleanStoragePath(folder, fileName, contentType);

  let directErrMessage = '';
  try {
    const { error: uploadErr } = await supabase.storage
      .from(MEDIA_BUCKET)
      .upload(path, blob, {
        contentType,
        upsert: true
      });

    if (!uploadErr) {
      const { data: pubData } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
      if (pubData?.publicUrl) {
        return pubData.publicUrl;
      }
      directErrMessage = 'No se obtuvo URL pública desde Supabase Storage.';
    } else {
      directErrMessage = uploadErr.message || 'Error subiendo directamente a Supabase Storage.';
    }
  } catch (err: any) {
    directErrMessage = err?.message || 'Excepción subiendo directamente a Supabase Storage.';
  }

  // Fallback seguro mediante backend autenticado (service_role / JWT admin bajo RLS)
  const apiResult = await uploadBlobViaAdminApi(blob, folder, fileName);
  if (apiResult.ok && apiResult.publicUrl) {
    return apiResult.publicUrl;
  }

  throw new Error(
    apiResult.error
      ? `No se pudo subir la fotografía a la nube. ${apiResult.error}`
      : `No se pudo subir la fotografía a Supabase Storage: ${directErrMessage}`
  );
}

/**
 * Comprime y sube una imagen a Supabase Storage (bucket wamani_media).
 * Si la subida directa falla por RLS o política de Storage, reintenta vía /api/admin-content.
 * Nunca guarda silenciosamente Data URLs gigantes cuando Supabase está configurado.
 */
export async function uploadImageToStorageOrBase64(
  file: File,
  options: CompressOptions & { folder?: string } = {}
): Promise<string> {
  const { folder = 'tours', ...compressOpts } = options;
  const { blob, dataUrl } = await compressImageBlob(file, compressOpts);

  if (isSupabaseConfigured && supabase) {
    return uploadBlobToCloud(blob, { folder, fileName: file.name });
  }

  // Solo en modo local sin Supabase configurado se devuelve dataUrl optimizado
  return dataUrl;
}

/**
 * Convierte una imagen legacy en formato data:image/... a Blob optimizado y la sube a Supabase Storage.
 */
export async function uploadDataUrlToStorage(
  dataUrl: string,
  options: { folder?: string; fileName?: string } = {}
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return dataUrl;
  if (!isSupabaseConfigured || !supabase) return dataUrl;

  const res = await fetch(dataUrl);
  let blob = await res.blob();
  const mimeMatch = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);/i);
  const guessedMime = mimeMatch?.[1]?.toLowerCase() || blob.type || 'image/webp';
  const ext = MIME_TO_EXT[guessedMime] || 'webp';
  const fileName = options.fileName || `migrated-${Date.now()}.${ext}`;

  // Recomprimir si la imagen embebida supera ~350 KB
  if (blob.size > 350_000) {
    try {
      const file = new File([blob], fileName, { type: guessedMime });
      const compressed = await compressImageBlob(file, { maxWidth: 1200, quality: 0.78, mimeType: 'image/webp' });
      blob = compressed.blob;
    } catch {
      // Conservar blob original si el navegador no soporta decodificarlo en canvas
    }
  }

  return uploadBlobToCloud(blob, { folder: options.folder || 'tours', fileName });
}

/**
 * Sube múltiples imágenes con concurrencia acotada para evitar saturar conexiones.
 */
export async function uploadMultipleImagesToStorage(
  files: FileList | File[],
  options: CompressOptions & { folder?: string } = {}
): Promise<string[]> {
  const fileArray = Array.from(files);
  const results: string[] = [];
  const batchSize = 3;

  for (let i = 0; i < fileArray.length; i += batchSize) {
    const batch = fileArray.slice(i, i + batchSize);
    const uploaded = await Promise.all(
      batch.map((file) => uploadImageToStorageOrBase64(file, options))
    );
    results.push(...uploaded);
  }

  return results;
}

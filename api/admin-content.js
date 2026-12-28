import { applyCors, checkRateLimit } from './_lib/security.js';
import {
  getSupabaseAdmin,
  getSupabaseUserClient,
  getServiceRoleStatus,
  verifyAdminRequest
} from './_lib/supabaseAdmin.js';
import {
  isAllowedSiteContentKey,
  validateMediaUploadPayload,
  extractMissingColumnName
} from './_lib/adminContent.js';

const MEDIA_BUCKET = 'wamani_media';

function getDbClientForAdmin(authToken) {
  const serviceStatus = getServiceRoleStatus();
  const adminClient = getSupabaseAdmin();
  if (serviceStatus === 'service_role' && adminClient) {
    return adminClient;
  }
  const userClient = getSupabaseUserClient(authToken);
  return userClient || adminClient;
}

function formatDbError(actionLabel, error) {
  const code = String(error?.code || 'DB');
  const rawMsg = String(error?.message || 'Error desconocido');
  if (code === '42501' || /row-level security|permission denied|violates row-level/i.test(rawMsg)) {
    return `Permiso denegado al ${actionLabel} (${code}). Verifica que tu usuario sea administrador en Supabase (admin_users) y que SUPABASE_SERVICE_ROLE_KEY esté bien configurada.`;
  }
  if (code === '23505' || /duplicate key|unique constraint/i.test(rawMsg)) {
    return `Conflicto de identificador único al ${actionLabel} (${code}): ${rawMsg}`;
  }
  return `Error al ${actionLabel} (${code}): ${rawMsg}`;
}

async function upsertExperienceWithColumnFallback(dbClient, record) {
  const payload = { ...record };
  for (let attempt = 0; attempt < 8; attempt++) {
    const { error } = await dbClient
      .from('experiences')
      .upsert(payload, { onConflict: 'id' });
    if (!error) {
      return { ok: true };
    }
    const missingCol = extractMissingColumnName(error);
    if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
      delete payload[missingCol];
      continue;
    }
    return { ok: false, error };
  }
  return { ok: false, error: { code: 'SCHEMA', message: 'No se pudo adaptar el esquema de la tabla experiences.' } };
}

export default async function handler(req, res) {
  const corsOk = applyCors(req, res, 'GET,POST,OPTIONS', true);
  if (!corsOk) {
    return res.status(403).json({ ok: false, error: 'Origen no autorizado' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const rl = checkRateLimit(req, 'admin-content', 120, 60 * 1000);
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'Demasiadas solicitudes. Intenta en unos segundos.' });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return res.status(401).json({ ok: false, authorized: false, error: auth.error || 'No autorizado' });
  }

  const hasServiceRole = getServiceRoleStatus() === 'service_role';

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      authorized: true,
      email: auth.user?.email || '',
      hasServiceRole
    });
  }

  const dbClient = getDbClientForAdmin(auth.token);
  if (!dbClient) {
    return res.status(503).json({ ok: false, error: 'Supabase no configurado en el servidor.' });
  }

  const body = req.body || {};
  const action = String(body.action || '').trim();

  try {
    if (action === 'upsert_site_content') {
      const { key, data } = body;
      if (!isAllowedSiteContentKey(key)) {
        return res.status(400).json({ ok: false, error: `Clave site_content no permitida: ${String(key || '')}` });
      }
      if (data === undefined) {
        return res.status(400).json({ ok: false, error: 'Falta el payload "data" para guardar.' });
      }

      const { error } = await dbClient
        .from('site_content')
        .upsert({ key, data, updated_at: new Date().toISOString() }, { onConflict: 'key' });

      if (error) {
        console.error('admin-content upsert_site_content error:', key, error);
        return res.status(500).json({ ok: false, error: formatDbError(`guardar "${key}"`, error) });
      }

      return res.status(200).json({ ok: true, key });
    }

    if (action === 'upsert_experience') {
      const record = body.record;
      if (!record || typeof record !== 'object' || !record.id || !record.slug || !record.title) {
        return res.status(400).json({ ok: false, error: 'Datos incompletos para guardar la experiencia (id, slug y title requeridos).' });
      }

      const result = await upsertExperienceWithColumnFallback(dbClient, record);
      if (!result.ok) {
        console.error('admin-content upsert_experience error:', record.id, result.error);
        return res.status(500).json({ ok: false, error: formatDbError('guardar el tour', result.error) });
      }

      return res.status(200).json({ ok: true, id: record.id });
    }

    if (action === 'delete_experience') {
      const id = String(body.id || '').trim();
      if (!id) {
        return res.status(400).json({ ok: false, error: 'Falta el id del tour a eliminar.' });
      }

      const { error } = await dbClient
        .from('experiences')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('admin-content delete_experience error:', id, error);
        return res.status(500).json({ ok: false, error: formatDbError('eliminar el tour', error) });
      }

      return res.status(200).json({ ok: true, id });
    }

    if (action === 'upload_media') {
      const validated = validateMediaUploadPayload({
        folder: body.folder,
        fileName: body.fileName,
        contentType: body.contentType,
        base64Data: body.base64Data
      });
      if (!validated.ok) {
        return res.status(400).json({ ok: false, error: validated.error });
      }

      let { error: uploadErr } = await dbClient.storage
        .from(MEDIA_BUCKET)
        .upload(validated.path, validated.buffer, {
          contentType: validated.contentType,
          upsert: true
        });

      if (uploadErr && hasServiceRole && /bucket not found/i.test(String(uploadErr.message || ''))) {
        await dbClient.storage.createBucket(MEDIA_BUCKET, { public: true });
        ({ error: uploadErr } = await dbClient.storage
          .from(MEDIA_BUCKET)
          .upload(validated.path, validated.buffer, {
            contentType: validated.contentType,
            upsert: true
          }));
      }

      if (uploadErr) {
        console.error('admin-content upload_media error:', uploadErr);
        return res.status(500).json({
          ok: false,
          error: formatDbError('subir la fotografía a Storage', uploadErr)
        });
      }

      const { data: pubData } = dbClient.storage.from(MEDIA_BUCKET).getPublicUrl(validated.path);
      if (!pubData?.publicUrl) {
        return res.status(500).json({ ok: false, error: 'La imagen se subió pero no se obtuvo URL pública.' });
      }

      return res.status(200).json({
        ok: true,
        publicUrl: pubData.publicUrl,
        path: validated.path
      });
    }

    return res.status(400).json({ ok: false, error: `Acción administrativa no soportada: ${action || '(vacía)'}` });
  } catch (err) {
    console.error('admin-content unhandled error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Error interno en el servidor.' });
  }
}

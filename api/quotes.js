import crypto from 'node:crypto';
import { applyCors, checkRateLimit } from './_lib/security.js';
import {
  getSupabaseAdmin,
  getSupabaseUserClient,
  getServiceRoleStatus,
  verifyAdminRequest
} from './_lib/supabaseAdmin.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return code === '42P01' || code === 'PGRST205' || /relation .*custom_quotes.* does not exist|could not find the table .*custom_quotes/i.test(msg);
}

function getDbClientForAdmin(authToken) {
  const serviceStatus = getServiceRoleStatus();
  const adminClient = getSupabaseAdmin();
  if (serviceStatus === 'service_role' && adminClient) {
    return adminClient;
  }
  const userClient = getSupabaseUserClient(authToken);
  return userClient || adminClient;
}

function generateQuoteCode() {
  const bytes = crypto.randomBytes(8);
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `WAM-${suffix}`;
}

function getTodayCL() {
  return new Date().toISOString().split('T')[0];
}

function mapQuoteRow(row) {
  if (!row) return null;
  const today = getTodayCL();
  const isExpired = row.status === 'pending' && Boolean(row.valid_until) && String(row.valid_until) < today;
  return {
    id: row.id,
    code: row.code,
    status: isExpired ? 'expired' : row.status,
    clientName: row.client_name || '',
    clientEmail: row.client_email || '',
    clientPhone: row.client_phone || '',
    clientRut: row.client_rut || '',
    destination: row.destination || 'Santiago / Chile Central',
    defaultPax: Math.max(1, Number(row.default_pax) || 1),
    discountAmount: Math.max(0, Number(row.discount_amount) || 0),
    taxMode: row.tax_mode || 'iva_incluido',
    notes: row.notes || '',
    validUntil: row.valid_until || '',
    items: Array.isArray(row.items) ? row.items : [],
    buyOrder: row.buy_order || null,
    bookingId: row.booking_id || null,
    paidAt: row.paid_at || null,
    createdAt: row.created_at
  };
}

export default async function handler(req, res) {
  const corsOk = applyCors(req, res, 'GET,POST,DELETE,OPTIONS', true);
  if (!corsOk) {
    return res.status(403).json({ error: 'Origen no autorizado' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return res.status(503).json({ error: 'Supabase no configurado en el servidor.' });
  }

  if (req.method === 'GET') {
    const rawCode = typeof req.query?.code === 'string' ? req.query.code.trim().toUpperCase() : '';

    if (rawCode) {
      const rl = checkRateLimit(req, 'quotes-public-get', 40, 60 * 1000);
      if (!rl.allowed) {
        return res.status(429).json({ error: 'Demasiadas solicitudes. Intenta en unos segundos.' });
      }

      const { data: row, error } = await supabaseAdmin
        .from('custom_quotes')
        .select('*')
        .eq('code', rawCode)
        .maybeSingle();

      if (error) {
        if (isMissingTableError(error)) {
          return res.status(503).json({ error: 'Falta ejecutar la migración SQL 20261204_custom_quotes.sql en Supabase.' });
        }
        return res.status(500).json({ error: `Error al consultar la cotización (${error.code || 'DB'}): ${error.message}` });
      }

      if (!row) {
        if (getServiceRoleStatus() === 'anon_or_publishable') {
          return res.status(503).json({
            error: 'La variable SUPABASE_SERVICE_ROLE_KEY en Vercel tiene la clave pública (anon) en vez de la clave secreta (service_role). Actualízala en Vercel → Settings → Environment Variables.'
          });
        }
        return res.status(404).json({ error: 'Cotización no encontrada.' });
      }

      return res.status(200).json({ quote: mapQuoteRow(row) });
    }

    const auth = await verifyAdminRequest(req);
    if (!auth.authorized) {
      return res.status(401).json({ error: auth.error || 'No autorizado' });
    }

    const dbClient = getDbClientForAdmin(auth.token);
    const { data: rows, error } = await dbClient
      .from('custom_quotes')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      if (isMissingTableError(error)) {
        return res.status(503).json({ error: 'Falta ejecutar la migración SQL 20261204_custom_quotes.sql en Supabase.' });
      }
      return res.status(500).json({ error: `Error al listar cotizaciones (${error.code || 'DB'}): ${error.message}` });
    }

    return res.status(200).json({ quotes: (rows || []).map(mapQuoteRow) });
  }

  if (req.method === 'POST') {
    const auth = await verifyAdminRequest(req);
    if (!auth.authorized) {
      return res.status(401).json({ error: auth.error || 'No autorizado' });
    }

    const body = req.body || {};
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const normalizedItems = rawItems
      .map((it, idx) => ({
        id: String(it?.id || `it-${idx + 1}`).trim().slice(0, 64),
        title: String(it?.title || '').trim().slice(0, 160),
        description: String(it?.description || '').trim().slice(0, 500),
        quantity: Math.max(1, Math.min(30, Math.floor(Number(it?.quantity) || Number(body.defaultPax) || 1))),
        unitPrice: Math.round(Number(it?.unitPrice) || 0),
        defaultDate: String(it?.defaultDate || '').trim().slice(0, 20),
        defaultTimeSlot: String(it?.defaultTimeSlot || 'AM').trim().slice(0, 40)
      }))
      .filter((it) => it.title.length > 0 && Number.isFinite(it.unitPrice) && it.unitPrice >= 100);

    if (normalizedItems.length === 0) {
      return res.status(400).json({ error: 'Debes incluir al menos 1 tour o servicio válido (precio mínimo $100 CLP).' });
    }

    const id = `qt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const code = generateQuoteCode();
    const validUntil = body.validUntil
      ? String(body.validUntil).trim().slice(0, 20)
      : new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0];

    const record = {
      id,
      code,
      status: 'pending',
      client_name: String(body.clientName || '').trim().slice(0, 160),
      client_email: String(body.clientEmail || '').trim().slice(0, 160),
      client_phone: String(body.clientPhone || '').trim().slice(0, 40),
      client_rut: String(body.clientRut || '').trim().slice(0, 40),
      destination: String(body.destination || 'Santiago / Chile Central').trim().slice(0, 160),
      default_pax: Math.max(1, Math.min(30, Math.floor(Number(body.defaultPax) || 1))),
      discount_amount: Math.max(0, Math.round(Number(body.discountAmount) || 0)),
      tax_mode: ['iva_incluido', 'factura', 'exento', 'neto_mas_iva'].includes(body.taxMode)
        ? body.taxMode
        : 'iva_incluido',
      notes: String(body.notes || '').trim().slice(0, 1500),
      valid_until: validUntil,
      items: normalizedItems
    };

    const dbClient = getDbClientForAdmin(auth.token);
    const { data: inserted, error } = await dbClient
      .from('custom_quotes')
      .insert(record)
      .select('*')
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        return res.status(503).json({
          error: 'Falta crear la tabla custom_quotes en Supabase. Ejecuta la migración SQL 20261204_custom_quotes.sql.'
        });
      }
      console.error('Error al crear custom_quote:', error.code, error.message);
      return res.status(500).json({ error: `No se pudo guardar la cotización (${error.code || 'DB'}): ${error.message}` });
    }

    const replacesQuoteId = typeof body.replacesQuoteId === 'string' ? body.replacesQuoteId.trim() : '';
    if (replacesQuoteId) {
      try {
        await dbClient
          .from('custom_quotes')
          .update({ status: 'cancelled', updated_at: new Date().toISOString() })
          .eq('id', replacesQuoteId)
          .eq('status', 'pending');
      } catch (cancelErr) {
        console.warn('Aviso al anular cotización anterior reemplazada:', cancelErr?.message);
      }
    }

    const keyStatus = getServiceRoleStatus();
    return res.status(201).json({
      quote: mapQuoteRow(inserted),
      shareUrl: `https://www.wamani.cl/cotizar/${inserted.code}`,
      warning: keyStatus === 'anon_or_publishable'
        ? 'Aviso: SUPABASE_SERVICE_ROLE_KEY en Vercel parece ser la clave pública (anon). Reemplázala por la clave service_role para que tus clientes puedan abrir el link público y pagar en Webpay.'
        : undefined
    });
  }

  if (req.method === 'DELETE') {
    const auth = await verifyAdminRequest(req);
    if (!auth.authorized) {
      return res.status(401).json({ error: auth.error || 'No autorizado' });
    }

    const id = typeof req.query?.id === 'string' ? req.query.id.trim() : '';
    if (!id) {
      return res.status(400).json({ error: 'Se requiere id de cotización.' });
    }

    const dbClient = getDbClientForAdmin(auth.token);
    const { error } = await dbClient
      .from('custom_quotes')
      .delete()
      .eq('id', id);

    if (error) {
      return res.status(500).json({ error: 'No se pudo eliminar la cotización.' });
    }

    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
}

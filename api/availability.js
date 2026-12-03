import { applyCors, checkRateLimit } from './_lib/security.js';
import { getSupabaseAdmin, getSupabasePublic } from './_lib/supabaseAdmin.js';
import { fetchCatalogSources } from './_lib/pricing.js';
import {
  aggregateBookedPaxByDate,
  getChileTodayDateStr
} from './_lib/availability.js';

export default async function handler(req, res) {
  const corsOk = applyCors(req, res, 'GET,OPTIONS');
  if (!corsOk) {
    return res.status(403).json({ error: 'Origen no autorizado' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const rl = checkRateLimit(req, 'availability-get', 60, 60 * 1000);
  if (!rl.allowed) {
    return res.status(429).json({ error: 'Demasiadas solicitudes. Intenta en unos segundos.' });
  }

  res.setHeader('Cache-Control', 'no-store');

  try {
    const slugOrId = String(req.query?.slug || req.query?.id || '').trim();
    if (!slugOrId) {
      return res.status(400).json({ error: 'Falta el parámetro slug o id de la experiencia.' });
    }

    const { experiences } = await fetchCatalogSources();
    const exp = experiences.find(
      (e) => e.slug === slugOrId || e.id === slugOrId
    );

    if (!exp) {
      return res.status(404).json({ error: 'Experiencia no encontrada.' });
    }

    const todayCL = getChileTodayDateStr();
    let bookedByDate = {};

    const dbClient = getSupabaseAdmin() || getSupabasePublic();
    if (dbClient) {
      try {
        const { data: bookingRows, error: bookingErr } = await dbClient
          .from('bookings')
          .select('experience_slug, experience_title, booking_date, pax, notes, status')
          .eq('status', 'confirmed')
          .gte('booking_date', todayCL)
          .in('experience_slug', [exp.slug, exp.id, 'cart']);

        if (!bookingErr && Array.isArray(bookingRows)) {
          bookedByDate = aggregateBookedPaxByDate(bookingRows, exp);
        }
      } catch (err) {
        console.warn('Aviso consultando ocupación de cupos en Supabase:', err?.message || err);
      }
    }

    return res.status(200).json({
      slug: exp.slug,
      id: exp.id,
      status: exp.status || 'active',
      availability: exp.availability || null,
      bookedByDate,
      today: todayCL
    });
  } catch (error) {
    console.error('Error en /api/availability:', error);
    return res.status(500).json({ error: 'No se pudo consultar la disponibilidad del tour.' });
  }
}

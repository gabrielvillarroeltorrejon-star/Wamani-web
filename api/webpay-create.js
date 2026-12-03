import { applyCors, checkRateLimit, validateReturnUrl } from './_lib/security.js';
import { calculateOrderPricing } from './_lib/pricing.js';
import { getSupabaseAdmin } from './_lib/supabaseAdmin.js';

const INTEGRATION_COMMERCE_CODE = '597055555532';
const INTEGRATION_API_KEY = '579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C';

function getTransbankCredentials() {
  const forceIntegration = process.env.FORCE_INTEGRATION === 'true' || process.env.TRANSBANK_ENVIRONMENT === 'INTEGRATION';
  if (forceIntegration) {
    return {
      isProduction: false,
      baseUrl: 'https://webpay3gint.transbank.cl',
      commerceCode: INTEGRATION_COMMERCE_CODE,
      apiKey: INTEGRATION_API_KEY
    };
  }

  const commerceCode = (process.env.TRANSBANK_COMMERCE_CODE || '').trim();
  const apiKey = (process.env.TRANSBANK_API_KEY || '').trim();
  if (!commerceCode || !apiKey) {
    throw new Error('Missing TRANSBANK_COMMERCE_CODE or TRANSBANK_API_KEY in server environment');
  }

  return {
    isProduction: true,
    baseUrl: 'https://webpay3g.transbank.cl',
    commerceCode,
    apiKey
  };
}

export default async function handler(req, res) {
  const corsOk = applyCors(req, res, 'POST,OPTIONS');
  if (!corsOk) {
    return res.status(403).json({ error: 'Origen no autorizado' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const rl = checkRateLimit(req, 'webpay-create', 25, 60 * 1000);
  if (!rl.allowed) {
    return res.status(429).json({ error: 'Demasiadas solicitudes. Reintenta en unos segundos.' });
  }

  try {
    const body = req.body || {};
    const {
      mode = 'direct',
      experienceSlug,
      packageId,
      pax,
      cartItems,
      couponCode,
      quoteCode,
      bookingDate,
      customerData,
      returnUrl
    } = body;

    // 1. Recalcular tarifa oficial exclusivamente en el servidor
    const pricing = await calculateOrderPricing({
      mode,
      experienceSlug,
      packageId,
      pax,
      cartItems,
      couponCode,
      quoteCode,
      bookingDate
    });

    const tbk = getTransbankCredentials();
    const safeReturnUrl = validateReturnUrl(returnUrl, req);
    const serverBuyOrder = `WAM-${Date.now().toString().slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`.slice(0, 26);
    const serverSessionId = `SES-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`.slice(0, 61);

    const tbkRes = await fetch(`${tbk.baseUrl}/rswebpaytransaction/api/webpay/v1.2/transactions`, {
      method: 'POST',
      headers: {
        'Tbk-Api-Key-Id': tbk.commerceCode,
        'Tbk-Api-Key-Secret': tbk.apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        buy_order: serverBuyOrder,
        session_id: serverSessionId,
        amount: pricing.amount,
        return_url: safeReturnUrl
      })
    });

    const createResponse = await tbkRes.json();

    if (!tbkRes.ok || !createResponse.token || !createResponse.url) {
      console.error('Error devuelto por Transbank al crear transacción:', createResponse);
      return res.status(tbkRes.status || 502).json({
        error: 'No se pudo iniciar la transacción con Transbank Webpay Plus'
      });
    }

    // 2. Registrar orden en estado pending en Supabase usando Service Role
    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      const bookingId = `b-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      const c = customerData || {};
      const quoteDates = mode === 'quote'
        ? pricing.validatedItems.map((it) => it.scheduleDate).filter(Boolean).sort()
        : [];
      const resolvedBookingDate = quoteDates[0] || String(bookingDate || new Date(Date.now() + 86400000).toISOString().split('T')[0]);
      const itineraryLines = (mode === 'quote' || mode === 'cart') && pricing.validatedItems.length > 0
        ? pricing.validatedItems.map((it) => {
            const d = it.scheduleDate || resolvedBookingDate;
            const slugTag = it.tourSlug ? ` [tour:${it.tourSlug}|${d}|${it.quantity}]` : '';
            return `• ${it.tourTitle} — ${d} (${it.scheduleTime || 'AM'}) × ${it.quantity} pax${slugTag}`;
          }).join('\n')
        : '';
      const combinedNotes = [itineraryLines, c.notes ? String(c.notes).trim() : '']
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 1000);

      const { error: dbErr } = await supabaseAdmin.from('bookings').insert({
        id: bookingId,
        buy_order: serverBuyOrder,
        transbank_token: createResponse.token,
        customer_name: String(c.customerName || 'Cliente Webpay').slice(0, 160),
        customer_email: String(c.customerEmail || 'contacto@wamani.cl').slice(0, 160),
        customer_phone: String(c.customerPhone || '+56985673376').slice(0, 40),
        customer_rut: String(c.customerRut || 'N/A').slice(0, 40),
        customer_document_type: c.customerDocumentType === 'passport' ? 'passport' : 'rut',
        emergency_contact_name: c.emergencyContactName ? String(c.emergencyContactName).slice(0, 140) : null,
        emergency_contact_phone: c.emergencyContactPhone ? String(c.emergencyContactPhone).slice(0, 40) : null,
        medical_conditions: c.medicalConditions ? String(c.medicalConditions).slice(0, 500) : null,
        invoice_type: c.invoiceType === 'factura' ? 'factura' : 'boleta',
        billing_details: c.billingDetails && typeof c.billingDetails === 'object' ? c.billingDetails : {},
        experience_title: pricing.experienceTitle,
        experience_slug: pricing.experienceSlug,
        meeting_point: pricing.meetingPoint,
        booking_date: resolvedBookingDate,
        pax: pricing.pax,
        total_price: pricing.amount,
        status: 'pending',
        source: 'automatic',
        payment_method: 'webpay',
        notes: combinedNotes || null,
        passengers: Array.isArray(c.passengers) ? c.passengers : []
      });

      if (dbErr) {
        console.error('Error registrando orden pending en Supabase:', dbErr.message);
      }
    }

    return res.status(200).json({
      token: createResponse.token,
      url: createResponse.url,
      buyOrder: serverBuyOrder,
      amount: pricing.amount,
      experienceTitle: pricing.experienceTitle,
      experienceSlug: pricing.experienceSlug,
      pax: pricing.pax,
      environment: tbk.isProduction ? 'PRODUCTION' : 'INTEGRATION'
    });
  } catch (error) {
    console.error('Error al crear transacción Webpay:', error);
    const msg = String(error.message || '');
    const isClientError = /no encontrad|inválid|expirad|pagada|anulada|seleccionar|disponible|pausad|temporada|cupo|agotad|bloquead|fecha/i.test(msg);
    return res.status(isClientError ? 400 : 500).json({
      error: isClientError ? msg : 'No se pudo iniciar la transacción con Transbank Webpay Plus'
    });
  }
}

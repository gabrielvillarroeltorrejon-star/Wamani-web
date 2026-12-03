import { applyCors, checkRateLimit } from './_lib/security.js';
import { getSupabaseAdmin } from './_lib/supabaseAdmin.js';
import { sendVoucherEmail } from './_lib/voucherMailer.js';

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

function mapOrderToBookingResponse(order) {
  return {
    id: order.id,
    buyOrder: order.buy_order,
    customerName: order.customer_name,
    customerEmail: order.customer_email,
    customerPhone: order.customer_phone,
    customerRut: order.customer_rut,
    customerDocumentType: order.customer_document_type || 'rut',
    invoiceType: order.invoice_type || 'boleta',
    billingDetails: order.billing_details || undefined,
    experienceTitle: order.experience_title,
    experienceSlug: order.experience_slug,
    meetingPoint: order.meeting_point,
    bookingDate: order.booking_date,
    pax: order.pax,
    totalPrice: Number(order.total_price),
    status: order.status,
    source: order.source || 'automatic',
    paymentMethod: order.payment_method || 'webpay',
    authorizationCode: order.authorization_code,
    cardLast4: order.card_last4,
    paymentTypeCode: order.payment_type_code || 'VN',
    installmentsNumber: order.installments_number ?? 0,
    transactionDate: order.transaction_date || order.created_at,
    transbankToken: order.transbank_token,
    passengers: order.passengers || [],
    createdAt: order.created_at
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

  const rl = checkRateLimit(req, 'webpay-commit', 30, 60 * 1000);
  if (!rl.allowed) {
    return res.status(429).json({ error: 'Demasiadas solicitudes. Reintenta en unos segundos.' });
  }

  try {
    const { token_ws } = req.body || {};

    if (!token_ws || typeof token_ws !== 'string') {
      return res.status(400).json({ error: 'Se requiere token_ws para confirmar la transacción' });
    }

    const supabaseAdmin = getSupabaseAdmin();
    let existingOrder = null;

    // 1. Idempotencia: si el token ya fue confirmado, devolver el comprobante guardado sin re-llamar a Transbank
    if (supabaseAdmin) {
      const { data: orderRow } = await supabaseAdmin
        .from('bookings')
        .select('*')
        .eq('transbank_token', token_ws)
        .maybeSingle();

      existingOrder = orderRow || null;

      if (existingOrder && existingOrder.status === 'confirmed') {
        return res.status(200).json({
          success: true,
          idempotent: true,
          status: 'AUTHORIZED',
          responseCode: 0,
          authorizationCode: existingOrder.authorization_code,
          amount: Number(existingOrder.total_price),
          buyOrder: existingOrder.buy_order,
          cardDetail: { card_number: existingOrder.card_last4 || '****' },
          paymentTypeCode: existingOrder.payment_type_code || 'VN',
          installmentsNumber: existingOrder.installments_number ?? 0,
          transactionDate: existingOrder.transaction_date || existingOrder.created_at,
          booking: mapOrderToBookingResponse(existingOrder)
        });
      }
    }

    // 2. Confirmar (commit) ante Transbank
    const tbk = getTransbankCredentials();
    const tbkRes = await fetch(
      `${tbk.baseUrl}/rswebpaytransaction/api/webpay/v1.2/transactions/${encodeURIComponent(token_ws)}`,
      {
        method: 'PUT',
        headers: {
          'Tbk-Api-Key-Id': tbk.commerceCode,
          'Tbk-Api-Key-Secret': tbk.apiKey,
          'Content-Type': 'application/json'
        }
      }
    );

    const commitResponse = await tbkRes.json();

    if (!tbkRes.ok) {
      console.error('Error devuelto por Transbank en commit:', commitResponse);
      return res.status(tbkRes.status || 502).json({
        success: false,
        error: 'Error al confirmar transacción en Transbank'
      });
    }

    let isApproved = commitResponse.response_code === 0 && commitResponse.status === 'AUTHORIZED';

    // 3. Validación estricta de monto y orden contra BD si existe orden previa
    if (isApproved && existingOrder) {
      const amountMatches = Number(commitResponse.amount) === Number(existingOrder.total_price);
      const orderMatches = String(commitResponse.buy_order) === String(existingOrder.buy_order);
      if (!amountMatches || !orderMatches) {
        console.error('Discrepancia de monto u orden en commit:', {
          expectedAmount: existingOrder.total_price,
          actualAmount: commitResponse.amount,
          expectedOrder: existingOrder.buy_order,
          actualOrder: commitResponse.buy_order
        });
        isApproved = false;
      }
    }

    let persistedBooking = null;

    if (supabaseAdmin && existingOrder) {
      const updatePayload = isApproved
        ? {
            status: 'confirmed',
            authorization_code: commitResponse.authorization_code || null,
            card_last4: commitResponse.card_detail?.card_number || '****',
            payment_type_code: commitResponse.payment_type_code || 'VN',
            installments_number: commitResponse.installments_number ?? 0,
            transaction_date: commitResponse.transaction_date || new Date().toISOString()
          }
        : {
            status: 'cancelled'
          };

      const { data: updatedRow, error: updErr } = await supabaseAdmin
        .from('bookings')
        .update(updatePayload)
        .eq('id', existingOrder.id)
        .select('*')
        .single();

      if (!updErr && updatedRow) {
        persistedBooking = mapOrderToBookingResponse(updatedRow);

        // Si corresponde a una cotización personalizada (/cotizar/:code), marcarla como pagada
        if (isApproved && String(existingOrder.experience_slug || '').startsWith('quote:')) {
          const quoteCode = String(existingOrder.experience_slug).slice('quote:'.length).trim();
          if (quoteCode) {
            try {
              await supabaseAdmin
                .from('custom_quotes')
                .update({
                  status: 'paid',
                  buy_order: existingOrder.buy_order,
                  booking_id: existingOrder.id,
                  paid_at: new Date().toISOString(),
                  updated_at: new Date().toISOString()
                })
                .eq('code', quoteCode);
            } catch (quoteUpdErr) {
              console.warn('Aviso al marcar cotización personalizada como pagada:', quoteUpdErr?.message);
            }
          }
        }

        // Enviar voucher automáticamente desde backend una sola vez
        if (isApproved && !updatedRow.voucher_sent) {
          const mailResult = await sendVoucherEmail(persistedBooking);
          if (mailResult.sent) {
            await supabaseAdmin
              .from('bookings')
              .update({ voucher_sent: true })
              .eq('id', existingOrder.id);
          }
        }
      }
    }

    return res.status(200).json({
      success: isApproved,
      status: isApproved ? commitResponse.status : 'AMOUNT_MISMATCH_OR_REJECTED',
      responseCode: commitResponse.response_code,
      authorizationCode: commitResponse.authorization_code,
      amount: commitResponse.amount,
      buyOrder: commitResponse.buy_order,
      sessionId: commitResponse.session_id,
      cardDetail: commitResponse.card_detail,
      accountingDate: commitResponse.accounting_date,
      transactionDate: commitResponse.transaction_date,
      paymentTypeCode: commitResponse.payment_type_code,
      installmentsNumber: commitResponse.installments_number,
      booking: persistedBooking
    });
  } catch (error) {
    console.error('Error al confirmar transacción Webpay:', error);
    return res.status(500).json({
      error: 'Error al validar la transacción con Transbank'
    });
  }
}

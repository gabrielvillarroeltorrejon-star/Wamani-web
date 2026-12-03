import { applyCors, checkRateLimit } from './_lib/security.js';
import { getSupabaseAdmin, verifyAdminRequest } from './_lib/supabaseAdmin.js';
import { sendVoucherEmail } from './_lib/voucherMailer.js';

export default async function handler(req, res) {
  const corsOk = applyCors(req, res, 'POST,OPTIONS', true);
  if (!corsOk) {
    return res.status(403).json({ error: 'Origen no autorizado' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const rl = checkRateLimit(req, 'send-voucher', 15, 60 * 1000);
  if (!rl.allowed) {
    return res.status(429).json({ error: 'Demasiadas solicitudes de envío.' });
  }

  try {
    const { buyOrder, booking } = req.body || {};
    const supabaseAdmin = getSupabaseAdmin();

    // Modo 1 (Producción segura): Buscar orden real en Supabase por buyOrder
    if (supabaseAdmin) {
      const targetBuyOrder = buyOrder || booking?.buyOrder;
      if (!targetBuyOrder || typeof targetBuyOrder !== 'string') {
        return res.status(400).json({ error: 'Se requiere buyOrder válido' });
      }

      const { data: orderRow, error } = await supabaseAdmin
        .from('bookings')
        .select('*')
        .eq('buy_order', targetBuyOrder)
        .maybeSingle();

      if (error || !orderRow) {
        return res.status(404).json({ error: 'Reserva no encontrada en el sistema' });
      }

      // Evitar reenvíos anónimos repetidos; si ya se envió, exigir sesión admin
      if (orderRow.voucher_sent) {
        const auth = await verifyAdminRequest(req);
        if (!auth.authorized) {
          return res.status(200).json({ success: true, sent: false, alreadySent: true });
        }
      }

      const result = await sendVoucherEmail({
        buyOrder: orderRow.buy_order,
        customerName: orderRow.customer_name,
        customerEmail: orderRow.customer_email,
        customerRut: orderRow.customer_rut,
        experienceTitle: orderRow.experience_title,
        meetingPoint: orderRow.meeting_point,
        bookingDate: orderRow.booking_date,
        pax: orderRow.pax,
        totalPrice: orderRow.total_price,
        paymentMethod: orderRow.payment_method,
        authorizationCode: orderRow.authorization_code,
        invoiceType: orderRow.invoice_type
      });

      if (result.sent) {
        await supabaseAdmin
          .from('bookings')
          .update({ voucher_sent: true })
          .eq('id', orderRow.id);
      }

      return res.status(200).json(result);
    }

    // Modo 2 (Fallback controlado solo si no hay SERVICE_ROLE_KEY en local dev)
    const auth = await verifyAdminRequest(req);
    if (process.env.NODE_ENV === 'production' && !auth.authorized) {
      return res.status(401).json({ error: 'No autorizado para enviar comprobantes sin orden verificada' });
    }

    if (!booking || !booking.customerEmail || !booking.buyOrder) {
      return res.status(400).json({ error: 'Datos de reserva inválidos' });
    }

    const result = await sendVoucherEmail(booking);
    return res.status(200).json(result);
  } catch (error) {
    console.error('Error al procesar envío de voucher:', error);
    return res.status(500).json({
      error: 'Error al enviar correo electrónico'
    });
  }
}

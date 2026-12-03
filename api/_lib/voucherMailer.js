import nodemailer from 'nodemailer';
import { escapeHtml, sanitizeSubject } from './security.js';

export function buildVoucherHtml(booking) {
  const formattedPrice = new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0
  }).format(Number(booking.totalPrice) || 0);

  const safeName = escapeHtml(booking.customerName || 'Viajero');
  const safeTitle = escapeHtml(booking.experienceTitle || 'Expedición Wamani');
  const safeBuyOrder = escapeHtml(booking.buyOrder || 'N/A');
  const safeRut = escapeHtml(booking.customerRut || 'N/A');
  const safeDate = escapeHtml(booking.bookingDate || '');
  const safePax = Number(booking.pax) || 1;
  const safeAuthCode = escapeHtml(booking.authorizationCode || '');
  const safeMeetingPoint = escapeHtml(
    booking.meetingPoint || 'Recogida coordinada en Santiago / Zona Central según itinerario.'
  );
  const paymentLabel = booking.paymentMethod === 'webpay'
    ? 'Transbank Webpay Plus'
    : 'Transferencia Bancaria Directa';
  const invoiceLabel = booking.invoiceType === 'factura'
    ? 'Factura Electrónica'
    : 'Boleta Electrónica';

  return `
  <!DOCTYPE html>
  <html lang="es">
  <head><meta charset="utf-8"></head>
  <body style="font-family: sans-serif; background-color: #f4f6f8; padding: 20px; color: #033E3B;">
    <div style="max-width: 600px; margin: 0 auto; background: #fafafa; border-radius: 16px; overflow: hidden; border: 1px solid #e0e0e0; box-shadow: 0 4px 12px rgba(0,0,0,0.08);">
      <div style="background: linear-gradient(135deg, #045D56 0%, #033E3B 100%); padding: 30px; text-align: center; color: #fafafa;">
        <h1 style="margin: 0; font-size: 24px; letter-spacing: 1px;">WAMANI EXPERIENCE</h1>
        <p style="margin: 5px 0 0; color: #E7DCC3; font-size: 13px; text-transform: uppercase;">Comprobante Oficial de Reserva • Chile</p>
      </div>
      <div style="padding: 25px;">
        <h3 style="color: #045D56; margin-top: 0;">¡Hola ${safeName}!</h3>
        <p>Tu reserva para <strong>${safeTitle}</strong> ha sido registrada correctamente.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr><td style="padding: 8px 0; color: #555; border-bottom: 1px solid #eee;">N° de Orden (Buy Order):</td><td style="font-weight: bold; color: #0D5B57; font-family: monospace; border-bottom: 1px solid #eee;">${safeBuyOrder}</td></tr>
          <tr><td style="padding: 8px 0; color: #555; border-bottom: 1px solid #eee;">Pasajero Titular:</td><td style="font-weight: bold; border-bottom: 1px solid #eee;">${safeName} (${safeRut})</td></tr>
          <tr><td style="padding: 8px 0; color: #555; border-bottom: 1px solid #eee;">Fecha de la Excursión:</td><td style="font-weight: bold; border-bottom: 1px solid #eee;">${safeDate}</td></tr>
          <tr><td style="padding: 8px 0; color: #555; border-bottom: 1px solid #eee;">Número de Pasajeros:</td><td style="font-weight: bold; border-bottom: 1px solid #eee;">${safePax} ${safePax === 1 ? 'persona' : 'personas'}</td></tr>
          <tr><td style="padding: 8px 0; color: #555; border-bottom: 1px solid #eee;">Método de Pago:</td><td style="font-weight: bold; border-bottom: 1px solid #eee;">${paymentLabel}</td></tr>
          ${safeAuthCode ? `<tr><td style="padding: 8px 0; color: #555; border-bottom: 1px solid #eee;">Cód. Autorización TBK:</td><td style="font-weight: bold; font-family: monospace; border-bottom: 1px solid #eee;">${safeAuthCode}</td></tr>` : ''}
          <tr><td style="padding: 8px 0; color: #555; border-bottom: 1px solid #eee;">Documento Tributario (SII):</td><td style="font-weight: bold; text-transform: uppercase; border-bottom: 1px solid #eee;">${invoiceLabel}</td></tr>
          <tr><td style="padding: 8px 0; color: #555; border-bottom: 1px solid #eee;">Total Pagado / Pactado:</td><td style="font-weight: bold; color: #045D56; font-size: 18px; border-bottom: 1px solid #eee;">${formattedPrice} CLP</td></tr>
        </table>

        <div style="background-color: #f0fdf4; border-left: 4px solid #128C43; padding: 12px 16px; border-radius: 6px; margin-bottom: 15px; font-size: 13px;">
          <strong>Operador Registrado SERNATUR N° 84219:</strong> Transporte turístico habilitado y guías certificados según normativa vigente.
        </div>

        <p style="font-size: 12px; color: #555; line-height: 1.5; margin-bottom: 8px;">
          <strong>Punto de Encuentro / Recogida:</strong> ${safeMeetingPoint}
        </p>
        <p style="font-size: 11px; color: #666; line-height: 1.4;">
          * Las entradas a parques nacionales CONAF o tickets de recintos privados no incluidos en el programa se gestionan aparte según ficha del tour. Ante alertas meteorológicas oficiales de SENAPRED o cierres de ruta, aplica reprogramación sin costo o devolución íntegra.
        </p>
      </div>
      <div style="background: #022C2A; color: #fafafa; padding: 18px; text-align: center; font-size: 11px; line-height: 1.6;">
        <strong>Wamani Experience SpA</strong> • RUT: 78.199.034-5<br>
        Registro Nacional SERNATUR N° 84219 • Operación Zona Central &amp; Cordillera, Chile<br>
        Contacto: contacto@wamani.cl | Asistencia: +56 9 8567 3376
      </div>
    </div>
  </body>
  </html>
  `;
}

export async function sendVoucherEmail(booking) {
  if (!booking || !booking.customerEmail || !booking.buyOrder) {
    return { success: false, sent: false, reason: 'Datos incompletos para voucher' };
  }

  const htmlContent = buildVoucherHtml(booking);
  const subject = sanitizeSubject(
    `Comprobante de Reserva Wamani: ${booking.buyOrder} - ${booking.experienceTitle || 'Expedición'}`
  );
  const adminNotification = (process.env.ADMIN_NOTIFICATION_EMAIL || '').trim();

  if (process.env.RESEND_API_KEY) {
    try {
      const fromEmail = process.env.SMTP_FROM || 'Wamani Experience <onboarding@resend.dev>';
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [booking.customerEmail],
          bcc: adminNotification ? [adminNotification] : undefined,
          subject,
          html: htmlContent
        })
      });

      const resendData = await resendRes.json();
      if (resendRes.ok) {
        return { success: true, sent: true, provider: 'resend', id: resendData.id };
      }

      if (adminNotification) {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [adminNotification],
            subject: sanitizeSubject(`Nueva Reserva Recibida: ${booking.buyOrder}`),
            html: htmlContent
          })
        });
      }

      return { success: true, sent: false, provider: 'resend-notice', notice: resendData.message };
    } catch (err) {
      console.warn('Error con Resend HTTP API, intentando fallback SMTP:', err.message);
    }
  }

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });

    const info = await transporter.sendMail({
      from: process.env.SMTP_FROM || '"Wamani Experience" <contacto@wamani.cl>',
      to: booking.customerEmail,
      bcc: adminNotification || undefined,
      subject,
      html: htmlContent
    });

    return { success: true, sent: true, provider: 'smtp', messageId: info.messageId };
  }

  return {
    success: true,
    sent: false,
    message: 'Servicio de correo en modo simulación (configura RESEND_API_KEY o SMTP en el servidor).'
  };
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/"/g, '""');
  const trimmed = str.trimStart();
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${str}` : str;
  return `"${safe}"`;
}

export function buildCrmCsvContent(bookings: any[]): string {
  const headers = [
    'ID',
    'Orden Compra',
    'Cliente',
    'RUT/Pasaporte',
    'Email',
    'Telefono',
    'Experiencia',
    'Fecha',
    'Pasajeros',
    'Total CLP',
    'Metodo Pago',
    'Cod Autorizacion',
    'Origen',
    'Estado',
    'Nomina Pasajeros',
    'Notas'
  ];

  const rows = bookings.map((b) => {
    const passengersText = (b.passengers || [])
      .map((p: any, i: number) => `Pax ${i + 1}: ${p.fullName || ''} (${p.documentNumber || ''})`)
      .join(' | ');

    return [
      sanitizeCsvCell(b.id),
      sanitizeCsvCell(b.buyOrder || ''),
      sanitizeCsvCell(b.customerName || ''),
      sanitizeCsvCell(b.customerRut || ''),
      sanitizeCsvCell(b.customerEmail || ''),
      sanitizeCsvCell(b.customerPhone || ''),
      sanitizeCsvCell(b.experienceTitle || ''),
      sanitizeCsvCell(b.bookingDate || ''),
      Number(b.pax) || 0,
      Number(b.totalPrice) || 0,
      sanitizeCsvCell(b.paymentMethod || ''),
      sanitizeCsvCell(b.authorizationCode || ''),
      sanitizeCsvCell(b.source || ''),
      sanitizeCsvCell(b.status || ''),
      sanitizeCsvCell(passengersText),
      sanitizeCsvCell(b.notes || '')
    ].join(',');
  });

  return '\uFEFF' + [headers.join(','), ...rows].join('\n');
}

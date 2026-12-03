import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanRut, formatRut, validateRut } from '../src/shared/lib/rutUtils.ts';
import { sanitizeCsvCell, buildCrmCsvContent } from '../src/features/admin/exportCrmCsv.ts';
import { escapeHtml, sanitizeSubject, validateReturnUrl } from '../api/_lib/security.js';
import { calculateOrderPricing, calculateCustomQuotePricing } from '../api/_lib/pricing.js';
import { formatConvertedFromCLP } from '../src/shared/lib/currency.ts';

test('rutUtils valida RUTs de 7 y 8 dígitos y rechaza inválidos', () => {
  assert.equal(cleanRut('12.345.678-5'), '123456785');
  assert.equal(formatRut('123456785'), '12.345.678-5');
  assert.equal(validateRut('11.111.111-1'), true);
  assert.equal(validateRut('7.654.321-6'), true);
  assert.equal(validateRut('7.654.321-0'), false);
  // RUT de 7 dígitos (menor a 10 millones) válido Módulo 11
  assert.equal(validateRut('9.876.543-3'), true);
  assert.equal(validateRut('12.345.678-0'), false);
});

test('exportCrmCsv neutraliza fórmulas peligrosas (CSV Injection)', () => {
  assert.equal(sanitizeCsvCell('=CMD|"/C calc"!A0'), `"'=CMD|""/C calc""!A0"`);
  assert.equal(sanitizeCsvCell('+SUM(A1:A2)'), `"'${'+SUM(A1:A2)'}"`);
  assert.equal(sanitizeCsvCell('@malicious'), `"'@malicious"`);
  assert.equal(sanitizeCsvCell('Juan Pérez'), '"Juan Pérez"');

  const csv = buildCrmCsvContent([
    {
      id: 'b-1',
      buyOrder: 'WAM-2026-1',
      customerName: '=1+1',
      pax: 2,
      totalPrice: 70000,
      passengers: []
    }
  ]);
  assert.ok(csv.includes(`"'=1+1"`));
});

test('security.js escapa HTML, limpia subjects y restringe returnUrl', () => {
  assert.equal(escapeHtml('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  assert.equal(sanitizeSubject("Hola\r\nBcc: evil@attacker.com"), 'Hola Bcc: evil@attacker.com');
  assert.equal(validateReturnUrl('https://evil.com/steal'), 'https://wamani.cl/checkout');
  assert.equal(validateReturnUrl('https://wamani.cl/checkout?mode=cart'), 'https://wamani.cl/checkout?mode=cart');
});

test('pricing.js recalcula tarifas server-side para tour directo, paquete y carrito', async () => {
  const direct = await calculateOrderPricing({
    mode: 'direct',
    experienceSlug: 'andes-panoramico',
    pax: 3
  });
  assert.equal(direct.pax, 3);
  assert.ok(direct.amount >= 30000);

  const pkg = await calculateOrderPricing({
    mode: 'package',
    packageId: 'pkg-1',
    pax: 2
  });
  assert.equal(pkg.amount, 140000);
  assert.equal(pkg.pax, 2);

  const cart = await calculateOrderPricing({
    mode: 'cart',
    cartItems: [
      { tourId: 'pkg-1', tickets: [{ type: 'adult', quantity: 2 }] }
    ]
  });
  assert.equal(cart.amount, 140000);
  assert.equal(cart.experienceSlug, 'cart');

  const multiCart = await calculateOrderPricing({
    mode: 'cart',
    cartItems: [
      { tourId: 'parque-safari-desde-santiago', tickets: [{ type: 'adult', quantity: 2 }] },
      { tourId: 'concha-y-toro-centro-del-vino', tickets: [{ type: 'adult', quantity: 2 }] }
    ]
  });
  assert.equal(multiCart.pax, 2);
  assert.equal(multiCart.amount, 250000);

  const asymmetricCart = await calculateOrderPricing({
    mode: 'cart',
    cartItems: [
      { tourId: 'parque-safari-desde-santiago', tickets: [{ type: 'adult', quantity: 2 }] },
      { tourId: 'concha-y-toro-centro-del-vino', tickets: [{ type: 'adult', quantity: 3 }] }
    ]
  });
  assert.equal(asymmetricCart.pax, 3);
});

test('mockData incluye variedad real de dificultades y currency.ts formatea sin prefijo duplicado', () => {
  const mockRaw = fs.readFileSync(new URL('../src/entities/experience/api/mockData.ts', import.meta.url), 'utf8');
  const diffs = new Set([...mockRaw.matchAll(/difficulty:\s*'([^']+)'/g)].map(m => m[1]));
  assert.ok(diffs.has('easy'));
  assert.ok(diffs.has('moderate'));
  assert.ok(diffs.has('hard'));

  const usd = formatConvertedFromCLP(100000, 'USD');
  const brl = formatConvertedFromCLP(100000, 'BRL');
  assert.ok(usd.includes('$110') && !usd.includes('USD US$'));
  assert.ok(brl.includes('R$') && brl.includes('550'));
});

test('calculateCustomQuotePricing calcula tours personalizados, fechas AM/PM, descuentos e impide links pagados o vencidos', () => {
  const futureDate = new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0];
  const pastDate = '2020-01-01';
  const sampleQuote = {
    id: 'qt-test-1',
    code: 'WAM-TEST1234',
    status: 'pending',
    destination: 'Reserva Biológica Huilo Huilo & Zona Sur',
    discount_amount: 0,
    tax_mode: 'iva_incluido',
    valid_until: futureDate,
    items: [
      { id: 'it-1', title: 'Huilo Huilo', unitPrice: 85000, defaultDate: futureDate, defaultTimeSlot: 'AM' },
      { id: 'it-2', title: 'Tour Zona', unitPrice: 45000, defaultDate: futureDate, defaultTimeSlot: 'PM' }
    ]
  };

  const bothTours = calculateCustomQuotePricing(
    sampleQuote,
    [
      { itemId: 'it-1', date: futureDate, timeSlot: 'AM' },
      { itemId: 'it-2', date: futureDate, timeSlot: 'PM' }
    ],
    2
  );
  assert.equal(bothTours.pax, 2);
  assert.equal(bothTours.amount, 260000);
  assert.equal(bothTours.experienceSlug, 'quote:WAM-TEST1234');
  assert.equal(bothTours.validatedItems.length, 2);
  assert.equal(bothTours.validatedItems[1].scheduleTime, 'PM');

  const oneTour = calculateCustomQuotePricing(
    sampleQuote,
    [{ itemId: 'it-1', date: futureDate, timeSlot: 'AM' }],
    2
  );
  assert.equal(oneTour.amount, 170000);

  const discountedNeto = calculateCustomQuotePricing(
    { ...sampleQuote, discount_amount: 10000, tax_mode: 'neto_mas_iva' },
    [{ itemId: 'it-1', date: futureDate, timeSlot: 'Full Day' }],
    1
  );
  assert.equal(discountedNeto.discountAmount, 10000);
  assert.equal(discountedNeto.amount, Math.round(75000 * 1.19));

  const withExtraTour = calculateCustomQuotePricing(
    sampleQuote,
    [{ itemId: 'it-1', date: futureDate, timeSlot: 'AM' }],
    2,
    [{ tourId: 'exp-004', date: futureDate, timeSlot: 'PM' }],
    [{ id: 'exp-004', slug: 'concha-y-toro-centro-del-vino', title: 'Concha y Toro: Centro del Vino', basePrice: 65000 }]
  );
  assert.equal(withExtraTour.pax, 2);
  assert.equal(withExtraTour.amount, (85000 + 65000) * 2);
  assert.equal(withExtraTour.validatedItems.length, 2);
  assert.equal(withExtraTour.validatedItems[1].isExtra, true);

  assert.throws(() => calculateCustomQuotePricing(
    sampleQuote,
    [{ itemId: 'it-1', date: futureDate, timeSlot: 'AM' }],
    1,
    [{ tourId: 'exp-inexistente', date: futureDate, timeSlot: 'PM' }],
    []
  ));
  assert.throws(() => calculateCustomQuotePricing({ ...sampleQuote, status: 'paid' }, [{ itemId: 'it-1' }], 1));
  assert.throws(() => calculateCustomQuotePricing({ ...sampleQuote, valid_until: pastDate }, [{ itemId: 'it-1' }], 1));
  assert.throws(() => calculateCustomQuotePricing(sampleQuote, [{ itemId: 'it-inexistente' }], 1));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanRut, formatRut, validateRut } from '../src/shared/lib/rutUtils.ts';
import { sanitizeCsvCell, buildCrmCsvContent } from '../src/features/admin/exportCrmCsv.ts';
import { escapeHtml, sanitizeSubject, validateReturnUrl } from '../api/_lib/security.js';
import { calculateOrderPricing, calculateCustomQuotePricing, validateExperienceDateAndQuota } from '../api/_lib/pricing.js';
import {
  addDaysToDateStr,
  aggregateBookedPaxByDate,
  getChileTodayDateStr,
  getDateAvailability,
  getDayOfWeek,
  getNextAvailableDate
} from '../api/_lib/availability.js';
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

test('calculateCustomQuotePricing mantiene la cotizacion cerrada en solo lectura, respeta cantidades, descuentos e impide links pagados o vencidos', () => {
  const futureDate = new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0];
  const pastDate = '2020-01-01';
  const sampleQuote = {
    id: 'qt-test-1',
    code: 'WAM-TEST1234',
    status: 'pending',
    default_pax: 2,
    destination: 'Reserva Biológica Huilo Huilo & Zona Sur',
    discount_amount: 0,
    tax_mode: 'iva_incluido',
    valid_until: futureDate,
    items: [
      { id: 'it-1', title: 'Huilo Huilo', quantity: 2, unitPrice: 85000, defaultDate: futureDate, defaultTimeSlot: 'AM' },
      { id: 'it-2', title: 'Tour Zona', quantity: 2, unitPrice: 45000, defaultDate: futureDate, defaultTimeSlot: 'PM' }
    ]
  };

  const lockedResult = calculateCustomQuotePricing(sampleQuote);
  assert.equal(lockedResult.pax, 2);
  assert.equal(lockedResult.amount, 260000);
  assert.equal(lockedResult.experienceSlug, 'quote:WAM-TEST1234');
  assert.equal(lockedResult.validatedItems.length, 2);
  assert.equal(lockedResult.validatedItems[1].scheduleTime, 'PM');

  const mixedQty = calculateCustomQuotePricing({
    ...sampleQuote,
    default_pax: 1,
    items: [
      { id: 'it-1', title: 'Traslado Privado', quantity: 1, unitPrice: 60000, defaultDate: futureDate, defaultTimeSlot: 'AM' },
      { id: 'it-2', title: 'Tour Zona', quantity: 2, unitPrice: 45000, defaultDate: futureDate, defaultTimeSlot: 'PM' }
    ]
  });
  assert.equal(mixedQty.pax, 2);
  assert.equal(mixedQty.amount, 150000);

  const discountedNeto = calculateCustomQuotePricing({
    ...sampleQuote,
    default_pax: 1,
    discount_amount: 10000,
    tax_mode: 'neto_mas_iva',
    items: [
      { id: 'it-1', title: 'Huilo Huilo', quantity: 1, unitPrice: 85000, defaultDate: futureDate, defaultTimeSlot: 'Full Day' }
    ]
  });
  assert.equal(discountedNeto.discountAmount, 10000);
  assert.equal(discountedNeto.amount, Math.round(75000 * 1.19));

  assert.throws(() => calculateCustomQuotePricing({ ...sampleQuote, status: 'paid' }));
  assert.throws(() => calculateCustomQuotePricing({ ...sampleQuote, status: 'cancelled' }));
  assert.throws(() => calculateCustomQuotePricing({ ...sampleQuote, valid_until: pastDate }));
  assert.throws(() => calculateCustomQuotePricing({ ...sampleQuote, items: [] }));
});

test('availability.js evalúa modos open/allowlist, bloqueos, cupos diarios, siguiente fecha y agregación de carrito', () => {
  const today = getChileTodayDateStr();
  const d1 = addDaysToDateStr(today, 2);
  const d2 = addDaysToDateStr(today, 3);
  const d3 = addDaysToDateStr(today, 4);
  const d4 = addDaysToDateStr(today, 5);
  const past = addDaysToDateStr(today, -1);

  // Modo open con lunes/días bloqueados y cupos diarios
  const dowD2 = getDayOfWeek(d2);
  const allWeekdaysExceptD2 = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== dowD2);
  const openAvail = {
    mode: 'open',
    weekdays: allWeekdaysExceptD2,
    blockedDates: [d1],
    enabledDates: [],
    defaultDailyQuota: 10,
    dailyQuotas: {
      [d3]: 4,
      [d4]: 0
    }
  };

  assert.equal(getDateAvailability(openAvail, past, 0, today).reason, 'past');
  assert.equal(getDateAvailability(openAvail, d1, 0, today).reason, 'blocked');
  assert.equal(getDateAvailability(openAvail, d2, 0, today).reason, 'weekday_closed');

  const d3Status = getDateAvailability(openAvail, d3, 3, today);
  assert.equal(d3Status.available, true);
  assert.equal(d3Status.quota, 4);
  assert.equal(d3Status.remaining, 1);

  const d3Full = getDateAvailability(openAvail, d3, 4, today);
  assert.equal(d3Full.available, false);
  assert.equal(d3Full.reason, 'sold_out');

  assert.equal(getDateAvailability(openAvail, d4, 0, today).reason, 'sold_out');

  // getNextAvailableDate debe saltar d1 (bloqueado), d2 (cerrado) y d3 (agotado)
  const bookedMap = { [d3]: 4 };
  const nextAvail = getNextAvailableDate(openAvail, bookedMap, d1, 30);
  assert.notEqual(nextAvail, d1);
  assert.notEqual(nextAvail, d2);
  assert.notEqual(nextAvail, d3);
  assert.notEqual(nextAvail, d4);
  assert.ok(nextAvail !== null);

  // Modo allowlist: solo habilita d2 con cupo 6
  const allowAvail = {
    mode: 'allowlist',
    enabledDates: [d2],
    defaultDailyQuota: 6
  };
  assert.equal(getDateAvailability(allowAvail, d1, 0, today).available, false);
  assert.equal(getDateAvailability(allowAvail, d1, 0, today).reason, 'not_enabled');
  const d2Allow = getDateAvailability(allowAvail, d2, 2, today);
  assert.equal(d2Allow.available, true);
  assert.equal(d2Allow.remaining, 4);

  // Agregación de reservas directas y multitour de carrito
  const bookedAgg = aggregateBookedPaxByDate(
    [
      { status: 'confirmed', experience_slug: 'andes-panoramico', booking_date: d1, pax: 3 },
      { status: 'pending', experience_slug: 'andes-panoramico', booking_date: d1, pax: 5 },
      {
        status: 'confirmed',
        experience_slug: 'cart',
        experience_title: 'Itinerario Wamani Multitour (2 tours)',
        booking_date: d1,
        pax: 2,
        notes: `• Andes Panorámico — ${d2} (08:00) × 2 pax [tour:andes-panoramico|${d2}|2]\n• Otro Tour — ${d3} (14:00) × 2 pax`
      }
    ],
    { id: 'exp-1', slug: 'andes-panoramico', title: 'Andes Panorámico' }
  );
  assert.equal(bookedAgg[d1], 3);
  assert.equal(bookedAgg[d2], 2);
});

test('validateExperienceDateAndQuota rechaza tours pausados, días bloqueados y cupos excedidos', async () => {
  const today = getChileTodayDateStr();
  const d1 = addDaysToDateStr(today, 2);
  const d2 = addDaysToDateStr(today, 3);

  await assert.rejects(
    () => validateExperienceDateAndQuota(
      { id: 'exp-p', slug: 'tour-pausado', title: 'Tour Pausado', status: 'paused', availability: null },
      d1,
      2
    ),
    /pausada|temporada/i
  );

  const avail = {
    mode: 'open',
    blockedDates: [d1],
    defaultDailyQuota: 5
  };

  await assert.rejects(
    () => validateExperienceDateAndQuota(
      { id: 'exp-1', slug: 'andes-panoramico', title: 'Andes Panorámico', status: 'active', availability: avail },
      d1,
      2,
      null,
      {}
    ),
    /no está disponible/i
  );

  await assert.rejects(
    () => validateExperienceDateAndQuota(
      { id: 'exp-1', slug: 'andes-panoramico', title: 'Andes Panorámico', status: 'active', availability: avail },
      d2,
      4,
      null,
      { [d2]: 3 }
    ),
    /Solo quedan 2 cupo/i
  );

  const valid = await validateExperienceDateAndQuota(
    { id: 'exp-1', slug: 'andes-panoramico', title: 'Andes Panorámico', status: 'active', availability: avail },
    d2,
    2,
    null,
    { [d2]: 3 }
  );
  assert.equal(valid.available, true);
  assert.equal(valid.remaining, 2);
});

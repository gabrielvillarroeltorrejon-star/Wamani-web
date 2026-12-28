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
import { formatConvertedFromCLP, convertCLPByRate, formatMoney } from '../src/shared/lib/currency.ts';
import {
  DEFAULT_CHILE_RATES,
  parseMindicadorPayload,
  parseDolarApiChilePayload,
  mergeChileanRates
} from '../api/_lib/exchangeRates.js';
import {
  isAllowedSiteContentKey,
  sanitizeStorageFolder,
  sanitizeStorageFileName,
  validateMediaUploadPayload,
  extractMissingColumnName
} from '../api/_lib/adminContent.js';
import {
  generateUniqueExperienceSlug,
  mergeCloudExperiences,
  matchesDestinationFilter
} from '../src/shared/lib/catalogSync.ts';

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

test('convertCLPByRate y formatMoney recalculan desde CLP usando divisa y tipo de cambio editable (USD, BRL, EUR)', () => {
  assert.equal(convertCLPByRate(95000, 'USD', 950), 100);
  assert.equal(convertCLPByRate(105000, 'EUR', 1050), 100);
  assert.equal(convertCLPByRate(36000, 'BRL', 180), 200);
  assert.equal(convertCLPByRate(95000, 'CLP', 1), 95000);

  const usdFormatted = formatMoney(convertCLPByRate(100000, 'USD', 950), 'USD', { decimals: 2 });
  const eurFormatted = formatMoney(convertCLPByRate(105000, 'EUR', 1050), 'EUR', { decimals: 2 });
  assert.ok(usdFormatted.includes('105.26'));
  assert.ok(eurFormatted.includes('€') && eurFormatted.includes('100'));
});

test('calculateCustomQuotePricing soporta tarifa adulto + niño, ahorro familiar, divisa y tipo de cambio editable', () => {
  const futureDate = new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0];

  const familyQuote = calculateCustomQuotePricing({
    id: 'qt-fam-1',
    code: 'WAM-FAM2026',
    status: 'pending',
    default_pax: 3,
    discount_amount: 0,
    tax_mode: 'iva_incluido',
    currency: 'USD',
    exchange_rate: 950,
    valid_until: futureDate,
    items: [
      {
        id: 'it-1',
        tourId: 'exp-1',
        title: 'Valle Nevado Familiar',
        adultsCount: 2,
        childrenCount: 1,
        quantity: 3,
        unitPrice: 65000,
        childUnitPrice: 40000,
        childMaxAge: 11,
        defaultDate: futureDate,
        defaultTimeSlot: 'AM'
      }
    ]
  });

  assert.equal(familyQuote.pax, 3);
  assert.equal(familyQuote.subtotal, 170000);
  assert.equal(familyQuote.amount, 170000);
  assert.equal(familyQuote.childSavingsAmount, 25000);
  assert.equal(familyQuote.currency, 'USD');
  assert.equal(familyQuote.exchangeRate, 950);
  assert.equal(familyQuote.convertedAmount, 178.95);

  const fallbackMetaQuote = calculateCustomQuotePricing({
    id: 'qt-meta-1',
    code: 'WAM-EUR2026',
    status: 'pending',
    default_pax: 2,
    discount_amount: 0,
    tax_mode: 'iva_incluido',
    valid_until: futureDate,
    items: [
      {
        id: 'it-1',
        title: 'Viña Premium',
        adultsCount: 2,
        childrenCount: 0,
        quantity: 2,
        unitPrice: 52500,
        _quoteMeta: { currency: 'EUR', exchangeRate: 1050 }
      }
    ]
  });

  assert.equal(fallbackMetaQuote.currency, 'EUR');
  assert.equal(fallbackMetaQuote.exchangeRate, 1050);
  assert.equal(fallbackMetaQuote.amount, 105000);
  assert.equal(fallbackMetaQuote.convertedAmount, 100);

  // Restricción de edad infantil máxima: cualquier valor > 13 se acota a 13 años
  const clampedAgeQuote = calculateCustomQuotePricing({
    id: 'qt-age-13',
    code: 'WAM-AGE13',
    status: 'pending',
    default_pax: 2,
    discount_amount: 0,
    tax_mode: 'iva_incluido',
    valid_until: futureDate,
    items: [
      {
        id: 'it-age',
        title: 'Tour Familiar',
        adultsCount: 1,
        childrenCount: 1,
        quantity: 2,
        unitPrice: 60000,
        childUnitPrice: 35000,
        childMaxAge: 16
      }
    ]
  });
  assert.equal(clampedAgeQuote.validatedItems[0].childMaxAge, 13);
});

test('exchangeRates parsea fuentes chilenas (mindicador.cl Banco Central + cl.dolarapi.com) con prioridad y fallback seguro', () => {
  const mindicadorSample = {
    fecha: '2026-12-08T00:00:00.000Z',
    dolar: { codigo: 'dolar', valor: 962.45, fecha: '2026-12-08T00:00:00.000Z' },
    euro: { codigo: 'euro', valor: 1045.8, fecha: '2026-12-08T00:00:00.000Z' }
  };
  const dolarApiSample = [
    { moneda: 'USD', venta: 965, ultimoCierre: 960, fechaActualizacion: '2026-12-08T12:00:00Z' },
    { moneda: 'EUR', venta: 1050, ultimoCierre: 1040, fechaActualizacion: '2026-12-08T12:00:00Z' },
    { moneda: 'BRL', venta: 178.4, ultimoCierre: 177, fechaActualizacion: '2026-12-08T12:00:00Z' }
  ];

  const mParsed = parseMindicadorPayload(mindicadorSample);
  const dParsed = parseDolarApiChilePayload(dolarApiSample);
  const merged = mergeChileanRates(mParsed, dParsed, '2026-12-08T14:00:00Z');

  assert.equal(merged.ok, true);
  assert.equal(merged.isLive, true);
  assert.equal(merged.rates.USD.rate, 962.45);
  assert.match(merged.rates.USD.source, /Banco Central de Chile/i);
  assert.equal(merged.rates.EUR.rate, 1045.8);
  assert.match(merged.rates.EUR.source, /Banco Central de Chile/i);
  assert.equal(merged.rates.BRL.rate, 178.4);
  assert.match(merged.rates.BRL.source, /DolarApi Chile/i);

  // Si mindicador.cl falla, USD y EUR usan DolarApi Chile en vivo
  const withoutMindicador = mergeChileanRates({}, dParsed, '2026-12-08T14:00:00Z');
  assert.equal(withoutMindicador.isLive, true);
  assert.equal(withoutMindicador.rates.USD.rate, 965);
  assert.match(withoutMindicador.rates.USD.source, /DolarApi Chile/i);

  // Si ambas fuentes fallan, responde referencia local estable sin romper el cotizador
  const offlineFallback = mergeChileanRates({}, {}, '2026-12-08T14:00:00Z');
  assert.equal(offlineFallback.isLive, false);
  assert.equal(offlineFallback.rates.USD.rate, DEFAULT_CHILE_RATES.USD);
  assert.equal(offlineFallback.rates.EUR.rate, DEFAULT_CHILE_RATES.EUR);
  assert.equal(offlineFallback.rates.BRL.rate, DEFAULT_CHILE_RATES.BRL);
});

test('adminContent.js valida claves, nombres/MIME de subida y detecta columnas faltantes', () => {
  assert.equal(isAllowedSiteContentKey('main_content'), true);
  assert.equal(isAllowedSiteContentKey('experiences_catalog'), true);
  assert.equal(isAllowedSiteContentKey('gallery_images'), true);
  assert.equal(isAllowedSiteContentKey('secret_keys'), false);

  assert.equal(sanitizeStorageFolder('gallery_main'), 'gallery_main');
  assert.equal(sanitizeStorageFolder('../../etc'), 'uploads');
  assert.equal(sanitizeStorageFileName('Foto Montaña.JPG', 'image/webp'), 'foto-montana.webp');

  const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const okMedia = validateMediaUploadPayload({
    folder: 'covers',
    fileName: 'portada.jpg',
    contentType: 'image/png',
    base64Data: `data:image/png;base64,${tinyPngBase64}`
  });
  assert.equal(okMedia.ok, true);
  assert.ok(okMedia.path.startsWith('covers/') && okMedia.path.endsWith('-portada.png'));
  assert.ok(okMedia.buffer.length > 0);

  const badMime = validateMediaUploadPayload({
    folder: 'covers',
    fileName: 'script.svg',
    contentType: 'image/svg+xml',
    base64Data: tinyPngBase64
  });
  assert.equal(badMime.ok, false);

  assert.equal(
    extractMissingColumnName({ code: 'PGRST204', message: "Could not find the 'child_price' column of 'experiences' in the schema cache" }),
    'child_price'
  );
  assert.equal(
    extractMissingColumnName({ code: '42703', message: 'column "availability" of relation "experiences" does not exist' }),
    'availability'
  );
  assert.equal(extractMissingColumnName({ code: '42501', message: 'new row violates row-level security policy' }), null);
});

test('catalogSync.ts evita colisiones de slug, prioriza public.experiences y no resucita tours eliminados', () => {
  const existing = ['andes-panoramico', 'andes-panoramico-2'];
  assert.equal(generateUniqueExperienceSlug('Andes Panorámico', existing), 'andes-panoramico-3');
  assert.equal(generateUniqueExperienceSlug('Nuevo Tour Maipo', existing), 'nuevo-tour-maipo');

  const expRows = [
    {
      id: 'exp-001',
      slug: 'andes-panoramico',
      title: 'Andes Panorámico',
      base_price: 39000,
      cover_image: { url: 'https://cdn.example.com/new-cover.webp', alt: 'New' },
      gallery: [{ url: 'https://cdn.example.com/new-gal-1.webp', alt: 'G1' }],
      updated_at: '2026-12-08T10:00:00.000Z',
      created_at: '2026-10-01T10:00:00.000Z'
    },
    {
      id: 'exp-brand-new',
      slug: 'nuevo-tour-nieve',
      title: 'Nuevo Tour Nieve',
      base_price: 55000,
      cover_image: { url: 'https://cdn.example.com/brand-new.webp', alt: 'Brand New' },
      gallery: [],
      updated_at: '2026-12-20T10:00:00.000Z',
      created_at: '2026-12-20T10:00:00.000Z'
    }
  ];

  const staleBackup = [
    {
      id: 'exp-001',
      slug: 'andes-panoramico',
      status: 'active',
      title: 'Andes Panorámico',
      subtitle: '',
      summary: '',
      description: '',
      destinationId: 'dest-cordillera-santiago',
      categories: [],
      tags: [],
      duration: { value: 9, unit: 'hours' },
      difficulty: 'moderate',
      languages: ['Español', 'Inglés'],
      pricing: { basePrice: 35000, currency: 'CLP', childPrice: 25000, childMaxAge: 12 },
      capacity: { min: 1, max: 12 },
      coverImage: { url: 'data:image/webp;base64,OLDSTALE', alt: 'Old' },
      gallery: [{ url: 'data:image/webp;base64,OLDGAL', alt: 'Old Gal' }],
      itinerary: [],
      included: [],
      notIncluded: [],
      meetingPoint: '',
      cancellationPolicy: '',
      updatedAt: '2026-11-04T10:00:00.000Z'
    },
    {
      id: 'exp-deleted',
      slug: 'tour-eliminado',
      status: 'active',
      title: 'Tour Eliminado',
      subtitle: '',
      summary: '',
      description: '',
      destinationId: 'dest-santiago',
      categories: [],
      tags: [],
      duration: { value: 4, unit: 'hours' },
      difficulty: 'easy',
      languages: ['Español'],
      pricing: { basePrice: 30000, currency: 'CLP' },
      capacity: { min: 1, max: 10 },
      coverImage: { url: 'https://cdn.example.com/del.webp', alt: 'Del' },
      gallery: [],
      itinerary: [],
      included: [],
      notIncluded: [],
      meetingPoint: '',
      cancellationPolicy: ''
    }
  ];

  const merged = mergeCloudExperiences(expRows, staleBackup, []);
  // No resucita exp-deleted
  assert.equal(merged.length, 2);
  assert.equal(merged.some((e) => e.id === 'exp-deleted'), false);
  // Tour nuevo ausente en backup aparece primero
  assert.equal(merged[0].id, 'exp-brand-new');
  // Fotos nuevas de public.experiences NO son pisadas por Data URI viejo del backup
  const exp001 = merged.find((e) => e.id === 'exp-001');
  assert.equal(exp001.coverImage.url, 'https://cdn.example.com/new-cover.webp');
  assert.equal(exp001.gallery[0].url, 'https://cdn.example.com/new-gal-1.webp');
  // Tarifa infantil faltante en tabla sí se rescata del backup
  assert.equal(exp001.pricing.childPrice, 25000);
  assert.equal(exp001.pricing.childMaxAge, 12);
});

test('matchesDestinationFilter reconoce IDs canónicos, clústeres y nombres legibles', () => {
  const destList = [
    { id: 'dest-cordillera-santiago', name: 'Cordillera de Santiago & Farellones' },
    { id: 'dest-cajon-maipo', name: 'Cajón del Maipo' },
    { id: 'dest-vinas', name: 'Valles Vitivinícolas' }
  ];
  assert.equal(matchesDestinationFilter('dest-cordillera-santiago', 'dest-cordillera-santiago', destList), true);
  assert.equal(matchesDestinationFilter('Cordillera de Santiago', 'dest-cordillera-santiago', destList), true);
  assert.equal(matchesDestinationFilter('Cajon del Maipo', 'dest-cajon-maipo', destList), true);
  assert.equal(matchesDestinationFilter('dest-concha-y-toro', 'dest-vinas', destList), true);
  assert.equal(matchesDestinationFilter('dest-santiago', 'dest-cajon-maipo', destList), false);
});

test('serviceGallery.ts conserva todas las imágenes únicas sin filtrar Unsplash en nuevos servicios', () => {
  const svcGallerySource = fs.readFileSync(new URL('../src/shared/lib/serviceGallery.ts', import.meta.url), 'utf8');
  assert.equal(svcGallerySource.includes("includes('images.unsplash.com')"), false);
  const homeServicesSource = fs.readFileSync(new URL('../src/widgets/home-services/HomeServices.vue', import.meta.url), 'utf8');
  assert.equal(homeServicesSource.includes('.slice(3, 5)'), false);
});

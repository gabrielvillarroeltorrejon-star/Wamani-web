import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseAdmin, getSupabasePublic } from './supabaseAdmin.js';
import {
  aggregateBookedPaxByDate,
  getChileTodayDateStr,
  getDateAvailability,
  getEffectiveQuotaForDate
} from './availability.js';

let fallbackCatalogCache = null;

function loadFallbackCatalog() {
  if (fallbackCatalogCache) return fallbackCatalogCache;
  try {
    const mockPath = path.resolve(process.cwd(), 'src/entities/experience/api/mockData.ts');
    const txt = fs.readFileSync(mockPath, 'utf8');
    const entries = [];
    const blocks = txt.split(/id:\s*'exp-/).slice(1);
    for (const block of blocks) {
      const id = 'exp-' + (block.match(/^([^']+)'/)?.[1] || '');
      const slug = block.match(/slug:\s*'([^']+)'/)?.[1];
      const title = block.match(/title:\s*'([^']+)'/)?.[1];
      const priceMatch = block.match(/basePrice:\s*(\d+)/);
      const meetingPoint = block.match(/meetingPoint:\s*'([^']+)'/)?.[1] || 'Santiago / Zona Central, Chile';
      if (slug && priceMatch) {
        entries.push({
          id,
          slug,
          title: title || slug,
          basePrice: Number(priceMatch[1]),
          meetingPoint
        });
      }
    }
    fallbackCatalogCache = entries;
  } catch {
    fallbackCatalogCache = [];
  }
  return fallbackCatalogCache;
}

const DEFAULT_PACKAGES = [
  { id: 'pkg-1', title: 'Combo Nieve Total: Andes + Farellones', bundlePrice: 70000, active: true },
  { id: 'pkg-2', title: 'Cordillera & Vino: Andes + Concha y Toro', bundlePrice: 89000, active: true },
  { id: 'pkg-3', title: 'Costa & Tradición: Valparaíso + Viña Undurraga', bundlePrice: 82000, active: true }
];

export async function fetchCatalogSources() {
  const client = getSupabaseAdmin() || getSupabasePublic();
  let experiences = [];
  let packages = [];
  let discounts = [];

  if (client) {
    try {
      let expRes = await client.from('experiences').select('id, slug, title, base_price, meeting_point, status, availability');
      if (expRes.error) {
        const msg = String(expRes.error.message || '');
        const code = String(expRes.error.code || '');
        if (code === '42703' || code === 'PGRST204' || /availability/i.test(msg)) {
          expRes = await client.from('experiences').select('id, slug, title, base_price, meeting_point, status');
        }
      }

      const [catContentRes, pkgRes, discRes] = await Promise.all([
        client.from('site_content').select('data').eq('key', 'experiences_catalog').maybeSingle(),
        client.from('site_content').select('data').eq('key', 'tour_packages').maybeSingle(),
        client.from('site_content').select('data').eq('key', 'discount_codes').maybeSingle()
      ]);

      const backupMap = new Map();
      if (!catContentRes.error && Array.isArray(catContentRes.data?.data)) {
        for (const item of catContentRes.data.data) {
          if (item && (item.id || item.slug)) {
            if (item.id) backupMap.set(item.id, item);
            if (item.slug) backupMap.set(item.slug, item);
          }
        }
      }

      if (!expRes.error && Array.isArray(expRes.data) && expRes.data.length > 0) {
        experiences = expRes.data.map(e => {
          const backup = backupMap.get(e.id) || backupMap.get(e.slug);
          return {
            id: e.id,
            slug: e.slug,
            title: e.title,
            basePrice: Number(e.base_price),
            meetingPoint: e.meeting_point || backup?.meetingPoint || 'Santiago / Zona Central, Chile',
            status: e.status || backup?.status || 'active',
            availability: e.availability ?? backup?.availability ?? null
          };
        });
      }

      if (experiences.length === 0 && !catContentRes.error && Array.isArray(catContentRes.data?.data)) {
        experiences = catContentRes.data.data.map(e => ({
          id: e.id,
          slug: e.slug,
          title: e.title,
          basePrice: Number(e.pricing?.basePrice || e.base_price || 0),
          meetingPoint: e.meetingPoint || 'Santiago / Zona Central, Chile',
          status: e.status || 'active',
          availability: e.availability ?? null
        }));
      }

      if (!pkgRes.error && Array.isArray(pkgRes.data?.data)) {
        packages = pkgRes.data.data;
      }
      if (!discRes.error && Array.isArray(discRes.data?.data)) {
        discounts = discRes.data.data;
      }
    } catch (err) {
      console.warn('No se pudo consultar catálogo en Supabase para pricing server-side:', err.message);
    }
  }

  if (experiences.length === 0) {
    experiences = loadFallbackCatalog().map(e => ({
      ...e,
      status: 'active',
      availability: null
    }));
  }
  if (packages.length === 0) {
    packages = DEFAULT_PACKAGES;
  }

  return { experiences, packages, discounts };
}

export async function validateExperienceDateAndQuota(exp, bookingDate, requestedPax, dbClient = null, cachedBookedByDate = null) {
  if (!exp) {
    throw new Error('Experiencia no encontrada.');
  }
  if (exp.status && exp.status !== 'active') {
    throw new Error(`La experiencia "${exp.title}" se encuentra pausada o fuera de temporada.`);
  }

  const cleanDate = bookingDate ? String(bookingDate).trim() : '';
  if (!cleanDate) {
    return { available: true, remaining: null };
  }

  const preCheck = getDateAvailability(exp.availability, cleanDate, 0);
  if (!preCheck.available) {
    if (preCheck.reason === 'past') {
      throw new Error(`La fecha seleccionada (${cleanDate}) ya pasó.`);
    }
    throw new Error(`La fecha ${cleanDate} no está disponible en el calendario operativo de "${exp.title}".`);
  }

  const quota = getEffectiveQuotaForDate(exp.availability, cleanDate);
  if (quota === null) {
    return preCheck;
  }

  let bookedPax = 0;
  if (cachedBookedByDate && typeof cachedBookedByDate === 'object') {
    bookedPax = Number(cachedBookedByDate[cleanDate]) || 0;
  } else if (dbClient) {
    try {
      const todayCL = getChileTodayDateStr();
      const { data: bookingRows, error } = await dbClient
        .from('bookings')
        .select('experience_slug, experience_title, booking_date, pax, notes, status')
        .eq('status', 'confirmed')
        .gte('booking_date', todayCL)
        .in('experience_slug', [exp.slug, exp.id, 'cart']);

      if (!error && Array.isArray(bookingRows)) {
        const map = aggregateBookedPaxByDate(bookingRows, exp);
        bookedPax = map[cleanDate] || 0;
      }
    } catch (err) {
      console.warn('Aviso validando cupo diario en bookings:', err?.message || err);
    }
  }

  const finalCheck = getDateAvailability(exp.availability, cleanDate, bookedPax);
  if (!finalCheck.available || (finalCheck.remaining !== null && finalCheck.remaining <= 0)) {
    throw new Error(`No quedan cupos disponibles para "${exp.title}" el día ${cleanDate}.`);
  }
  if (finalCheck.remaining !== null && requestedPax > finalCheck.remaining) {
    throw new Error(`Solo quedan ${finalCheck.remaining} cupo(s) disponibles para "${exp.title}" el día ${cleanDate}.`);
  }
  return finalCheck;
}

export function calculateCustomQuotePricing(quoteRow) {
  if (!quoteRow || typeof quoteRow !== 'object') {
    throw new Error('Cotización no encontrada.');
  }

  if (quoteRow.status === 'paid') {
    throw new Error('Esta cotización ya fue pagada y confirmada.');
  }
  if (quoteRow.status === 'cancelled') {
    throw new Error('Esta cotización fue anulada.');
  }
  if (quoteRow.status !== 'pending') {
    throw new Error('Esta cotización ya no se encuentra disponible.');
  }

  const todayCL = new Date().toISOString().split('T')[0];
  if (quoteRow.valid_until && String(quoteRow.valid_until) < todayCL) {
    throw new Error('Esta cotización ha expirado. Solicita un nuevo enlace a Wamani Experience.');
  }

  const defaultPax = Math.max(1, Math.min(30, Math.floor(Number(quoteRow.default_pax) || 1)));
  const rawItems = Array.isArray(quoteRow.items) ? quoteRow.items : [];
  if (rawItems.length === 0) {
    throw new Error('La cotización no contiene ítems válidos.');
  }

  const validatedItems = [];
  let subtotal = 0;
  let childSavingsAmount = 0;

  for (const quoteItem of rawItems) {
    if (!quoteItem || typeof quoteItem !== 'object') continue;
    const unitPrice = Math.round(Number(quoteItem.unitPrice) || 0);
    if (!Number.isFinite(unitPrice) || unitPrice < 100) {
      throw new Error(`Tarifa inválida para ítem de cotización: ${quoteItem.title || quoteItem.id || ''}`);
    }

    const hasSplitPax = quoteItem.adultsCount !== undefined || quoteItem.childrenCount !== undefined;
    const adultsCount = hasSplitPax
      ? Math.max(0, Math.min(30, Math.floor(Number(quoteItem.adultsCount) || 0)))
      : Math.max(1, Math.min(30, Math.floor(Number(quoteItem.quantity) || defaultPax)));
    const childrenCount = hasSplitPax
      ? Math.max(0, Math.min(30, Math.floor(Number(quoteItem.childrenCount) || 0)))
      : 0;
    const itemQty = Math.max(1, Math.min(30, adultsCount + childrenCount));

    const hasExplicitChildPrice =
      quoteItem.childUnitPrice !== null &&
      quoteItem.childUnitPrice !== undefined &&
      quoteItem.childUnitPrice !== '' &&
      Number.isFinite(Number(quoteItem.childUnitPrice)) &&
      Number(quoteItem.childUnitPrice) >= 0;
    const effectiveChildPrice = hasExplicitChildPrice
      ? Math.round(Number(quoteItem.childUnitPrice))
      : unitPrice;

    const lineTotal = (adultsCount * unitPrice) + (childrenCount * effectiveChildPrice);
    subtotal += lineTotal;
    if (childrenCount > 0 && unitPrice > effectiveChildPrice) {
      childSavingsAmount += childrenCount * (unitPrice - effectiveChildPrice);
    }

    validatedItems.push({
      itemId: String(quoteItem.id || `it-${validatedItems.length + 1}`),
      tourId: String(quoteItem.tourId || quoteItem.id || `it-${validatedItems.length + 1}`),
      tourTitle: String(quoteItem.title || 'Experiencia Wamani'),
      quantity: itemQty,
      adultsCount,
      childrenCount,
      unitPrice,
      childUnitPrice: hasExplicitChildPrice ? effectiveChildPrice : null,
      childMaxAge:
        quoteItem.childMaxAge != null && Number.isFinite(Number(quoteItem.childMaxAge))
          ? Math.max(1, Math.min(13, Math.floor(Number(quoteItem.childMaxAge))))
          : null,
      lineTotal,
      scheduleDate: String(quoteItem.defaultDate || '').trim(),
      scheduleTime: String(quoteItem.defaultTimeSlot || 'AM').trim(),
      isExtra: false
    });
  }

  if (validatedItems.length === 0) {
    throw new Error('La cotización no contiene ítems válidos.');
  }

  const resolvedPax = Math.max(defaultPax, ...validatedItems.map((it) => it.quantity));
  const rawDiscount = Math.max(0, Math.round(Number(quoteRow.discount_amount) || 0));
  const discountAmount = rawDiscount > 0 ? Math.min(Math.max(0, subtotal - 100), rawDiscount) : 0;
  const baseAfterDiscount = Math.max(100, subtotal - discountAmount);
  const finalAmount = quoteRow.tax_mode === 'neto_mas_iva'
    ? Math.round(baseAfterDiscount * 1.19)
    : Math.round(baseAfterDiscount);

  const metaFromItems = rawItems.find((it) => it && typeof it === 'object' && it._quoteMeta)?._quoteMeta;
  const rawCur = String(quoteRow.currency ?? metaFromItems?.currency ?? 'CLP').trim().toUpperCase();
  const currency = ['CLP', 'USD', 'BRL', 'EUR'].includes(rawCur) ? rawCur : 'CLP';
  const rawRate = Number(quoteRow.exchange_rate ?? metaFromItems?.exchangeRate ?? 1);
  const exchangeRate = currency === 'CLP' || !Number.isFinite(rawRate) || rawRate <= 0
    ? 1
    : Math.round(rawRate * 10000) / 10000;
  const convertedAmount = currency === 'CLP'
    ? finalAmount
    : Math.round((finalAmount / exchangeRate) * 100) / 100;

  const experienceTitle = (
    validatedItems.length === 1
      ? validatedItems[0].tourTitle
      : `Cotización ${quoteRow.code}: ${validatedItems.map((i) => i.tourTitle).join(' + ')}`
  ).slice(0, 180);

  return {
    amount: finalAmount,
    convertedAmount,
    currency,
    exchangeRate,
    subtotal,
    discountAmount,
    childSavingsAmount,
    pax: resolvedPax,
    experienceTitle,
    experienceSlug: `quote:${quoteRow.code}`,
    meetingPoint: quoteRow.destination || 'A coordinar con Wamani Experience',
    validatedItems,
    quoteCode: quoteRow.code,
    quoteId: quoteRow.id
  };
}

export async function calculateOrderPricing(payload) {
  const { mode, experienceSlug, packageId, pax, cartItems, couponCode, quoteCode, bookingDate } = payload || {};

  if (mode === 'quote' && quoteCode) {
    const client = getSupabaseAdmin() || getSupabasePublic();
    if (!client) {
      throw new Error('Base de datos no configurada para validar cotización.');
    }
    const cleanCode = String(quoteCode).trim().toUpperCase();
    const { data: quoteRow, error } = await client
      .from('custom_quotes')
      .select('*')
      .eq('code', cleanCode)
      .maybeSingle();

    if (error || !quoteRow) {
      throw new Error(`Cotización no encontrada: ${cleanCode}`);
    }

    return calculateCustomQuotePricing(quoteRow);
  }

  const dbClient = getSupabaseAdmin() || getSupabasePublic();
  const { experiences, packages, discounts } = await fetchCatalogSources();

  const findExp = (key) => experiences.find(e => e.slug === key || e.id === key);
  const findPkg = (key) => packages.find(p => p.id === key && p.active !== false);

  let subtotal = 0;
  let totalPax = 0;
  let experienceTitle = 'Expedición Wamani';
  let resolvedSlug = '';
  let meetingPoint = 'Santiago / Zona Central, Chile';
  const validatedItems = [];

  if (mode === 'cart' && Array.isArray(cartItems) && cartItems.length > 0) {
    for (const item of cartItems) {
      const tickets = Array.isArray(item.tickets) ? item.tickets : [];
      const itemQty = tickets.reduce((acc, t) => acc + Math.max(0, Math.floor(Number(t.quantity) || 0)), 0);
      if (itemQty <= 0) continue;

      const pkg = findPkg(item.tourId);
      const exp = !pkg ? findExp(item.tourId) : null;
      if (!pkg && !exp) {
        throw new Error(`Producto no encontrado o inactivo en catálogo: ${String(item.tourId || '')}`);
      }

      if (exp) {
        await validateExperienceDateAndQuota(exp, item.scheduleDate || bookingDate || '', itemQty, dbClient);
      }

      const unitPrice = pkg ? Number(pkg.bundlePrice) : Number(exp.basePrice);
      if (!Number.isFinite(unitPrice) || unitPrice < 100) {
        throw new Error(`Tarifa inválida para producto: ${String(item.tourId)}`);
      }

      subtotal += unitPrice * itemQty;
      totalPax = Math.max(totalPax, itemQty);
      validatedItems.push({
        tourId: pkg ? pkg.id : exp.id,
        tourSlug: pkg ? pkg.id : exp.slug,
        tourTitle: pkg ? pkg.title : exp.title,
        quantity: itemQty,
        unitPrice,
        scheduleDate: item.scheduleDate || '',
        scheduleTime: item.scheduleTime || '08:00'
      });
    }

    if (validatedItems.length === 0) {
      throw new Error('El carrito no contiene ítems válidos.');
    }

    experienceTitle = validatedItems.length === 1
      ? validatedItems[0].tourTitle
      : `Itinerario Wamani Multitour (${validatedItems.length} tours)`;
    resolvedSlug = 'cart';
  } else if (mode === 'package' || (packageId && !experienceSlug)) {
    const targetId = packageId || experienceSlug;
    const pkg = findPkg(targetId);
    if (!pkg) {
      throw new Error('Paquete turístico no encontrado o inactivo.');
    }
    if (Array.isArray(pkg.includedTourIds)) {
      for (const tid of pkg.includedTourIds) {
        const includedExp = findExp(tid);
        if (includedExp && includedExp.status && includedExp.status !== 'active') {
          throw new Error(`El paquete incluye una experiencia pausada o fuera de temporada (${includedExp.title}).`);
        }
      }
    }
    const cleanPax = Math.max(1, Math.min(50, Math.floor(Number(pax) || 1)));
    const unitPrice = Number(pkg.bundlePrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 100) {
      throw new Error('Tarifa del paquete inválida.');
    }
    subtotal = unitPrice * cleanPax;
    totalPax = cleanPax;
    experienceTitle = pkg.title;
    resolvedSlug = pkg.id;
    meetingPoint = 'Recogida en hotel o punto céntrico de Santiago';
  } else {
    const exp = findExp(experienceSlug);
    if (!exp) {
      throw new Error('Experiencia no encontrada o inactiva.');
    }
    const cleanPax = Math.max(1, Math.min(50, Math.floor(Number(pax) || 1)));
    await validateExperienceDateAndQuota(exp, bookingDate || '', cleanPax, dbClient);
    const unitPrice = Number(exp.basePrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 100) {
      throw new Error('Tarifa de experiencia inválida.');
    }
    subtotal = unitPrice * cleanPax;
    totalPax = cleanPax;
    experienceTitle = exp.title;
    resolvedSlug = exp.slug;
    meetingPoint = exp.meetingPoint || meetingPoint;
  }

  let discountAmount = 0;
  if (couponCode && typeof couponCode === 'string') {
    const cleanCode = couponCode.trim().toUpperCase();
    const coupon = discounts.find(d => d.isActive && String(d.code || '').toUpperCase() === cleanCode);
    if (coupon) {
      if (coupon.type === 'percentage') {
        const pct = Math.max(0, Math.min(95, Number(coupon.value) || 0));
        discountAmount = Math.floor(subtotal * (pct / 100));
      } else if (coupon.type === 'fixed_amount') {
        discountAmount = Math.min(subtotal - 100, Math.max(0, Number(coupon.value) || 0));
      }
    }
  }

  const finalAmount = Math.round(Math.max(100, subtotal - discountAmount));

  return {
    amount: finalAmount,
    subtotal,
    discountAmount,
    pax: totalPax,
    experienceTitle,
    experienceSlug: resolvedSlug,
    meetingPoint,
    validatedItems
  };
}

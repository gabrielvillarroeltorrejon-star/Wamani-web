import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseAdmin, getSupabasePublic } from './supabaseAdmin.js';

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

async function fetchCatalogSources() {
  const client = getSupabaseAdmin() || getSupabasePublic();
  let experiences = [];
  let packages = [];
  let discounts = [];

  if (client) {
    try {
      const [expRes, catContentRes, pkgRes, discRes] = await Promise.all([
        client.from('experiences').select('id, slug, title, base_price, meeting_point, status'),
        client.from('site_content').select('data').eq('key', 'experiences_catalog').maybeSingle(),
        client.from('site_content').select('data').eq('key', 'tour_packages').maybeSingle(),
        client.from('site_content').select('data').eq('key', 'discount_codes').maybeSingle()
      ]);

      if (!expRes.error && Array.isArray(expRes.data) && expRes.data.length > 0) {
        experiences = expRes.data
          .filter(e => !e.status || e.status === 'active')
          .map(e => ({
            id: e.id,
            slug: e.slug,
            title: e.title,
            basePrice: Number(e.base_price),
            meetingPoint: e.meeting_point || 'Santiago / Zona Central, Chile'
          }));
      }

      if (experiences.length === 0 && !catContentRes.error && Array.isArray(catContentRes.data?.data)) {
        experiences = catContentRes.data.data.map(e => ({
          id: e.id,
          slug: e.slug,
          title: e.title,
          basePrice: Number(e.pricing?.basePrice || e.base_price || 0),
          meetingPoint: e.meetingPoint || 'Santiago / Zona Central, Chile'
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
    experiences = loadFallbackCatalog();
  }
  if (packages.length === 0) {
    packages = DEFAULT_PACKAGES;
  }

  return { experiences, packages, discounts };
}

export function calculateCustomQuotePricing(quoteRow, selectedItems, pax, extraTours = [], catalogExperiences = []) {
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

  const cleanPax = Math.max(1, Math.min(30, Math.floor(Number(pax) || 1)));
  const rawItems = Array.isArray(quoteRow.items) ? quoteRow.items : [];
  const selections = Array.isArray(selectedItems) ? selectedItems : [];
  const extraSelections = Array.isArray(extraTours) ? extraTours : [];

  if (selections.length === 0 && extraSelections.length === 0) {
    throw new Error('Debes seleccionar al menos un tour de la cotización.');
  }

  const seenIds = new Set();
  const validatedItems = [];
  let subtotal = 0;

  for (const sel of selections) {
    const itemId = String(sel?.itemId || '').trim();
    if (!itemId || seenIds.has(itemId)) continue;
    seenIds.add(itemId);

    const quoteItem = rawItems.find((it) => String(it?.id || '').trim() === itemId);
    if (!quoteItem) {
      throw new Error(`Ítem de cotización no encontrado: ${itemId}`);
    }

    const unitPrice = Math.round(Number(quoteItem.unitPrice) || 0);
    if (!Number.isFinite(unitPrice) || unitPrice < 100) {
      throw new Error(`Tarifa inválida para ítem de cotización: ${quoteItem.title || itemId}`);
    }

    subtotal += unitPrice * cleanPax;
    validatedItems.push({
      itemId: quoteItem.id,
      tourId: quoteItem.id,
      tourTitle: String(quoteItem.title || 'Experiencia Wamani'),
      quantity: cleanPax,
      unitPrice,
      scheduleDate: String(sel?.date || quoteItem.defaultDate || '').trim(),
      scheduleTime: String(sel?.timeSlot || quoteItem.defaultTimeSlot || 'AM').trim(),
      isExtra: false
    });
  }

  const seenExtraIds = new Set();
  const catalogList = Array.isArray(catalogExperiences) ? catalogExperiences : [];
  for (const ext of extraSelections) {
    const key = String(ext?.tourId || ext?.slug || '').trim();
    if (!key || seenExtraIds.has(key)) continue;
    seenExtraIds.add(key);

    const exp = catalogList.find((e) => e.id === key || e.slug === key);
    if (!exp) {
      throw new Error(`Experiencia adicional no encontrada o inactiva: ${key}`);
    }

    const unitPrice = Math.round(Number(exp.basePrice) || 0);
    if (!Number.isFinite(unitPrice) || unitPrice < 100) {
      throw new Error(`Tarifa inválida para experiencia adicional: ${exp.title || key}`);
    }

    subtotal += unitPrice * cleanPax;
    validatedItems.push({
      itemId: `extra:${exp.id}`,
      tourId: exp.id,
      tourTitle: String(exp.title || key),
      quantity: cleanPax,
      unitPrice,
      scheduleDate: String(ext?.date || '').trim(),
      scheduleTime: String(ext?.timeSlot || 'AM').trim(),
      isExtra: true
    });
  }

  if (validatedItems.length === 0) {
    throw new Error('Debes seleccionar al menos un tour válido de la cotización.');
  }

  const rawDiscount = Math.max(0, Math.round(Number(quoteRow.discount_amount) || 0));
  const discountAmount = rawDiscount > 0 ? Math.min(Math.max(0, subtotal - 100), rawDiscount) : 0;
  const baseAfterDiscount = Math.max(100, subtotal - discountAmount);
  const finalAmount = quoteRow.tax_mode === 'neto_mas_iva'
    ? Math.round(baseAfterDiscount * 1.19)
    : Math.round(baseAfterDiscount);

  const experienceTitle = (
    validatedItems.length === 1
      ? validatedItems[0].tourTitle
      : `Cotización ${quoteRow.code}: ${validatedItems.map((i) => i.tourTitle).join(' + ')}`
  ).slice(0, 180);

  return {
    amount: finalAmount,
    subtotal,
    discountAmount,
    pax: cleanPax,
    experienceTitle,
    experienceSlug: `quote:${quoteRow.code}`,
    meetingPoint: quoteRow.destination || 'A coordinar con Wamani Experience',
    validatedItems,
    quoteCode: quoteRow.code,
    quoteId: quoteRow.id
  };
}

export async function calculateOrderPricing(payload) {
  const { mode, experienceSlug, packageId, pax, cartItems, couponCode, quoteCode, selectedItems, extraTours } = payload || {};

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

    let catalogExperiences = [];
    if (Array.isArray(extraTours) && extraTours.length > 0) {
      const sources = await fetchCatalogSources();
      catalogExperiences = sources.experiences || [];
    }
    return calculateCustomQuotePricing(quoteRow, selectedItems, pax, extraTours, catalogExperiences);
  }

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

      const unitPrice = pkg ? Number(pkg.bundlePrice) : Number(exp.basePrice);
      if (!Number.isFinite(unitPrice) || unitPrice < 100) {
        throw new Error(`Tarifa inválida para producto: ${String(item.tourId)}`);
      }

      subtotal += unitPrice * itemQty;
      totalPax = Math.max(totalPax, itemQty);
      validatedItems.push({
        tourId: pkg ? pkg.id : exp.id,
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

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useContentStore } from '@/shared/stores/contentStore';
import { formatRut, validateRut } from '@/shared/lib/rutUtils';
import { formatCLP } from '@/shared/lib/formatters';
import {
  DEFAULT_CLP_PER_UNIT,
  convertCLPByRate,
  formatMoney,
  formatConvertedFromCLP,
  type SupportedCurrency
} from '@/shared/lib/currency';

interface QuoteItemPayload {
  id: string;
  tourId?: string;
  title: string;
  description: string;
  quantity?: number;
  adultsCount?: number;
  childrenCount?: number;
  unitPrice: number;
  childUnitPrice?: number | null;
  childMaxAge?: number | null;
  defaultDate?: string;
  defaultTimeSlot?: string;
}

interface CustomQuotePayload {
  id: string;
  code: string;
  status: 'pending' | 'paid' | 'expired' | 'cancelled';
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  clientRut: string;
  destination: string;
  defaultPax: number;
  discountAmount: number;
  taxMode: 'iva_incluido' | 'factura' | 'exento' | 'neto_mas_iva';
  currency?: SupportedCurrency;
  exchangeRate?: number;
  notes: string;
  validUntil: string;
  items: QuoteItemPayload[];
  buyOrder: string | null;
  bookingId: string | null;
  paidAt: string | null;
}

interface ResolvedQuoteItem {
  key: string;
  title: string;
  description: string;
  quantity: number;
  adultsCount: number;
  childrenCount: number;
  unitPrice: number;
  childUnitPrice: number | null;
  childMaxAge: number | null;
  childSavingsCLP: number;
  lineTotal: number;
  imageUrl: string;
  dateLabel: string;
  timeSlotLabel: string;
}

interface CompanionPassenger {
  fullName: string;
  documentType: 'rut' | 'passport';
  documentNumber: string;
  age: number | '';
  phone: string;
  medicalConditions: string;
}

interface CommittedBooking {
  buyOrder?: string;
  authorizationCode?: string;
  amount?: number;
  pax?: number;
  experienceTitle?: string;
  bookingDate?: string;
  customerName?: string;
  customerEmail?: string;
  cardLast4?: string;
  transactionDate?: string;
  notes?: string;
}

const TIME_SLOT_LABELS: Record<string, string> = {
  AM: 'Horario AM (Mañana)',
  PM: 'Horario PM (Tarde)',
  'Full Day': 'Día Completo (Full Day)',
  Sunset: 'Atardecer / Sunset',
  'A coordinar': 'Horario a coordinar'
};

const route = useRoute();
const router = useRouter();
const contentStore = useContentStore();

const quoteCode = computed(() => String(route.params.code || '').trim().toUpperCase());

const isLoading = ref(true);
const loadError = ref('');
const quote = ref<CustomQuotePayload | null>(null);

// Datos del titular
const firstName = ref('');
const lastName = ref('');
const titularAge = ref<number | ''>('');
const docType = ref<'rut' | 'passport'>('rut');
const rut = ref('');
const passport = ref('');
const docError = ref(false);
const email = ref('');
const phone = ref('');
const emergencyName = ref('');
const emergencyPhone = ref('');
const medicalConditions = ref('');
const notes = ref('');
const showOptionalDetails = ref(false);

// Documento tributario (SII)
const invoiceType = ref<'boleta' | 'factura'>('boleta');
const billingBusinessName = ref('');
const billingRut = ref('');
const billingRutError = ref(false);
const billingActivity = ref('');
const billingAddress = ref('');

const accompanyingPassengers = ref<CompanionPassenger[]>([]);
const termsAccepted = ref(false);
const hasAttemptedSubmit = ref(false);
const formError = ref('');
const isProcessing = ref(false);

// Resultado Webpay
const purchaseCompleted = ref(false);
const committedResult = ref<CommittedBooking | null>(null);
const webpayAbortedMsg = ref('');

const PENDING_STORAGE_KEY = computed(() => `wamani_quote_pending_${quoteCode.value}`);

const normalizeText = (txt: string) =>
  String(txt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const findTourImage = (title: string, tourId?: string): string => {
  const cleanTitle = normalizeText(title);
  const match = contentStore.experiences.find((exp) => {
    if (tourId && (exp.id === tourId || exp.slug === tourId)) return true;
    const expTitle = normalizeText(exp.title);
    return expTitle === cleanTitle || expTitle.includes(cleanTitle) || cleanTitle.includes(expTitle);
  });
  return match?.coverImage?.url || '/hero-poster.jpg';
};

const formatTimeSlotLabel = (slot?: string) => {
  if (!slot) return 'Horario AM (Mañana)';
  return TIME_SLOT_LABELS[slot] || slot;
};

const quoteDefaultPax = computed(() => Math.max(1, Math.min(30, Number(quote.value?.defaultPax) || 1)));

const resolvedItems = computed<ResolvedQuoteItem[]>(() => {
  if (!quote.value || !Array.isArray(quote.value.items)) return [];
  return quote.value.items.map((item, idx) => {
    const hasSplit = item.adultsCount !== undefined || item.childrenCount !== undefined;
    const adultsCount = hasSplit
      ? Math.max(0, Math.min(30, Math.floor(Number(item.adultsCount) || 0)))
      : Math.max(1, Math.min(30, Math.floor(Number(item.quantity) || quoteDefaultPax.value)));
    const childrenCount = hasSplit
      ? Math.max(0, Math.min(30, Math.floor(Number(item.childrenCount) || 0)))
      : 0;
    const qty = Math.max(1, Math.min(30, adultsCount + childrenCount));
    const unit = Math.round(Number(item.unitPrice) || 0);
    const hasChildPrice =
      item.childUnitPrice !== null &&
      item.childUnitPrice !== undefined &&
      Number.isFinite(Number(item.childUnitPrice)) &&
      Number(item.childUnitPrice) >= 0;
    const effectiveChildPrice = hasChildPrice ? Math.round(Number(item.childUnitPrice)) : unit;
    const lineTotal = (adultsCount * unit) + (childrenCount * effectiveChildPrice);
    const childSavingsCLP = childrenCount > 0 && unit > effectiveChildPrice
      ? childrenCount * (unit - effectiveChildPrice)
      : 0;
    return {
      key: `${item.id || idx}-${idx}`,
      title: item.title,
      description: item.description,
      quantity: qty,
      adultsCount,
      childrenCount,
      unitPrice: unit,
      childUnitPrice: hasChildPrice ? effectiveChildPrice : null,
      childMaxAge: item.childMaxAge ? Math.max(1, Math.min(13, Math.floor(Number(item.childMaxAge)))) : null,
      childSavingsCLP,
      lineTotal,
      imageUrl: findTourImage(item.title, item.tourId || item.id),
      dateLabel: item.defaultDate || 'Fecha por confirmar',
      timeSlotLabel: formatTimeSlotLabel(item.defaultTimeSlot)
    };
  });
});

const quoteCurrency = computed<SupportedCurrency>(() => {
  const raw = String(quote.value?.currency || 'CLP').trim().toUpperCase();
  return (['CLP', 'USD', 'BRL', 'EUR'].includes(raw) ? raw : 'CLP') as SupportedCurrency;
});

const quoteExchangeRate = computed<number>(() => {
  if (quoteCurrency.value === 'CLP') return 1;
  const r = Number(quote.value?.exchangeRate);
  return Number.isFinite(r) && r > 0 ? r : DEFAULT_CLP_PER_UNIT[quoteCurrency.value];
});

const formatQuoteAmount = (amountCLP: number): string => {
  const cur = quoteCurrency.value;
  const converted = convertCLPByRate(amountCLP, cur, quoteExchangeRate.value);
  return formatMoney(converted, cur, { decimals: cur === 'CLP' ? 0 : 2 });
};

const totalChildSavingsCLP = computed(() =>
  resolvedItems.value.reduce((sum, item) => sum + item.childSavingsCLP, 0)
);

const requiredChildSlots = computed(() =>
  resolvedItems.value.reduce((max, item) => Math.max(max, item.childrenCount), 0)
);

const strictChildMaxAge = computed(() => {
  const ages = resolvedItems.value
    .filter((item) => item.childrenCount > 0)
    .map((item) => Math.min(13, item.childMaxAge || 13));
  return ages.length > 0 ? Math.min(...ages) : 13;
});

const paxCount = computed(() => {
  if (!quote.value) return 1;
  const maxItemQty = resolvedItems.value.reduce((max, it) => Math.max(max, it.quantity), 1);
  return Math.max(quoteDefaultPax.value, maxItemQty);
});

const subtotalCLP = computed(() => {
  return resolvedItems.value.reduce((sum, item) => sum + item.lineTotal, 0);
});

const discountCLP = computed(() => {
  const raw = Math.max(0, Math.round(Number(quote.value?.discountAmount) || 0));
  if (raw <= 0 || subtotalCLP.value <= 100) return 0;
  return Math.min(Math.max(0, subtotalCLP.value - 100), raw);
});

const baseAfterDiscountCLP = computed(() => {
  if (resolvedItems.value.length === 0) return 0;
  return Math.max(100, subtotalCLP.value - discountCLP.value);
});

const ivaAddedCLP = computed(() => {
  if (!quote.value || resolvedItems.value.length === 0) return 0;
  if (quote.value.taxMode === 'neto_mas_iva') {
    return Math.round(baseAfterDiscountCLP.value * 0.19);
  }
  return 0;
});

const totalToPayCLP = computed(() => {
  if (resolvedItems.value.length === 0) return 0;
  return baseAfterDiscountCLP.value + ivaAddedCLP.value;
});

const formattedUSD = computed(() => formatConvertedFromCLP(totalToPayCLP.value, 'USD'));
const formattedBRL = computed(() => formatConvertedFromCLP(totalToPayCLP.value, 'BRL'));

const isContactSectionReady = computed(() => {
  const docValue = docType.value === 'rut' ? rut.value.trim() : passport.value.trim();
  const titularOk = Boolean(firstName.value.trim() && lastName.value.trim() && email.value.trim() && phone.value.trim() && docValue);
  if (!titularOk) return false;
  if (docType.value === 'rut' && !validateRut(docValue)) return false;
  return accompanyingPassengers.value.every((c) => Boolean(c.fullName.trim() && c.documentNumber.trim()));
});

const currentVisualStep = computed(() => {
  if (purchaseCompleted.value) return 3;
  if (isContactSectionReady.value && termsAccepted.value) return 3;
  if (isContactSectionReady.value) return 2;
  return 1;
});

const syncCompanions = () => {
  const needed = Math.max(0, paxCount.value - 1);
  while (accompanyingPassengers.value.length < needed) {
    accompanyingPassengers.value.push({
      fullName: '',
      documentType: docType.value,
      documentNumber: '',
      age: '',
      phone: '',
      medicalConditions: ''
    });
  }
  if (accompanyingPassengers.value.length > needed) {
    accompanyingPassengers.value.splice(needed);
  }
};

watch(paxCount, () => {
  syncCompanions();
}, { immediate: true });

watch(docType, (nextType) => {
  accompanyingPassengers.value.forEach((c) => {
    if (!c.documentNumber.trim()) c.documentType = nextType;
  });
});

watch(invoiceType, (val) => {
  if (val === 'factura') {
    showOptionalDetails.value = true;
  }
});

watch(
  [firstName, lastName, email, phone, rut, passport, termsAccepted, accompanyingPassengers],
  () => {
    if (formError.value) formError.value = '';
  },
  { deep: true }
);

const handleRutInput = () => {
  rut.value = formatRut(rut.value);
  docError.value = rut.value.length >= 8 && !validateRut(rut.value);
};

const handleBillingRutInput = () => {
  billingRut.value = formatRut(billingRut.value);
  billingRutError.value = billingRut.value.length >= 8 && !validateRut(billingRut.value);
};

const handleCompanionRutInput = (idx: number) => {
  const comp = accompanyingPassengers.value[idx];
  if (comp && comp.documentType === 'rut') {
    comp.documentNumber = formatRut(comp.documentNumber);
  }
};

const prefillFromQuote = (q: CustomQuotePayload) => {
  if (!firstName.value && q.clientName) {
    const parts = q.clientName.trim().split(/\s+/);
    firstName.value = parts[0] || '';
    lastName.value = parts.slice(1).join(' ');
  }
  if (!email.value && q.clientEmail) email.value = q.clientEmail;
  if (!phone.value && q.clientPhone) phone.value = q.clientPhone;
  if (!rut.value && !passport.value && q.clientRut) {
    const cleaned = q.clientRut.trim();
    if (validateRut(cleaned)) {
      docType.value = 'rut';
      rut.value = formatRut(cleaned);
    } else if (cleaned) {
      docType.value = 'passport';
      passport.value = cleaned;
    }
  }
  syncCompanions();
};

const savePendingSnapshot = (buyOrder: string) => {
  try {
    sessionStorage.setItem(PENDING_STORAGE_KEY.value, JSON.stringify({
      buyOrder,
      paxCount: paxCount.value,
      firstName: firstName.value,
      lastName: lastName.value,
      titularAge: titularAge.value,
      docType: docType.value,
      rut: rut.value,
      passport: passport.value,
      email: email.value,
      phone: phone.value,
      emergencyName: emergencyName.value,
      emergencyPhone: emergencyPhone.value,
      medicalConditions: medicalConditions.value,
      notes: notes.value,
      invoiceType: invoiceType.value,
      billingBusinessName: billingBusinessName.value,
      billingRut: billingRut.value,
      billingActivity: billingActivity.value,
      billingAddress: billingAddress.value,
      accompanyingPassengers: accompanyingPassengers.value,
      totalToPayCLP: totalToPayCLP.value
    }));
  } catch {}
};

const restorePendingSnapshot = () => {
  try {
    const raw = sessionStorage.getItem(PENDING_STORAGE_KEY.value);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (saved.firstName) firstName.value = saved.firstName;
    if (saved.lastName) lastName.value = saved.lastName;
    if (saved.titularAge !== undefined) titularAge.value = saved.titularAge;
    if (saved.docType) docType.value = saved.docType;
    if (saved.rut) rut.value = saved.rut;
    if (saved.passport) passport.value = saved.passport;
    if (saved.email) email.value = saved.email;
    if (saved.phone) phone.value = saved.phone;
    if (saved.emergencyName) emergencyName.value = saved.emergencyName;
    if (saved.emergencyPhone) emergencyPhone.value = saved.emergencyPhone;
    if (saved.medicalConditions) medicalConditions.value = saved.medicalConditions;
    if (saved.notes) notes.value = saved.notes;
    if (saved.invoiceType) invoiceType.value = saved.invoiceType;
    if (saved.billingBusinessName) billingBusinessName.value = saved.billingBusinessName;
    if (saved.billingRut) billingRut.value = saved.billingRut;
    if (saved.billingActivity) billingActivity.value = saved.billingActivity;
    if (saved.billingAddress) billingAddress.value = saved.billingAddress;
    if (Array.isArray(saved.accompanyingPassengers)) accompanyingPassengers.value = saved.accompanyingPassengers;
    return saved;
  } catch {
    return null;
  }
};

const buildPassengersManifest = () => {
  const titularDoc = docType.value === 'rut' ? rut.value.trim() : passport.value.trim();
  const titular = {
    fullName: `${firstName.value} ${lastName.value}`.trim(),
    documentType: docType.value,
    documentNumber: titularDoc,
    age: titularAge.value !== '' ? Number(titularAge.value) : undefined,
    phone: phone.value.trim(),
    emergencyContactName: emergencyName.value.trim() || undefined,
    emergencyContactPhone: emergencyPhone.value.trim() || undefined,
    medicalConditions: medicalConditions.value.trim() || undefined
  };
  const companions = accompanyingPassengers.value.map((comp) => ({
    fullName: comp.fullName.trim(),
    documentType: comp.documentType,
    documentNumber: comp.documentNumber.trim(),
    age: comp.age !== '' ? Number(comp.age) : undefined,
    phone: comp.phone.trim() || phone.value.trim(),
    medicalConditions: comp.medicalConditions.trim() || undefined
  }));
  return [titular, ...companions];
};

const reportValidationError = (message: string, targetSelector?: string) => {
  hasAttemptedSubmit.value = true;
  formError.value = message;
  if (targetSelector) {
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>(targetSelector);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
      }
    }, 120);
  }
};

const validateAndPayWebpay = async () => {
  formError.value = '';
  webpayAbortedMsg.value = '';
  hasAttemptedSubmit.value = true;

  if (resolvedItems.value.length === 0) {
    reportValidationError('La cotización no contiene experiencias válidas.');
    return;
  }

  if (!firstName.value.trim()) {
    reportValidationError('Por favor ingresa tu Nombre antes de pagar.', '#qt-first-name');
    return;
  }
  if (!lastName.value.trim()) {
    reportValidationError('Por favor ingresa tus Apellidos antes de pagar.', '#qt-last-name');
    return;
  }
  if (!email.value.trim()) {
    reportValidationError('Por favor ingresa tu Correo Electrónico para enviarte el comprobante.', '#qt-email');
    return;
  }
  if (!phone.value.trim()) {
    reportValidationError('Por favor ingresa tu Teléfono / WhatsApp de contacto.', '#qt-phone');
    return;
  }

  const titularDoc = docType.value === 'rut' ? rut.value.trim() : passport.value.trim();
  if (!titularDoc) {
    reportValidationError('Por favor ingresa el RUT o Pasaporte/DNI del pasajero titular.', '#qt-doc-input');
    return;
  }
  if (docType.value === 'rut' && !validateRut(titularDoc)) {
    docError.value = true;
    reportValidationError('El RUT del pasajero titular no es válido.', '#qt-doc-input');
    return;
  }

  for (let i = 0; i < accompanyingPassengers.value.length; i++) {
    const comp = accompanyingPassengers.value[i];
    if (!comp.fullName.trim()) {
      reportValidationError(`Completa el nombre completo del Pasajero #${i + 2}.`, `#qt-comp-name-${i}`);
      return;
    }
    if (!comp.documentNumber.trim()) {
      reportValidationError(`Completa el RUT o Pasaporte del Pasajero #${i + 2}.`, `#qt-comp-doc-${i}`);
      return;
    }
    if (comp.documentType === 'rut' && !validateRut(comp.documentNumber)) {
      reportValidationError(`El RUT del Pasajero #${i + 2} no es válido.`, `#qt-comp-doc-${i}`);
      return;
    }
  }

  if (requiredChildSlots.value > 0) {
    const allAges = [
      titularAge.value !== '' ? Number(titularAge.value) : null,
      ...accompanyingPassengers.value.map((c) => (c.age !== '' ? Number(c.age) : null))
    ];
    if (allAges.some((a) => a === null || !Number.isFinite(a) || a < 0)) {
      reportValidationError(
        `Esta propuesta incluye ${requiredChildSlots.value} tarifa(s) infantil(es) (máx. ${strictChildMaxAge.value} años). Ingresa la edad de todos los pasajeros para validar el beneficio.`,
        accompanyingPassengers.value.length > 0 ? '#qt-comp-age-0' : '#qt-age'
      );
      return;
    }
    const eligibleChildren = allAges.filter((a) => a !== null && a <= strictChildMaxAge.value).length;
    if (eligibleChildren < requiredChildSlots.value) {
      reportValidationError(
        `La tarifa infantil de esta cotización aplica hasta los ${strictChildMaxAge.value} años (${requiredChildSlots.value} cupo(s) infantil(es), detectados ${eligibleChildren}). Solicita un ajuste por WhatsApp si corresponde actualizar a tarifa adulto.`,
        accompanyingPassengers.value.length > 0 ? '#qt-comp-age-0' : '#qt-age'
      );
      return;
    }
  }

  if (invoiceType.value === 'factura') {
    if (!billingBusinessName.value.trim() || !validateRut(billingRut.value) || !billingActivity.value.trim() || !billingAddress.value.trim()) {
      showOptionalDetails.value = true;
      reportValidationError('Completa todos los datos de facturación con un RUT de empresa válido.', '#qt-billing-name');
      return;
    }
  }

  if (!termsAccepted.value) {
    reportValidationError('Marca la casilla de Términos y Condiciones y Políticas de Cancelación para ir a Webpay.', '#qt-terms');
    return;
  }

  isProcessing.value = true;
  let redirected = false;
  try {
    const returnUrl = `${window.location.origin}/cotizar/${encodeURIComponent(quoteCode.value)}`;
    const res = await fetch('/api/webpay/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'quote',
        quoteCode: quoteCode.value,
        returnUrl,
        customerData: {
          customerName: `${firstName.value} ${lastName.value}`.trim(),
          customerEmail: email.value.trim(),
          customerPhone: phone.value.trim(),
          customerRut: titularDoc,
          customerDocumentType: docType.value,
          emergencyContactName: emergencyName.value.trim() || undefined,
          emergencyContactPhone: emergencyPhone.value.trim() || undefined,
          medicalConditions: medicalConditions.value.trim() || undefined,
          invoiceType: invoiceType.value,
          billingDetails: invoiceType.value === 'factura' ? {
            businessName: billingBusinessName.value.trim(),
            rut: billingRut.value.trim(),
            activity: billingActivity.value.trim(),
            address: billingAddress.value.trim()
          } : undefined,
          notes: notes.value.trim(),
          passengers: buildPassengersManifest()
        }
      })
    });

    const data = await res.json();
    if (!res.ok) {
      formError.value = data?.error || 'No se pudo iniciar el pago con Transbank Webpay Plus.';
      return;
    }

    if (data.token && data.url) {
      redirected = true;
      savePendingSnapshot(data.buyOrder || quoteCode.value);
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = data.url;
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'token_ws';
      input.value = data.token;
      form.appendChild(input);
      document.body.appendChild(form);
      form.submit();
    } else {
      formError.value = 'Respuesta incompleta de Transbank Webpay Plus.';
    }
  } catch {
    formError.value = 'Error de conexión al iniciar Webpay Plus. Revisa tu conexión e inténtalo de nuevo.';
  } finally {
    if (!redirected) {
      isProcessing.value = false;
    }
  }
};

const askWhatsAppHelp = () => {
  const lines = resolvedItems.value.map((it, i) => (
    `${i + 1}. *${it.title}* (${it.dateLabel} • ${it.timeSlotLabel} • ${it.quantity} pax)`
  )).join('\n');

  const msg = encodeURIComponent(
    `Hola Wamani Experience, tengo una consulta sobre mi cotización *${quoteCode.value}*:\n` +
    `👤 Nombre: *${firstName.value || quote.value?.clientName || 'Cliente'} ${lastName.value || ''}*\n` +
    `👥 Pasajeros: *${paxCount.value} ${paxCount.value === 1 ? 'persona' : 'personas'}*\n` +
    (lines ? `📋 Experiencias:\n${lines}\n` : '') +
    `💰 Total: *${formatCLP(totalToPayCLP.value)}*`
  );
  const phoneNum = contentStore.content.contact.whatsappNumber || '56985673376';
  window.open(`https://wa.me/${phoneNum}?text=${msg}`, '_blank', 'noopener,noreferrer');
};

const printVoucher = () => {
  window.print();
};

const fetchQuoteData = async () => {
  isLoading.value = true;
  loadError.value = '';
  try {
    const res = await fetch(`/api/quotes?code=${encodeURIComponent(quoteCode.value)}`);
    const data = await res.json();
    if (!res.ok || !data.quote) {
      loadError.value = data?.error || 'No encontramos una cotización activa con este código.';
      return;
    }
    quote.value = data.quote;
    prefillFromQuote(data.quote);
  } catch {
    loadError.value = 'No pudimos conectar con el servidor para cargar tu cotización.';
  } finally {
    isLoading.value = false;
  }
};

const handleWebpayReturn = async (tokenWs: string) => {
  isProcessing.value = true;
  const snapshot = restorePendingSnapshot();
  try {
    const res = await fetch('/api/webpay/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token_ws: tokenWs })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      committedResult.value = {
        buyOrder: data.booking?.buyOrder || data.buyOrder,
        authorizationCode: data.booking?.authorizationCode || data.authorizationCode,
        amount: Number(data.booking?.totalPrice || data.amount || snapshot?.totalToPayCLP || 0),
        pax: Number(data.booking?.pax || snapshot?.paxCount || paxCount.value),
        experienceTitle: data.booking?.experienceTitle || `Cotización ${quoteCode.value}`,
        bookingDate: data.booking?.bookingDate || '',
        customerName: data.booking?.customerName || `${firstName.value} ${lastName.value}`.trim(),
        customerEmail: data.booking?.customerEmail || email.value,
        cardLast4: data.booking?.cardLast4 || data.cardDetail?.card_number,
        transactionDate: data.booking?.transactionDate || data.transactionDate,
        notes: data.booking?.notes || ''
      };
      purchaseCompleted.value = true;
      sessionStorage.removeItem(PENDING_STORAGE_KEY.value);
      window.history.replaceState({}, document.title, `/cotizar/${encodeURIComponent(quoteCode.value)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      webpayAbortedMsg.value = 'La transacción no fue autorizada por tu banco o fue rechazada. Tus datos se mantienen intactos para que puedas reintentar.';
      window.history.replaceState({}, document.title, `/cotizar/${encodeURIComponent(quoteCode.value)}`);
    }
  } catch {
    webpayAbortedMsg.value = 'Ocurrió un problema de red al confirmar el pago con Transbank. Verifica antes de reintentar.';
  } finally {
    isProcessing.value = false;
  }
};

onMounted(async () => {
  const tokenWs = typeof route.query.token_ws === 'string' ? route.query.token_ws : '';
  const tbkToken = typeof route.query.TBK_TOKEN === 'string' ? route.query.TBK_TOKEN : '';

  if (tokenWs) {
    await fetchQuoteData();
    await handleWebpayReturn(tokenWs);
    return;
  }

  if (tbkToken) {
    restorePendingSnapshot();
    webpayAbortedMsg.value = 'Anulaste el pago en Transbank Webpay. Tus datos siguen guardados para intentarlo nuevamente cuando quieras.';
    window.history.replaceState({}, document.title, `/cotizar/${encodeURIComponent(quoteCode.value)}`);
  }

  await fetchQuoteData();
});
</script>

<template>
  <div class="quote-checkout-page min-vh-100 text-white font-sans pb-5">
    <div class="container quote-container py-4 py-md-5">

      <!-- LOADER SKELETON -->
      <div v-if="isLoading" class="row justify-content-center py-5">
        <div class="col-lg-8">
          <div class="premium-green-card p-4 p-md-5 rounded-4">
            <div class="placeholder-glow">
              <span class="placeholder col-4 rounded-pill mb-3"></span>
              <span class="placeholder col-8 placeholder-lg mb-4 d-block"></span>
              <span class="placeholder col-12 mb-2 d-block" style="height: 92px; border-radius: 14px;"></span>
              <span class="placeholder col-12 mb-2 d-block" style="height: 92px; border-radius: 14px;"></span>
            </div>
          </div>
        </div>
      </div>

      <!-- COMPRA CONFIRMADA / VOUCHER OFICIAL -->
      <div v-else-if="purchaseCompleted && committedResult" class="row justify-content-center py-4">
        <div class="col-lg-8">
          <div class="premium-green-card p-4 p-md-5 rounded-4 shadow-lg text-center">
            <div class="d-inline-flex align-items-center justify-content-center rounded-circle mb-3 voucher-check-badge">
              <i class="bi bi-check-lg fs-1 text-beige" aria-hidden="true"></i>
            </div>
            <span class="badge-beige-solid fw-bold px-3 py-2 rounded-pill text-uppercase mb-3 d-inline-block">
              Reserva Confirmada y Pagada
            </span>
            <h1 class="font-serif fw-bold text-white mb-2">¡Gracias por viajar con Wamani Experience!</h1>
            <p class="text-beige-content mb-4">
              Tu pago con Webpay Plus fue aprobado y tu reserva quedó registrada oficialmente. Hemos enviado el comprobante a
              <strong class="text-beige">{{ committedResult.customerEmail }}</strong>.
            </p>

            <div class="text-start p-4 rounded-4 mb-4" style="background-color: #1E4B48; border: 1px solid rgba(207, 230, 227, 0.28);">
              <div class="row g-3">
                <div class="col-sm-6">
                  <div class="small text-beige-muted">Orden de Compra</div>
                  <div class="fw-bold font-monospace text-beige fs-5">{{ committedResult.buyOrder }}</div>
                </div>
                <div class="col-sm-6">
                  <div class="small text-beige-muted">Código Autorización Webpay</div>
                  <div class="fw-bold font-monospace text-white fs-5">{{ committedResult.authorizationCode || 'Autorizado' }}</div>
                </div>
                <div class="col-sm-6">
                  <div class="small text-beige-muted">Experiencia / Cotización</div>
                  <div class="fw-semibold text-white">{{ committedResult.experienceTitle }}</div>
                </div>
                <div class="col-sm-6">
                  <div class="small text-beige-muted">Pasajeros / Titular</div>
                  <div class="fw-semibold text-white">{{ committedResult.pax }} {{ committedResult.pax === 1 ? 'pasajero' : 'pasajeros' }} • {{ committedResult.customerName }}</div>
                </div>
                <div v-if="committedResult.notes" class="col-12">
                  <div class="small text-beige-muted mb-1">Fechas y Horarios Confirmados</div>
                  <pre class="mb-0 text-white small font-sans" style="white-space: pre-wrap;">{{ committedResult.notes }}</pre>
                </div>
                <div class="col-12 pt-3 border-top border-light border-opacity-15 d-flex justify-content-between align-items-center">
                  <span class="fw-semibold text-white">Total Pagado (Webpay Plus)</span>
                  <span class="fs-3 fw-bold text-beige font-monospace">{{ formatCLP(committedResult.amount || 0) }}</span>
                </div>
              </div>
            </div>

            <div class="d-flex flex-wrap justify-content-center gap-3 d-print-none">
              <button type="button" class="btn btn-beige-solid fw-bold px-4 py-2 rounded-pill kowalski-btn" @click="printVoucher">
                <i class="bi bi-printer me-2" aria-hidden="true"></i>Imprimir / Guardar PDF
              </button>
              <button type="button" class="btn btn-outline-beige px-4 py-2 rounded-pill fw-semibold" @click="router.push('/experiencias')">
                Explorar Más Experiencias
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ERROR / NO ENCONTRADA -->
      <div v-else-if="loadError || !quote" class="row justify-content-center py-5">
        <div class="col-md-7 text-center">
          <div class="premium-green-card p-4 p-md-5 rounded-4">
            <i class="bi bi-file-earmark-x fs-1 text-beige mb-3 d-block" aria-hidden="true"></i>
            <h1 class="h3 font-serif fw-bold text-white mb-2">Cotización no disponible</h1>
            <p class="text-beige-content mb-4">{{ loadError || 'El enlace solicitado no existe o ya caducó.' }}</p>
            <div class="d-flex flex-wrap justify-content-center gap-3">
              <router-link to="/experiencias" class="btn btn-beige-solid fw-bold rounded-pill px-4 py-2">
                Ver Catálogo Wamani
              </router-link>
              <a
                :href="`https://wa.me/${contentStore.content.contact.whatsappNumber || '56985673376'}`"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn-whatsapp-custom rounded-pill px-4 py-2 fw-bold"
              >
                <i class="bi bi-whatsapp me-2" aria-hidden="true"></i>Solicitar Nuevo Link
              </a>
            </div>
          </div>
        </div>
      </div>

      <!-- COTIZACIÓN YA PAGADA, EXPIRADA O ANULADA -->
      <div v-else-if="quote.status !== 'pending'" class="row justify-content-center py-5">
        <div class="col-md-8 text-center">
          <div class="premium-green-card p-4 p-md-5 rounded-4">
            <span class="badge-beige-solid fw-bold px-3 py-2 rounded-pill text-uppercase mb-3 d-inline-block">
              Cotización {{ quote.code }}
            </span>
            <template v-if="quote.status === 'paid'">
              <i class="bi bi-patch-check-fill fs-1 text-beige mb-3 d-block" aria-hidden="true"></i>
              <h1 class="h3 font-serif fw-bold text-white mb-2">Esta cotización ya fue pagada</h1>
              <p class="text-beige-content mb-3">
                La reserva asociada a este enlace ya se encuentra confirmada<span v-if="quote.buyOrder"> bajo la orden <strong class="font-monospace text-beige">{{ quote.buyOrder }}</strong></span>.
              </p>
            </template>
            <template v-else-if="quote.status === 'expired'">
              <i class="bi bi-clock-history fs-1 text-warning mb-3 d-block" aria-hidden="true"></i>
              <h1 class="h3 font-serif fw-bold text-white mb-2">Cotización vencida</h1>
              <p class="text-beige-content mb-4">
                La vigencia de esta propuesta ({{ quote.validUntil }}) ha finalizado. Escríbenos por WhatsApp para reactivarla o ajustar tarifas.
              </p>
            </template>
            <template v-else>
              <i class="bi bi-x-circle fs-1 text-danger mb-3 d-block" aria-hidden="true"></i>
              <h1 class="h3 font-serif fw-bold text-white mb-2">Cotización anulada</h1>
              <p class="text-beige-content mb-4">Esta cotización fue cancelada. Contáctanos para emitir una nueva propuesta.</p>
            </template>

            <a
              :href="`https://wa.me/${contentStore.content.contact.whatsappNumber || '56985673376'}?text=${encodeURIComponent(`Hola Wamani, consulto por mi cotización ${quote.code}`)}`"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn-whatsapp-custom rounded-pill px-4 py-2 fw-bold"
            >
              <i class="bi bi-whatsapp me-2" aria-hidden="true"></i>Hablar con Asesor Wamani
            </a>
          </div>
        </div>
      </div>

      <!-- FLUJO ACTIVO: PROPUESTA CERRADA EN SOLO LECTURA + DATOS DE PASAJEROS + PAGO WEBPAY -->
      <div v-else>
        <!-- Encabezado y barra de progreso -->
        <div class="mb-4">
          <div class="d-flex flex-wrap align-items-center gap-2 mb-2" style="font-size: 0.875rem; color: #CFE6E3;">
            <span class="fw-semibold tabular-nums">Cotización {{ quote.code }}</span>
            <template v-if="quote.destination">
              <span class="opacity-50">·</span>
              <span>{{ quote.destination }}</span>
            </template>
            <template v-if="quote.validUntil">
              <span class="opacity-50">·</span>
              <span class="tabular-nums">Válida hasta {{ quote.validUntil }}</span>
            </template>
          </div>

          <div class="d-flex flex-column flex-lg-row justify-content-between align-items-lg-end gap-3">
            <div>
              <h1 class="h2 font-serif fw-semibold text-white mb-1">Revisa tu cotización y completa tu reserva</h1>
              <p class="text-beige-content mb-0">
                Verifica los tours, fechas y pasajeros acordados, completa la ficha de viajeros y paga seguro con Webpay.
              </p>
            </div>

            <!-- Stepper Visual 3 Pasos -->
            <div class="steps-bar d-inline-flex align-items-center gap-2 px-3 py-2 rounded-pill flex-shrink-0">
              <span class="step-pill" :class="{ 'is-active': currentVisualStep >= 1 }">
                <span class="step-num">1</span> Propuesta
              </span>
              <i class="bi bi-chevron-right small text-beige-muted" aria-hidden="true"></i>
              <span class="step-pill" :class="{ 'is-active': currentVisualStep >= 2 }">
                <span class="step-num">2</span> Tus Datos
              </span>
              <i class="bi bi-chevron-right small text-beige-muted" aria-hidden="true"></i>
              <span class="step-pill" :class="{ 'is-active': currentVisualStep >= 3 }">
                <span class="step-num">3</span> Webpay
              </span>
            </div>
          </div>
        </div>

        <div v-if="webpayAbortedMsg" class="warm-notice-card rounded-4 d-flex align-items-center gap-3 p-3 mb-4">
          <i class="bi bi-exclamation-triangle-fill fs-5 text-warning flex-shrink-0" aria-hidden="true"></i>
          <span class="small">{{ webpayAbortedMsg }}</span>
        </div>

        <div v-if="formError" class="alert alert-danger rounded-4 d-flex align-items-center gap-2 mb-4 shadow-sm">
          <i class="bi bi-exclamation-octagon-fill fs-5" aria-hidden="true"></i>
          <span>{{ formError }}</span>
        </div>

        <div class="row g-4 align-items-start">
          <!-- COLUMNA IZQUIERDA -->
          <div class="col-12 col-lg-8 d-flex flex-column gap-4">

            <!-- PASO 1: DETALLE DE PROPUESTA CONFIRMADA (SOLO LECTURA) -->
            <section class="quote-editorial-card p-4 p-md-5 rounded-4">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4 pb-3 border-bottom" style="border-color: #C8DDD9 !important;">
                <div>
                  <h2 class="h4 fw-bold editorial-serif mb-1 d-flex align-items-center gap-2" style="color: #0D5B57;">
                    <i class="bi bi-patch-check-fill" aria-hidden="true"></i>
                    <span>1. Detalle de tu Propuesta Confirmada</span>
                  </h2>
                  <p class="small mb-0" style="color: #4C4C4C;">
                    Experiencias, fechas, horarios y tarifa oficial acordados con nuestro equipo.
                  </p>
                </div>

                <span class="px-3 py-2 rounded-pill small fw-bold d-inline-flex align-items-center gap-2 tabular-nums" style="background-color: #F1F7F6; color: #0D5B57; border: 1px solid #C8DDD9;">
                  <i class="bi bi-people-fill" aria-hidden="true"></i>
                  <span>{{ paxCount }} {{ paxCount === 1 ? 'Pasajero' : 'Pasajeros' }}</span>
                </span>
              </div>

              <!-- Tarjetas de experiencias en solo lectura -->
              <div class="d-flex flex-column gap-3">
                <div
                  v-for="item in resolvedItems"
                  :key="item.key"
                  class="quote-tour-editorial p-3 p-md-4 rounded-4"
                >
                  <div class="d-flex flex-column flex-sm-row justify-content-between align-items-sm-start gap-3">
                    <div class="d-flex align-items-start gap-3">
                      <img
                        :src="item.imageUrl"
                        :alt="item.title"
                        class="tour-thumb rounded-3 object-fit-cover flex-shrink-0"
                      />
                      <div>
                        <h3 class="h5 fw-semibold editorial-serif mb-1" style="color: #1C1C1E;">{{ item.title }}</h3>
                        <p v-if="item.description" class="small mb-2" style="color: #4C4C4C;">{{ item.description }}</p>

                        <div class="d-flex flex-wrap align-items-center gap-2 mt-2 small tabular-nums" style="color: #2D3F3D;">
                          <span>{{ item.dateLabel }}</span>
                          <span class="opacity-50">·</span>
                          <span>{{ item.timeSlotLabel }}</span>
                          <span class="opacity-50">·</span>
                          <span v-if="item.childrenCount > 0">
                            {{ item.adultsCount }} Adulto(s) × {{ formatQuoteAmount(item.unitPrice) }} + {{ item.childrenCount }} Niño(s){{ item.childMaxAge ? ` (hasta ${item.childMaxAge} años)` : '' }} × {{ formatQuoteAmount(item.childUnitPrice ?? item.unitPrice) }}
                          </span>
                          <span v-else>
                            {{ item.quantity }} pax × {{ formatQuoteAmount(item.unitPrice) }}
                          </span>
                        </div>
                        <div
                          v-if="item.childSavingsCLP > 0"
                          class="small fw-semibold tabular-nums mt-1"
                          style="color: #0D5B57;"
                        >
                          Ahorro tarifa infantil: -{{ formatQuoteAmount(item.childSavingsCLP) }}
                        </div>
                      </div>
                    </div>

                    <div class="text-sm-end flex-shrink-0 tabular-nums">
                      <div class="small" style="color: #6B6B6B;">
                        {{ item.childrenCount > 0 ? `${item.adultsCount}A + ${item.childrenCount}N` : `${formatQuoteAmount(item.unitPrice)} p/p` }}
                      </div>
                      <div class="fs-5 fw-bold" style="color: #0D5B57;">
                        {{ formatQuoteAmount(item.lineTotal) }}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Nota discreta para solicitar ajustes vía WhatsApp -->
              <div class="mt-4 pt-3 border-top d-flex flex-wrap justify-content-between align-items-center gap-2 small" style="border-color: #C8DDD9 !important; color: #4C4C4C;">
                <span>
                  <i class="bi bi-info-circle me-1" style="color: #0D5B57;" aria-hidden="true"></i>
                  ¿Necesitas cambiar fecha, agregar un tour o modificar pasajeros?
                </span>
                <button
                  type="button"
                  class="btn btn-sm btn-link fw-semibold p-0 text-decoration-none"
                  style="color: #0D5B57;"
                  @click="askWhatsAppHelp"
                >
                  Solicitar ajuste por WhatsApp <i class="bi bi-arrow-right ms-1" aria-hidden="true"></i>
                </button>
              </div>
            </section>

            <!-- PASO 2: DATOS PERSONALES Y NÓMINA DE PASAJEROS -->
            <section class="quote-editorial-card p-4 p-md-5 rounded-4">
              <div class="d-flex justify-content-between align-items-center mb-4 pb-3 border-bottom flex-wrap gap-2" style="border-color: #C8DDD9 !important;">
                <div>
                  <h2 class="h4 fw-bold editorial-serif mb-1 d-flex align-items-center gap-2" style="color: #0D5B57;">
                    <i class="bi bi-person-vcard-fill" aria-hidden="true"></i>
                    <span>2. Tus Datos Personales y Nómina de Pasajeros</span>
                  </h2>
                  <p class="small mb-0" style="color: #4C4C4C;">
                    Para enviarte el voucher oficial y activar la póliza de seguro turístico SERNATUR.
                  </p>
                </div>
                <span class="badge rounded-pill px-3 py-2 tabular-nums fw-semibold" style="background-color: #F1F7F6; color: #0D5B57; border: 1px solid #C8DDD9;">
                  {{ paxCount }} {{ paxCount === 1 ? 'Viajero' : 'Viajeros' }}
                </span>
              </div>

              <div class="row g-3">
                <div class="col-md-6">
                  <label for="qt-first-name" class="form-label small fw-bold">Nombre *</label>
                  <input id="qt-first-name" v-model="firstName" type="text" class="form-control quote-editorial-input" :class="{ 'is-invalid': hasAttemptedSubmit && !firstName.trim() }" placeholder="Ej: Juan" required autocomplete="given-name">
                </div>
                <div class="col-md-6">
                  <label for="qt-last-name" class="form-label small fw-bold">Apellidos *</label>
                  <input id="qt-last-name" v-model="lastName" type="text" class="form-control quote-editorial-input" :class="{ 'is-invalid': hasAttemptedSubmit && !lastName.trim() }" placeholder="Ej: Pérez González" required autocomplete="family-name">
                </div>
                <div class="col-md-6">
                  <label for="qt-email" class="form-label small fw-bold">Correo Electrónico (Para Voucher) *</label>
                  <input id="qt-email" v-model="email" type="email" class="form-control quote-editorial-input" :class="{ 'is-invalid': hasAttemptedSubmit && !email.trim() }" placeholder="correo@ejemplo.com" required autocomplete="email">
                </div>
                <div class="col-md-6">
                  <label for="qt-phone" class="form-label small fw-bold">Teléfono / WhatsApp *</label>
                  <input id="qt-phone" v-model="phone" type="tel" class="form-control quote-editorial-input" :class="{ 'is-invalid': hasAttemptedSubmit && !phone.trim() }" placeholder="+56 9 1234 5678" required autocomplete="tel">
                </div>

                <!-- Documento -->
                <div class="col-md-8">
                  <div class="d-flex justify-content-between align-items-center mb-1 flex-wrap gap-2">
                    <label for="qt-doc-input" class="form-label small fw-bold mb-0">Documento de Identidad *</label>
                    <div class="btn-group btn-group-sm">
                      <button type="button" class="btn py-1 px-3" :class="docType === 'rut' ? 'btn-quote-teal' : 'btn-quote-outline-teal'" @click="docType = 'rut'">
                        RUT Chileno
                      </button>
                      <button type="button" class="btn py-1 px-3" :class="docType === 'passport' ? 'btn-quote-teal' : 'btn-quote-outline-teal'" @click="docType = 'passport'">
                        Pasaporte / DNI
                      </button>
                    </div>
                  </div>
                  <input
                    v-if="docType === 'rut'"
                    id="qt-doc-input"
                    v-model="rut"
                    @input="handleRutInput"
                    type="text"
                    class="form-control quote-editorial-input font-monospace"
                    :class="{ 'is-invalid': docError || (hasAttemptedSubmit && !rut.trim()) }"
                    placeholder="12.345.678-9"
                    required
                  >
                  <input
                    v-else
                    id="qt-doc-input"
                    v-model="passport"
                    type="text"
                    class="form-control quote-editorial-input font-monospace"
                    :class="{ 'is-invalid': hasAttemptedSubmit && !passport.trim() }"
                    placeholder="N° Pasaporte o DNI"
                    required
                  >
                </div>
                <div class="col-md-4">
                  <label for="qt-age" class="form-label small fw-bold">
                    Edad {{ requiredChildSlots > 0 ? `* (Niño ≤ ${strictChildMaxAge}a)` : '(Opcional)' }}
                  </label>
                  <input id="qt-age" v-model.number="titularAge" type="number" min="0" max="110" class="form-control quote-editorial-input" :placeholder="requiredChildSlots > 0 ? 'Edad obligatoria' : 'Ej: 32'" :required="requiredChildSlots > 0">
                </div>

                <!-- Nómina acompañantes si pax > 1 -->
                <div v-if="accompanyingPassengers.length > 0" class="col-12 mt-4 pt-3 border-top" style="border-color: #C8DDD9 !important;">
                  <h3 class="h6 fw-bold mb-1" style="color: #0D5B57;">
                    <i class="bi bi-people-fill me-2" aria-hidden="true"></i>
                    Nómina de Acompañantes ({{ accompanyingPassengers.length }} {{ accompanyingPassengers.length === 1 ? 'pasajero adicional' : 'pasajeros adicionales' }})
                  </h3>
                  <p class="small mb-3" style="color: #4C4C4C;">
                    Datos requeridos por SERNATUR para cobertura del seguro de turismo aventura.
                  </p>

                  <div class="d-flex flex-column gap-3">
                    <div
                      v-for="(comp, idx) in accompanyingPassengers"
                      :key="idx"
                      class="p-3 rounded-4"
                      style="background-color: #F6FAF9; border: 1px solid #C8DDD9;"
                    >
                      <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                        <span class="badge rounded-pill px-2 py-1 tabular-nums fw-bold" style="background-color: #0D5B57; color: #FFFFFF; font-size: 0.7rem;">PASAJERO #{{ idx + 2 }}</span>
                        <div class="btn-group btn-group-sm">
                          <button type="button" class="btn py-0 px-2" :class="comp.documentType === 'rut' ? 'btn-quote-teal' : 'btn-quote-outline-teal'" @click="comp.documentType = 'rut'">RUT</button>
                          <button type="button" class="btn py-0 px-2" :class="comp.documentType === 'passport' ? 'btn-quote-teal' : 'btn-quote-outline-teal'" @click="comp.documentType = 'passport'">Pasaporte</button>
                        </div>
                      </div>
                      <div class="row g-2">
                        <div class="col-md-5">
                          <input :id="`qt-comp-name-${idx}`" v-model="comp.fullName" type="text" class="form-control form-control-sm quote-editorial-input" :class="{ 'is-invalid': hasAttemptedSubmit && !comp.fullName.trim() }" placeholder="Nombre completo *" required>
                        </div>
                        <div class="col-md-4">
                          <input
                            :id="`qt-comp-doc-${idx}`"
                            v-model="comp.documentNumber"
                            @input="handleCompanionRutInput(idx)"
                            type="text"
                            class="form-control form-control-sm quote-editorial-input font-monospace"
                            :class="{ 'is-invalid': hasAttemptedSubmit && !comp.documentNumber.trim() }"
                            :placeholder="comp.documentType === 'rut' ? 'RUT *' : 'Pasaporte / DNI *'"
                            required
                          >
                        </div>
                        <div class="col-md-3">
                          <input
                            :id="`qt-comp-age-${idx}`"
                            v-model.number="comp.age"
                            type="number"
                            min="0"
                            max="110"
                            class="form-control form-control-sm quote-editorial-input"
                            :class="{ 'is-invalid': hasAttemptedSubmit && requiredChildSlots > 0 && comp.age === '' }"
                            :placeholder="requiredChildSlots > 0 ? `Edad * (≤${strictChildMaxAge}a)` : 'Edad'"
                            :required="requiredChildSlots > 0"
                          >
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Acordeón discreto para datos opcionales (recogida, emergencia, factura) -->
                <div class="col-12 pt-3 border-top" style="border-color: #C8DDD9 !important;">
                  <button
                    type="button"
                    class="btn btn-sm btn-link text-decoration-none p-0 fw-semibold d-inline-flex align-items-center gap-2"
                    style="color: #0D5B57;"
                    @click="showOptionalDetails = !showOptionalDetails"
                  >
                    <i :class="`bi ${showOptionalDetails ? 'bi-chevron-down' : 'bi-chevron-right'}`" aria-hidden="true"></i>
                    <span>Punto de recogida, contacto de emergencia o factura (opcional)</span>
                  </button>

                  <div v-if="showOptionalDetails" class="row g-3 mt-2 p-3 rounded-4" style="background-color: #F6FAF9; border: 1px solid #C8DDD9;">
                    <div class="col-12">
                      <label for="qt-notes" class="form-label small fw-bold">Hotel / Dirección de Recogida o Comentarios</label>
                      <textarea id="qt-notes" v-model="notes" rows="2" class="form-control form-control-sm quote-editorial-input" placeholder="Ej: Hotel en Providencia, alergia alimentaria o solicitud especial..."></textarea>
                    </div>
                    <div class="col-md-6">
                      <label for="qt-em-name" class="form-label small fw-bold">Contacto de Emergencia</label>
                      <input id="qt-em-name" v-model="emergencyName" type="text" class="form-control form-control-sm quote-editorial-input" placeholder="Nombre familiar o contacto">
                    </div>
                    <div class="col-md-6">
                      <label for="qt-em-phone" class="form-label small fw-bold">Teléfono Emergencia</label>
                      <input id="qt-em-phone" v-model="emergencyPhone" type="tel" class="form-control form-control-sm quote-editorial-input" placeholder="+56 9 ...">
                    </div>
                    <div class="col-12">
                      <div class="d-flex align-items-center gap-3 flex-wrap">
                        <span class="small fw-bold" style="color: #1C1C1E;">Documento Tributario:</span>
                        <div class="btn-group btn-group-sm">
                          <button type="button" class="btn" :class="invoiceType === 'boleta' ? 'btn-quote-teal' : 'btn-quote-outline-teal'" @click="invoiceType = 'boleta'">Boleta Electrónica</button>
                          <button type="button" class="btn" :class="invoiceType === 'factura' ? 'btn-quote-teal' : 'btn-quote-outline-teal'" @click="invoiceType = 'factura'">Factura Empresa</button>
                        </div>
                      </div>
                      <div v-if="invoiceType === 'factura'" class="row g-2 mt-2">
                        <div class="col-md-6">
                          <input id="qt-billing-name" v-model="billingBusinessName" type="text" class="form-control form-control-sm quote-editorial-input" placeholder="Razón Social *">
                        </div>
                        <div class="col-md-6">
                          <input v-model="billingRut" @input="handleBillingRutInput" type="text" class="form-control form-control-sm quote-editorial-input font-monospace" :class="{ 'is-invalid': billingRutError }" placeholder="RUT Empresa *">
                        </div>
                        <div class="col-md-6">
                          <input v-model="billingActivity" type="text" class="form-control form-control-sm quote-editorial-input" placeholder="Giro Comercial *">
                        </div>
                        <div class="col-md-6">
                          <input v-model="billingAddress" type="text" class="form-control form-control-sm quote-editorial-input" placeholder="Dirección Tributaria *">
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Términos -->
                <div class="col-12 pt-2">
                  <div
                    class="form-check p-3 rounded-3 transition-all"
                    :class="hasAttemptedSubmit && !termsAccepted ? 'border border-danger bg-danger bg-opacity-10' : ''"
                    style="background-color: #F6FAF9; border: 1px solid #C8DDD9;"
                  >
                    <input id="qt-terms" v-model="termsAccepted" class="form-check-input ms-0 me-2" type="checkbox">
                    <label class="form-check-label small" style="color: #4C4C4C;" for="qt-terms">
                      Acepto los <router-link to="/terminos-y-condiciones" target="_blank" class="fw-semibold text-decoration-underline" style="color: #0D5B57;">Términos y Condiciones</router-link>
                      y la <router-link to="/politica-de-reembolsos" target="_blank" class="fw-semibold text-decoration-underline" style="color: #0D5B57;">Política de Cancelación y Reprogramación</router-link>.
                    </label>
                  </div>
                </div>
              </div>
            </section>
          </div>

          <!-- COLUMNA DERECHA STICKY: RESUMEN Y PAGO WEBPAY HOMOLOGADO CON DETAILVIEW -->
          <div id="quote-payment-summary" class="col-12 col-lg-4">
            <aside class="premium-green-card p-4 p-md-4 rounded-4 sticky-top" style="top: 100px; z-index: 20;">
              <span class="badge-beige-solid fw-bold px-3 py-1 mb-3 text-uppercase d-inline-block" style="font-size: 0.7rem; letter-spacing: 0.08em;">
                Cotización Oficial
              </span>
              <h2 class="h4 fw-bold text-beige mb-3 pb-2 border-bottom border-light border-opacity-15 d-flex align-items-center gap-2">
                <i class="bi bi-receipt-cutoff" aria-hidden="true"></i>
                <span>Resumen de tu Reserva</span>
              </h2>

              <!-- Desglose en solo lectura -->
              <div class="d-flex flex-column gap-3 mb-3">
                <div
                  v-for="item in resolvedItems"
                  :key="`sum-${item.key}`"
                  class="pb-2 border-bottom border-light border-opacity-10"
                >
                  <div class="d-flex justify-content-between align-items-start gap-2">
                    <div class="fw-semibold text-white small">{{ item.title }}</div>
                    <div class="fw-bold text-beige font-monospace small flex-shrink-0">
                      {{ formatQuoteAmount(item.lineTotal) }}
                    </div>
                  </div>
                  <div class="small text-beige-muted mt-1" style="font-size: 0.76rem;">
                    <i class="bi bi-calendar3 me-1 text-beige" aria-hidden="true"></i>{{ item.dateLabel }}
                    <span class="mx-1">•</span>
                    <span>{{ item.timeSlotLabel }}</span>
                    <span class="mx-1">•</span>
                    <span v-if="item.childrenCount > 0">{{ item.adultsCount }}A + {{ item.childrenCount }}N</span>
                    <span v-else>{{ item.quantity }} × {{ formatQuoteAmount(item.unitPrice) }}</span>
                  </div>
                </div>
              </div>

              <!-- Subtotal y Total igual a DetailView -->
              <div class="p-3 rounded-4 mb-4" style="background-color: #1E4B48; border: 1px solid rgba(207, 230, 227, 0.25);">
                <div class="d-flex justify-content-between small mb-2">
                  <span class="text-beige-muted">Subtotal ({{ resolvedItems.length }} {{ resolvedItems.length === 1 ? 'tour' : 'tours' }})</span>
                  <span class="fw-semibold text-white">{{ formatQuoteAmount(subtotalCLP) }}</span>
                </div>
                <div v-if="totalChildSavingsCLP > 0" class="d-flex justify-content-between small mb-2">
                  <span class="text-beige-muted">Ahorro Tarifa Infantil</span>
                  <span class="fw-semibold text-success">- {{ formatQuoteAmount(totalChildSavingsCLP) }}</span>
                </div>
                <div v-if="discountCLP > 0" class="d-flex justify-content-between small mb-2">
                  <span class="text-beige-muted">Descuento Especial</span>
                  <span class="fw-semibold text-success">- {{ formatQuoteAmount(discountCLP) }}</span>
                </div>
                <div class="d-flex justify-content-between small mb-3 pb-2 border-bottom border-light border-opacity-15">
                  <span class="text-beige-muted">IVA (19%)</span>
                  <span class="fw-semibold" :class="ivaAddedCLP > 0 ? 'text-white' : 'text-success'">
                    {{ ivaAddedCLP > 0 ? formatQuoteAmount(ivaAddedCLP) : 'Incluido' }}
                  </span>
                </div>

                <div class="text-center mb-3">
                  <span class="d-block text-beige-muted small text-uppercase fw-bold mb-1" style="font-size: 0.7rem; letter-spacing: 0.08em;">
                    TOTAL A PAGAR ({{ quoteCurrency }})
                  </span>
                  <span class="fs-2 fw-bold text-white font-monospace lh-1 notranslate" translate="no">
                    {{ formatQuoteAmount(totalToPayCLP) }}
                  </span>
                  <span v-if="quoteCurrency !== 'CLP'" class="d-block text-beige-muted mt-2" style="font-size: 0.73rem;">
                    TC aplicado: 1 {{ quoteCurrency }} = {{ formatCLP(quoteExchangeRate) }} CLP &bull; Cargo Webpay: <strong class="text-white">{{ formatCLP(totalToPayCLP) }} CLP</strong>
                  </span>
                </div>

                <div class="d-flex gap-2">
                  <div class="flex-fill p-2 rounded-3 text-center border border-light border-opacity-25 shadow-sm" style="background: rgba(6, 30, 28, 0.75);">
                    <span class="d-block text-beige-muted small text-uppercase fw-bold mb-1" style="font-size: 0.66rem; letter-spacing: 0.04em;">
                      Dólar (USD)
                    </span>
                    <strong class="text-white font-sans notranslate" translate="no" style="font-size: 0.92rem;">{{ formattedUSD }}</strong>
                  </div>
                  <div class="flex-fill p-2 rounded-3 text-center border border-light border-opacity-25 shadow-sm" style="background: rgba(6, 30, 28, 0.75);">
                    <span class="d-block text-beige-muted small text-uppercase fw-bold mb-1" style="font-size: 0.66rem; letter-spacing: 0.04em;">
                      Reales (BRL)
                    </span>
                    <strong class="text-white font-sans notranslate" translate="no" style="font-size: 0.92rem;">{{ formattedBRL }}</strong>
                  </div>
                </div>
              </div>

              <div v-if="quote.notes" class="small text-beige-content mb-3 p-3 rounded-3" style="background: rgba(6, 30, 28, 0.55); font-size: 0.77rem;">
                <i class="bi bi-info-circle text-beige me-1" aria-hidden="true"></i>{{ quote.notes }}
              </div>

              <!-- Error visible directo encima del botón -->
              <div v-if="formError" class="alert alert-danger rounded-3 py-2 px-3 small d-flex align-items-start gap-2 mb-3" role="alert">
                <i class="bi bi-exclamation-octagon-fill mt-1 flex-shrink-0" aria-hidden="true"></i>
                <span>{{ formError }}</span>
              </div>

              <!-- Acciones de Pago (Homologado exacto con DetailView) -->
              <div class="d-flex flex-column gap-3">
                <button
                  type="button"
                  class="btn btn-beige-solid w-100 py-3 px-4 fw-bold fs-6 d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-pill transition-all kowalski-btn"
                  :disabled="isProcessing || resolvedItems.length === 0"
                  @click="validateAndPayWebpay"
                >
                  <template v-if="isProcessing">
                    <span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                    <span class="fw-bold fs-6">Conectando con Webpay...</span>
                  </template>
                  <template v-else>
                    <span class="fw-bold fs-6">Pagar con</span>
                    <img src="/webpay-logo-transparent.png" alt="Webpay.cl Transbank" width="90" height="30" style="height: 30px; width: auto; object-fit: contain;" />
                  </template>
                </button>

                <button
                  type="button"
                  class="btn btn-whatsapp-custom w-100 py-3 fw-bold fs-6 d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-pill transition-all kowalski-btn"
                  @click="askWhatsAppHelp"
                >
                  <i class="bi bi-whatsapp fs-5" aria-hidden="true"></i>
                  <span>Consultar por WhatsApp</span>
                </button>
              </div>

              <!-- Bloque de Garantías Oficiales (Compactado para Sticky Viewport) -->
              <div class="mt-3 p-3 rounded-4 border border-light border-opacity-20" style="background-color: #1E4B48;">
                <span class="small fw-bold text-beige text-uppercase d-flex align-items-center gap-2 mb-2 tracking-wide" style="font-size: 0.68rem;">
                  <i class="bi bi-shield-check fs-6 text-beige" aria-hidden="true"></i> Garantías Oficiales Wamani
                </span>
                <ul class="list-unstyled mb-0 small text-beige-content d-flex flex-column gap-1 lh-sm" style="font-size: 0.76rem;">
                  <li class="d-flex align-items-start gap-2">
                    <i class="bi bi-patch-check-fill text-warning mt-1 flex-shrink-0" aria-hidden="true"></i>
                    <span><strong class="text-white">SERNATUR:</strong> Registro N° {{ contentStore.content.legal.sernaturRegistry }}</span>
                  </li>
                  <li class="d-flex align-items-start gap-2">
                    <i class="bi bi-patch-check-fill text-warning mt-1 flex-shrink-0" aria-hidden="true"></i>
                    <span><strong class="text-white">Pago Cifrado:</strong> Transbank Webpay Plus PCI-DSS</span>
                  </li>
                  <li class="d-flex align-items-start gap-2">
                    <i class="bi bi-patch-check-fill text-warning mt-1 flex-shrink-0" aria-hidden="true"></i>
                    <span><strong class="text-white">Flexibilidad:</strong> Reprogramación climática garantizada</span>
                  </li>
                </ul>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>

    <!-- Barra resumen fija móvil -->
    <div
      v-if="quote && quote.status === 'pending' && !purchaseCompleted && !isLoading"
      class="d-lg-none fixed-bottom shadow-lg"
      style="background: rgba(8, 40, 38, 0.97); backdrop-filter: blur(14px); border-top: 1px solid rgba(207, 230, 227, 0.3); z-index: 1035;"
    >
      <div v-if="formError" class="bg-danger text-white small px-3 py-1 text-center fw-semibold">
        <i class="bi bi-exclamation-circle me-1" aria-hidden="true"></i>{{ formError }}
      </div>
      <div class="p-2 px-3 d-flex align-items-center justify-content-between gap-2">
        <div>
          <div class="small text-beige-muted" style="font-size: 0.7rem;">{{ resolvedItems.length }} {{ resolvedItems.length === 1 ? 'tour' : 'tours' }} • {{ paxCount }} pax</div>
          <div class="fw-bold text-white font-monospace fs-5 lh-1">{{ formatCLP(totalToPayCLP) }}</div>
        </div>
        <button
          type="button"
          class="btn btn-beige-solid py-2 px-3 fw-bold d-flex align-items-center gap-2 rounded-pill kowalski-btn"
          :disabled="isProcessing || resolvedItems.length === 0"
          @click="validateAndPayWebpay"
        >
          <span v-if="isProcessing" class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
          <template v-else>
            <span class="small fw-bold">Pagar con</span>
            <img src="/webpay-logo-transparent.png" alt="Webpay" height="22" style="height: 22px; width: auto; object-fit: contain;" />
          </template>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.quote-checkout-page {
  background: #F6FAF9;
  color: #1C1C1E;
  padding-top: 96px;

  h1:not(.premium-green-card h1):not(.voucher-card h1),
  h2:not(.premium-green-card h2):not(.voucher-card h2) {
    font-family: var(--font-display);
  }

  > .container {
    > div > .text-white:not(.premium-green-card):not(.badge),
    > div h1.text-white:not(.premium-green-card h1),
    > div p.text-beige-muted:not(.premium-green-card p),
    > div p.text-beige-content:not(.premium-green-card p),
    > div span.text-beige:not(.premium-green-card span):not(.badge) {
      color: #1C1C1E !important;
    }
  }
}

.quote-editorial-card {
  background-color: #FFFFFF;
  border: 1px solid #C8DDD9;
  color: #1C1C1E;
  box-shadow: 0 12px 32px -12px rgba(9, 47, 45, 0.08);

  .form-label {
    color: #1C1C1E;
  }
}

.quote-tour-editorial {
  background-color: #F6FAF9;
  border: 1px solid #C8DDD9;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;

  &:hover {
    border-color: rgba(13, 91, 87, 0.45);
    box-shadow: 0 8px 20px -10px rgba(9, 47, 45, 0.12);
  }
}

.quote-meta-pill-editorial {
  display: inline-flex;
  align-items: center;
  padding: 0.28rem 0.7rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 500;
  background-color: #FFFFFF;
  color: #4C4C4C;
  border: 1px solid #C8DDD9;
}

.quote-editorial-input {
  background-color: #F6FAF9 !important;
  border: 1px solid #C8DDD9 !important;
  color: #1C1C1E !important;
  border-radius: 10px !important;

  &::placeholder {
    color: #8A867E !important;
  }

  &:focus {
    background-color: #FFFFFF !important;
    border-color: #0D5B57 !important;
    box-shadow: 0 0 0 3px rgba(13, 91, 87, 0.14) !important;
  }
}

.btn-quote-teal {
  background-color: #0D5B57;
  color: #FFFFFF;
  border: 1px solid #0D5B57;
  font-weight: 600;

  &:hover {
    background-color: #147E79;
    border-color: #147E79;
    color: #FFFFFF;
  }
}

.btn-quote-outline-teal {
  background-color: transparent;
  color: #0D5B57;
  border: 1px solid rgba(13, 91, 87, 0.35);

  &:hover {
    background-color: #F1F7F6;
    border-color: #0D5B57;
    color: #0D5B57;
  }
}

.quote-container {
  max-width: 1200px;
}

.text-beige {
  color: #CFE6E3 !important;
}

.text-beige-muted {
  color: rgba(207, 230, 227, 0.78) !important;
}

.text-beige-content {
  color: rgba(247, 244, 236, 0.88) !important;
}

.badge-beige-solid {
  background-color: #CFE6E3 !important;
  color: #082826 !important;
}

.badge-beige-subtle {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 9999px;
  background-color: rgba(207, 230, 227, 0.14);
  color: #CFE6E3;
  border: 1px solid rgba(207, 230, 227, 0.35);
  font-size: 0.7rem;
  font-weight: 700;
}

.premium-green-card {
  background: linear-gradient(155deg, #275A57 0%, #316A66 60%, #3A7671 100%) !important;
  border: 1px solid rgba(255, 255, 255, 0.16) !important;
  box-shadow: 0 14px 36px -14px rgba(31, 74, 71, 0.28) !important;
  color: #F8FCFB !important;
}

.steps-bar {
  background: rgba(8, 40, 38, 0.68);
  border: 1px solid rgba(207, 230, 227, 0.25);
}

.step-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(207, 230, 227, 0.65);

  .step-num {
    width: 20px;
    height: 20px;
    border-radius: 9999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.7rem;
    font-weight: 700;
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
  }

  &.is-active {
    color: #CFE6E3;

    .step-num {
      background: #CFE6E3;
      color: #082826;
    }
  }
}

.warm-notice-card {
  background: rgba(207, 230, 227, 0.12);
  border: 1px solid rgba(207, 230, 227, 0.45);
  color: #F1F7F6;
}

.pax-fixed-badge {
  background-color: #1E4B48;
  border: 1px solid rgba(207, 230, 227, 0.32);
}

.quote-tour-item {
  background-color: #1E4B48;
  border: 1px solid rgba(207, 230, 227, 0.45);
}

.tour-thumb {
  width: 76px;
  height: 76px;
  border: 1px solid rgba(207, 230, 227, 0.3);
}

.readonly-meta-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.28rem 0.72rem;
  border-radius: 9999px;
  background-color: rgba(5, 38, 36, 0.85);
  border: 1px solid rgba(207, 230, 227, 0.25);
  color: #F1F7F6;
  font-size: 0.76rem;
  font-weight: 500;
}

.premium-green-input {
  background-color: #1E4B48 !important;
  border: 1px solid rgba(207, 230, 227, 0.3) !important;
  color: #FFFFFF !important;
  border-radius: 10px;

  &::placeholder {
    color: rgba(207, 230, 227, 0.48);
  }

  &:focus {
    border-color: #CFE6E3 !important;
    box-shadow: 0 0 0 3px rgba(207, 230, 227, 0.22) !important;
    background-color: #072F2D !important;
  }
}

.btn-beige-solid {
  background: #CFE6E3 !important;
  background-color: #CFE6E3 !important;
  color: #0D5B57 !important;
  border: 1px solid #CFE6E3 !important;
  font-weight: 700;
  border-radius: 9999px !important;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25) !important;
  transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1);

  span {
    color: #0D5B57 !important;
  }

  &:hover:not(:disabled) {
    background: #E3F0EE !important;
    background-color: #E3F0EE !important;
    border-color: #E3F0EE !important;
    color: #1E4B48 !important;
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(207, 230, 227, 0.5) !important;

    span {
      color: #1E4B48 !important;
    }
  }
}

.btn-outline-beige {
  background: transparent !important;
  color: #CFE6E3 !important;
  border: 1.5px solid #CFE6E3 !important;
  transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    background: rgba(207, 230, 227, 0.15) !important;
    color: #FFFFFF !important;
    border-color: #FFFFFF !important;
    transform: translateY(-1px);
  }
}

.btn-whatsapp-custom {
  background-color: #016E73 !important;
  color: #FFFFFF !important;
  border: 1px solid rgba(227, 240, 238, 0.3) !important;

  &:hover {
    background-color: #028187 !important;
    color: #FFFFFF !important;
  }
}

.kowalski-btn:active:not(:disabled) {
  transform: scale(0.96) translateY(0) !important;
}

.voucher-check-badge {
  width: 72px;
  height: 72px;
  background: rgba(207, 230, 227, 0.14);
  border: 2px solid #CFE6E3;
}
</style>

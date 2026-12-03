<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useContentStore } from '@/shared/stores/contentStore';
import { formatRut, validateRut } from '@/shared/lib/rutUtils';
import { formatCLP } from '@/shared/lib/formatters';
import { formatConvertedFromCLP } from '@/shared/lib/currency';
import type { Experience } from '@/entities/experience/model/schemas';

interface QuoteItemPayload {
  id: string;
  title: string;
  description: string;
  unitPrice: number;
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
  notes: string;
  validUntil: string;
  items: QuoteItemPayload[];
  buyOrder: string | null;
  bookingId: string | null;
  paidAt: string | null;
}

interface ItemSelectionState {
  selected: boolean;
  date: string;
  timeSlot: string;
}

interface ExtraSelectedTour {
  id: string;
  tourId: string;
  title: string;
  description: string;
  unitPrice: number;
  imageUrl: string;
  date: string;
  timeSlot: string;
}

interface ActiveSummaryTour {
  key: string;
  title: string;
  description: string;
  unitPrice: number;
  imageUrl: string;
  date: string;
  timeSlot: string;
  isExtra: boolean;
  itemId: string;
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

const TIME_SLOTS = [
  { value: 'AM', shortLabel: 'AM Mañana', label: 'Horario AM (Mañana)', icon: 'bi-sunrise-fill' },
  { value: 'PM', shortLabel: 'PM Tarde', label: 'Horario PM (Tarde)', icon: 'bi-sun-fill' },
  { value: 'Full Day', shortLabel: 'Día Completo', label: 'Día Completo (Full Day)', icon: 'bi-calendar2-day-fill' },
  { value: 'Sunset', shortLabel: 'Sunset', label: 'Atardecer / Sunset', icon: 'bi-sunset-fill' },
  { value: 'A coordinar', shortLabel: 'A coordinar', label: 'Horario a coordinar', icon: 'bi-clock-history' }
];

const EXTRA_CATEGORY_FILTERS = ['Todos', 'Cordillera', 'Vino', 'Costa', 'Aventura'];

const route = useRoute();
const router = useRouter();
const contentStore = useContentStore();

const quoteCode = computed(() => String(route.params.code || '').trim().toUpperCase());
const todayDate = new Date().toISOString().split('T')[0];
const defaultTomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];

const isLoading = ref(true);
const loadError = ref('');
const quote = ref<CustomQuotePayload | null>(null);
const itemStates = ref<Record<string, ItemSelectionState>>({});
const extraSelectedTours = ref<ExtraSelectedTour[]>([]);
const paxCount = ref(1);

// Selector desplegable para sumar tours del catálogo oficial
const showTourCatalog = ref(false);
const extraSearchQuery = ref('');
const extraCategoryFilter = ref('Todos');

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

const selectedQuoteItems = computed(() => {
  if (!quote.value) return [];
  return quote.value.items.filter((item) => itemStates.value[item.id]?.selected);
});

const allActiveTours = computed<ActiveSummaryTour[]>(() => {
  const baseTours: ActiveSummaryTour[] = selectedQuoteItems.value.map((item) => ({
    key: `base-${item.id}`,
    itemId: item.id,
    title: item.title,
    description: item.description,
    unitPrice: Math.round(Number(item.unitPrice) || 0),
    imageUrl: findTourImage(item.title, item.id),
    date: itemStates.value[item.id]?.date || defaultTomorrow,
    timeSlot: itemStates.value[item.id]?.timeSlot || 'AM',
    isExtra: false
  }));

  const extraList: ActiveSummaryTour[] = extraSelectedTours.value.map((ext) => ({
    key: `extra-${ext.tourId}`,
    itemId: ext.tourId,
    title: ext.title,
    description: ext.description,
    unitPrice: Math.round(Number(ext.unitPrice) || 0),
    imageUrl: ext.imageUrl || '/hero-poster.jpg',
    date: ext.date || defaultTomorrow,
    timeSlot: ext.timeSlot || 'AM',
    isExtra: true
  }));

  return [...baseTours, ...extraList];
});

const availableCatalogTours = computed<Experience[]>(() => {
  const existingTitles = new Set([
    ...(quote.value?.items || []).map((i) => normalizeText(i.title)),
    ...extraSelectedTours.value.map((e) => normalizeText(e.title))
  ]);
  const existingIds = new Set(extraSelectedTours.value.map((e) => e.tourId));
  const query = normalizeText(extraSearchQuery.value);
  const cat = extraCategoryFilter.value;

  return contentStore.experiences.filter((exp) => {
    if (exp.status && exp.status !== 'active') return false;
    if (existingIds.has(exp.id) || existingTitles.has(normalizeText(exp.title))) return false;

    if (cat !== 'Todos') {
      const haystack = normalizeText(
        `${exp.title} ${exp.summary} ${(exp.categories || []).join(' ')} ${(exp.tags || []).join(' ')} ${exp.destinationId}`
      );
      if (cat === 'Cordillera' && !/cordillera|andes|nieve|ski|farellones|portillo|maipo|colorado/.test(haystack)) return false;
      if (cat === 'Vino' && !/vino|vina|concha|undurraga|santa rita|casablanca|cousino|alyan|degustacion/.test(haystack)) return false;
      if (cat === 'Costa' && !/valparaiso|vina del mar|costa|isla negra|algarrobo/.test(haystack)) return false;
      if (cat === 'Aventura' && !/rafting|cuatrimoto|moto|helicoptero|trekking|safari|astronomico/.test(haystack)) return false;
    }

    if (query) {
      const searchable = normalizeText(`${exp.title} ${exp.summary} ${(exp.tags || []).join(' ')}`);
      if (!searchable.includes(query)) return false;
    }

    return true;
  });
});

const subtotalCLP = computed(() => {
  return allActiveTours.value.reduce((sum, item) => sum + item.unitPrice * paxCount.value, 0);
});

const discountCLP = computed(() => {
  const raw = Math.max(0, Math.round(Number(quote.value?.discountAmount) || 0));
  if (raw <= 0 || subtotalCLP.value <= 100) return 0;
  return Math.min(Math.max(0, subtotalCLP.value - 100), raw);
});

const baseAfterDiscountCLP = computed(() => {
  if (allActiveTours.value.length === 0) return 0;
  return Math.max(100, subtotalCLP.value - discountCLP.value);
});

const ivaAddedCLP = computed(() => {
  if (!quote.value || allActiveTours.value.length === 0) return 0;
  if (quote.value.taxMode === 'neto_mas_iva') {
    return Math.round(baseAfterDiscountCLP.value * 0.19);
  }
  return 0;
});

const totalToPayCLP = computed(() => {
  if (allActiveTours.value.length === 0) return 0;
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

const scheduleConflictWarning = computed(() => {
  if (allActiveTours.value.length < 2) return '';
  const slotsByDate = new Map<string, { title: string; timeSlot: string }[]>();
  for (const item of allActiveTours.value) {
    if (!item.date) continue;
    const list = slotsByDate.get(item.date) || [];
    list.push({ title: item.title, timeSlot: item.timeSlot || 'AM' });
    slotsByDate.set(item.date, list);
  }

  for (const [dateStr, entries] of slotsByDate.entries()) {
    if (entries.length < 2) continue;
    const hasFullDay = entries.some((e) => e.timeSlot === 'Full Day');
    const timeSet = new Set(entries.map((e) => e.timeSlot));
    if (hasFullDay) {
      return `Tienes ${entries.length} experiencias programadas el mismo día (${dateStr}) con un bloque "Día Completo". Si deseas hacer ambas el mismo día, te sugerimos usar horarios AM y PM distintos o fechas separadas.`;
    }
    if (timeSet.size < entries.length) {
      return `Elegiste el mismo bloque horario (${entries[0].timeSlot}) para más de un tour el día ${dateStr}. Si son el mismo día, asigna uno en AM y otro en PM (o elige fechas distintas).`;
    }
  }
  return '';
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
  if (paxCount.value < 1) paxCount.value = 1;
  if (paxCount.value > 30) paxCount.value = 30;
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

const incrementPax = () => {
  if (paxCount.value < 30) paxCount.value += 1;
};

const decrementPax = () => {
  if (paxCount.value > 1) paxCount.value -= 1;
};

const toggleTourSelection = (itemId: string) => {
  const st = itemStates.value[itemId];
  if (!st) return;
  const totalSelectedAfterToggle = (st.selected ? selectedQuoteItems.value.length - 1 : selectedQuoteItems.value.length + 1) + extraSelectedTours.value.length;
  if (st.selected && totalSelectedAfterToggle < 1) {
    formError.value = 'Debes mantener al menos 1 experiencia seleccionada para cotizar y reservar.';
    return;
  }
  formError.value = '';
  st.selected = !st.selected;
};

const addExtraCatalogTour = (exp: Experience) => {
  if (extraSelectedTours.value.some((t) => t.tourId === exp.id)) return;
  formError.value = '';

  const usedDates = allActiveTours.value.map((t) => t.date).filter(Boolean).sort();
  const baseDate = usedDates[0] || defaultTomorrow;
  const sameDayEntries = allActiveTours.value.filter((t) => t.date === baseDate);

  let suggestedDate = baseDate;
  let suggestedSlot = 'AM';
  if (sameDayEntries.length === 1 && sameDayEntries[0].timeSlot === 'AM') {
    suggestedSlot = 'PM';
  } else if (sameDayEntries.length > 0) {
    const lastDateStr = usedDates[usedDates.length - 1] || baseDate;
    const nextDay = new Date(`${lastDateStr}T12:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    suggestedDate = nextDay.toISOString().split('T')[0];
    suggestedSlot = 'AM';
  }

  extraSelectedTours.value.push({
    id: `extra-${exp.id}`,
    tourId: exp.id,
    title: exp.title,
    description: exp.summary || '',
    unitPrice: Math.round(Number(exp.pricing?.basePrice) || 0),
    imageUrl: exp.coverImage?.url || '/hero-poster.jpg',
    date: suggestedDate,
    timeSlot: suggestedSlot
  });
};

const removeExtraTour = (tourId: string) => {
  if (allActiveTours.value.length <= 1) {
    formError.value = 'Debes mantener al menos 1 experiencia seleccionada para continuar.';
    return;
  }
  extraSelectedTours.value = extraSelectedTours.value.filter((t) => t.tourId !== tourId);
};

const initStatesFromQuote = (q: CustomQuotePayload) => {
  paxCount.value = Math.max(1, Math.min(30, Number(q.defaultPax) || 1));
  const nextStates: Record<string, ItemSelectionState> = {};
  q.items.forEach((it, idx) => {
    const fallbackDate = new Date(Date.now() + (idx + 1) * 86400000).toISOString().split('T')[0];
    const validDefaultDate = it.defaultDate && it.defaultDate >= todayDate ? it.defaultDate : fallbackDate;
    nextStates[it.id] = {
      selected: true,
      date: validDefaultDate || defaultTomorrow,
      timeSlot: it.defaultTimeSlot || (idx === 0 ? 'AM' : idx === 1 ? 'PM' : 'AM')
    };
  });
  itemStates.value = nextStates;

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
};

const savePendingSnapshot = (buyOrder: string) => {
  try {
    sessionStorage.setItem(PENDING_STORAGE_KEY.value, JSON.stringify({
      buyOrder,
      paxCount: paxCount.value,
      itemStates: itemStates.value,
      extraSelectedTours: extraSelectedTours.value,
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
    if (saved.paxCount) paxCount.value = Number(saved.paxCount) || 1;
    if (saved.itemStates) itemStates.value = saved.itemStates;
    if (Array.isArray(saved.extraSelectedTours)) extraSelectedTours.value = saved.extraSelectedTours;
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

watch(
  [firstName, lastName, email, phone, rut, passport, termsAccepted, accompanyingPassengers],
  () => {
    if (formError.value) formError.value = '';
  },
  { deep: true }
);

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

  if (allActiveTours.value.length === 0) {
    reportValidationError('Debes seleccionar al menos una experiencia.');
    return;
  }

  for (const tour of allActiveTours.value) {
    if (!tour.date || tour.date < todayDate) {
      const selector = tour.isExtra ? `#extra-date-${tour.itemId}` : `#quote-date-${tour.itemId}`;
      reportValidationError(`Por favor elige una fecha válida (hoy o posterior) para "${tour.title}".`, selector);
      return;
    }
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

  const selectedItemsPayload = selectedQuoteItems.value.map((item) => ({
    itemId: item.id,
    date: itemStates.value[item.id]?.date || defaultTomorrow,
    timeSlot: itemStates.value[item.id]?.timeSlot || 'AM'
  }));
  const extraToursPayload = extraSelectedTours.value.map((ext) => ({
    tourId: ext.tourId,
    date: ext.date || defaultTomorrow,
    timeSlot: ext.timeSlot || 'AM'
  }));
  const earliestDate = [...selectedItemsPayload, ...extraToursPayload]
    .map((i) => i.date)
    .filter(Boolean)
    .sort()[0] || defaultTomorrow;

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
        selectedItems: selectedItemsPayload,
        extraTours: extraToursPayload,
        pax: paxCount.value,
        bookingDate: earliestDate,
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
  const lines = allActiveTours.value.map((it, i) => {
    const tag = it.isExtra ? ' [Adicional]' : '';
    return `${i + 1}. *${it.title}*${tag} (${it.date} • ${it.timeSlot})`;
  }).join('\n');

  const msg = encodeURIComponent(
    `Hola Wamani Experience, tengo una consulta sobre mi cotización *${quoteCode.value}*:\n` +
    `👤 Nombre: *${firstName.value || quote.value?.clientName || 'Cliente'} ${lastName.value || ''}*\n` +
    `👥 Pasajeros: *${paxCount.value} ${paxCount.value === 1 ? 'persona' : 'personas'}*\n` +
    (lines ? `📋 Experiencias:\n${lines}\n` : '') +
    `💰 Total estimado: *${formatCLP(totalToPayCLP.value)}*`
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
    initStatesFromQuote(data.quote);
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
    webpayAbortedMsg.value = 'Anulaste el pago en Transbank Webpay. Tus fechas y datos siguen guardados para intentarlo nuevamente cuando quieras.';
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

            <div class="text-start p-4 rounded-4 mb-4" style="background-color: #083D39; border: 1px solid rgba(231, 220, 195, 0.28);">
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

      <!-- FLUJO ACTIVO DE COTIZACIÓN, FECHAS, PAX Y PAGO -->
      <div v-else>
        <!-- Encabezado y barra de progreso -->
        <div class="mb-4">
          <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
            <span class="badge-beige-solid fw-bold px-3 py-1 rounded-pill font-monospace" style="font-size: 0.76rem; letter-spacing: 0.06em;">
              COTIZACIÓN {{ quote.code }}
            </span>
            <span v-if="quote.destination" class="badge rounded-pill px-3 py-1 border border-light border-opacity-25 text-white" style="background-color: #083D39;">
              <i class="bi bi-geo-alt-fill text-beige me-1" aria-hidden="true"></i>{{ quote.destination }}
            </span>
            <span v-if="quote.validUntil" class="small text-beige-muted ms-sm-1">
              <i class="bi bi-calendar-check me-1" aria-hidden="true"></i>Válida hasta {{ quote.validUntil }}
            </span>
          </div>

          <div class="d-flex flex-column flex-lg-row justify-content-between align-items-lg-end gap-3">
            <div>
              <h1 class="h2 font-serif fw-bold text-white mb-1">Arma tu Itinerario y Reserva Online</h1>
              <p class="text-beige-content mb-0">
                Revisa tus experiencias cotizadas, suma más tours si lo deseas, define fechas y horarios, y confirma con Webpay.
              </p>
            </div>

            <!-- Stepper Visual 3 Pasos -->
            <div class="steps-bar d-inline-flex align-items-center gap-2 px-3 py-2 rounded-pill flex-shrink-0">
              <span class="step-pill" :class="{ 'is-active': currentVisualStep >= 1 }">
                <span class="step-num">1</span> Tours y Fechas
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

            <!-- PASO 1: EXPERIENCIAS, PAX, FECHAS, HORARIOS Y AGREGAR TOURS -->
            <section class="premium-green-card p-4 p-md-5 rounded-4">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4 pb-3 border-bottom border-light border-opacity-15">
                <div>
                  <h2 class="h5 fw-bold text-beige mb-1 d-flex align-items-center gap-2">
                    <i class="bi bi-compass-fill" aria-hidden="true"></i>
                    <span>1. Experiencias, Pasajeros y Horarios</span>
                  </h2>
                  <p class="small text-beige-muted mb-0">
                    Elige fechas distintas según tu logística o combina AM y PM el mismo día.
                  </p>
                </div>

                <!-- Stepper de Pasajeros -->
                <div class="pax-stepper-box d-flex align-items-center gap-2 px-3 py-2 rounded-pill">
                  <span class="small fw-bold text-beige me-1"><i class="bi bi-people-fill me-1" aria-hidden="true"></i>Pasajeros:</span>
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-light rounded-circle d-inline-flex align-items-center justify-content-center kowalski-btn"
                    style="width: 34px; height: 34px;"
                    :disabled="paxCount <= 1"
                    aria-label="Disminuir pasajeros"
                    @click="decrementPax"
                  >
                    <i class="bi bi-dash" aria-hidden="true"></i>
                  </button>
                  <span class="fw-bold font-monospace px-2 fs-5 text-white">{{ paxCount }}</span>
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-light rounded-circle d-inline-flex align-items-center justify-content-center kowalski-btn"
                    style="width: 34px; height: 34px;"
                    :disabled="paxCount >= 30"
                    aria-label="Aumentar pasajeros"
                    @click="incrementPax"
                  >
                    <i class="bi bi-plus" aria-hidden="true"></i>
                  </button>
                </div>
              </div>

              <!-- Aviso inteligente si coinciden fecha y horario -->
              <div v-if="scheduleConflictWarning" class="warm-notice-card rounded-4 d-flex align-items-start gap-3 p-3 mb-4">
                <i class="bi bi-lightbulb-fill fs-5 text-warning mt-0.5 flex-shrink-0" aria-hidden="true"></i>
                <div class="small lh-base">
                  <strong class="text-beige d-block mb-0.5">Sugerencia de logística</strong>
                  <span>{{ scheduleConflictWarning }}</span>
                </div>
              </div>

              <!-- Listado de tours cotizados -->
              <div class="d-flex flex-column gap-3">
                <div
                  v-for="(item, idx) in quote.items"
                  :key="item.id"
                  class="quote-tour-item p-3 p-md-4 rounded-4 transition-all"
                  :class="{ 'is-selected': itemStates[item.id]?.selected }"
                >
                  <div class="d-flex flex-column flex-sm-row justify-content-between align-items-sm-start gap-3">
                    <div class="d-flex align-items-start gap-3">
                      <button
                        type="button"
                        class="btn tour-select-toggle flex-shrink-0 mt-1"
                        :class="itemStates[item.id]?.selected ? 'is-checked' : ''"
                        :aria-pressed="Boolean(itemStates[item.id]?.selected)"
                        :aria-label="`Incluir o quitar ${item.title}`"
                        @click="toggleTourSelection(item.id)"
                      >
                        <i v-if="itemStates[item.id]?.selected" class="bi bi-check-lg" aria-hidden="true"></i>
                      </button>

                      <img
                        :src="findTourImage(item.title, item.id)"
                        :alt="item.title"
                        class="tour-thumb rounded-3 object-fit-cover flex-shrink-0 d-none d-sm-block"
                      />

                      <div>
                        <div class="d-flex align-items-center gap-2 flex-wrap mb-1">
                          <span class="badge-beige-subtle font-monospace">COTIZADO • TOUR {{ idx + 1 }}</span>
                        </div>
                        <h3 class="h5 fw-bold text-white mb-1">{{ item.title }}</h3>
                        <p v-if="item.description" class="small text-beige-content mb-0">{{ item.description }}</p>
                      </div>
                    </div>

                    <div class="text-sm-end flex-shrink-0 ps-4 ps-sm-0">
                      <div class="small text-beige-muted">{{ formatCLP(item.unitPrice) }} p/p</div>
                      <div class="fs-5 fw-bold text-beige font-monospace">
                        {{ itemStates[item.id]?.selected ? formatCLP(item.unitPrice * paxCount) : 'Omitido' }}
                      </div>
                    </div>
                  </div>

                  <!-- Fecha y pills de horario -->
                  <div v-if="itemStates[item.id]?.selected" class="row g-3 pt-3 mt-3 border-top border-light border-opacity-10">
                    <div class="col-12 col-md-4">
                      <label :for="`quote-date-${item.id}`" class="form-label small fw-semibold text-beige mb-1">
                        <i class="bi bi-calendar3 me-1" aria-hidden="true"></i>Fecha del Tour *
                      </label>
                      <input
                        :id="`quote-date-${item.id}`"
                        v-model="itemStates[item.id].date"
                        type="date"
                        :min="todayDate"
                        class="form-control premium-green-input fw-medium"
                        required
                      >
                    </div>
                    <div class="col-12 col-md-8">
                      <span class="form-label small fw-semibold text-beige mb-1 d-block">
                        <i class="bi bi-clock me-1" aria-hidden="true"></i>Bloque / Horario Preferido
                      </span>
                      <div class="d-flex flex-wrap gap-2">
                        <button
                          v-for="slot in TIME_SLOTS"
                          :key="slot.value"
                          type="button"
                          class="btn btn-sm time-slot-pill"
                          :class="{ 'is-active': itemStates[item.id].timeSlot === slot.value }"
                          @click="itemStates[item.id].timeSlot = slot.value"
                        >
                          <i :class="`bi ${slot.icon} me-1`" aria-hidden="true"></i>{{ slot.shortLabel }}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Listado de tours adicionales agregados por el cliente -->
                <div
                  v-for="ext in extraSelectedTours"
                  :key="ext.id"
                  class="quote-tour-item is-selected is-extra p-3 p-md-4 rounded-4 transition-all"
                >
                  <div class="d-flex flex-column flex-sm-row justify-content-between align-items-sm-start gap-3">
                    <div class="d-flex align-items-start gap-3">
                      <img
                        :src="ext.imageUrl"
                        :alt="ext.title"
                        class="tour-thumb rounded-3 object-fit-cover flex-shrink-0"
                      />
                      <div>
                        <div class="d-flex align-items-center gap-2 flex-wrap mb-1">
                          <span class="badge bg-success bg-opacity-75 text-white font-monospace" style="font-size: 0.68rem;">
                            <i class="bi bi-plus-circle me-1" aria-hidden="true"></i>TOUR ADICIONAL
                          </span>
                        </div>
                        <h3 class="h5 fw-bold text-white mb-1">{{ ext.title }}</h3>
                        <p v-if="ext.description" class="small text-beige-content mb-0">{{ ext.description }}</p>
                      </div>
                    </div>

                    <div class="d-flex d-sm-block justify-content-between align-items-center text-sm-end flex-shrink-0">
                      <div>
                        <div class="small text-beige-muted">{{ formatCLP(ext.unitPrice) }} p/p</div>
                        <div class="fs-5 fw-bold text-beige font-monospace">{{ formatCLP(ext.unitPrice * paxCount) }}</div>
                      </div>
                      <button
                        type="button"
                        class="btn btn-sm btn-outline-light mt-sm-2 py-1 px-2 rounded-pill small"
                        style="font-size: 0.74rem; opacity: 0.85;"
                        @click="removeExtraTour(ext.tourId)"
                      >
                        <i class="bi bi-trash3 me-1" aria-hidden="true"></i>Quitar
                      </button>
                    </div>
                  </div>

                  <div class="row g-3 pt-3 mt-3 border-top border-light border-opacity-10">
                    <div class="col-12 col-md-4">
                      <label :for="`extra-date-${ext.tourId}`" class="form-label small fw-semibold text-beige mb-1">
                        <i class="bi bi-calendar3 me-1" aria-hidden="true"></i>Fecha del Tour *
                      </label>
                      <input
                        :id="`extra-date-${ext.tourId}`"
                        v-model="ext.date"
                        type="date"
                        :min="todayDate"
                        class="form-control premium-green-input fw-medium"
                        required
                      >
                    </div>
                    <div class="col-12 col-md-8">
                      <span class="form-label small fw-semibold text-beige mb-1 d-block">
                        <i class="bi bi-clock me-1" aria-hidden="true"></i>Bloque / Horario Preferido
                      </span>
                      <div class="d-flex flex-wrap gap-2">
                        <button
                          v-for="slot in TIME_SLOTS"
                          :key="slot.value"
                          type="button"
                          class="btn btn-sm time-slot-pill"
                          :class="{ 'is-active': ext.timeSlot === slot.value }"
                          @click="ext.timeSlot = slot.value"
                        >
                          <i :class="`bi ${slot.icon} me-1`" aria-hidden="true"></i>{{ slot.shortLabel }}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- INVITACIÓN PARA AGREGAR OTROS TOURS DEL CATÁLOGO -->
              <div class="mt-4 pt-3 border-top border-light border-opacity-15">
                <div class="catalog-upsell-box p-3 p-md-4 rounded-4">
                  <div class="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-3">
                    <div>
                      <h3 class="h6 fw-bold text-beige mb-1 d-flex align-items-center gap-2">
                        <i class="bi bi-stars" aria-hidden="true"></i>
                        <span>¿Quieres sumar otra experiencia a tu viaje?</span>
                      </h3>
                      <p class="small text-beige-muted mb-0">
                        Agrega tours de Cordillera, Viñas, Costa o Aventura y págalos juntos en una sola reserva Webpay.
                      </p>
                    </div>
                    <button
                      type="button"
                      class="btn btn-outline-beige rounded-pill px-4 py-2 fw-bold flex-shrink-0 kowalski-btn"
                      @click="showTourCatalog = !showTourCatalog"
                    >
                      <i :class="`bi ${showTourCatalog ? 'bi-chevron-up' : 'bi-plus-circle-fill'} me-2`" aria-hidden="true"></i>
                      <span>{{ showTourCatalog ? 'Ocultar catálogo' : 'Agregar tours disponibles' }}</span>
                    </button>
                  </div>

                  <!-- Panel desplegable del catálogo -->
                  <div v-if="showTourCatalog" class="mt-4 pt-3 border-top border-light border-opacity-15">
                    <div class="row g-2 align-items-center mb-3">
                      <div class="col-12 col-md-5">
                        <div class="input-group input-group-sm">
                          <span class="input-group-text border-0 text-beige" style="background-color: #052624;">
                            <i class="bi bi-search" aria-hidden="true"></i>
                          </span>
                          <input
                            v-model="extraSearchQuery"
                            type="search"
                            class="form-control premium-green-input"
                            placeholder="Buscar tour (ej: Maipo, Viña, Nieve...)"
                          >
                        </div>
                      </div>
                      <div class="col-12 col-md-7">
                        <div class="d-flex flex-wrap gap-1 justify-content-md-end">
                          <button
                            v-for="cat in EXTRA_CATEGORY_FILTERS"
                            :key="cat"
                            type="button"
                            class="btn btn-sm time-slot-pill"
                            :class="{ 'is-active': extraCategoryFilter === cat }"
                            @click="extraCategoryFilter = cat"
                          >
                            {{ cat }}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div v-if="availableCatalogTours.length === 0" class="text-center py-4 small text-beige-muted">
                      No encontramos más tours con ese filtro (o ya los agregaste todos).
                    </div>

                    <div v-else class="catalog-picker-grid">
                      <div
                        v-for="exp in availableCatalogTours"
                        :key="exp.id"
                        class="catalog-picker-card p-3 rounded-4 d-flex align-items-center justify-content-between gap-3"
                      >
                        <div class="d-flex align-items-center gap-3 min-w-0">
                          <img
                            :src="exp.coverImage?.url || '/hero-poster.jpg'"
                            :alt="exp.title"
                            loading="lazy"
                            class="rounded-3 object-fit-cover flex-shrink-0"
                            style="width: 56px; height: 56px;"
                          />
                          <div class="min-w-0">
                            <div class="fw-bold text-white small text-truncate">{{ exp.title }}</div>
                            <div class="text-beige-muted" style="font-size: 0.75rem;">
                              {{ exp.duration?.value || 8 }} {{ exp.duration?.unit === 'days' ? 'días' : 'hrs' }} •
                              <strong class="text-beige">{{ formatCLP(exp.pricing?.basePrice || 0) }}</strong> p/p
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          class="btn btn-sm btn-beige-solid rounded-pill px-3 py-1 fw-bold flex-shrink-0 kowalski-btn"
                          @click="addExtraCatalogTour(exp)"
                        >
                          <i class="bi bi-plus-lg me-1" aria-hidden="true"></i>Sumar
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- PASO 2: DATOS DEL TITULAR Y ACOMPAÑANTES -->
            <section class="premium-green-card p-4 p-md-5 rounded-4">
              <div class="d-flex justify-content-between align-items-center mb-4 pb-3 border-bottom border-light border-opacity-15 flex-wrap gap-2">
                <div>
                  <h2 class="h5 fw-bold text-beige mb-1 d-flex align-items-center gap-2">
                    <i class="bi bi-person-vcard-fill" aria-hidden="true"></i>
                    <span>2. Tus Datos y Nómina de Pasajeros</span>
                  </h2>
                  <p class="small text-beige-muted mb-0">
                    Para enviarte el voucher oficial y activar la póliza de seguro turístico SERNATUR.
                  </p>
                </div>
                <span class="badge-beige-subtle px-3 py-2 font-monospace">
                  {{ paxCount }} {{ paxCount === 1 ? 'Viajero' : 'Viajeros' }}
                </span>
              </div>

              <div class="row g-3">
                <div class="col-md-6">
                  <label for="qt-first-name" class="form-label small fw-bold text-beige">Nombre *</label>
                  <input id="qt-first-name" v-model="firstName" type="text" class="form-control premium-green-input" :class="{ 'is-invalid': hasAttemptedSubmit && !firstName.trim() }" placeholder="Ej: Juan" required autocomplete="given-name">
                </div>
                <div class="col-md-6">
                  <label for="qt-last-name" class="form-label small fw-bold text-beige">Apellidos *</label>
                  <input id="qt-last-name" v-model="lastName" type="text" class="form-control premium-green-input" :class="{ 'is-invalid': hasAttemptedSubmit && !lastName.trim() }" placeholder="Ej: Pérez González" required autocomplete="family-name">
                </div>
                <div class="col-md-6">
                  <label for="qt-email" class="form-label small fw-bold text-beige">Correo Electrónico (Para Voucher) *</label>
                  <input id="qt-email" v-model="email" type="email" class="form-control premium-green-input" :class="{ 'is-invalid': hasAttemptedSubmit && !email.trim() }" placeholder="correo@ejemplo.com" required autocomplete="email">
                </div>
                <div class="col-md-6">
                  <label for="qt-phone" class="form-label small fw-bold text-beige">Teléfono / WhatsApp *</label>
                  <input id="qt-phone" v-model="phone" type="tel" class="form-control premium-green-input" :class="{ 'is-invalid': hasAttemptedSubmit && !phone.trim() }" placeholder="+56 9 1234 5678" required autocomplete="tel">
                </div>

                <!-- Documento -->
                <div class="col-md-8">
                  <div class="d-flex justify-content-between align-items-center mb-1 flex-wrap gap-2">
                    <label for="qt-doc-input" class="form-label small fw-bold text-beige mb-0">Documento de Identidad *</label>
                    <div class="btn-group btn-group-sm">
                      <button type="button" class="btn py-0 px-3" :class="docType === 'rut' ? 'btn-beige-solid' : 'btn-outline-light'" @click="docType = 'rut'">
                        RUT Chileno
                      </button>
                      <button type="button" class="btn py-0 px-3" :class="docType === 'passport' ? 'btn-beige-solid' : 'btn-outline-light'" @click="docType = 'passport'">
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
                    class="form-control premium-green-input font-monospace"
                    :class="{ 'is-invalid': docError || (hasAttemptedSubmit && !rut.trim()) }"
                    placeholder="12.345.678-9"
                    required
                  >
                  <input
                    v-else
                    id="qt-doc-input"
                    v-model="passport"
                    type="text"
                    class="form-control premium-green-input font-monospace"
                    :class="{ 'is-invalid': hasAttemptedSubmit && !passport.trim() }"
                    placeholder="N° Pasaporte o DNI"
                    required
                  >
                </div>
                <div class="col-md-4">
                  <label for="qt-age" class="form-label small fw-bold text-beige">Edad (Opcional)</label>
                  <input id="qt-age" v-model.number="titularAge" type="number" min="1" max="110" class="form-control premium-green-input" placeholder="Ej: 32">
                </div>

                <!-- Nómina acompañantes si pax > 1 -->
                <div v-if="accompanyingPassengers.length > 0" class="col-12 mt-4 pt-3 border-top border-light border-opacity-15">
                  <h3 class="h6 fw-bold text-beige mb-1">
                    <i class="bi bi-people-fill me-2" aria-hidden="true"></i>
                    Acompañantes ({{ accompanyingPassengers.length }} {{ accompanyingPassengers.length === 1 ? 'pasajero adicional' : 'pasajeros adicionales' }})
                  </h3>
                  <p class="small text-beige-muted mb-3">
                    Datos requeridos por SERNATUR para cobertura del seguro de turismo aventura.
                  </p>

                  <div class="d-flex flex-column gap-3">
                    <div
                      v-for="(comp, idx) in accompanyingPassengers"
                      :key="idx"
                      class="p-3 rounded-4"
                      style="background-color: #083D39; border: 1px solid rgba(231, 220, 195, 0.22);"
                    >
                      <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                        <span class="badge-beige-subtle font-monospace fw-bold">PASAJERO #{{ idx + 2 }}</span>
                        <div class="btn-group btn-group-sm">
                          <button type="button" class="btn py-0 px-2" :class="comp.documentType === 'rut' ? 'btn-beige-solid' : 'btn-outline-light'" @click="comp.documentType = 'rut'">RUT</button>
                          <button type="button" class="btn py-0 px-2" :class="comp.documentType === 'passport' ? 'btn-beige-solid' : 'btn-outline-light'" @click="comp.documentType = 'passport'">Pasaporte</button>
                        </div>
                      </div>
                      <div class="row g-2">
                        <div class="col-md-5">
                          <input :id="`qt-comp-name-${idx}`" v-model="comp.fullName" type="text" class="form-control form-control-sm premium-green-input" :class="{ 'is-invalid': hasAttemptedSubmit && !comp.fullName.trim() }" placeholder="Nombre completo *" required>
                        </div>
                        <div class="col-md-4">
                          <input
                            :id="`qt-comp-doc-${idx}`"
                            v-model="comp.documentNumber"
                            @input="handleCompanionRutInput(idx)"
                            type="text"
                            class="form-control form-control-sm premium-green-input font-monospace"
                            :class="{ 'is-invalid': hasAttemptedSubmit && !comp.documentNumber.trim() }"
                            :placeholder="comp.documentType === 'rut' ? 'RUT *' : 'Pasaporte / DNI *'"
                            required
                          >
                        </div>
                        <div class="col-md-3">
                          <input v-model.number="comp.age" type="number" min="1" max="110" class="form-control form-control-sm premium-green-input" placeholder="Edad">
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Acordeón discreto para datos opcionales (recogida, emergencia, factura) -->
                <div class="col-12 pt-3 border-top border-light border-opacity-15">
                  <button
                    type="button"
                    class="btn btn-sm btn-link text-beige text-decoration-none p-0 fw-semibold d-inline-flex align-items-center gap-2"
                    @click="showOptionalDetails = !showOptionalDetails"
                  >
                    <i :class="`bi ${showOptionalDetails ? 'bi-chevron-down' : 'bi-chevron-right'}`" aria-hidden="true"></i>
                    <span>Punto de recogida, contacto de emergencia o factura (opcional)</span>
                  </button>

                  <div v-if="showOptionalDetails" class="row g-3 mt-2 p-3 rounded-4" style="background-color: #083D39;">
                    <div class="col-12">
                      <label for="qt-notes" class="form-label small fw-bold text-beige">Hotel / Dirección de Recogida o Comentarios</label>
                      <textarea id="qt-notes" v-model="notes" rows="2" class="form-control form-control-sm premium-green-input" placeholder="Ej: Hotel en Providencia, alergia alimentaria o solicitud especial..."></textarea>
                    </div>
                    <div class="col-md-6">
                      <label for="qt-em-name" class="form-label small fw-bold text-beige">Contacto de Emergencia</label>
                      <input id="qt-em-name" v-model="emergencyName" type="text" class="form-control form-control-sm premium-green-input" placeholder="Nombre familiar o contacto">
                    </div>
                    <div class="col-md-6">
                      <label for="qt-em-phone" class="form-label small fw-bold text-beige">Teléfono Emergencia</label>
                      <input id="qt-em-phone" v-model="emergencyPhone" type="tel" class="form-control form-control-sm premium-green-input" placeholder="+56 9 ...">
                    </div>
                    <div class="col-12">
                      <div class="d-flex align-items-center gap-3 flex-wrap">
                        <span class="small fw-bold text-beige">Documento Tributario:</span>
                        <div class="btn-group btn-group-sm">
                          <button type="button" class="btn" :class="invoiceType === 'boleta' ? 'btn-beige-solid' : 'btn-outline-light'" @click="invoiceType = 'boleta'">Boleta Electrónica</button>
                          <button type="button" class="btn" :class="invoiceType === 'factura' ? 'btn-beige-solid' : 'btn-outline-light'" @click="invoiceType = 'factura'">Factura Empresa</button>
                        </div>
                      </div>
                      <div v-if="invoiceType === 'factura'" class="row g-2 mt-2">
                        <div class="col-md-6">
                          <input id="qt-billing-name" v-model="billingBusinessName" type="text" class="form-control form-control-sm premium-green-input" placeholder="Razón Social *">
                        </div>
                        <div class="col-md-6">
                          <input v-model="billingRut" @input="handleBillingRutInput" type="text" class="form-control form-control-sm premium-green-input font-monospace" :class="{ 'is-invalid': billingRutError }" placeholder="RUT Empresa *">
                        </div>
                        <div class="col-md-6">
                          <input v-model="billingActivity" type="text" class="form-control form-control-sm premium-green-input" placeholder="Giro Comercial *">
                        </div>
                        <div class="col-md-6">
                          <input v-model="billingAddress" type="text" class="form-control form-control-sm premium-green-input" placeholder="Dirección Tributaria *">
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
                  >
                    <input id="qt-terms" v-model="termsAccepted" class="form-check-input ms-0 me-2" type="checkbox">
                    <label class="form-check-label small text-beige-content" for="qt-terms">
                      Acepto los <router-link to="/terminos-y-condiciones" target="_blank" class="text-beige fw-semibold">Términos y Condiciones</router-link>
                      y la <router-link to="/politica-de-reembolsos" target="_blank" class="text-beige fw-semibold">Política de Cancelación y Reprogramación</router-link>.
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
                Cotización en Vivo
              </span>
              <h2 class="h4 fw-bold text-beige mb-3 pb-2 border-bottom border-light border-opacity-15 d-flex align-items-center gap-2">
                <i class="bi bi-receipt-cutoff" aria-hidden="true"></i>
                <span>Resumen de tu Reserva</span>
              </h2>

              <!-- Desglose de tours -->
              <div class="d-flex flex-column gap-3 mb-3">
                <div
                  v-for="item in allActiveTours"
                  :key="item.key"
                  class="pb-2 border-bottom border-light border-opacity-10"
                >
                  <div class="d-flex justify-content-between align-items-start gap-2">
                    <div class="fw-semibold text-white small">
                      {{ item.title }}
                      <span v-if="item.isExtra" class="badge bg-success bg-opacity-75 ms-1" style="font-size: 0.62rem;">+ Extra</span>
                    </div>
                    <div class="fw-bold text-beige font-monospace small flex-shrink-0">
                      {{ formatCLP(item.unitPrice * paxCount) }}
                    </div>
                  </div>
                  <div class="small text-beige-muted mt-1" style="font-size: 0.76rem;">
                    <i class="bi bi-calendar3 me-1 text-beige" aria-hidden="true"></i>{{ item.date }}
                    <span class="mx-1">•</span>
                    <span>{{ item.timeSlot }}</span>
                    <span class="mx-1">•</span>
                    <span>{{ paxCount }} × {{ formatCLP(item.unitPrice) }}</span>
                  </div>
                </div>
              </div>

              <!-- Subtotal y Total igual a DetailView -->
              <div class="p-3 rounded-4 mb-4" style="background-color: #083D39; border: 1px solid rgba(231, 220, 195, 0.25);">
                <div class="d-flex justify-content-between small mb-2">
                  <span class="text-beige-muted">Subtotal ({{ allActiveTours.length }} {{ allActiveTours.length === 1 ? 'tour' : 'tours' }})</span>
                  <span class="fw-semibold text-white">{{ formatCLP(subtotalCLP) }}</span>
                </div>
                <div v-if="discountCLP > 0" class="d-flex justify-content-between small mb-2">
                  <span class="text-beige-muted">Descuento Especial</span>
                  <span class="fw-semibold text-success">- {{ formatCLP(discountCLP) }}</span>
                </div>
                <div class="d-flex justify-content-between small mb-3 pb-2 border-bottom border-light border-opacity-15">
                  <span class="text-beige-muted">IVA (19%)</span>
                  <span class="fw-semibold" :class="ivaAddedCLP > 0 ? 'text-white' : 'text-success'">
                    {{ ivaAddedCLP > 0 ? formatCLP(ivaAddedCLP) : 'Incluido' }}
                  </span>
                </div>

                <div class="text-center mb-3">
                  <span class="d-block text-beige-muted small text-uppercase fw-bold mb-1" style="font-size: 0.7rem; letter-spacing: 0.08em;">
                    TOTAL A PAGAR
                  </span>
                  <span class="fs-2 fw-bold text-white font-monospace lh-1 notranslate" translate="no">
                    {{ formatCLP(totalToPayCLP) }}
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

              <!-- Acciones de Pago (Homologado exacto con DetailView) -->
              <div v-if="formError" class="alert alert-danger rounded-3 py-2 px-3 small d-flex align-items-start gap-2 mb-3" role="alert">
                <i class="bi bi-exclamation-octagon-fill mt-1 flex-shrink-0" aria-hidden="true"></i>
                <span>{{ formError }}</span>
              </div>

              <div class="d-flex flex-column gap-3">
                <button
                  type="button"
                  class="btn btn-beige-solid w-100 py-3 px-4 fw-bold fs-6 d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-pill transition-all kowalski-btn"
                  :disabled="isProcessing || allActiveTours.length === 0"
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

              <!-- Bloque de Garantías Oficiales (Igual que DetailView) -->
              <div class="mt-4 p-3 p-md-4 rounded-4 shadow-sm border border-light border-opacity-25" style="background-color: #083D39;">
                <span class="small fw-bold text-beige text-uppercase d-flex align-items-center gap-2 mb-3 tracking-wide" style="font-size: 0.72rem;">
                  <i class="bi bi-shield-check fs-5 text-beige" aria-hidden="true"></i> Garantías Oficiales Wamani
                </span>
                <ul class="list-unstyled mb-0 small text-beige-content d-flex flex-column gap-2 lh-base" style="font-size: 0.8rem;">
                  <li class="d-flex align-items-start gap-2">
                    <i class="bi bi-patch-check-fill text-warning mt-1 flex-shrink-0" aria-hidden="true"></i>
                    <span><strong class="text-white">SERNATUR:</strong> Registro Oficial de Turismo N° {{ contentStore.content.legal.sernaturRegistry }}</span>
                  </li>
                  <li class="d-flex align-items-start gap-2">
                    <i class="bi bi-patch-check-fill text-warning mt-1 flex-shrink-0" aria-hidden="true"></i>
                    <span><strong class="text-white">Pago Cifrado:</strong> Transbank Webpay Plus estándar PCI-DSS</span>
                  </li>
                  <li class="d-flex align-items-start gap-2">
                    <i class="bi bi-patch-check-fill text-warning mt-1 flex-shrink-0" aria-hidden="true"></i>
                    <span><strong class="text-white">Flexibilidad:</strong> Reprogramación garantizada por condiciones climáticas</span>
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
      style="background: rgba(8, 40, 38, 0.97); backdrop-filter: blur(14px); border-top: 1px solid rgba(231, 220, 195, 0.3); z-index: 1035;"
    >
      <div v-if="formError" class="bg-danger text-white small px-3 py-1 text-center fw-semibold">
        <i class="bi bi-exclamation-circle me-1" aria-hidden="true"></i>{{ formError }}
      </div>
      <div class="p-2 px-3 d-flex align-items-center justify-content-between gap-2">
        <div>
          <div class="small text-beige-muted" style="font-size: 0.7rem;">{{ allActiveTours.length }} {{ allActiveTours.length === 1 ? 'tour' : 'tours' }} • {{ paxCount }} pax</div>
          <div class="fw-bold text-white font-monospace fs-5 lh-1">{{ formatCLP(totalToPayCLP) }}</div>
        </div>
        <button
          type="button"
          class="btn btn-beige-solid py-2 px-3 fw-bold d-flex align-items-center gap-2 rounded-pill kowalski-btn"
          :disabled="isProcessing || allActiveTours.length === 0"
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
  background: radial-gradient(circle at top right, #147E79 0%, #0D5B57 42%, #082826 100%);
  padding-top: 86px;
}

.quote-container {
  max-width: 1200px;
}

.text-beige {
  color: #E7DCC3 !important;
}

.text-beige-muted {
  color: rgba(231, 220, 195, 0.78) !important;
}

.text-beige-content {
  color: rgba(247, 244, 236, 0.88) !important;
}

.badge-beige-solid {
  background-color: #E7DCC3 !important;
  color: #082826 !important;
}

.badge-beige-subtle {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 9999px;
  background-color: rgba(231, 220, 195, 0.14);
  color: #E7DCC3;
  border: 1px solid rgba(231, 220, 195, 0.35);
  font-size: 0.7rem;
  font-weight: 700;
}

.premium-green-card {
  background-color: #0A4945 !important;
  border: 1px solid rgba(231, 220, 195, 0.32) !important;
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.28) !important;
  color: #F7F4EC !important;
}

.steps-bar {
  background: rgba(8, 40, 38, 0.68);
  border: 1px solid rgba(231, 220, 195, 0.25);
}

.step-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(231, 220, 195, 0.65);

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
    color: #E7DCC3;

    .step-num {
      background: #E7DCC3;
      color: #082826;
    }
  }
}

.warm-notice-card {
  background: rgba(231, 220, 195, 0.12);
  border: 1px solid rgba(231, 220, 195, 0.45);
  color: #F7F4EC;
}

.quote-tour-item {
  background-color: rgba(8, 61, 57, 0.62);
  border: 1px solid rgba(231, 220, 195, 0.2);
  transition: border-color 0.24s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.24s ease;

  &.is-selected {
    background-color: #083D39;
    border-color: rgba(231, 220, 195, 0.55);
  }

  &.is-extra {
    border-color: rgba(117, 221, 166, 0.45);
  }
}

.tour-thumb {
  width: 70px;
  height: 70px;
  border: 1px solid rgba(231, 220, 195, 0.3);
}

.tour-select-toggle {
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 8px;
  border: 2px solid rgba(231, 220, 195, 0.65);
  background: transparent;
  color: #082826;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

  &.is-checked {
    background: #E7DCC3;
    border-color: #E7DCC3;
  }

  &:active {
    transform: scale(0.94);
  }
}

.pax-stepper-box {
  background-color: #083D39;
  border: 1px solid rgba(231, 220, 195, 0.3);
}

.time-slot-pill {
  background-color: rgba(5, 38, 36, 0.85);
  color: rgba(247, 244, 236, 0.85);
  border: 1px solid rgba(231, 220, 195, 0.25);
  border-radius: 9999px;
  padding: 0.32rem 0.78rem;
  font-size: 0.76rem;
  font-weight: 600;
  transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    border-color: #E7DCC3;
    color: #fff;
  }

  &.is-active {
    background-color: #E7DCC3;
    border-color: #E7DCC3;
    color: #082826;
  }

  &:active {
    transform: scale(0.96);
  }
}

.catalog-upsell-box {
  background-color: #083D39;
  border: 1px dashed rgba(231, 220, 195, 0.42);
}

.catalog-picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 0.75rem;
  max-height: 360px;
  overflow-y: auto;
  padding-right: 4px;
}

.catalog-picker-card {
  background-color: #062E2B;
  border: 1px solid rgba(231, 220, 195, 0.2);
  transition: border-color 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    border-color: rgba(231, 220, 195, 0.5);
    transform: translateY(-2px);
  }
}

.premium-green-input {
  background-color: #052624 !important;
  border: 1px solid rgba(231, 220, 195, 0.3) !important;
  color: #FFFFFF !important;
  border-radius: 10px;

  &::placeholder {
    color: rgba(231, 220, 195, 0.48);
  }

  &:focus {
    border-color: #E7DCC3 !important;
    box-shadow: 0 0 0 3px rgba(231, 220, 195, 0.22) !important;
    background-color: #072F2D !important;
  }
}

.btn-beige-solid {
  background: #E7DCC3 !important;
  background-color: #E7DCC3 !important;
  color: #0D5B57 !important;
  border: 1px solid #E7DCC3 !important;
  font-weight: 700;
  border-radius: 9999px !important;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25) !important;
  transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1);

  span {
    color: #0D5B57 !important;
  }

  &:hover:not(:disabled) {
    background: #F7F1E1 !important;
    background-color: #F7F1E1 !important;
    border-color: #F7F1E1 !important;
    color: #083D39 !important;
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(231, 220, 195, 0.5) !important;

    span {
      color: #083D39 !important;
    }
  }
}

.btn-outline-beige {
  background: transparent !important;
  color: #E7DCC3 !important;
  border: 1.5px solid #E7DCC3 !important;
  transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    background: rgba(231, 220, 195, 0.15) !important;
    color: #FFFFFF !important;
    border-color: #FFFFFF !important;
    transform: translateY(-1px);
  }
}

.btn-whatsapp-custom {
  background-color: #128C43;
  color: #FFFFFF;
  border: none;

  &:hover {
    background-color: #0F7538;
    color: #FFFFFF;
  }
}

.kowalski-btn:active:not(:disabled) {
  transform: scale(0.96) translateY(0) !important;
}

.voucher-check-badge {
  width: 72px;
  height: 72px;
  background: rgba(231, 220, 195, 0.14);
  border: 2px solid #E7DCC3;
}
</style>

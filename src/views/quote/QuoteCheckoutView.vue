<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useContentStore } from '@/shared/stores/contentStore';
import { formatRut, validateRut } from '@/shared/lib/rutUtils';
import { formatCLP } from '@/shared/lib/formatters';
import { formatConvertedFromCLP } from '@/shared/lib/currency';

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
  { value: 'AM', label: 'Horario AM (Mañana)' },
  { value: 'PM', label: 'Horario PM (Tarde)' },
  { value: 'Full Day', label: 'Día Completo (Full Day)' },
  { value: 'Sunset', label: 'Atardecer / Sunset' },
  { value: 'A coordinar', label: 'Horario a coordinar' }
];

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
const paxCount = ref(1);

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

// Documento tributario (SII)
const invoiceType = ref<'boleta' | 'factura'>('boleta');
const billingBusinessName = ref('');
const billingRut = ref('');
const billingRutError = ref(false);
const billingActivity = ref('');
const billingAddress = ref('');

const accompanyingPassengers = ref<CompanionPassenger[]>([]);
const termsAccepted = ref(false);
const formError = ref('');
const isProcessing = ref(false);

// Resultado Webpay
const purchaseCompleted = ref(false);
const committedResult = ref<CommittedBooking | null>(null);
const webpayAbortedMsg = ref('');

const PENDING_STORAGE_KEY = computed(() => `wamani_quote_pending_${quoteCode.value}`);

const selectedQuoteItems = computed(() => {
  if (!quote.value) return [];
  return quote.value.items.filter((item) => itemStates.value[item.id]?.selected);
});

const subtotalCLP = computed(() => {
  return selectedQuoteItems.value.reduce((sum, item) => sum + Math.round(Number(item.unitPrice) || 0) * paxCount.value, 0);
});

const discountCLP = computed(() => {
  const raw = Math.max(0, Math.round(Number(quote.value?.discountAmount) || 0));
  if (raw <= 0 || subtotalCLP.value <= 100) return 0;
  return Math.min(Math.max(0, subtotalCLP.value - 100), raw);
});

const baseAfterDiscountCLP = computed(() => {
  if (selectedQuoteItems.value.length === 0) return 0;
  return Math.max(100, subtotalCLP.value - discountCLP.value);
});

const ivaAddedCLP = computed(() => {
  if (!quote.value || selectedQuoteItems.value.length === 0) return 0;
  if (quote.value.taxMode === 'neto_mas_iva') {
    return Math.round(baseAfterDiscountCLP.value * 0.19);
  }
  return 0;
});

const totalToPayCLP = computed(() => {
  if (selectedQuoteItems.value.length === 0) return 0;
  return baseAfterDiscountCLP.value + ivaAddedCLP.value;
});

const scheduleConflictWarning = computed(() => {
  if (selectedQuoteItems.value.length < 2) return '';
  const slotsByDate = new Map<string, { title: string; timeSlot: string }[]>();
  for (const item of selectedQuoteItems.value) {
    const st = itemStates.value[item.id];
    if (!st?.date) continue;
    const list = slotsByDate.get(st.date) || [];
    list.push({ title: item.title, timeSlot: st.timeSlot || 'AM' });
    slotsByDate.set(st.date, list);
  }

  for (const [dateStr, entries] of slotsByDate.entries()) {
    if (entries.length < 2) continue;
    const hasFullDay = entries.some((e) => e.timeSlot === 'Full Day');
    const timeSet = new Set(entries.map((e) => e.timeSlot));
    if (hasFullDay) {
      return `Tienes 2 experiencias programadas para el mismo día (${dateStr}) con un bloque "Día Completo". Si deseas hacer ambas el mismo día, te sugerimos usar horarios AM y PM distintos o fechas separadas.`;
    }
    if (timeSet.size < entries.length) {
      return `Seleccionaste el mismo horario (${entries[0].timeSlot}) para más de un tour el día ${dateStr}. Si son el mismo día, asigna uno en Horario AM y otro en Horario PM (o elige fechas distintas).`;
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
  if (st.selected && selectedQuoteItems.value.length <= 1) {
    formError.value = 'Debes mantener al menos 1 experiencia seleccionada para cotizar y reservar.';
    return;
  }
  formError.value = '';
  st.selected = !st.selected;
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
      summaryItems: selectedQuoteItems.value.map((it) => ({
        title: it.title,
        unitPrice: it.unitPrice,
        date: itemStates.value[it.id]?.date,
        timeSlot: itemStates.value[it.id]?.timeSlot
      })),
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

const validateAndPayWebpay = async () => {
  formError.value = '';
  webpayAbortedMsg.value = '';

  if (selectedQuoteItems.value.length === 0) {
    formError.value = 'Debes seleccionar al menos una experiencia.';
    return;
  }

  for (const item of selectedQuoteItems.value) {
    const st = itemStates.value[item.id];
    if (!st?.date || st.date < todayDate) {
      formError.value = `Por favor elige una fecha válida (hoy o posterior) para "${item.title}".`;
      return;
    }
  }

  if (!firstName.value.trim() || !lastName.value.trim() || !email.value.trim() || !phone.value.trim()) {
    formError.value = 'Por favor completa tu Nombre, Apellidos, Correo Electrónico y WhatsApp/Teléfono.';
    return;
  }

  const titularDoc = docType.value === 'rut' ? rut.value.trim() : passport.value.trim();
  if (!titularDoc) {
    formError.value = 'Por favor ingresa el RUT o Pasaporte/DNI del pasajero titular.';
    return;
  }
  if (docType.value === 'rut' && !validateRut(titularDoc)) {
    docError.value = true;
    formError.value = 'El RUT del pasajero titular no es válido.';
    return;
  }

  for (let i = 0; i < accompanyingPassengers.value.length; i++) {
    const comp = accompanyingPassengers.value[i];
    if (!comp.fullName.trim() || !comp.documentNumber.trim()) {
      formError.value = `Completa el nombre y documento del Pasajero #${i + 2}.`;
      return;
    }
    if (comp.documentType === 'rut' && !validateRut(comp.documentNumber)) {
      formError.value = `El RUT del Pasajero #${i + 2} no es válido.`;
      return;
    }
  }

  if (invoiceType.value === 'factura') {
    if (!billingBusinessName.value.trim() || !validateRut(billingRut.value) || !billingActivity.value.trim() || !billingAddress.value.trim()) {
      formError.value = 'Completa todos los datos de facturación con un RUT de empresa válido.';
      return;
    }
  }

  if (!termsAccepted.value) {
    formError.value = 'Debes aceptar los Términos y Condiciones y Políticas de Cancelación para continuar al pago.';
    return;
  }

  const selectedItemsPayload = selectedQuoteItems.value.map((item) => ({
    itemId: item.id,
    date: itemStates.value[item.id]?.date || defaultTomorrow,
    timeSlot: itemStates.value[item.id]?.timeSlot || 'AM'
  }));
  const earliestDate = selectedItemsPayload.map((i) => i.date).filter(Boolean).sort()[0] || defaultTomorrow;

  isProcessing.value = true;
  let redirected = false;
  try {
    const returnUrl = `${window.location.origin}/cotizar/${encodeURIComponent(quoteCode.value)}`;
    const res = await fetch('/api/webpay-create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'quote',
        quoteCode: quoteCode.value,
        selectedItems: selectedItemsPayload,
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
  const lines = selectedQuoteItems.value.map((it, i) => {
    const st = itemStates.value[it.id];
    return `${i + 1}. *${it.title}* (${st?.date || 'Por definir'} • ${st?.timeSlot || 'AM'})`;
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
    <div class="container quote-container py-5">

      <!-- LOADER SKELETON -->
      <div v-if="isLoading" class="row justify-content-center py-5">
        <div class="col-lg-8">
          <div class="quote-glass-card p-4 p-md-5 rounded-4">
            <div class="placeholder-glow">
              <span class="placeholder col-4 rounded-pill mb-3"></span>
              <span class="placeholder col-8 placeholder-lg mb-4 d-block"></span>
              <span class="placeholder col-12 mb-2 d-block" style="height: 84px; border-radius: 14px;"></span>
              <span class="placeholder col-12 mb-2 d-block" style="height: 84px; border-radius: 14px;"></span>
            </div>
          </div>
        </div>
      </div>

      <!-- COMPRA CONFIRMADA / VOUCHER OFICIAL -->
      <div v-else-if="purchaseCompleted && committedResult" class="row justify-content-center py-4">
        <div class="col-lg-8">
          <div class="quote-glass-card p-4 p-md-5 rounded-4 shadow-lg text-center">
            <div class="d-inline-flex align-items-center justify-content-center rounded-circle mb-3 voucher-check-badge">
              <i class="bi bi-check-lg fs-1 text-accent" aria-hidden="true"></i>
            </div>
            <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-2 rounded-pill text-uppercase mb-3 d-inline-block">
              Reserva Confirmada y Pagada
            </span>
            <h1 class="font-serif fw-bold text-white mb-2">¡Gracias por viajar con Wamani Experience!</h1>
            <p class="text-white opacity-85 mb-4">
              Tu pago con Webpay Plus fue aprobado y tu reserva quedó registrada oficialmente. Hemos enviado el comprobante a
              <strong class="text-accent">{{ committedResult.customerEmail }}</strong>.
            </p>

            <div class="text-start p-4 rounded-4 mb-4" style="background: rgba(8, 40, 38, 0.72); border: 1px solid rgba(231, 220, 195, 0.25);">
              <div class="row g-3">
                <div class="col-sm-6">
                  <div class="small text-white opacity-75">Orden de Compra</div>
                  <div class="fw-bold font-monospace text-accent fs-5">{{ committedResult.buyOrder }}</div>
                </div>
                <div class="col-sm-6">
                  <div class="small text-white opacity-75">Código Autorización Webpay</div>
                  <div class="fw-bold font-monospace text-white fs-5">{{ committedResult.authorizationCode || 'Autorizado' }}</div>
                </div>
                <div class="col-sm-6">
                  <div class="small text-white opacity-75">Experiencia / Cotización</div>
                  <div class="fw-semibold text-white">{{ committedResult.experienceTitle }}</div>
                </div>
                <div class="col-sm-6">
                  <div class="small text-white opacity-75">Pasajeros / Titular</div>
                  <div class="fw-semibold text-white">{{ committedResult.pax }} {{ committedResult.pax === 1 ? 'pasajero' : 'pasajeros' }} • {{ committedResult.customerName }}</div>
                </div>
                <div v-if="committedResult.notes" class="col-12">
                  <div class="small text-white opacity-75 mb-1">Fechas y Horarios Confirmados</div>
                  <pre class="mb-0 text-white small font-sans" style="white-space: pre-wrap;">{{ committedResult.notes }}</pre>
                </div>
                <div class="col-12 pt-3 border-top border-light border-opacity-10 d-flex justify-content-between align-items-center">
                  <span class="fw-semibold text-white">Total Pagado (Webpay Plus)</span>
                  <span class="fs-3 fw-bold text-accent font-monospace">{{ formatCLP(committedResult.amount || 0) }}</span>
                </div>
              </div>
            </div>

            <div class="d-flex flex-wrap justify-content-center gap-3 d-print-none">
              <button type="button" class="btn btn-accent fw-bold text-dark-mountain px-4 py-2 rounded-pill" @click="printVoucher">
                <i class="bi bi-printer me-2" aria-hidden="true"></i>Imprimir / Guardar PDF
              </button>
              <button type="button" class="btn btn-outline-light px-4 py-2 rounded-pill" @click="router.push('/experiencias')">
                Explorar Más Experiencias
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ERROR / NO ENCONTRADA -->
      <div v-else-if="loadError || !quote" class="row justify-content-center py-5">
        <div class="col-md-7 text-center">
          <div class="quote-glass-card p-4 p-md-5 rounded-4">
            <i class="bi bi-file-earmark-x fs-1 text-accent mb-3 d-block" aria-hidden="true"></i>
            <h1 class="h3 font-serif fw-bold text-white mb-2">Cotización no disponible</h1>
            <p class="text-white opacity-85 mb-4">{{ loadError || 'El enlace solicitado no existe o ya caducó.' }}</p>
            <div class="d-flex flex-wrap justify-content-center gap-3">
              <router-link to="/experiencias" class="btn btn-accent fw-bold text-dark-mountain rounded-pill px-4 py-2">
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
          <div class="quote-glass-card p-4 p-md-5 rounded-4">
            <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-2 rounded-pill text-uppercase mb-3">
              Cotización {{ quote.code }}
            </span>
            <template v-if="quote.status === 'paid'">
              <i class="bi bi-patch-check-fill fs-1 text-accent mb-3 d-block" aria-hidden="true"></i>
              <h1 class="h3 font-serif fw-bold text-white mb-2">Esta cotización ya fue pagada</h1>
              <p class="text-white opacity-85 mb-3">
                La reserva asociada a este enlace ya se encuentra confirmada<span v-if="quote.buyOrder"> bajo la orden <strong class="font-monospace text-accent">{{ quote.buyOrder }}</strong></span>.
              </p>
            </template>
            <template v-else-if="quote.status === 'expired'">
              <i class="bi bi-clock-history fs-1 text-warning mb-3 d-block" aria-hidden="true"></i>
              <h1 class="h3 font-serif fw-bold text-white mb-2">Cotización vencida</h1>
              <p class="text-white opacity-85 mb-4">
                La vigencia de esta propuesta ({{ quote.validUntil }}) ha finalizado. Escríbenos por WhatsApp para reactivarla o ajustar tarifas.
              </p>
            </template>
            <template v-else>
              <i class="bi bi-x-circle fs-1 text-danger mb-3 d-block" aria-hidden="true"></i>
              <h1 class="h3 font-serif fw-bold text-white mb-2">Cotización anulada</h1>
              <p class="text-white opacity-85 mb-4">Esta cotización fue cancelada. Contáctanos para emitir una nueva propuesta.</p>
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
        <!-- Encabezado -->
        <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-end gap-3 mb-4">
          <div>
            <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
              <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-1 rounded-pill font-monospace">
                COTIZACIÓN {{ quote.code }}
              </span>
              <span v-if="quote.destination" class="badge bg-dark bg-opacity-50 text-white border border-light border-opacity-25 px-3 py-1 rounded-pill">
                <i class="bi bi-geo-alt-fill text-accent me-1" aria-hidden="true"></i>{{ quote.destination }}
              </span>
              <span v-if="quote.validUntil" class="small text-white opacity-75">
                Válida hasta {{ quote.validUntil }}
              </span>
            </div>
            <h1 class="h2 font-serif fw-bold text-white mb-1">Personaliza tus Fechas y Confirma tu Reserva</h1>
            <p class="text-white opacity-85 mb-0">
              Selecciona uno o más tours de tu cotización, ajusta el número de pasajeros y define la fecha y horario (AM / PM) de cada experiencia.
            </p>
          </div>
        </div>

        <div v-if="webpayAbortedMsg" class="alert alert-warning rounded-4 d-flex align-items-center gap-2 mb-4">
          <i class="bi bi-exclamation-triangle-fill fs-5" aria-hidden="true"></i>
          <span>{{ webpayAbortedMsg }}</span>
        </div>

        <div v-if="formError" class="alert alert-danger rounded-4 d-flex align-items-center gap-2 mb-4">
          <i class="bi bi-exclamation-octagon-fill fs-5" aria-hidden="true"></i>
          <span>{{ formError }}</span>
        </div>

        <div class="row g-4 align-items-start">
          <!-- COLUMNA IZQUIERDA -->
          <div class="col-12 col-lg-8 d-flex flex-column gap-4">

            <!-- PASO 1: EXPERIENCIAS, PAX, FECHAS Y HORARIOS -->
            <section class="quote-glass-card p-4 p-md-5 rounded-4 shadow-sm">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4 pb-3 border-bottom border-light border-opacity-15">
                <div>
                  <h2 class="h5 fw-bold text-accent mb-1 d-flex align-items-center gap-2">
                    <i class="bi bi-compass-fill" aria-hidden="true"></i>
                    <span>1. Experiencias, Fecha y Horario</span>
                  </h2>
                  <p class="small text-white opacity-75 mb-0">
                    Puedes elegir distintas fechas según logística o el mismo día en bloques separados (AM / PM).
                  </p>
                </div>

                <!-- Stepper de Pasajeros -->
                <div class="pax-stepper-box d-flex align-items-center gap-2 px-3 py-2 rounded-4">
                  <span class="small fw-bold text-accent me-1">Pasajeros:</span>
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-light rounded-circle d-inline-flex align-items-center justify-content-center"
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
                    class="btn btn-sm btn-outline-light rounded-circle d-inline-flex align-items-center justify-content-center"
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
              <div v-if="scheduleConflictWarning" class="alert alert-warning rounded-4 d-flex align-items-start gap-2 mb-4 small">
                <i class="bi bi-clock-fill mt-1 flex-shrink-0" aria-hidden="true"></i>
                <span>{{ scheduleConflictWarning }}</span>
              </div>

              <!-- Listado de tours incluidos -->
              <div class="d-flex flex-column gap-3">
                <div
                  v-for="(item, idx) in quote.items"
                  :key="item.id"
                  class="quote-tour-item p-3 p-md-4 rounded-4 transition-all"
                  :class="{ 'is-selected': itemStates[item.id]?.selected }"
                >
                  <div class="d-flex flex-column flex-sm-row justify-content-between align-items-sm-start gap-3 mb-3">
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
                      <div>
                        <div class="d-flex align-items-center gap-2 flex-wrap">
                          <span class="badge bg-dark bg-opacity-50 text-accent font-monospace" style="font-size: 0.7rem;">
                            TOUR {{ idx + 1 }}
                          </span>
                          <h3 class="h5 fw-bold text-white mb-0">{{ item.title }}</h3>
                        </div>
                        <p v-if="item.description" class="small text-white opacity-80 mb-0 mt-1">{{ item.description }}</p>
                      </div>
                    </div>

                    <div class="text-sm-end flex-shrink-0">
                      <div class="small text-white opacity-75">{{ formatCLP(item.unitPrice) }} p/p</div>
                      <div class="fs-5 fw-bold text-accent font-monospace">
                        {{ itemStates[item.id]?.selected ? formatCLP(item.unitPrice * paxCount) : 'No incluido' }}
                      </div>
                    </div>
                  </div>

                  <!-- Fecha y horario individuales si está seleccionado -->
                  <div v-if="itemStates[item.id]?.selected" class="row g-3 pt-3 border-top border-light border-opacity-10">
                    <div class="col-12 col-sm-6">
                      <label :for="`quote-date-${item.id}`" class="form-label small fw-semibold text-accent mb-1">
                        <i class="bi bi-calendar3 me-1" aria-hidden="true"></i>Fecha del Tour *
                      </label>
                      <input
                        :id="`quote-date-${item.id}`"
                        v-model="itemStates[item.id].date"
                        type="date"
                        :min="todayDate"
                        class="form-control quote-input fw-medium"
                        required
                      >
                    </div>
                    <div class="col-12 col-sm-6">
                      <label :for="`quote-slot-${item.id}`" class="form-label small fw-semibold text-accent mb-1">
                        <i class="bi bi-clock me-1" aria-hidden="true"></i>Bloque / Horario
                      </label>
                      <select
                        :id="`quote-slot-${item.id}`"
                        v-model="itemStates[item.id].timeSlot"
                        class="form-select quote-input fw-medium"
                      >
                        <option v-for="slot in TIME_SLOTS" :key="slot.value" :value="slot.value">
                          {{ slot.label }}
                        </option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- PASO 2: DATOS DEL TITULAR Y ACOMPAÑANTES -->
            <section class="quote-glass-card p-4 p-md-5 rounded-4 shadow-sm">
              <div class="d-flex justify-content-between align-items-center mb-4 pb-3 border-bottom border-light border-opacity-15 flex-wrap gap-2">
                <h2 class="h5 fw-bold text-accent mb-0 d-flex align-items-center gap-2">
                  <i class="bi bi-person-vcard-fill" aria-hidden="true"></i>
                  <span>2. Tus Datos de Contacto y Pasajeros</span>
                </h2>
                <span class="badge bg-dark bg-opacity-50 text-accent px-3 py-2 font-monospace">
                  {{ paxCount }} {{ paxCount === 1 ? 'Viajero' : 'Viajeros' }}
                </span>
              </div>

              <div class="row g-3">
                <div class="col-md-6">
                  <label for="qt-first-name" class="form-label small fw-bold text-white">Nombre *</label>
                  <input id="qt-first-name" v-model="firstName" type="text" class="form-control quote-input" placeholder="Ej: Juan" required autocomplete="given-name">
                </div>
                <div class="col-md-6">
                  <label for="qt-last-name" class="form-label small fw-bold text-white">Apellidos *</label>
                  <input id="qt-last-name" v-model="lastName" type="text" class="form-control quote-input" placeholder="Ej: Pérez González" required autocomplete="family-name">
                </div>
                <div class="col-md-6">
                  <label for="qt-email" class="form-label small fw-bold text-white">Correo Electrónico (Para Voucher) *</label>
                  <input id="qt-email" v-model="email" type="email" class="form-control quote-input" placeholder="correo@ejemplo.com" required autocomplete="email">
                </div>
                <div class="col-md-6">
                  <label for="qt-phone" class="form-label small fw-bold text-white">Teléfono / WhatsApp *</label>
                  <input id="qt-phone" v-model="phone" type="tel" class="form-control quote-input" placeholder="+56 9 1234 5678" required autocomplete="tel">
                </div>

                <!-- Documento -->
                <div class="col-md-8">
                  <div class="d-flex justify-content-between align-items-center mb-1 flex-wrap gap-2">
                    <label class="form-label small fw-bold text-white mb-0">Documento de Identidad (Seguro SERNATUR) *</label>
                    <div class="btn-group btn-group-sm">
                      <button type="button" class="btn py-0 px-2" :class="docType === 'rut' ? 'btn-accent fw-bold' : 'btn-outline-light'" @click="docType = 'rut'">
                        RUT Chileno
                      </button>
                      <button type="button" class="btn py-0 px-2" :class="docType === 'passport' ? 'btn-accent fw-bold' : 'btn-outline-light'" @click="docType = 'passport'">
                        Pasaporte / DNI
                      </button>
                    </div>
                  </div>
                  <input
                    v-if="docType === 'rut'"
                    v-model="rut"
                    @input="handleRutInput"
                    type="text"
                    class="form-control quote-input font-monospace"
                    :class="{ 'is-invalid': docError }"
                    placeholder="12.345.678-9"
                    required
                  >
                  <input
                    v-else
                    v-model="passport"
                    type="text"
                    class="form-control quote-input font-monospace"
                    placeholder="N° Pasaporte o DNI"
                    required
                  >
                </div>
                <div class="col-md-4">
                  <label for="qt-age" class="form-label small fw-bold text-white">Edad (Opcional)</label>
                  <input id="qt-age" v-model.number="titularAge" type="number" min="1" max="110" class="form-control quote-input" placeholder="Ej: 32">
                </div>

                <!-- Nómina acompañantes si pax > 1 -->
                <div v-if="accompanyingPassengers.length > 0" class="col-12 mt-4 pt-3 border-top border-light border-opacity-15">
                  <h3 class="h6 fw-bold text-accent mb-1">
                    <i class="bi bi-people-fill me-2" aria-hidden="true"></i>
                    Acompañantes ({{ accompanyingPassengers.length }} {{ accompanyingPassengers.length === 1 ? 'pasajero adicional' : 'pasajeros adicionales' }})
                  </h3>
                  <p class="small text-white opacity-75 mb-3">
                    Datos requeridos por SERNATUR para póliza de seguro durante toda la expedición.
                  </p>

                  <div class="d-flex flex-column gap-3">
                    <div
                      v-for="(comp, idx) in accompanyingPassengers"
                      :key="idx"
                      class="p-3 rounded-4"
                      style="background: rgba(8, 40, 38, 0.55); border: 1px solid rgba(231, 220, 195, 0.2);"
                    >
                      <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                        <span class="badge bg-accent text-dark-mountain fw-bold font-monospace">PASAJERO #{{ idx + 2 }}</span>
                        <div class="btn-group btn-group-sm">
                          <button type="button" class="btn py-0 px-2" :class="comp.documentType === 'rut' ? 'btn-accent fw-bold' : 'btn-outline-light'" @click="comp.documentType = 'rut'">RUT</button>
                          <button type="button" class="btn py-0 px-2" :class="comp.documentType === 'passport' ? 'btn-accent fw-bold' : 'btn-outline-light'" @click="comp.documentType = 'passport'">Pasaporte</button>
                        </div>
                      </div>
                      <div class="row g-2">
                        <div class="col-md-5">
                          <input v-model="comp.fullName" type="text" class="form-control form-control-sm quote-input" placeholder="Nombre completo *" required>
                        </div>
                        <div class="col-md-4">
                          <input
                            v-model="comp.documentNumber"
                            @input="handleCompanionRutInput(idx)"
                            type="text"
                            class="form-control form-control-sm quote-input font-monospace"
                            :placeholder="comp.documentType === 'rut' ? 'RUT *' : 'Pasaporte / DNI *'"
                            required
                          >
                        </div>
                        <div class="col-md-3">
                          <input v-model.number="comp.age" type="number" min="1" max="110" class="form-control form-control-sm quote-input" placeholder="Edad">
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Contacto emergencia y notas -->
                <div class="col-md-6">
                  <label for="qt-em-name" class="form-label small fw-bold text-white">Contacto de Emergencia (Opcional)</label>
                  <input id="qt-em-name" v-model="emergencyName" type="text" class="form-control quote-input" placeholder="Nombre familiar o contacto">
                </div>
                <div class="col-md-6">
                  <label for="qt-em-phone" class="form-label small fw-bold text-white">Teléfono Emergencia (Opcional)</label>
                  <input id="qt-em-phone" v-model="emergencyPhone" type="tel" class="form-control quote-input" placeholder="+56 9 ...">
                </div>
                <div class="col-12">
                  <label for="qt-notes" class="form-label small fw-bold text-white">Indicaciones o Punto de Recogida (Opcional)</label>
                  <textarea id="qt-notes" v-model="notes" rows="2" class="form-control quote-input" placeholder="Hotel / dirección de recogida, restricción alimentaria o comentario..."></textarea>
                </div>

                <!-- Boleta o Factura -->
                <div class="col-12 pt-2">
                  <div class="d-flex align-items-center gap-3 flex-wrap">
                    <span class="small fw-bold text-white">Documento Tributario:</span>
                    <div class="btn-group btn-group-sm">
                      <button type="button" class="btn" :class="invoiceType === 'boleta' ? 'btn-accent fw-bold' : 'btn-outline-light'" @click="invoiceType = 'boleta'">Boleta Electrónica</button>
                      <button type="button" class="btn" :class="invoiceType === 'factura' ? 'btn-accent fw-bold' : 'btn-outline-light'" @click="invoiceType = 'factura'">Factura Empresa</button>
                    </div>
                  </div>
                  <div v-if="invoiceType === 'factura'" class="row g-2 mt-2 p-3 rounded-4" style="background: rgba(8, 40, 38, 0.55);">
                    <div class="col-md-6">
                      <input v-model="billingBusinessName" type="text" class="form-control form-control-sm quote-input" placeholder="Razón Social *">
                    </div>
                    <div class="col-md-6">
                      <input v-model="billingRut" @input="handleBillingRutInput" type="text" class="form-control form-control-sm quote-input font-monospace" :class="{ 'is-invalid': billingRutError }" placeholder="RUT Empresa *">
                    </div>
                    <div class="col-md-6">
                      <input v-model="billingActivity" type="text" class="form-control form-control-sm quote-input" placeholder="Giro Comercial *">
                    </div>
                    <div class="col-md-6">
                      <input v-model="billingAddress" type="text" class="form-control form-control-sm quote-input" placeholder="Dirección Tributaria *">
                    </div>
                  </div>
                </div>

                <!-- Términos -->
                <div class="col-12 pt-2">
                  <div class="form-check">
                    <input id="qt-terms" v-model="termsAccepted" class="form-check-input" type="checkbox">
                    <label class="form-check-label small text-white opacity-90" for="qt-terms">
                      Acepto los <router-link to="/terminos-y-condiciones" target="_blank" class="text-accent fw-semibold">Términos y Condiciones</router-link>
                      y la <router-link to="/politica-de-reembolsos" target="_blank" class="text-accent fw-semibold">Política de Cancelación y Reprogramación</router-link>.
                    </label>
                  </div>
                </div>
              </div>
            </section>
          </div>

          <!-- COLUMNA DERECHA STICKY: RESUMEN Y PAGO WEBPAY -->
          <div class="col-12 col-lg-4">
            <aside class="quote-glass-card p-4 rounded-4 shadow-lg sticky-top" style="top: 100px; z-index: 20;">
              <h2 class="h5 fw-bold text-accent mb-3 pb-2 border-bottom border-light border-opacity-15 d-flex align-items-center gap-2">
                <i class="bi bi-receipt-cutoff" aria-hidden="true"></i>
                <span>Resumen de tu Reserva</span>
              </h2>

              <div class="d-flex flex-column gap-3 mb-3">
                <div
                  v-for="item in selectedQuoteItems"
                  :key="`sum-${item.id}`"
                  class="pb-2 border-bottom border-light border-opacity-10"
                >
                  <div class="d-flex justify-content-between align-items-start gap-2">
                    <div class="fw-semibold text-white small">{{ item.title }}</div>
                    <div class="fw-bold text-accent font-monospace small flex-shrink-0">
                      {{ formatCLP(item.unitPrice * paxCount) }}
                    </div>
                  </div>
                  <div class="small text-white opacity-75 mt-1" style="font-size: 0.76rem;">
                    <i class="bi bi-calendar3 me-1 text-accent" aria-hidden="true"></i>{{ itemStates[item.id]?.date }}
                    <span class="mx-1">•</span>
                    <span>{{ itemStates[item.id]?.timeSlot }}</span>
                    <span class="mx-1">•</span>
                    <span>{{ paxCount }} × {{ formatCLP(item.unitPrice) }}</span>
                  </div>
                </div>
              </div>

              <div class="p-3 rounded-3 mb-3" style="background: rgba(8, 40, 38, 0.72); border: 1px solid rgba(231, 220, 195, 0.2);">
                <div class="d-flex justify-content-between small mb-1">
                  <span class="text-white opacity-75">Subtotal ({{ selectedQuoteItems.length }} {{ selectedQuoteItems.length === 1 ? 'tour' : 'tours' }})</span>
                  <span class="fw-semibold text-white">{{ formatCLP(subtotalCLP) }}</span>
                </div>
                <div v-if="discountCLP > 0" class="d-flex justify-content-between small mb-1">
                  <span class="text-white opacity-75">Descuento Especial</span>
                  <span class="fw-semibold text-success">- {{ formatCLP(discountCLP) }}</span>
                </div>
                <div v-if="ivaAddedCLP > 0" class="d-flex justify-content-between small mb-1">
                  <span class="text-white opacity-75">IVA (19%)</span>
                  <span class="fw-semibold text-white">{{ formatCLP(ivaAddedCLP) }}</span>
                </div>
                <div v-else class="d-flex justify-content-between small mb-0">
                  <span class="text-white opacity-75">IVA (19%)</span>
                  <span class="fw-semibold text-success">Incluido</span>
                </div>
              </div>

              <div class="d-flex justify-content-between align-items-end mb-3">
                <div>
                  <span class="small text-white opacity-75 text-uppercase d-block" style="font-size: 0.7rem; letter-spacing: 0.08em;">Total a Pagar</span>
                  <span class="fs-2 fw-bold text-accent font-monospace lh-1">{{ formatCLP(totalToPayCLP) }}</span>
                  <span class="d-block small text-white opacity-75 mt-1" style="font-size: 0.75rem;">
                    Ref. {{ formatConvertedFromCLP(totalToPayCLP, 'USD') }} USD • {{ formatConvertedFromCLP(totalToPayCLP, 'BRL') }} BRL
                  </span>
                </div>
                <span class="small text-white opacity-75">CLP</span>
              </div>

              <div v-if="quote.notes" class="small text-white opacity-75 mb-3 p-2 rounded-3" style="background: rgba(255,255,255,0.05); font-size: 0.76rem;">
                <i class="bi bi-info-circle text-accent me-1" aria-hidden="true"></i>{{ quote.notes }}
              </div>

              <button
                type="button"
                class="btn btn-accent w-100 py-3 fw-bold text-dark-mountain shadow d-flex align-items-center justify-content-center gap-2 mb-2"
                :disabled="isProcessing || selectedQuoteItems.length === 0"
                @click="validateAndPayWebpay"
              >
                <span v-if="isProcessing" class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                <i v-else class="bi bi-credit-card-2-front-fill fs-5" aria-hidden="true"></i>
                <span>{{ isProcessing ? 'Conectando con Webpay...' : `Pagar con Webpay Plus (${formatCLP(totalToPayCLP)})` }}</span>
              </button>

              <button
                type="button"
                class="btn btn-outline-light w-100 py-2 small fw-semibold d-flex align-items-center justify-content-center gap-2"
                @click="askWhatsAppHelp"
              >
                <i class="bi bi-whatsapp text-success" aria-hidden="true"></i>
                <span>Consultar Dudas por WhatsApp</span>
              </button>

              <div class="text-center mt-3 small text-white opacity-75" style="font-size: 0.72rem;">
                <i class="bi bi-shield-lock-fill text-accent me-1" aria-hidden="true"></i>
                Pago seguro procesado por Transbank Webpay Plus • Reg. SERNATUR N° 84219
              </div>
            </aside>
          </div>
        </div>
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

.quote-glass-card {
  background: linear-gradient(155deg, rgba(20, 126, 121, 0.38) 0%, rgba(13, 91, 87, 0.88) 100%);
  border: 1px solid rgba(231, 220, 195, 0.25);
  backdrop-filter: blur(12px);
}

.quote-tour-item {
  background: rgba(8, 40, 38, 0.48);
  border: 1px solid rgba(231, 220, 195, 0.18);
  transition: border-color 0.24s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.24s ease;

  &.is-selected {
    background: rgba(8, 40, 38, 0.78);
    border-color: rgba(231, 220, 195, 0.55);
  }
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
  background: rgba(8, 40, 38, 0.7);
  border: 1px solid rgba(231, 220, 195, 0.3);
}

.quote-input {
  background-color: #F7F4EC;
  border: 1px solid rgba(231, 220, 195, 0.4);
  color: #082826;
  border-radius: 10px;

  &:focus {
    background-color: #FFFFFF;
    border-color: #E7DCC3;
    box-shadow: 0 0 0 0.2rem rgba(231, 220, 195, 0.28);
    color: #082826;
  }
}

.voucher-check-badge {
  width: 72px;
  height: 72px;
  background: rgba(231, 220, 195, 0.14);
  border: 2px solid #E7DCC3;
}
</style>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useContentStore, type Booking, type Passenger } from '@/shared/stores/contentStore';
import { useCartStore } from '@/shared/stores/cartStore';
import { formatRut, validateRut } from '@/shared/lib/rutUtils';
import { getDateAvailability } from '@/shared/lib/availability';

const route = useRoute();
const router = useRouter();
const contentStore = useContentStore();
const cartStore = useCartStore();

// Parámetros de Reserva desde la URL y modo explícito de checkout
const expSlug = computed(() => (route.query.slug as string) || '');
const paxCount = computed(() => Math.max(1, Number(route.query.pax) || 1));
const travelDate = computed(() => (route.query.date as string) || new Date(Date.now() + 86400000).toISOString().split('T')[0]);
const initialMethod = computed(() => (route.query.method as string) || 'webpay');
const checkoutMode = computed<'cart' | 'package' | 'direct'>(() => {
  if (route.query.mode === 'cart') return 'cart';
  if (route.query.mode === 'package' || route.query.isPackage === 'true' || expSlug.value.startsWith('pkg-')) return 'package';
  if (expSlug.value) return 'direct';
  return cartStore.items.length > 0 ? 'cart' : 'direct';
});

const selectedPackage = computed(() => {
  if (checkoutMode.value !== 'package') return null;
  return contentStore.tourPackages.find(p => p.id === expSlug.value) || null;
});

const experience = computed(() => {
  if (checkoutMode.value !== 'direct') return null;
  return contentStore.experiences.find(e => e.slug === expSlug.value || e.id === expSlug.value) || null;
});

const isPausedCheckoutItem = computed(() => {
  if (checkoutMode.value === 'direct' && experience.value) {
    return experience.value.status !== 'active';
  }
  return false;
});

const isInvalidCheckoutItem = computed(() => {
  if (checkoutMode.value === 'cart') return cartStore.items.length === 0;
  if (checkoutMode.value === 'package') return !selectedPackage.value;
  return !experience.value || experience.value.status !== 'active';
});

// Número efectivo de viajeros únicos según modo de compra
// En carrito multitour, las experiencias comparten pasajeros: se toma el máximo de pax entre los tours del carrito.
const effectivePaxCount = computed(() => {
  if (checkoutMode.value === 'cart' && cartStore.items.length > 0) {
    return Math.max(1, cartStore.maxPassengers);
  }
  return paxCount.value;
});

// Título de la experiencia o paquete adquirido
const resolvedExperienceTitle = computed(() => {
  if (checkoutMode.value === 'cart' && cartStore.items.length > 0) {
    if (cartStore.items.length === 1) {
      return cartStore.items[0].tourTitle;
    }
    return `Itinerario Wamani Multitour (${cartStore.items.length} tours)`;
  }
  if (checkoutMode.value === 'package') {
    return selectedPackage.value?.title || 'Paquete Turístico Wamani';
  }
  return experience.value?.title || 'Expedición Wamani';
});

const baseTotalPrice = computed(() => {
  if (checkoutMode.value === 'cart' && cartStore.items.length > 0) {
    return cartStore.totalToPay;
  }
  if (checkoutMode.value === 'package') {
    return (selectedPackage.value?.bundlePrice || 0) * paxCount.value;
  }
  return (experience.value?.pricing.basePrice || 0) * paxCount.value;
});

const totalPrice = computed(() => baseTotalPrice.value);

const formatPrice = (val: number) => {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(val);
};

const formatPaymentType = (code?: string) => {
  const map: Record<string, string> = {
    VD: 'Venta Débito (Redcompra)',
    VN: 'Venta Normal Crédito (Sin Cuotas)',
    VC: 'Venta en Cuotas Normales',
    SI: '3 Cuotas Sin Interés',
    S2: '2 Cuotas Sin Interés',
    NC: 'N Cuotas Sin Interés',
    VP: 'Venta Prepago'
  };
  return code ? (map[code] || `Tarjeta Bancaria (${code})`) : 'Webpay Plus';
};

// Formulario de Pasajero Principal (Titular)
const name = ref('');
const lastname = ref('');
const titularAge = ref<number | ''>('');
const docType = ref<'rut' | 'passport'>('rut');
const rut = ref('');
const passport = ref('');
const docError = ref(false);

const email = ref('');
const phone = ref('');
const notes = ref('');

// Acompañantes adicionales (cuando pax > 1)
export interface CompanionPassenger {
  fullName: string;
  documentType: 'rut' | 'passport';
  documentNumber: string;
  age?: number | '';
  phone?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  medicalConditions?: string;
}

const accompanyingPassengers = ref<CompanionPassenger[]>([]);

const syncAccompanyingPassengers = () => {
  const needed = Math.max(0, effectivePaxCount.value - 1);
  while (accompanyingPassengers.value.length < needed) {
    accompanyingPassengers.value.push({
      fullName: '',
      documentType: docType.value,
      documentNumber: '',
      age: '',
      phone: '',
      emergencyContactName: '',
      emergencyContactPhone: '',
      medicalConditions: ''
    });
  }
  if (accompanyingPassengers.value.length > needed) {
    accompanyingPassengers.value.splice(needed);
  }
};

watch(docType, (newType) => {
  accompanyingPassengers.value.forEach((comp) => {
    if (!comp.documentNumber.trim()) {
      comp.documentType = newType;
    }
  });
});

watch(effectivePaxCount, () => {
  syncAccompanyingPassengers();
}, { immediate: true });

const handleCompanionRutInput = (index: number) => {
  const comp = accompanyingPassengers.value[index];
  if (comp && comp.documentType === 'rut') {
    comp.documentNumber = formatRut(comp.documentNumber);
  }
};

// Ficha de Seguridad en Montaña & Contacto de Emergencia (SERNATUR)
const emergencyName = ref('');
const emergencyPhone = ref('');
const medicalConditions = ref('');

// Documento Tributario (SII)
const invoiceType = ref<'boleta' | 'factura'>('boleta');
const billingBusinessName = ref('');
const billingRut = ref('');
const billingRutError = ref(false);
const billingActivity = ref('');
const billingAddress = ref('');

// Aceptación de Términos (SERNAC: false por defecto)
const termsAccepted = ref(false);
const showLegalModal = ref(false);
const legalModalTab = ref<'terms' | 'cancellation' | 'privacy'>('terms');

const openLegalModal = (tab: 'terms' | 'cancellation' | 'privacy') => {
  legalModalTab.value = tab;
  showLegalModal.value = true;
};

// Stepper Progresivo en 2 Pasos
const currentStep = ref<1 | 2>(1);
const checkoutFormError = ref('');

const showCheckoutError = (msg: string) => {
  checkoutFormError.value = msg;
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

const clearCheckoutError = () => {
  checkoutFormError.value = '';
};

// Estado de Pasarela y Proceso de Pago
const paymentMethod = ref<'webpay' | 'transfer'>(initialMethod.value === 'transfer' ? 'transfer' : 'webpay');
const isProcessing = ref(false);
const completedBooking = ref<Booking | null>(null);
const purchaseCompleted = ref(false);

// Estado de Rechazo / Anulación Transbank + Token de Evidencia
const paymentRejected = ref(false);
const rejectedDetails = ref<{
  reason: string;
  buyOrder: string;
  token: string;
  responseCode?: number;
  status?: string;
} | null>(null);
const lastTransbankToken = ref('');
const tokenCopied = ref(false);

const copyTokenToClipboard = async (tokenStr: string) => {
  if (!tokenStr) return;
  try {
    await navigator.clipboard.writeText(tokenStr);
    tokenCopied.value = true;
    setTimeout(() => { tokenCopied.value = false; }, 2500);
  } catch {
    // Fallback
  }
};

const retryAfterRejection = () => {
  paymentRejected.value = false;
  rejectedDetails.value = null;
  purchaseCompleted.value = false;
  completedBooking.value = null;
  termsAccepted.value = true;
  currentStep.value = 2;
  router.replace({
    path: '/checkout',
    query: {
      ...(expSlug.value ? { slug: expSlug.value } : {}),
      ...(travelDate.value ? { date: travelDate.value } : {}),
      pax: String(effectivePaxCount.value),
      method: 'webpay',
      mode: checkoutMode.value
    }
  });
};




const currentDocumentNumber = computed(() => {
  return docType.value === 'rut' ? rut.value.trim() : passport.value.trim();
});

const fullNotes = computed(() => {
  const parts: string[] = [];
  if (notes.value.trim()) parts.push(`Observaciones: ${notes.value.trim()}`);
  if (emergencyName.value.trim() || emergencyPhone.value.trim()) {
    parts.push(`Emergencia: ${emergencyName.value.trim()} (${emergencyPhone.value.trim()})`);
  }
  if (medicalConditions.value.trim()) {
    parts.push(`Salud: ${medicalConditions.value.trim()}`);
  }
  return parts.join(' | ');
});

// Constructor de Nómina Oficial de Pasajeros
const buildPassengersManifest = (): Passenger[] => {
  const manifest: Passenger[] = [
    {
      fullName: `${name.value.trim()} ${lastname.value.trim()}`.trim() || 'Cliente Titular',
      documentType: docType.value,
      documentNumber: currentDocumentNumber.value || 'N/A',
      age: titularAge.value ? Number(titularAge.value) : undefined,
      phone: phone.value.trim(),
      emergencyContactName: emergencyName.value.trim() || undefined,
      emergencyContactPhone: emergencyPhone.value.trim() || undefined,
      medicalConditions: medicalConditions.value.trim() || undefined
    }
  ];

  accompanyingPassengers.value.forEach((p, idx) => {
    manifest.push({
      fullName: p.fullName.trim() || `Acompañante ${idx + 2}`,
      documentType: p.documentType,
      documentNumber: p.documentNumber.trim() || 'N/A',
      age: p.age ? Number(p.age) : undefined,
      phone: p.phone?.trim() || phone.value.trim(),
      emergencyContactName: p.emergencyContactName?.trim() || emergencyName.value.trim() || undefined,
      emergencyContactPhone: p.emergencyContactPhone?.trim() || emergencyPhone.value.trim() || undefined,
      medicalConditions: p.medicalConditions?.trim() || undefined
    });
  });

  return manifest;
};

// Persistencia temporal en sessionStorage antes de redirigir a Transbank y autoguardado de borrador
const WEBPAY_STORAGE_KEY = 'wamani_pending_webpay_tx';
const CHECKOUT_DRAFT_KEY = 'wamani_checkout_draft';

const saveCheckoutDraft = () => {
  try {
    if (purchaseCompleted.value || isProcessing.value) return;
    sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify({
      name: name.value,
      lastname: lastname.value,
      titularAge: titularAge.value,
      docType: docType.value,
      rut: rut.value,
      passport: passport.value,
      email: email.value,
      phone: phone.value,
      notes: notes.value,
      emergencyName: emergencyName.value,
      emergencyPhone: emergencyPhone.value,
      medicalConditions: medicalConditions.value,
      invoiceType: invoiceType.value,
      billingBusinessName: billingBusinessName.value,
      billingRut: billingRut.value,
      billingActivity: billingActivity.value,
      billingAddress: billingAddress.value,
      accompanyingPassengers: accompanyingPassengers.value
    }));
  } catch {
    // Ignore storage quota errors on draft
  }
};

const restoreCheckoutDraft = () => {
  try {
    const raw = sessionStorage.getItem(CHECKOUT_DRAFT_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.name) name.value = saved.name;
    if (saved.lastname) lastname.value = saved.lastname;
    if (saved.titularAge !== undefined) titularAge.value = saved.titularAge;
    if (saved.docType) docType.value = saved.docType;
    if (saved.rut) rut.value = saved.rut;
    if (saved.passport) passport.value = saved.passport;
    if (saved.email) email.value = saved.email;
    if (saved.phone) phone.value = saved.phone;
    if (saved.notes) notes.value = saved.notes;
    if (saved.emergencyName) emergencyName.value = saved.emergencyName;
    if (saved.emergencyPhone) emergencyPhone.value = saved.emergencyPhone;
    if (saved.medicalConditions) medicalConditions.value = saved.medicalConditions;
    if (saved.invoiceType) invoiceType.value = saved.invoiceType;
    if (saved.billingBusinessName) billingBusinessName.value = saved.billingBusinessName;
    if (saved.billingRut) billingRut.value = saved.billingRut;
    if (saved.billingActivity) billingActivity.value = saved.billingActivity;
    if (saved.billingAddress) billingAddress.value = saved.billingAddress;
    if (Array.isArray(saved.accompanyingPassengers) && saved.accompanyingPassengers.length > 0) {
      accompanyingPassengers.value.forEach((comp, idx) => {
        if (saved.accompanyingPassengers[idx]) {
          Object.assign(comp, saved.accompanyingPassengers[idx]);
        }
      });
    }
  } catch {
    // Ignore malformed draft
  }
};

watch(
  [name, lastname, titularAge, docType, rut, passport, email, phone, notes, emergencyName, emergencyPhone, medicalConditions, invoiceType, billingBusinessName, billingRut, billingActivity, billingAddress, accompanyingPassengers],
  () => {
    saveCheckoutDraft();
    if (checkoutFormError.value) checkoutFormError.value = '';
  },
  { deep: true }
);

const savePendingCheckoutToSession = (buyOrder: string, token: string) => {
  try {
    const payload = {
      buyOrder,
      token,
      name: name.value,
      lastname: lastname.value,
      titularAge: titularAge.value,
      docType: docType.value,
      rut: rut.value,
      passport: passport.value,
      email: email.value,
      phone: phone.value,
      notes: notes.value,
      emergencyName: emergencyName.value,
      emergencyPhone: emergencyPhone.value,
      medicalConditions: medicalConditions.value,
      invoiceType: invoiceType.value,
      billingBusinessName: billingBusinessName.value,
      billingRut: billingRut.value,
      billingActivity: billingActivity.value,
      billingAddress: billingAddress.value,
      accompanyingPassengers: accompanyingPassengers.value,
      experienceTitle: resolvedExperienceTitle.value,
      experienceSlug: checkoutMode.value === 'cart' ? 'cart' : expSlug.value,
      checkoutMode: checkoutMode.value,
      bookingDate: travelDate.value,
      pax: effectivePaxCount.value,
      totalPrice: totalPrice.value
    };
    sessionStorage.setItem(WEBPAY_STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn('No se pudo respaldar el formulario en sessionStorage:', e);
  }
};

const restorePendingCheckoutFromSession = () => {
  try {
    const raw = sessionStorage.getItem(WEBPAY_STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (saved.name) name.value = saved.name;
    if (saved.lastname) lastname.value = saved.lastname;
    if (saved.titularAge !== undefined) titularAge.value = saved.titularAge;
    if (saved.docType) docType.value = saved.docType;
    if (saved.rut) rut.value = saved.rut;
    if (saved.passport) passport.value = saved.passport;
    if (saved.email) email.value = saved.email;
    if (saved.phone) phone.value = saved.phone;
    if (saved.notes) notes.value = saved.notes;
    if (saved.emergencyName) emergencyName.value = saved.emergencyName;
    if (saved.emergencyPhone) emergencyPhone.value = saved.emergencyPhone;
    if (saved.medicalConditions) medicalConditions.value = saved.medicalConditions;
    if (saved.invoiceType) invoiceType.value = saved.invoiceType;
    if (saved.billingBusinessName) billingBusinessName.value = saved.billingBusinessName;
    if (saved.billingRut) billingRut.value = saved.billingRut;
    if (saved.billingActivity) billingActivity.value = saved.billingActivity;
    if (saved.billingAddress) billingAddress.value = saved.billingAddress;
    if (Array.isArray(saved.accompanyingPassengers)) {
      accompanyingPassengers.value = saved.accompanyingPassengers;
    }
    return saved;
  } catch (e) {
    console.warn('Error al restaurar datos de sessionStorage:', e);
    return null;
  }
};

const goToStep2 = () => {
  clearCheckoutError();
  if (!name.value.trim() || !lastname.value.trim() || !email.value.trim() || !phone.value.trim() || !currentDocumentNumber.value) {
    showCheckoutError('Por favor completa los campos obligatorios del pasajero titular marcados con (*) antes de continuar.');
    return;
  }
  if (docType.value === 'rut' && !validateRut(rut.value)) {
    docError.value = true;
    showCheckoutError('Por favor ingresa un RUT chileno válido para el pasajero titular antes de continuar.');
    return;
  }

  // Validación de la nómina de acompañantes
  for (let i = 0; i < accompanyingPassengers.value.length; i++) {
    const comp = accompanyingPassengers.value[i];
    if (!comp.fullName.trim()) {
      showCheckoutError(`Por favor ingresa el nombre completo del Pasajero #${i + 2}.`);
      return;
    }
    if (!comp.documentNumber.trim()) {
      showCheckoutError(`Por favor ingresa el RUT o Pasaporte del Pasajero #${i + 2}.`);
      return;
    }
    if (comp.documentType === 'rut' && !validateRut(comp.documentNumber)) {
      showCheckoutError(`El RUT ingresado para el Pasajero #${i + 2} no es válido.`);
      return;
    }
  }

  currentStep.value = 2;
  window.scrollTo({ top: 140, behavior: 'smooth' });
};

const goToStep1 = () => {
  clearCheckoutError();
  currentStep.value = 1;
  window.scrollTo({ top: 140, behavior: 'smooth' });
};

// Formateo y Validación en tiempo real
const handleRutInput = () => {
  rut.value = formatRut(rut.value);
  const cleanLen = rut.value.replace(/[^0-9kK]/g, '').length;
  if (cleanLen >= 8) {
    docError.value = !validateRut(rut.value);
  } else {
    docError.value = false;
  }
};

const handleBillingRutInput = () => {
  billingRut.value = formatRut(billingRut.value);
  const cleanLen = billingRut.value.replace(/[^0-9kK]/g, '').length;
  if (cleanLen >= 8) {
    billingRutError.value = !validateRut(billingRut.value);
  } else {
    billingRutError.value = false;
  }
};

// Generador de Código de Orden
const generateBuyOrder = () => {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `WAM-${new Date().getFullYear()}-${num}`;
};

// Despacho de Correo Transaccional (Voucher PDF/HTML)
const triggerVoucherEmail = async (booking: any) => {
  try {
    await fetch('/api/send-voucher', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ buyOrder: booking?.buyOrder, booking })
    });
  } catch (e) {
    console.warn('Voucher email dispatch notice:', e);
  }
};

// Manejo del Retorno de Transbank Webpay Plus (token_ws / TBK_TOKEN / Timeout)
onMounted(async () => {
  const tokenWs = route.query.token_ws as string;
  const tbkToken = route.query.TBK_TOKEN as string;
  const tbkBuyOrder = route.query.TBK_ORDEN_COMPRA as string;

  if (!tokenWs && !tbkToken && !tbkBuyOrder) {
    restoreCheckoutDraft();
  }

  // Caso 1: Usuario presionó "Anular compra y volver al comercio" en Webpay (o error de formulario)
  if (tbkToken) {
    const saved = restorePendingCheckoutFromSession();
    lastTransbankToken.value = tbkToken;
    paymentRejected.value = true;
    rejectedDetails.value = {
      reason: 'Transacción anulada voluntariamente en el formulario de pago de Webpay.',
      buyOrder: tbkBuyOrder || saved?.buyOrder || generateBuyOrder(),
      token: tbkToken,
      status: 'ABORTED'
    };
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  // Caso 2: Timeout en el formulario de Webpay (>5 min sin actividad, llega TBK_ORDEN_COMPRA sin token)
  if (!tokenWs && tbkBuyOrder) {
    const saved = restorePendingCheckoutFromSession();
    paymentRejected.value = true;
    rejectedDetails.value = {
      reason: 'Tiempo de espera agotado en el formulario de Webpay (máximo 5 minutos).',
      buyOrder: tbkBuyOrder || saved?.buyOrder || generateBuyOrder(),
      token: '',
      status: 'TIMEOUT'
    };
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  // Caso 3: Flujo normal con token_ws -> confirmar (commit) en el servidor
  if (tokenWs) {
    const saved = restorePendingCheckoutFromSession();
    lastTransbankToken.value = tokenWs;
    isProcessing.value = true;
    try {
      const res = await fetch('/api/webpay-commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token_ws: tokenWs })
      });
      const data = await res.json();
      if (data.success && data.responseCode === 0) {
        const wasCartPurchase = saved?.checkoutMode === 'cart' || (!saved && checkoutMode.value === 'cart');
        if (data.booking) {
          completedBooking.value = {
            ...data.booking,
            paymentTypeCode: data.paymentTypeCode || data.booking.paymentTypeCode || 'VN',
            installmentsNumber: data.installmentsNumber ?? data.booking.installmentsNumber ?? 0,
            transactionDate: data.transactionDate || data.booking.transactionDate || new Date().toISOString(),
            transbankToken: tokenWs
          };
          if (!contentStore.bookings.some(b => b.buyOrder === data.booking.buyOrder)) {
            contentStore.bookings.unshift(completedBooking.value as Booking);
          }
        } else {
          const customerFullName = `${name.value} ${lastname.value}`.trim() || 'Cliente Webpay';
          const newBooking = await contentStore.addBooking({
            customerName: customerFullName,
            customerEmail: email.value || 'contacto@wamani.cl',
            customerPhone: phone.value || '+56985673376',
            customerRut: currentDocumentNumber.value || 'N/A',
            customerDocumentType: docType.value,
            emergencyContactName: emergencyName.value || undefined,
            emergencyContactPhone: emergencyPhone.value || undefined,
            medicalConditions: medicalConditions.value || undefined,
            invoiceType: invoiceType.value,
            billingDetails: invoiceType.value === 'factura' ? {
              businessName: billingBusinessName.value,
              rut: billingRut.value,
              activity: billingActivity.value,
              address: billingAddress.value
            } : undefined,
            experienceTitle: saved?.experienceTitle || resolvedExperienceTitle.value,
            experienceSlug: saved?.experienceSlug || (wasCartPurchase ? 'cart' : expSlug.value),
            bookingDate: saved?.bookingDate || travelDate.value,
            pax: saved?.pax || effectivePaxCount.value,
            totalPrice: data.amount || saved?.totalPrice || totalPrice.value,
            cartItems: wasCartPurchase ? JSON.parse(JSON.stringify(cartStore.items)) : undefined,
            status: 'confirmed',
            source: 'automatic',
            paymentMethod: 'webpay',
            buyOrder: data.buyOrder || saved?.buyOrder || generateBuyOrder(),
            authorizationCode: data.authorizationCode,
            cardLast4: data.cardDetail?.card_number || '****',
            paymentTypeCode: data.paymentTypeCode || 'VN',
            installmentsNumber: data.installmentsNumber ?? 0,
            transactionDate: data.transactionDate || new Date().toISOString(),
            transbankToken: tokenWs,
            notes: fullNotes.value,
            passengers: buildPassengersManifest()
          });
          completedBooking.value = {
            ...newBooking,
            paymentTypeCode: data.paymentTypeCode || 'VN',
            installmentsNumber: data.installmentsNumber ?? 0,
            transactionDate: data.transactionDate || new Date().toISOString(),
            transbankToken: tokenWs
          };
          triggerVoucherEmail(completedBooking.value);
        }
        sessionStorage.removeItem(WEBPAY_STORAGE_KEY);
        sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
        if (wasCartPurchase) {
          cartStore.clearCart();
        }
        purchaseCompleted.value = true;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        paymentRejected.value = true;
        rejectedDetails.value = {
          reason: 'Pago rechazado por el banco emisor o tarjeta sin autorización.',
          buyOrder: data.buyOrder || saved?.buyOrder || generateBuyOrder(),
          token: tokenWs,
          responseCode: data.responseCode,
          status: data.status || 'FAILED'
        };
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (e) {
      console.error('Error al confirmar transacción Webpay:', e);
      paymentRejected.value = true;
      rejectedDetails.value = {
        reason: 'Error de comunicación al validar la transacción con Transbank.',
        buyOrder: saved?.buyOrder || generateBuyOrder(),
        token: tokenWs,
        status: 'ERROR'
      };
    } finally {
      isProcessing.value = false;
    }
  }
});

const handleInitiatePayment = async () => {
  clearCheckoutError();
  if (!name.value.trim() || !lastname.value.trim() || !email.value.trim() || !phone.value.trim()) {
    currentStep.value = 1;
    showCheckoutError('Por favor, completa los nombres, apellidos, correo y teléfono del pasajero titular.');
    return;
  }

  if (docType.value === 'rut') {
    if (!rut.value.trim() || !validateRut(rut.value)) {
      currentStep.value = 1;
      docError.value = true;
      showCheckoutError('Por favor, ingresa un RUT chileno válido (verifica el dígito verificador).');
      return;
    }
  } else {
    if (!passport.value.trim()) {
      currentStep.value = 1;
      showCheckoutError('Por favor, ingresa tu número de Pasaporte o DNI extranjero.');
      return;
    }
  }

  if (invoiceType.value === 'factura') {
    if (!billingBusinessName.value.trim() || !billingRut.value.trim() || !validateRut(billingRut.value) || !billingActivity.value.trim() || !billingAddress.value.trim()) {
      showCheckoutError('Por favor, completa los datos tributarios de facturación (Razón Social, RUT de empresa válido, Giro y Dirección).');
      return;
    }
  }

  if (!termsAccepted.value) {
    showCheckoutError('Debes aceptar los Términos y Condiciones, Políticas de Cancelación y Normas de Seguridad para continuar.');
    return;
  }

  const buyOrder = generateBuyOrder();

  if (paymentMethod.value === 'webpay') {
    isProcessing.value = true;
    let redirectedToRealWebpay = false;

    // Iniciar transacción oficial con Transbank (el monto se calcula en el servidor)
    try {
      const returnUrl = `${window.location.origin}/checkout?mode=${checkoutMode.value}&slug=${encodeURIComponent(expSlug.value)}&date=${encodeURIComponent(travelDate.value)}&pax=${effectivePaxCount.value}&method=webpay`;
      const res = await fetch('/api/webpay-create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: checkoutMode.value,
          experienceSlug: checkoutMode.value === 'direct' ? expSlug.value : undefined,
          packageId: checkoutMode.value === 'package' ? selectedPackage.value?.id : undefined,
          pax: effectivePaxCount.value,
          cartItems: checkoutMode.value === 'cart' ? cartStore.items : undefined,
          couponCode: checkoutMode.value === 'cart' ? cartStore.activeCoupon?.code : undefined,
          bookingDate: travelDate.value,
          returnUrl,
          customerData: {
            customerName: `${name.value} ${lastname.value}`.trim(),
            customerEmail: email.value,
            customerPhone: phone.value,
            customerRut: currentDocumentNumber.value,
            customerDocumentType: docType.value,
            emergencyContactName: emergencyName.value || undefined,
            emergencyContactPhone: emergencyPhone.value || undefined,
            medicalConditions: medicalConditions.value || undefined,
            invoiceType: invoiceType.value,
            billingDetails: invoiceType.value === 'factura' ? {
              businessName: billingBusinessName.value,
              rut: billingRut.value,
              activity: billingActivity.value,
              address: billingAddress.value
            } : undefined,
            notes: fullNotes.value,
            passengers: buildPassengersManifest()
          }
        })
      });
      const data = await res.json();
      if (!res.ok) {
        isProcessing.value = false;
        showCheckoutError(data?.error || 'No se pudo iniciar la transacción con Transbank Webpay Plus.');
        return;
      }
      if (data.token && data.url) {
        redirectedToRealWebpay = true;
        savePendingCheckoutToSession(data.buyOrder || buyOrder, data.token);
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = data.url;
        const tokenInput = document.createElement('input');
        tokenInput.type = 'hidden';
        tokenInput.name = 'token_ws';
        tokenInput.value = data.token;
        form.appendChild(tokenInput);
        document.body.appendChild(form);
        form.submit();
        return;
      }
    } catch (e) {
      console.error('Error al conectar con Transbank Webpay Plus:', e);
    }

    if (!redirectedToRealWebpay) {
      isProcessing.value = false;
      showCheckoutError('No se pudo conectar con Transbank Webpay en este momento. Por favor, intenta nuevamente o selecciona Transferencia Bancaria.');
    }
  } else {
    // Validar disponibilidad y cupos antes de registrar transferencia bancaria
    if (checkoutMode.value === 'direct' && experience.value) {
      if (experience.value.status !== 'active') {
        showCheckoutError('Esta experiencia se encuentra pausada o fuera de temporada.');
        return;
      }
      try {
        const avRes = await fetch(`/api/availability?slug=${encodeURIComponent(experience.value.slug)}`);
        if (avRes.ok) {
          const avData = await avRes.json();
          const booked = Number(avData?.bookedByDate?.[travelDate.value]) || 0;
          const check = getDateAvailability(avData?.availability ?? experience.value.availability, travelDate.value, booked);
          if (!check.available) {
            showCheckoutError(
              check.reason === 'sold_out'
                ? `No quedan cupos disponibles para el día ${travelDate.value}.`
                : `La fecha ${travelDate.value} no está habilitada para este tour.`
            );
            return;
          }
          if (check.remaining !== null && effectivePaxCount.value > check.remaining) {
            showCheckoutError(`Solo quedan ${check.remaining} cupo(s) disponibles para el día ${travelDate.value}.`);
            return;
          }
        }
      } catch {
        // Fallback offline usando la regla local del store
        const localCheck = getDateAvailability(experience.value.availability, travelDate.value, 0);
        if (!localCheck.available) {
          showCheckoutError(`La fecha ${travelDate.value} no está disponible para este tour.`);
          return;
        }
      }
    }

    // Flujo de Transferencia Bancaria Directa
    const newBooking = await contentStore.addBooking({
      customerName: `${name.value} ${lastname.value}`,
      customerEmail: email.value,
      customerPhone: phone.value,
      customerRut: currentDocumentNumber.value,
      customerDocumentType: docType.value,
      emergencyContactName: emergencyName.value || undefined,
      emergencyContactPhone: emergencyPhone.value || undefined,
      medicalConditions: medicalConditions.value || undefined,
      invoiceType: invoiceType.value,
      billingDetails: invoiceType.value === 'factura' ? {
        businessName: billingBusinessName.value,
        rut: billingRut.value,
        activity: billingActivity.value,
        address: billingAddress.value
      } : undefined,
      experienceTitle: resolvedExperienceTitle.value,
      experienceSlug: checkoutMode.value === 'cart' ? 'cart' : expSlug.value,
      bookingDate: travelDate.value,
      pax: effectivePaxCount.value,
      totalPrice: totalPrice.value,
      cartItems: checkoutMode.value === 'cart' ? JSON.parse(JSON.stringify(cartStore.items)) : undefined,
      status: 'pending',
      source: 'automatic',
      paymentMethod: 'transfer',
      buyOrder,
      notes: fullNotes.value,
      passengers: buildPassengersManifest()
    });

    completedBooking.value = newBooking;
    sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
    if (checkoutMode.value === 'cart') {
      cartStore.clearCart();
    }
    purchaseCompleted.value = true;
    triggerVoucherEmail(newBooking);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
};


const sendWhatsAppConfirmation = () => {
  if (!completedBooking.value) return;
  const b = completedBooking.value;
  const docLabel = b.customerDocumentType === 'passport' ? 'Pasaporte' : 'RUT';
  const msg = encodeURIComponent(
    `Hola Wamani Experience, he generado la reserva *${b.buyOrder}* para el tour *${b.experienceTitle}*.\n` +
    `👤 Titular: *${b.customerName}* (${docLabel}: ${b.customerRut})\n` +
    `📅 Fecha: *${b.bookingDate}* | Pasajeros: *${b.pax}*\n` +
    `💰 Monto: *${formatPrice(b.totalPrice)}*\n` +
    `💳 Método: *${b.paymentMethod === 'webpay' ? 'Pagado vía Webpay Plus (Cod Auth: ' + b.authorizationCode + ')' : 'Transferencia Bancaria (Adjunto comprobante)'}*`
  );
  const wa = contentStore.content.contact.whatsappNumber || '56985673376';
  window.open(`https://wa.me/${wa}?text=${msg}`, '_blank', 'noopener,noreferrer');
};

const printVoucher = () => {
  window.print();
};
</script>

<template>
  <div class="checkout-page checkout-editorial-page min-vh-100 py-5 font-sans" style="padding-top: 130px !important;">
    <div class="container py-4">
      
      <!-- PANTALLA DE COMPRA EXITOSA (VOUCHER / COMPROBANTE OFICIAL) -->
      <div v-if="purchaseCompleted && completedBooking" class="row justify-content-center">
        <div class="col-12 col-lg-8">
          <div class="voucher-card p-4 p-md-5 rounded-4 shadow-lg text-white" style="background: linear-gradient(145deg, #147E79 0%, #0D5B57 100%); border: 1px solid rgba(207, 230, 227, 0.45);">
            
            <!-- Encabezado del Voucher -->
            <div class="text-center mb-4 pb-4 border-bottom border-secondary border-opacity-25">
              <div class="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-3 shadow" :class="completedBooking.status === 'confirmed' ? 'bg-success text-white' : 'bg-warning text-dark'" style="width: 70px; height: 70px;">
                <i class="bi fs-1" :class="completedBooking.status === 'confirmed' ? 'bi-check-lg' : 'bi-hourglass-split'"></i>
              </div>
              <h2 class="display-6 editorial-serif fw-bold text-white mb-1">
                {{ completedBooking.status === 'confirmed' ? '¡Reserva Confirmada Exitosamente!' : '¡Reserva Generada con Éxito!' }}
              </h2>
              <p class="text-white opacity-85 mb-0">
                {{ completedBooking.status === 'confirmed' ? 'Tu pago vía Webpay Plus fue acreditado. Hemos reservado tus cupos.' : 'Hemos bloqueado tus cupos a la espera del comprobante de transferencia bancaria.' }}
              </p>
            </div>

            <!-- Resumen de Transacción / Voucher -->
            <div class="p-4 rounded-4 mb-4" style="background-color: #0D5B57; border: 1px solid rgba(207, 230, 227, 0.3);">
              <div class="row g-3">
                <div class="col-sm-6">
                  <span class="small text-white opacity-75 d-block">Número de Orden (Buy Order)</span>
                  <strong class="text-accent fs-5 font-monospace">{{ completedBooking.buyOrder }}</strong>
                </div>
                <div class="col-sm-6 text-sm-end">
                  <span class="small text-white opacity-75 d-block">Estado de Pago</span>
                  <span class="badge fw-bold px-3 py-2 text-uppercase" :class="completedBooking.status === 'confirmed' ? 'bg-emerald text-white' : 'bg-amber text-white'">
                    {{ completedBooking.status === 'confirmed' ? 'PAGADO Y CONFIRMADO' : 'PENDIENTE DE TRANSFERENCIA' }}
                  </span>
                </div>
                <div class="col-12 border-top border-secondary border-opacity-25 pt-3">
                  <div class="row g-2">
                    <div class="col-6">
                      <span class="small text-white opacity-75 d-block">Comercio Oficial</span>
                      <strong class="text-white">{{ contentStore.content.legal.businessName || 'Wamani Experience SpA' }}</strong>
                    </div>
                    <div class="col-6 text-end">
                      <span class="small text-white opacity-75 d-block">Moneda</span>
                      <strong class="text-white">Pesos Chilenos (CLP)</strong>
                    </div>
                    <div class="col-6">
                      <span class="small text-white opacity-75 d-block">Tour / Descripción del Servicio</span>
                      <strong class="text-white">{{ completedBooking.experienceTitle }}</strong>
                    </div>
                    <div class="col-6 text-end">
                      <span class="small text-white opacity-75 d-block">Fecha de Excursión</span>
                      <strong class="text-white">{{ completedBooking.bookingDate }}</strong>
                    </div>
                    <div class="col-6">
                      <span class="small text-white opacity-75 d-block">Pasajero Titular</span>
                      <span class="text-white">{{ completedBooking.customerName }} ({{ completedBooking.customerRut }})</span>
                    </div>
                    <div class="col-6 text-end">
                      <span class="small text-white opacity-75 d-block">Total Pagado / Pactado (CLP)</span>
                      <strong class="text-accent fs-5">{{ formatPrice(completedBooking.totalPrice) }} CLP</strong>
                    </div>
                    <div v-if="completedBooking.authorizationCode" class="col-12 border-top border-secondary border-opacity-25 pt-3 mt-2">
                      <div class="row g-2 small">
                        <div class="col-sm-6">
                          <span class="text-white opacity-75 d-block">Código de Autorización:</span>
                          <strong class="text-accent font-monospace fs-6">{{ completedBooking.authorizationCode }}</strong>
                        </div>
                        <div class="col-sm-6 text-sm-end">
                          <span class="text-white opacity-75 d-block">Tarjeta Bancaria (Últimos 4 dígitos):</span>
                          <strong class="text-white font-monospace">**** {{ completedBooking.cardLast4 }}</strong>
                        </div>
                        <div class="col-sm-6">
                          <span class="text-white opacity-75 d-block">Tipo de Pago:</span>
                          <strong class="text-white">{{ formatPaymentType(completedBooking.paymentTypeCode) }}</strong>
                        </div>
                        <div class="col-sm-6 text-sm-end">
                          <span class="text-white opacity-75 d-block">Cantidad de Cuotas:</span>
                          <strong class="text-white">{{ completedBooking.installmentsNumber || 0 }} {{ (completedBooking.installmentsNumber || 0) === 0 ? '(Sin cuotas)' : 'cuotas' }}</strong>
                        </div>
                        <div class="col-12">
                          <span class="text-white opacity-75">Fecha y Hora de Transacción: </span>
                          <strong class="text-white font-monospace">{{ completedBooking.transactionDate || new Date().toLocaleString('es-CL') }}</strong>
                        </div>
                      </div>
                    </div>

                    <!-- Token de Transacción Transbank (Para Validación Técnica / Comprobante) -->
                    <div v-if="completedBooking.transbankToken || lastTransbankToken" class="col-12 border-top border-secondary border-opacity-25 pt-3 mt-2">
                      <div class="p-3 rounded-3 d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2" style="background: rgba(207, 230, 227, 0.15); border: 1px dashed #CFE6E3;">
                        <div class="overflow-hidden">
                          <span class="badge bg-accent text-dark-mountain fw-bold mb-1" style="font-size: 0.68rem;">TOKEN WEBPAY (token_ws)</span>
                          <div class="font-monospace small text-white text-truncate" style="font-size: 0.78rem;">
                            {{ completedBooking.transbankToken || lastTransbankToken }}
                          </div>
                        </div>
                        <button type="button" class="btn btn-sm btn-accent fw-bold text-dark flex-shrink-0" @click="copyTokenToClipboard(completedBooking.transbankToken || lastTransbankToken)">
                          <i class="bi" :class="tokenCopied ? 'bi-check2-all' : 'bi-clipboard-check'"></i>
                          {{ tokenCopied ? '¡Token Copiado!' : 'Copiar Token' }}
                        </button>
                      </div>
                    </div>

                    <!-- Nómina Completa de Pasajeros Registrados en el Voucher -->
                    <div v-if="completedBooking.passengers && completedBooking.passengers.length > 0" class="col-12 border-top border-secondary border-opacity-25 pt-3 mt-2">
                      <span class="small text-accent fw-bold text-uppercase d-block mb-2 tracking-wider">
                        <i class="bi bi-people-fill me-1"></i> Nómina Oficial de Pasajeros Registrada ({{ completedBooking.passengers.length }} PAX):
                      </span>
                      <div class="table-responsive rounded-3 overflow-hidden border border-secondary border-opacity-25">
                        <table class="table table-sm table-dark table-hover mb-0 small align-middle">
                          <thead style="background: rgba(20, 126, 121, 0.95);">
                            <tr>
                              <th scope="col" style="width: 30px;" class="text-center">#</th>
                              <th scope="col">Nombre Completo</th>
                              <th scope="col">RUT / Pasaporte</th>
                              <th scope="col">Edad</th>
                              <th scope="col">Teléfono</th>
                              <th scope="col">Ficha Médica</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr v-for="(p, i) in completedBooking.passengers" :key="i">
                              <td class="text-accent fw-bold text-center">{{ i + 1 }}</td>
                              <td class="text-white fw-semibold">
                                {{ p.fullName }}
                                <span v-if="i === 0" class="badge bg-primary text-white ms-1" style="font-size: 0.65rem;">Titular</span>
                              </td>
                              <td>
                                <span class="badge bg-dark text-white font-monospace border border-secondary border-opacity-25">
                                  {{ p.documentNumber || p.documentId || completedBooking.customerRut || 'N/A' }}
                                </span>
                              </td>
                              <td>{{ p.age ? `${p.age} años` : '-' }}</td>
                              <td>{{ p.phone || completedBooking.customerPhone }}</td>
                              <td>
                                <span v-if="p.medicalConditions" class="badge bg-warning text-dark text-wrap">{{ p.medicalConditions }}</span>
                                <span v-else class="text-success small"><i class="bi bi-check-circle me-1"></i>Ninguna</span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Datos Bancarios Dinámicos en caso de Transferencia -->
            <div v-if="completedBooking.paymentMethod === 'transfer'" class="p-4 rounded-4 mb-4" style="background-color: #0D5B57; border: 1px dashed rgba(207, 230, 227, 0.5);">
              <h4 class="h6 text-accent fw-bold text-uppercase mb-3"><i class="bi bi-bank2 me-2"></i>Datos para Transferencia Bancaria</h4>
              <ul class="list-unstyled mb-0 small text-white lh-lg">
                <li><strong>Banco:</strong> {{ contentStore.content.gateway.bankTransfer.bankName || 'Banco Santander Chile' }}</li>
                <li><strong>Tipo de Cuenta:</strong> {{ contentStore.content.gateway.bankTransfer.accountType || 'Cuenta Corriente Empresa' }}</li>
                <li><strong>Número de Cuenta:</strong> {{ contentStore.content.gateway.bankTransfer.accountNumber || '89-765432-1' }}</li>
                <li><strong>Titular:</strong> {{ contentStore.content.gateway.bankTransfer.accountHolder || 'Wamani experience spa' }}</li>
                <li><strong>RUT Empresa:</strong> {{ contentStore.content.gateway.bankTransfer.accountRut || '78.199.034-5' }}</li>
                <li><strong>Correo de Notificación:</strong> {{ contentStore.content.gateway.bankTransfer.notificationEmail || 'experiencewamani@gmail.com' }}</li>
                <li><strong>Asunto / Comentario:</strong> {{ completedBooking.buyOrder }} - {{ completedBooking.customerName }}</li>
              </ul>
              <p v-if="contentStore.content.gateway.bankTransfer.instructions" class="small text-white opacity-85 mt-2 mb-0 border-top border-secondary border-opacity-25 pt-2">
                {{ contentStore.content.gateway.bankTransfer.instructions }}
              </p>
            </div>

            <!-- Botones de Acción Posterior -->
            <div class="d-flex flex-wrap gap-3 justify-content-center pt-2">
              <button class="btn btn-whatsapp-custom px-4 py-3 fw-bold d-flex align-items-center gap-2 shadow" @click="sendWhatsAppConfirmation">
                <i class="bi bi-whatsapp fs-5"></i> Enviar Comprobante a WhatsApp
              </button>
              <button class="btn btn-outline-light px-4 py-3 fw-bold d-flex align-items-center gap-2" @click="printVoucher">
                <i class="bi bi-printer-fill"></i> Imprimir Voucher
              </button>
              <router-link to="/" class="btn btn-outline-accent px-4 py-3 fw-bold">
                Volver al Inicio
              </router-link>
            </div>

          </div>
        </div>
      </div>

      <!-- PANTALLA OFICIAL DE TRANSACCIÓN RECHAZADA O ANULADA (NORMATIVA TRANSBANK) -->
      <div v-else-if="paymentRejected && rejectedDetails" class="row justify-content-center">
        <div class="col-12 col-lg-8">
          <div class="voucher-card p-4 p-md-5 rounded-4 shadow-lg text-white" style="background: linear-gradient(145deg, #147E79 0%, #0D5B57 100%); border: 2px solid #EF4444;">
            <div class="text-center mb-4 pb-3 border-bottom border-secondary border-opacity-25">
              <div class="d-inline-flex align-items-center justify-content-center rounded-circle bg-danger text-white p-3 mb-3 shadow" style="width: 70px; height: 70px;">
                <i class="bi bi-x-octagon-fill fs-1"></i>
              </div>
              <h2 class="h3 fw-bold text-white mb-1">
                Orden de Compra {{ rejectedDetails.buyOrder }} {{ rejectedDetails.status === 'ABORTED' ? 'Anulada' : 'Rechazada' }}
              </h2>
              <p class="text-white opacity-85 mb-0">
                {{ rejectedDetails.reason }}
              </p>
            </div>

            <div class="p-4 rounded-4 mb-4" style="background-color: #0D5B57; border: 1px solid rgba(239, 68, 68, 0.4);">
              <h4 class="h6 fw-bold text-warning mb-2">
                <i class="bi bi-exclamation-triangle-fill me-2"></i>Las posibles causas de este rechazo son:
              </h4>
              <ul class="small text-white opacity-90 lh-lg mb-0">
                <li>Error en el ingreso de los datos de su tarjeta de crédito o débito (fecha y/o código de seguridad).</li>
                <li>Su tarjeta de crédito o débito no cuenta con saldo suficiente.</li>
                <li>Tarjeta aún no habilitada en el sistema financiero.</li>
                <li>Transacción anulada voluntariamente por el titular en el formulario de Webpay.</li>
              </ul>
            </div>

            <!-- Token de Transacción para Formulario de Validación de Transbank -->
            <div v-if="rejectedDetails.token" class="p-3 rounded-3 mb-4 d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2" style="background: rgba(207, 230, 227, 0.15); border: 1px dashed #CFE6E3;">
              <div class="overflow-hidden">
                <span class="badge bg-accent text-dark-mountain fw-bold mb-1" style="font-size: 0.68rem;">
                  TOKEN TRANSBANK ({{ rejectedDetails.status === 'ABORTED' ? 'TBK_TOKEN - Cancelada' : 'token_ws - Rechazada' }})
                </span>
                <div class="font-monospace small text-white text-truncate" style="font-size: 0.78rem;">
                  {{ rejectedDetails.token }}
                </div>
              </div>
              <button type="button" class="btn btn-sm btn-accent fw-bold text-dark flex-shrink-0" @click="copyTokenToClipboard(rejectedDetails.token)">
                <i class="bi" :class="tokenCopied ? 'bi-check2-all' : 'bi-clipboard-check'"></i>
                {{ tokenCopied ? '¡Token Copiado!' : 'Copiar Token' }}
              </button>
            </div>

            <div class="d-flex flex-wrap gap-3 justify-content-center">
              <button type="button" class="btn btn-outline-accent px-4 py-3 fw-bold" @click="retryAfterRejection">
                <i class="bi bi-arrow-repeat me-1"></i> Volver al Checkout
              </button>
              <router-link to="/" class="btn btn-outline-light px-4 py-3 fw-bold">
                Volver al Inicio
              </router-link>
            </div>
          </div>
        </div>
      </div>

      <!-- ESTADO INVÁLIDO / SIN ÍTEMS --><div v-else-if="isInvalidCheckoutItem" class="row justify-content-center py-5"><div class="col-12 col-md-7 text-center"><div class="p-5 rounded-4 shadow-lg text-white" style="background-color: #0D5B57; border: 1px solid rgba(207, 230, 227, 0.35);"><i class="bi fs-1 text-accent d-block mb-3" :class="isPausedCheckoutItem ? 'bi-pause-circle-fill' : 'bi-bag-x'"></i><h1 class="h3 fw-bold mb-2">{{ isPausedCheckoutItem ? 'Experiencia fuera de temporada' : 'No hay experiencias seleccionadas' }}</h1><p class="text-white opacity-75 mb-4">{{ isPausedCheckoutItem ? 'Este tour fue pausado temporalmente y no admite nuevas reservas en línea. Explora otras salidas disponibles.' : 'Selecciona un tour, paquete o agrega experiencias a tu carrito para continuar con la reserva.' }}</p><router-link to="/experiencias" class="btn btn-accent px-4 py-3 fw-bold rounded-pill">Explorar Experiencias</router-link></div></div></div><!-- FORMULARIO PRINCIPAL DE CHECKOUT -->
      <div v-else class="row g-4">
        
        <!-- ENCABEZADO -->
        <div class="col-12 text-center mb-2">
          <h1 class="display-4 fw-semibold editorial-serif mb-2" style="color: #1C1C1E;">Finalizar reserva</h1>
          <p class="mb-0" style="color: #4C4C4C; max-width: 620px; margin: 0 auto;">Estás a un solo paso de asegurar tus cupos para esta aventura desde Santiago hacia los paisajes de Chile Central.</p>
        </div>

        <!-- ALERTA INLINE DE VALIDACIÓN / PAGO -->
        <div v-if="checkoutFormError" class="col-12">
          <div class="alert alert-danger d-flex align-items-center justify-content-between gap-3 rounded-4 shadow-sm mb-0" role="alert">
            <div class="d-flex align-items-center gap-2">
              <i class="bi bi-exclamation-triangle-fill fs-5 flex-shrink-0" aria-hidden="true"></i>
              <span class="fw-semibold">{{ checkoutFormError }}</span>
            </div>
            <button type="button" class="btn-close" aria-label="Cerrar aviso" @click="clearCheckoutError"></button>
          </div>
        </div>

        <!-- STEPPER VISUAL EN 2 PASOS (CRO) -->
        <div class="col-12 mb-2">
          <div class="checkout-stepper-container checkout-stepper-editorial p-3 rounded-4 shadow-sm">
            <div class="d-flex align-items-center justify-content-center gap-3 gap-md-5">
              <!-- Paso 1 Tab -->
              <div 
                class="step-badge-item d-flex align-items-center gap-2 cursor-pointer"
                :class="currentStep === 1 ? 'text-accent' : 'text-ink-muted'"
                @click="goToStep1"
              >
                <div 
                  class="rounded-circle d-flex align-items-center justify-content-center fw-bold tabular-nums shadow-sm"
                  :style="currentStep === 1 ? 'width: 32px; height: 32px; background-color: #0D5B57; color: #FFFFFF;' : 'width: 32px; height: 32px; background-color: #CFE6E3; color: #0D5B57;'"
                >
                  <i v-if="currentStep === 2" class="bi bi-check-lg fs-5"></i>
                  <span v-else>1</span>
                </div>
                <span class="fw-semibold" style="font-size: 0.875rem; color: #0D5B57;">Nómina de pasajeros</span>
              </div>

              <!-- Separador -->
              <div class="step-line-divider" style="width: 50px; height: 2px; background-color: #C8DDD9;"></div>

              <!-- Paso 2 Tab -->
              <div 
                class="step-badge-item d-flex align-items-center gap-2"
                :class="currentStep === 2 ? 'text-accent' : 'text-ink-muted'"
              >
                <div 
                  class="rounded-circle d-flex align-items-center justify-content-center fw-bold tabular-nums"
                  :style="currentStep === 2 ? 'width: 32px; height: 32px; background-color: #0D5B57; color: #FFFFFF;' : 'width: 32px; height: 32px; background-color: #F1F7F6; color: #4C4C4C; border: 1px solid #C8DDD9;'"
                >
                  <span>2</span>
                </div>
                <span class="fw-semibold" style="font-size: 0.875rem;" :style="{ color: currentStep === 2 ? '#0D5B57' : '#4C4C4C' }">Seguridad y pago</span>
              </div>
            </div>
          </div>
        </div>

        <!-- RESUMEN COMPACTO MÓVIL (d-lg-none) -->
        <div class="col-12 d-lg-none mb-2">
          <div class="p-3 rounded-4 shadow-sm text-white" style="background-color: #0D5B57; border: 1px solid rgba(207, 230, 227, 0.35);">
            <div class="d-flex align-items-center gap-3">
              <img v-if="experience?.coverImage?.url" :src="experience.coverImage.url" alt="Tour" class="rounded-3 object-fit-cover shadow-sm flex-shrink-0" style="width: 65px; height: 65px; border: 1px solid rgba(207, 230, 227, 0.3);">
              <div class="flex-grow-1">
                <h4 class="h6 fw-bold text-white mb-1" style="font-size: 0.95rem;">{{ resolvedExperienceTitle }}</h4>
                <div class="d-flex justify-content-between align-items-center flex-wrap gap-1">
                  <span class="small text-white opacity-85" style="font-size: 0.78rem;"><i class="bi bi-calendar3 me-1 text-accent"></i>{{ travelDate }} • {{ effectivePaxCount }} {{ effectivePaxCount === 1 ? 'viajero' : 'viajeros' }}</span>
                  <strong class="text-accent fs-6 tabular-nums">{{ formatPrice(totalPrice) }}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- COLUMNA IZQUIERDA: FORMULARIO DEL CLIENTE -->
        <div class="col-12 col-lg-8">
          <form @submit.prevent="handleInitiatePayment" novalidate class="d-flex flex-column gap-4">
            
            <!-- PASO 1: DATOS DE LOS PASAJEROS -->
            <div v-show="currentStep === 1" class="checkout-card checkout-editorial-card p-4 p-md-5 rounded-4">
              <div class="d-flex justify-content-between align-items-center mb-4 flex-wrap gap-2">
                <h3 class="h5 fw-bold text-accent mb-0 d-flex align-items-center gap-2">
                  <i class="bi bi-person-circle fs-4"></i> 1. Pasajero Titular (Responsable de la Reserva)
                </h3>
                <div class="d-flex align-items-center gap-2 flex-wrap">
                  <span class="badge bg-dark text-accent border border-accent border-opacity-25 px-3 py-2 font-monospace">
                    <i class="bi bi-people-fill me-1"></i> Total: {{ effectivePaxCount }} {{ effectivePaxCount === 1 ? 'PAX' : 'PAX' }}
                  </span>
                </div>
              </div>
              
              <div class="row g-3">
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Nombre *</label>
                  <input v-model="name" type="text" class="form-control admin-input text-dark fw-medium" placeholder="Ej: Juan" required autocomplete="given-name">
                </div>
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Apellidos *</label>
                  <input v-model="lastname" type="text" class="form-control admin-input text-dark fw-medium" placeholder="Ej: Pérez González" required autocomplete="family-name">
                </div>

                <!-- Selector de Documento de Identidad (RUT vs Pasaporte) -->
                <div class="col-12">
                  <div class="d-flex align-items-center justify-content-between mb-2 flex-wrap gap-2">
                    <label class="form-label small fw-bold text-white mb-0">Documento de Identificación *</label>
                    <div class="btn-group btn-group-sm">
                      <button 
                        type="button" 
                        class="btn py-1 px-3" 
                        :class="docType === 'rut' ? 'btn-accent fw-bold' : 'btn-outline-light'" 
                        @click="docType = 'rut'"
                      >
                        RUT Chileno
                      </button>
                      <button 
                        type="button" 
                        class="btn py-1 px-3" 
                        :class="docType === 'passport' ? 'btn-accent fw-bold' : 'btn-outline-light'" 
                        @click="docType = 'passport'"
                      >
                        Pasaporte / DNI Extranjero
                      </button>
                    </div>
                  </div>

                  <div v-if="docType === 'rut'">
                    <input 
                      v-model="rut" 
                      @input="handleRutInput"
                      type="text" 
                      class="form-control admin-input text-dark fw-medium" 
                      :class="{ 'is-invalid': docError, 'is-valid': rut.length >= 8 && !docError }"
                      placeholder="Ej: 12.345.678-9" 
                      required
                    >
                    <div v-if="docError" class="small text-danger mt-1">
                      <i class="bi bi-exclamation-triangle-fill me-1"></i> El RUT ingresado no es válido (verifica el dígito verificador).
                    </div>
                  </div>
                  <div v-else>
                    <input 
                      v-model="passport" 
                      type="text" 
                      class="form-control admin-input text-dark fw-medium" 
                      placeholder="N° de Pasaporte o Documento de Identidad del país de origen" 
                      required
                    >
                    <span class="small text-white opacity-75 mt-1 d-block" style="font-size: 0.78rem;">
                      <i class="bi bi-info-circle me-1 text-accent"></i> Turistas extranjeros no residentes pueden optar a exención de IVA acreditando tarjeta migratoria (D.L. 825).
                    </span>
                  </div>
                </div>

                <div class="col-md-4">
                  <label class="form-label small fw-bold text-white">Edad *</label>
                  <input v-model.number="titularAge" type="number" min="1" max="110" class="form-control admin-input text-dark fw-medium" placeholder="Ej: 32">
                </div>
                <div class="col-md-4">
                  <label class="form-label small fw-bold text-white">Teléfono / WhatsApp *</label>
                  <input v-model="phone" type="tel" class="form-control admin-input text-dark fw-medium" placeholder="+56 9 1234 5678" required autocomplete="tel">
                </div>
                <div class="col-md-4">
                  <label class="form-label small fw-bold text-white">Correo Electrónico *</label>
                  <input v-model="email" type="email" class="form-control admin-input text-dark fw-medium" placeholder="juan@ejemplo.com" required autocomplete="email">
                </div>
                
                <div class="col-12">
                  <label class="form-label small fw-bold text-white mb-1">Ficha Médica / Alergias Relevantes (Opcional)</label>
                  <input 
                    v-model="medicalConditions" 
                    type="text" 
                    class="form-control admin-input text-dark fw-medium" 
                    placeholder="Alergias severas a medicamentos/picaduras, afecciones médicas, asma o 'Ninguna'"
                  >
                </div>

                <!-- NÓMINA DE PASAJEROS ACOMPAÑANTES (SI PAX > 1) -->
                <div v-if="accompanyingPassengers.length > 0" class="col-12 mt-4 pt-3 border-top border-secondary border-opacity-25">
                  <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
                    <div>
                      <h4 class="h6 fw-bold text-accent mb-1 d-flex align-items-center gap-2">
                        <i class="bi bi-people-fill fs-5"></i> Nómina de Pasajeros Acompañantes ({{ accompanyingPassengers.length }} {{ accompanyingPassengers.length === 1 ? 'viajero adicional' : 'viajeros adicionales' }})
                      </h4>
                      <p class="small text-white opacity-85 mb-0" style="font-size: 0.82rem;">
                        Datos obligatorios solicitados por SERNATUR para activación de la póliza de turismo aventura y rescate en montaña.
                      </p>
                    </div>
                  </div>

                  <div class="d-flex flex-column gap-3">
                    <div 
                      v-for="(comp, idx) in accompanyingPassengers" 
                      :key="idx" 
                      class="p-3 p-md-4 rounded-4" 
                      style="background-color: #0D5B57; border: 1px solid rgba(207, 230, 227, 0.35);"
                    >
                      <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom border-secondary border-opacity-25 flex-wrap gap-2">
                        <div class="d-flex align-items-center gap-2">
                          <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-1 font-monospace">
                            PASAJERO #{{ idx + 2 }}
                          </span>
                          <span class="small text-white opacity-75">Acompañante</span>
                        </div>
                        <div class="btn-group btn-group-sm">
                          <button 
                            type="button" 
                            class="btn py-1 px-3" 
                            :class="comp.documentType === 'rut' ? 'btn-accent fw-bold' : 'btn-outline-light'" 
                            @click="comp.documentType = 'rut'"
                          >
                            RUT Chileno
                          </button>
                          <button 
                            type="button" 
                            class="btn py-1 px-3" 
                            :class="comp.documentType === 'passport' ? 'btn-accent fw-bold' : 'btn-outline-light'" 
                            @click="comp.documentType = 'passport'"
                          >
                            Pasaporte / DNI
                          </button>
                        </div>
                      </div>

                      <div class="row g-3">
                        <div class="col-md-7">
                          <label class="form-label small fw-bold text-white mb-1">Nombre Completo del Pasajero *</label>
                          <input 
                            v-model="comp.fullName" 
                            type="text" 
                            class="form-control admin-input text-dark fw-medium" 
                            placeholder="Nombre y Apellidos del pasajero" 
                            required
                          >
                        </div>
                        <div class="col-md-5">
                          <label class="form-label small fw-bold text-white mb-1">
                            {{ comp.documentType === 'rut' ? 'RUT Chileno *' : 'Pasaporte o DNI Extranjero *' }}
                          </label>
                          <input 
                            v-model="comp.documentNumber" 
                            @input="handleCompanionRutInput(idx)"
                            type="text" 
                            class="form-control admin-input text-dark fw-medium font-monospace" 
                            :placeholder="comp.documentType === 'rut' ? '12.345.678-9' : 'N° Pasaporte o ID'" 
                            required
                          >
                        </div>

                        <div class="col-sm-4">
                          <label class="form-label small fw-bold mb-1">Edad *</label>
                          <input 
                            v-model.number="comp.age" 
                            type="number" 
                            min="1" 
                            max="110" 
                            class="form-control checkout-input text-dark fw-medium" 
                            placeholder="Ej: 28"
                          >
                        </div>
                        <div class="col-sm-8">
                          <label class="form-label small fw-bold mb-1">Teléfono Móvil (Opcional)</label>
                          <input 
                            v-model="comp.phone" 
                            type="tel" 
                            class="form-control checkout-input text-dark fw-medium" 
                            placeholder="+56 9 8765 4321 (o mismo del titular)"
                          >
                        </div>

                        <div class="col-12">
                          <label class="form-label small fw-bold mb-1">Ficha Médica / Alergias Relevantes (Opcional)</label>
                          <input 
                            v-model="comp.medicalConditions" 
                            type="text" 
                            class="form-control checkout-input text-dark fw-medium" 
                            placeholder="Alergias severas, medicación o 'Ninguna'"
                          >
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="col-12">
                  <label class="form-label small fw-bold">Observaciones / Requerimientos Especiales (Opcional)</label>
                  <textarea v-model="notes" class="form-control checkout-input text-dark fw-medium" rows="2" placeholder="Talla de calzado para trekking, nivel de experiencia previa, preferencias particulares..."></textarea>
                </div>

                <!-- Botón de Transición a Paso 2 -->
                <div class="col-12 mt-4 pt-3 border-top" style="border-color: #C8DDD9 !important;">
                  <button type="button" class="btn btn-teal-editorial w-100 py-3 fw-semibold fs-5 d-flex align-items-center justify-content-center gap-2" @click="goToStep2">
                    <span>Continuar a Seguridad y Pago (Paso 2)</span>
                    <i class="bi bi-arrow-right-circle-fill fs-5"></i>
                  </button>
                  <p class="small text-center mt-2 mb-0" style="font-size: 0.8rem; color: #6B6B6B;">
                    Tus cupos quedan precargados temporalmente para evitar que se agoten.
                  </p>
                </div>
              </div>
            </div>

            <!-- PASO 2: SEGURIDAD, FACTURACIÓN Y PAGO -->
            <div v-show="currentStep === 2" class="d-flex flex-column gap-4">
              
              <!-- Botón Volver a Paso 1 -->
              <div class="d-flex justify-content-between align-items-center">
                <button type="button" class="btn btn-outline-teal-editorial btn-sm d-inline-flex align-items-center gap-2 rounded-pill px-3 py-2" @click="goToStep1">
                  <i class="bi bi-arrow-left"></i> Modificar datos del pasajero
                </button>
                <span class="badge rounded-pill px-3 py-2 fw-semibold" style="background-color: #F1F7F6; color: #0D5B57; border: 1px solid #C8DDD9;">Paso 2 de 2</span>
              </div>

              <!-- 2. CONTACTO DE EMERGENCIA -->
              <div class="checkout-card checkout-editorial-card p-4 p-md-5 rounded-4">
                <h3 class="h5 fw-bold editorial-serif mb-2 d-flex align-items-center gap-2" style="color: #0D5B57;">
                  <i class="bi bi-telephone-plus-fill fs-5"></i> 2. Contacto de Emergencia
                </h3>
                <p class="small mb-4" style="font-size: 0.85rem; color: #4C4C4C;">
                  Datos de contacto en caso de emergencia durante la excursión.
                </p>
                
                <div class="row g-3">
                  <div class="col-md-6">
                    <label class="form-label small fw-bold">Nombre de Contacto de Emergencia</label>
                    <input v-model="emergencyName" type="text" class="form-control checkout-input text-dark fw-medium" placeholder="Ej: María Pérez">
                  </div>
                  <div class="col-md-6">
                    <label class="form-label small fw-bold">Teléfono de Contacto de Emergencia</label>
                    <input v-model="emergencyPhone" type="tel" class="form-control checkout-input text-dark fw-medium" placeholder="+56 9 8765 4321">
                  </div>
                </div>
              </div>

              <!-- 3. DOCUMENTO TRIBUTARIO ELECTRÓNICO (SII) -->
              <div class="checkout-card checkout-editorial-card p-4 p-md-5 rounded-4">
                <div class="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
                  <h3 class="h5 fw-bold editorial-serif mb-0 d-flex align-items-center gap-2" style="color: #0D5B57;">
                    <i class="bi bi-receipt-cutoff fs-5"></i> 3. Documento Tributario (SII)
                  </h3>
                  <div class="btn-group btn-group-sm">
                    <button 
                      type="button" 
                      class="btn py-2 px-3" 
                      :class="invoiceType === 'boleta' ? 'btn-teal-editorial fw-semibold' : 'btn-outline-teal-editorial'" 
                      @click="invoiceType = 'boleta'"
                    >
                      Boleta Electrónica
                    </button>
                    <button 
                      type="button" 
                      class="btn py-2 px-3" 
                      :class="invoiceType === 'factura' ? 'btn-teal-editorial fw-semibold' : 'btn-outline-teal-editorial'" 
                      @click="invoiceType = 'factura'"
                    >
                      Factura Electrónica
                    </button>
                  </div>
                </div>

                <div v-if="invoiceType === 'boleta'" class="p-3 rounded-3 small" style="background-color: #F6FAF9; border: 1px solid #C8DDD9; color: #4C4C4C;">
                  <i class="bi bi-info-circle me-1" style="color: #0D5B57;"></i> Se emitirá Boleta Electrónica a nombre del pasajero titular y será despachada a tu correo electrónico registrado.
                </div>

                <div v-else class="row g-3">
                  <div class="col-md-6">
                    <label class="form-label small fw-bold">Razón Social de la Empresa *</label>
                    <input v-model="billingBusinessName" type="text" class="form-control checkout-input text-dark fw-medium" placeholder="Ej: Servicios Profesionales SpA" required>
                  </div>
                  <div class="col-md-6">
                    <label class="form-label small fw-bold">RUT de la Empresa *</label>
                    <input 
                      v-model="billingRut" 
                      @input="handleBillingRutInput" 
                      type="text" 
                      class="form-control checkout-input text-dark fw-medium" 
                      :class="{ 'is-invalid': billingRutError }" 
                      placeholder="76.123.456-7" 
                      required
                    >
                    <div v-if="billingRutError" class="small text-danger mt-1">RUT de empresa inválido.</div>
                  </div>
                  <div class="col-md-6">
                    <label class="form-label small fw-bold">Giro Comercial *</label>
                    <input v-model="billingActivity" type="text" class="form-control checkout-input text-dark fw-medium" placeholder="Ej: Actividades de Consultoría" required>
                  </div>
                  <div class="col-md-6">
                    <label class="form-label small fw-bold">Dirección Tributaria / Comuna *</label>
                    <input v-model="billingAddress" type="text" class="form-control checkout-input text-dark fw-medium" placeholder="Ej: Av. Apoquindo 1234, Las Condes" required>
                  </div>
                </div>
              </div>

              <!-- 4. MÉTODO DE PAGO Y PASARELAS -->
              <div class="checkout-card checkout-editorial-card p-4 p-md-5 rounded-4">
                <h3 class="h5 fw-bold editorial-serif mb-4 d-flex align-items-center gap-2" style="color: #0D5B57;">
                  <i class="bi bi-wallet2 fs-5"></i> 4. Selecciona tu Método de Pago
                </h3>

                <div class="row g-3">
                  <!-- Opción A: Webpay Plus Transbank -->
                  <div class="col-12">
                    <label class="payment-method-card payment-method-editorial d-flex align-items-center justify-content-between p-3 p-md-4 rounded-4 cursor-pointer" :class="{ selected: paymentMethod === 'webpay' }">
                      <div class="d-flex align-items-center gap-3">
                        <input type="radio" v-model="paymentMethod" value="webpay" name="payment" class="form-check-input mt-0" style="width: 20px; height: 20px;">
                        <div>
                          <strong class="d-block fs-6 mb-1" style="color: #1C1C1E;">Transbank Webpay Plus (Pago Seguro Online)</strong>
                          <span class="small" style="color: #4C4C4C;">Tarjetas de Crédito, Débito Redcompra y Prepago. Confirmación instantánea con token bancario seguro.</span>
                        </div>
                      </div>
                      <div class="d-none d-sm-flex align-items-center ps-3 flex-shrink-0">
                        <img src="/webpay-plus-transbank.png" alt="Webpay Plus Transbank" style="height: 48px; width: auto; object-fit: contain; background: #FFFFFF; padding: 3px 6px; border-radius: 8px; border: 1px solid #C8DDD9;" />
                      </div>
                    </label>
                  </div>

                  <!-- Opción B: Transferencia Bancaria Directa -->
                  <div class="col-12">
                    <label class="payment-method-card payment-method-editorial d-flex align-items-center justify-content-between p-3 p-md-4 rounded-4 cursor-pointer" :class="{ selected: paymentMethod === 'transfer' }">
                      <div class="d-flex align-items-center gap-3">
                        <input type="radio" v-model="paymentMethod" value="transfer" name="payment" class="form-check-input mt-0" style="width: 20px; height: 20px;">
                        <div>
                          <strong class="d-block fs-6 mb-1" style="color: #1C1C1E;">Transferencia Bancaria Directa</strong>
                          <span class="small" style="color: #4C4C4C;">Transfiere directamente a la Cuenta Corriente oficial de la empresa. Validación ágil con comprobante.</span>
                        </div>
                      </div>
                      <div class="d-none d-sm-flex align-items-center ps-3">
                        <i class="bi bi-bank fs-3" style="color: #0D5B57;"></i>
                      </div>
                    </label>
                  </div>
                </div>

                <!-- Checkbox Términos (Reglamento de Comercio Electrónico / SERNAC) -->
                <div class="mt-4 pt-3 border-top" style="border-color: #C8DDD9 !important;">
                  <div class="form-check d-flex align-items-start gap-2">
                    <input v-model="termsAccepted" class="form-check-input mt-1 flex-shrink-0" type="checkbox" id="termsCheck" required style="width: 20px; height: 20px; cursor: pointer;">
                    <label class="form-check-label small" for="termsCheck" style="color: #4C4C4C;">
                      Declaro haber leído y acepto expresamente los 
                      <a href="#" @click.prevent="openLegalModal('terms')" class="text-decoration-underline fw-bold" style="color: #0D5B57;">Términos y Condiciones</a>, la 
                      <a href="#" @click.prevent="openLegalModal('cancellation')" class="text-decoration-underline fw-bold" style="color: #0D5B57;">Política de Cancelación (48h)</a> y la 
                      <a href="#" @click.prevent="openLegalModal('privacy')" class="text-decoration-underline fw-bold" style="color: #0D5B57;">Política de Privacidad</a> de Wamani Experience.
                    </label>
                  </div>
                </div>
              </div>

              <!-- BOTÓN DE ACCIÓN PRINCIPAL -->
              <button type="button" @click="handleInitiatePayment" class="btn btn-teal-editorial w-100 py-3 fw-semibold fs-5 shadow-sm d-flex align-items-center justify-content-center gap-2" :disabled="isProcessing">
                <span v-if="isProcessing" class="spinner-border spinner-border-sm me-2"></span>
                <i v-else class="bi" :class="paymentMethod === 'webpay' ? 'bi-credit-card-2-front-fill' : 'bi-check-circle-fill'"></i>
                <span class="tabular-nums">{{ isProcessing ? 'Conectando con Transbank...' : (paymentMethod === 'webpay' ? `Pagar con Webpay Plus (${formatPrice(totalPrice)})` : `Confirmar Reserva por Transferencia (${formatPrice(totalPrice)})`) }}</span>
              </button>

            </div>

          </form>
        </div>

        <!-- COLUMNA DERECHA: RESUMEN DE COMPRA CON TRANSPARENCIA TOTAL -->
        <div class="col-12 col-lg-4">
          <div class="checkout-summary-card p-4 rounded-4 shadow-sm text-white sticky-top" style="top: 110px; z-index: 20; background: linear-gradient(145deg, #147E79 0%, #0D5B57 100%); border: 1px solid rgba(207, 230, 227, 0.35);">
            
            <h3 class="h5 fw-bold text-accent mb-4 pb-2 border-bottom border-secondary border-opacity-25 d-flex align-items-center gap-2">
              <i class="bi bi-bag-check-fill"></i> Resumen de la Orden
            </h3>

            <template v-if="checkoutMode === 'cart' && cartStore.items.length > 0">
              <div v-for="item in cartStore.items" :key="item.id" class="d-flex gap-3 mb-3 align-items-center border-bottom border-secondary border-opacity-25 pb-3">
                <div>
                  <h4 class="h6 fw-bold text-white mb-1">{{ item.tourTitle }}</h4>
                  <p class="small text-white opacity-75 mb-0">
                    <i class="bi bi-calendar3 me-1 text-accent"></i>{{ item.scheduleDate }} &nbsp; 
                    <i class="bi bi-people me-1 text-accent"></i> {{ item.tickets.reduce((sum, t) => sum + t.quantity, 0) }} pax
                  </p>
                </div>
              </div>
            </template>
            <div v-else class="d-flex gap-3 mb-3 align-items-center border-bottom border-secondary border-opacity-25 pb-3">
              <div>
                <h4 class="h6 fw-bold text-white mb-1">{{ resolvedExperienceTitle }}</h4>
                <p class="small text-white opacity-75 mb-0">
                  <i class="bi bi-calendar3 me-1 text-accent"></i>{{ travelDate }} &nbsp; 
                  <i class="bi bi-people me-1 text-accent"></i> {{ effectivePaxCount }} pax
                </p>
              </div>
            </div>

            <div class="summary-breakdown p-3 rounded-3 mb-3" style="background-color: #0D5B57; border: 1px solid rgba(207, 230, 227, 0.25);">
              <div class="d-flex justify-content-between mb-2 small">
                <span class="text-white opacity-75">Subtotal:</span>
                <span class="fw-bold text-white">{{ formatPrice(baseTotalPrice) }}</span>
              </div>
              <div v-if="checkoutMode === 'cart' && cartStore.discountAmount > 0" class="d-flex justify-content-between mb-2 small">
                <span class="text-white opacity-75">Descuento aplicado:</span>
                <span class="fw-bold text-success">- {{ formatPrice(cartStore.discountAmount) }}</span>
              </div>
              <div class="d-flex justify-content-between mb-0 small">
                <span class="text-white opacity-75">Impuestos e IVA (19%):</span>
                <span class="text-success fw-bold">Incluido</span>
              </div>
            </div>

            <div class="d-flex justify-content-between align-items-end mb-3 pt-2">
              <div>
                <span class="small text-white opacity-75 d-block text-uppercase" style="font-size: 0.72rem; letter-spacing: 0.08em;">Monto Total Final</span>
                <span class="fs-3 fw-bold text-accent font-monospace">{{ formatPrice(totalPrice) }}</span>
              </div>
              <div class="text-end small text-white opacity-75">
                <span>CLP</span>
              </div>
            </div>

            <button 
              type="button" 
              class="btn btn-accent w-100 py-3 fw-bold text-dark-mountain shadow mb-3 d-flex align-items-center justify-content-center gap-2" 
              @click="currentStep === 1 ? goToStep2() : handleInitiatePayment()"
              :disabled="isProcessing"
            >
              <span v-if="isProcessing" class="spinner-border spinner-border-sm"></span>
              <i v-else class="bi bi-credit-card-2-front-fill fs-5"></i>
              <span>{{ isProcessing ? 'Conectando con Webpay...' : (currentStep === 1 ? 'Continuar al Paso 2 (Pago)' : `Pagar con Webpay Plus (${formatPrice(totalPrice)})`) }}</span>
            </button>

            <div class="security-guarantees p-3 rounded-3 border border-secondary border-opacity-25" style="background-color: #0D5B57;">
              <ul class="list-unstyled mb-0 small text-white opacity-90 lh-lg" style="font-size: 0.78rem;">
                <li><i class="bi bi-patch-check-fill text-accent me-2"></i>Guías registrados SERNATUR</li>
                <li><i class="bi bi-shield-lock-fill text-accent me-2"></i>Transbank Webpay Plus</li>
                <li><i class="bi bi-arrow-counterclockwise text-accent me-2"></i>Cancelación y reprogramación garantizada</li>
              </ul>
            </div>

          </div>
        </div>

      </div>
    </div>

    <!-- MODAL INFORMATIVO LEGAL INTERACTIVO (TÉRMINOS / CANCELACIÓN / PRIVACIDAD) -->
    <Teleport to="body">
      <div v-if="showLegalModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3" style="z-index: 1060;">
        <div class="modal-card p-4 p-md-5 shadow-lg rounded-4" style="max-width: 700px; width: 100%; max-height: 85vh; display: flex; flex-direction: column; background: #F6FAF9; border: 1px solid #C8DDD9; color: #1C1C1E;">
          
          <!-- Encabezado del Modal Legal -->
          <div class="d-flex justify-content-between align-items-center pb-3 mb-3 border-bottom flex-shrink-0" style="border-color: #C8DDD9 !important;">
            <div>
              <span class="badge px-2 py-1 mb-1 rounded-pill" style="background-color: #0D5B57; color: #FFFFFF; font-size: 0.7rem; letter-spacing: 0.08em;">TRANSPARENCIA NORMATIVA CHILE</span>
              <h3 class="h5 fw-bold editorial-serif mb-0" style="color: #1C1C1E;">Marco Legal &amp; Condiciones</h3>
            </div>
            <button type="button" class="btn btn-outline-secondary btn-sm rounded-circle p-1 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px;" @click="showLegalModal = false">
              <i class="bi bi-x-lg"></i>
            </button>
          </div>

          <!-- Selector de Pestañas -->
          <div class="d-flex flex-wrap gap-2 mb-3 flex-shrink-0">
            <button 
              type="button" 
              class="btn btn-sm py-1 px-3 rounded-pill" 
              :class="legalModalTab === 'terms' ? 'btn-teal-editorial fw-semibold' : 'btn-outline-teal-editorial'" 
              @click="legalModalTab = 'terms'"
            >
              Términos Generales
            </button>
            <button 
              type="button" 
              class="btn btn-sm py-1 px-3 rounded-pill" 
              :class="legalModalTab === 'cancellation' ? 'btn-teal-editorial fw-semibold' : 'btn-outline-teal-editorial'" 
              @click="legalModalTab = 'cancellation'"
            >
              Políticas de Cancelación
            </button>
            <button 
              type="button" 
              class="btn btn-sm py-1 px-3 rounded-pill" 
              :class="legalModalTab === 'privacy' ? 'btn-teal-editorial fw-semibold' : 'btn-outline-teal-editorial'" 
              @click="legalModalTab = 'privacy'"
            >
              Privacidad (Datos)
            </button>
          </div>

          <!-- Contenido con Scroll -->
          <div class="overflow-y-auto pe-2 small lh-lg flex-grow-1" style="color: #4C4C4C;">
            <!-- Pestaña 1: Términos -->
            <div v-if="legalModalTab === 'terms'">
              <h4 class="h6 fw-bold mb-2" style="color: #0D5B57;">1. Identificación y Servicios</h4>
              <p class="mb-3">
                Los servicios son operados por <strong>{{ contentStore.content.legal.businessName }}</strong> (RUT: {{ contentStore.content.legal.rut }}), agencia y prestador de turismo aventura registrado en <strong>SERNATUR con el N° {{ contentStore.content.legal.sernaturRegistry }}</strong>.
              </p>
              <h4 class="h6 fw-bold mb-2" style="color: #0D5B57;">2. Normas de Seguridad y Autoridad del Guía</h4>
              <p class="mb-3">
                En actividades de montaña y ecoturismo, la seguridad es prioritaria. Los guías certificados por SERNATUR tienen la facultad legal de modificar o suspender el itinerario ante condiciones climáticas riesgosas o conductas que comprometan al grupo. Es obligatorio el uso de equipo de seguridad provisto.
              </p>
              <h4 class="h6 fw-bold mb-2" style="color: #0D5B57;">3. Previsión de Salud y Primeros Auxilios</h4>
              <p class="mb-3">
                Las actividades se realizan bajo estrictos protocolos de gestión de riesgo y primeros auxilios con guías certificados por SERNATUR. Cada pasajero es responsable de contar con su previsión médica o seguro de viaje personal vigente, y de declarar oportunamente cualquier condición física o de salud preexistente.
              </p>
              <h4 class="h6 fw-bold mb-2" style="color: #0D5B57;">4. Entradas a Parques Nacionales (CONAF)</h4>
              <p class="mb-0">
                Las tarifas no contemplan entradas a Parques Nacionales del Estado, las cuales deben ser gestionadas individualmente en la plataforma oficial <em>pasesparques.cl</em> de CONAF.
              </p>
            </div>

            <!-- Pestaña 2: Cancelación -->
            <div v-else-if="legalModalTab === 'cancellation'">
              <h4 class="h6 fw-bold mb-2" style="color: #0D5B57;">Política de Cancelación y Reembolsos (Ley 19.496 Art. 3 bis)</h4>
              <p class="mb-2">
                Conforme a la naturaleza de cupos reservados para fechas fijas, se aplica la siguiente escala de devoluciones:
              </p>
              <ul class="mb-3 ps-3">
                <li><strong>Más de 48 horas de anticipación:</strong> 100% de devolución del valor pagado o reprogramación sin costo alguno.</li>
                <li><strong>Entre 48 y 24 horas antes:</strong> 50% de devolución del valor total de la reserva.</li>
                <li><strong>Menos de 24 horas o inasistencia (No-Show):</strong> Sin devolución.</li>
              </ul>
              <h4 class="h6 fw-bold mb-2" style="color: #0D5B57;">Clima Adverso y Fuerza Mayor (Senapred / CONAF)</h4>
              <p class="mb-0">
                Si la excursión se cancela por alertas meteorológicas oficiales de SENAPRED o cierre decretado por CONAF/SERNAGEOMIN, el cliente podrá optar por reprogramación sin costo, voucher abierto por 12 meses o devolución íntegra del 100% de su dinero.
              </p>
            </div>

            <!-- Pestaña 3: Privacidad -->
            <div v-else>
              <h4 class="h6 fw-bold mb-2" style="color: #0D5B57;">Tratamiento Seguro de Datos (Ley N° 19.628)</h4>
              <p class="mb-2">
                Tus datos de identificación, contacto y ficha de salud se recopilan con el único propósito de gestionar la reserva, emitir comprobantes tributarios ante el SII, activar seguros ante SERNATUR y coordinar asistencia médica de emergencia.
              </p>
              <p class="mb-0">
                WAMANI no comercializa tus datos a terceros. Los pagos con tarjeta son tokenizados directamente por Transbank Webpay Plus bajo estándares internacionales PCI-DSS sin acceso a tus claves o números sensibles.
              </p>
            </div>
          </div>

          <!-- Pie del Modal -->
          <div class="pt-3 mt-3 border-top d-flex justify-content-between align-items-center flex-shrink-0" style="border-color: #C8DDD9 !important;">
            <router-link to="/terminos-y-condiciones" target="_blank" class="small text-decoration-underline fw-semibold" style="font-size: 0.82rem; color: #0D5B57;">
              Ver documento completo <i class="bi bi-box-arrow-up-right ms-1"></i>
            </router-link>
            <button type="button" class="btn btn-teal-editorial btn-sm px-4 py-2 fw-semibold" @click="showLegalModal = false">
              Cerrar y Continuar
            </button>
          </div>

        </div>
      </div>
    </Teleport>



  </div>
</template>

<style scoped lang="scss">
@import '@/assets/styles/variables';

.checkout-page {
  background-color: $canvas-ivory;
  color: $ink-primary;
}

.checkout-editorial-page {
  .checkout-stepper-editorial {
    background-color: #FFFFFF;
    border: 1px solid #C8DDD9;
    color: #1C1C1E;

    .text-white {
      color: #1C1C1E !important;
    }

    .text-accent {
      color: #0D5B57 !important;
    }
  }

  .checkout-editorial-card {
    background: #FFFFFF;
    border: 1px solid #C8DDD9;
    color: #1C1C1E;
    box-shadow: 0 12px 32px -12px rgba(9, 47, 45, 0.08);

    h2, h3, h4, h5, label, p, span:not(.badge):not(.btn *), .form-label {
      color: #1C1C1E;
    }

    .text-white:not(.badge):not(.btn):not(.btn *) {
      color: #1C1C1E !important;
    }

    .text-accent:not(.badge) {
      color: #0D5B57 !important;
    }

    [style*="background-color: #0D5B57"] {
      background-color: #F6FAF9 !important;
      border-color: #C8DDD9 !important;
      color: #1C1C1E !important;
    }

    .btn-outline-light {
      color: #0D5B57 !important;
      border-color: #0D5B57 !important;
      background-color: transparent !important;

      &:hover {
        color: #FFFFFF !important;
        background-color: #0D5B57 !important;
      }
    }

    .form-control,
    .form-select,
    .checkout-input,
    textarea.form-control {
      background-color: #F6FAF9;
      border: 1px solid #C8DDD9;
      color: #1C1C1E;
      border-radius: 10px;
      padding: 0.65rem 0.9rem;
      transition: border-color 0.2s ease, box-shadow 0.2s ease, background-color 0.2s ease;

      &::placeholder {
        color: #7A766E !important;
        opacity: 1 !important;
      }

      &:focus {
        background-color: #FFFFFF;
        border-color: #0D5B57;
        box-shadow: 0 0 0 3px rgba(13, 91, 87, 0.14);
      }
    }
  }

  .payment-method-editorial {
    background-color: #F6FAF9 !important;
    border: 1px solid #C8DDD9 !important;
    transition: border-color 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.22s ease, transform 0.2s ease;

    &:hover {
      border-color: #147E79 !important;
      background-color: #F1F7F6 !important;
    }

    &.selected {
      background-color: #FFFFFF !important;
      border: 2px solid #0D5B57 !important;
      box-shadow: 0 8px 24px -8px rgba(13, 91, 87, 0.16);
    }
  }

  .btn-teal-editorial {
    background-color: #0D5B57;
    color: #FFFFFF;
    border: 1px solid #0D5B57;
    border-radius: 999px;
    transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease;

    &:hover:not(:disabled) {
      background-color: #147E79;
      border-color: #147E79;
      color: #FFFFFF;
      transform: translateY(-1px);
    }

    &:active:not(:disabled) {
      transform: scale(0.98);
    }
  }

  .btn-outline-teal-editorial {
    background-color: transparent;
    color: #0D5B57;
    border: 1px solid rgba(13, 91, 87, 0.35);
    transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;

    &:hover {
      background-color: #F1F7F6;
      border-color: #0D5B57;
      color: #0D5B57;
    }
  }
}

.text-dark-mountain {
  color: #1C1C1E !important;
}

.text-accent {
  color: #CFE6E3 !important;
}

.bg-accent {
  background-color: #147E79 !important;
  color: #FFFFFF !important;
}

.bg-emerald {
  background-color: #147E79 !important;
}

.bg-amber {
  background-color: #CFE6E3 !important;
  color: #4C4C4C !important;
}

.btn-accent {
  background-color: #CFE6E3 !important;
  color: #4C4C4C !important;
  border: none;
  font-weight: 700;
  transition: transform 0.2s ease, box-shadow 0.2s ease;

  &:hover {
    background-color: #FFFFFF !important;
    color: #147E79 !important;
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(207, 230, 227, 0.4);
  }
}

.btn-outline-accent {
  border: 1px solid #CFE6E3;
  color: #CFE6E3;
  background: transparent;

  &:hover {
    background-color: #CFE6E3;
    color: #4C4C4C;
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

.admin-input {
  background-color: #F8FAFC !important;
  border: 1px solid rgba(0, 0, 0, 0.1) !important;
  color: #1C1C1E !important;

  &::placeholder {
    color: rgba(0, 0, 0, 0.4) !important;
  }

  &:focus {
    background-color: #FFFFFF !important;
    border-color: #147E79 !important;
    box-shadow: 0 0 0 0.25rem rgba(20, 126, 121, 0.25) !important;
  }
}

.payment-method-card {
  background-color: #0D5B57;
  border: 1px solid rgba(207, 230, 227, 0.25);
  transition: all 0.25s ease;

  &:hover {
    border-color: #CFE6E3;
    background-color: rgba(207, 230, 227, 0.1);
  }

  &.selected {
    border-color: #CFE6E3;
    background-color: rgba(207, 230, 227, 0.18);
    box-shadow: 0 0 15px rgba(207, 230, 227, 0.3);
  }
}

.cursor-pointer {
  cursor: pointer;
}

.modal-backdrop-custom {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(8px);
  z-index: 1200;
}
</style>





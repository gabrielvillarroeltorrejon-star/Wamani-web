<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft } from 'lucide-vue-next';
import { useContentStore } from '@/shared/stores/contentStore';
import { useCartStore } from '@/shared/stores/cartStore';
import { formatDestinationName, formatCLP, formatLanguages } from '@/shared/lib/formatters';
import { formatConvertedFromCLP } from '@/shared/lib/currency';
import AvailabilityDatePicker from '@/shared/ui/AvailabilityDatePicker.vue';
import type { ExperienceAvailability } from '@/entities/experience/model/schemas';
import {
  getChileTodayDateStr,
  addDaysToDateStr,
  getDateAvailability,
  getNextAvailableDate,
  type DateAvailabilityStatus
} from '@/shared/lib/availability';

const route = useRoute();
const router = useRouter();
const contentStore = useContentStore();
const cartStore = useCartStore();

const goBackToCatalog = () => {
  if (window.history.state && window.history.state.back) {
    router.back();
  } else {
    router.push('/experiencias');
  }
};

const todayDate = getChileTodayDateStr();
const defaultNextDay = addDaysToDateStr(todayDate, 1);

const queryDate = typeof route.query.date === 'string' && route.query.date >= todayDate ? route.query.date : '';
const selectedDate = ref(queryDate || defaultNextDay);

const experience = computed(() => {
  const slug = route.params.slug as string;
  if (!slug) return null;
  return contentStore.experiences.find(e => e.slug === slug || e.id === slug) || null;
});

const remoteAvailability = ref<ExperienceAvailability | null>(null);
const bookedByDate = ref<Record<string, number>>({});
const isLoadingAvailability = ref(false);
const selectedDateStatus = ref<DateAvailabilityStatus>({
  available: true,
  reason: null,
  quota: null,
  booked: 0,
  remaining: null
});

const effectiveAvailability = computed(() => remoteAvailability.value ?? experience.value?.availability ?? null);
const isTourPaused = computed(() => Boolean(experience.value && experience.value.status !== 'active'));
const hasAvailableDates = computed(() => Boolean(selectedDate.value) && selectedDateStatus.value.available);

const minPax = computed(() => Math.max(1, experience.value?.capacity?.min || 1));
const maxPax = computed(() => {
  const baseMax = Math.max(minPax.value, experience.value?.capacity?.max || 20);
  if (selectedDateStatus.value.remaining !== null) {
    return Math.max(0, Math.min(baseMax, selectedDateStatus.value.remaining));
  }
  return baseMax;
});

const clampPax = (val: number) => {
  if (maxPax.value < minPax.value) return minPax.value;
  return Math.min(maxPax.value, Math.max(minPax.value, Math.round(val || minPax.value)));
};
const queryPaxNum = Number(route.query.pax);
const paxCount = ref(Number.isFinite(queryPaxNum) && queryPaxNum > 0 ? clampPax(queryPaxNum) : minPax.value);

const syncSelectedDateToAvailability = (avail: ExperienceAvailability | null, bookedMap: Record<string, number>) => {
  const current = selectedDate.value;
  if (current) {
    const check = getDateAvailability(avail, current, bookedMap[current] || 0, todayDate);
    if (check.available) return;
  }
  const next = getNextAvailableDate(avail, bookedMap, current || defaultNextDay);
  selectedDate.value = next || '';
};

const loadTourAvailability = async (slug: string, fallbackAvail?: ExperienceAvailability | null) => {
  isLoadingAvailability.value = true;
  remoteAvailability.value = null;
  bookedByDate.value = {};
  syncSelectedDateToAvailability(fallbackAvail ?? null, {});
  try {
    const res = await fetch(`/api/availability?slug=${encodeURIComponent(slug)}`);
    if (!res.ok) return;
    const data = await res.json();
    if (experience.value?.slug === slug) {
      remoteAvailability.value = data.availability ?? fallbackAvail ?? null;
      bookedByDate.value = data.bookedByDate && typeof data.bookedByDate === 'object' ? data.bookedByDate : {};
      syncSelectedDateToAvailability(remoteAvailability.value, bookedByDate.value);
    }
  } catch (err) {
    console.warn('Aviso al consultar disponibilidad en vivo:', err);
  } finally {
    isLoadingAvailability.value = false;
  }
};

watch(experience, (newExp, oldExp) => {
  if (newExp) {
    paxCount.value = clampPax(paxCount.value);
    if (!oldExp || newExp.slug !== oldExp.slug) {
      loadTourAvailability(newExp.slug, newExp.availability);
    } else {
      syncSelectedDateToAvailability(effectiveAvailability.value, bookedByDate.value);
    }
  }
}, { immediate: true });

watch([paxCount, maxPax], ([val]) => {
  const clamped = clampPax(val);
  if (clamped !== val) paxCount.value = clamped;
});

const copyLinkToast = ref(false);

function setHeadMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function updateTourSeoAndSchema() {
  const exp = experience.value;
  const oldSchema = document.getElementById('wamani-tour-jsonld');
  if (!exp) {
    document.title = 'Experiencia no encontrada | WAMANI EXPERIENCE';
    setHeadMeta('name', 'robots', 'noindex, nofollow');
    if (oldSchema) oldSchema.remove();
    return;
  }

  const title = exp.seo?.metaTitle || `${exp.title} | WAMANI EXPERIENCE`;
  const description = exp.seo?.metaDescription || exp.summary || exp.description.slice(0, 155);
  const imageUrl = exp.heroBannerUrl || exp.coverImage?.url || 'https://www.wamani.cl/hero-poster.jpg';
  const absoluteImage =
    imageUrl && imageUrl.startsWith('http')
      ? imageUrl
      : imageUrl && !imageUrl.startsWith('data:')
        ? `https://www.wamani.cl${imageUrl.startsWith('/') ? '' : '/'}${imageUrl}`
        : 'https://www.wamani.cl/hero-poster.jpg';
  const canonicalUrl = `https://www.wamani.cl/experiencias/${exp.slug}`;

  document.title = title;
  setHeadMeta('name', 'description', description);
  setHeadMeta('name', 'robots', exp.status !== 'active' ? 'noindex, follow' : 'index, follow');
  setHeadMeta('property', 'og:title', title);
  setHeadMeta('property', 'og:description', description);
  setHeadMeta('property', 'og:image', absoluteImage);
  setHeadMeta('property', 'og:url', canonicalUrl);
  setHeadMeta('name', 'twitter:title', title);
  setHeadMeta('name', 'twitter:description', description);
  setHeadMeta('name', 'twitter:image', absoluteImage);

  const schemaData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TouristTrip',
        name: exp.title,
        description,
        image: absoluteImage,
        url: canonicalUrl,
        provider: {
          '@type': 'TravelAgency',
          name: 'Wamani Experience',
          url: 'https://www.wamani.cl'
        },
        offers: {
          '@type': 'Offer',
          price: exp.pricing.basePrice,
          priceCurrency: 'CLP',
          availability: exp.status !== 'active' ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
          url: canonicalUrl
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://www.wamani.cl/' },
          { '@type': 'ListItem', position: 2, name: 'Experiencias', item: 'https://www.wamani.cl/experiencias' },
          { '@type': 'ListItem', position: 3, name: exp.title, item: canonicalUrl }
        ]
      }
    ]
  };

  let script = oldSchema as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = 'wamani-tour-jsonld';
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(schemaData);
}

watch(experience, updateTourSeoAndSchema, { immediate: true });

onUnmounted(() => {
  const schemaEl = document.getElementById('wamani-tour-jsonld');
  if (schemaEl) schemaEl.remove();
});

const heroBannerBackground = computed(() => {
  const exp = experience.value;
  if (exp?.heroBannerUrl) return exp.heroBannerUrl;
  if (exp?.coverImage?.url) return exp.coverImage.url;
  return 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1920&q=85';
});

const displayedGuarantees = computed(() => {
  if (experience.value?.guarantees && experience.value.guarantees.length > 0) {
    return experience.value.guarantees;
  }
  return [
    `Prestador SERNATUR: Registro Oficial de Turismo N° ${contentStore.content.legal.sernaturRegistry || '84219'}`,
    'Asistencia y Seguridad: Guías certificados SERNATUR y protocolo de primeros auxilios en ruta',
    'Garantía Climática: Reprogramación 100% garantizada por clima',
    'Pago Cifrado: Transbank Webpay Plus estándar PCI-DSS'
  ];
});

const recommendedGear = computed(() => {
  const exp = experience.value;
  if (!exp) return [];
  const text = `${exp.title} ${exp.subtitle} ${(exp.categories || []).join(' ')} ${(exp.tags || []).join(' ')}`.toLowerCase();
  const isUrbanOrWine =
    /viña|vino|valparaíso|valparaiso|city|hop-on|bus|safari|isla negra|cultural|nocturno|cena|casillero|helicóptero|helicoptero/i.test(text) &&
    exp.difficulty === 'easy';
  const isSnowOrMountain =
    /nieve|ski|farellones|portillo|cajón|cajon|termas|trek|alta montaña|astro|moto/i.test(text) ||
    exp.difficulty === 'hard';

  if (isUrbanOrWine) {
    return [
      { label: 'Calzado cómodo:', detail: 'Zapatillas o calzado urbano apto para caminatas suaves.' },
      { label: 'Vestimenta:', detail: 'Ropa cómoda acorde a la estación y chaqueta ligera para la tarde.' },
      { label: 'Documentación:', detail: 'Cédula de identidad o Pasaporte vigente para controles y reservas.' },
      { label: 'Protección solar:', detail: 'Lentes de sol y bloqueador solar en recorridos diurnos.' },
      { label: 'Hidratación:', detail: 'Botella reutilizable con agua personal.' },
      { label: 'Cámara o teléfono:', detail: 'Batería cargada para capturar miradores y viñedos.' }
    ];
  }

  if (isSnowOrMountain) {
    return [
      { label: 'Calzado de montaña:', detail: 'Botas o zapatos de trekking impermeables con suela de buen agarre.' },
      { label: 'Vestimenta térmica por capas:', detail: 'Primera capa térmica, polar intermedio y parka o cortavientos impermeable.' },
      { label: 'Accesorios de frío:', detail: 'Guantes, gorro abrigador y calcetines térmicos en temporada invernal o nocturna.' },
      { label: 'Protección solar andina:', detail: 'Lentes de sol filtro UV, bloqueador solar FPS 50+ y bálsamo labial.' },
      { label: 'Mochila e hidratación:', detail: 'Mochila de 20 a 30 L y botella con 1.5 a 2 litros de agua.' },
      { label: 'Ración de marcha:', detail: 'Frutos secos, barras energéticas o chocolates para la ruta.' }
    ];
  }

  return [
    { label: 'Calzado adecuado:', detail: 'Zapatillas de outdoor o trekking cómodas con buen agarre.' },
    { label: 'Vestimenta por capas:', detail: 'Primera capa respirable, polerón o polar y cortavientos.' },
    { label: 'Mochila:', detail: '20 litros para pertenencias y abrigo personal.' },
    { label: 'Protección solar:', detail: 'Lentes de sol con filtro UV, bloqueador y gorro.' },
    { label: 'Hidratación:', detail: 'Botella con agua (1 a 1.5 litros).' },
    { label: 'Documentación:', detail: 'Cédula de identidad o Pasaporte vigente.' }
  ];
});

const formattedIncluded = computed(() => {
  if (!experience.value?.included) return [];
  const langs = formatLanguages(experience.value.languages);
  return experience.value.included.map(item => {
    if (item.toLowerCase().includes('idioma a confirmar')) {
      return item.replace(/;\s*idioma a confirmar( al reservar)?/i, `; guiado en ${langs}`);
    }
    return item;
  });
});

const shareTour = async () => {
  const url = window.location.href;
  if (navigator.share) {
    try {
      await navigator.share({
        title: `${experience.value?.title} - Wamani Experience`,
        text: `Descubre ${experience.value?.title} en Wamani Experience:`,
        url
      });
      return;
    } catch {
      // Continuar al fallback de clipboard si el usuario cancela o falla
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    copyLinkToast.value = true;
    setTimeout(() => { copyLinkToast.value = false; }, 3000);
  } catch {
    prompt('Copia este enlace directo del tour:', url);
  }
};

const incrementPax = () => {
  if (paxCount.value < maxPax.value) paxCount.value++;
};

const decrementPax = () => {
  if (paxCount.value > minPax.value) paxCount.value--;
};

const totalPriceCLP = computed(() => {
  return (experience.value?.pricing.basePrice || 50000) * paxCount.value;
});

const formattedUSD = computed(() => formatConvertedFromCLP(totalPriceCLP.value, 'USD'));
const formattedBRL = computed(() => formatConvertedFromCLP(totalPriceCLP.value, 'BRL'));

const handleAddToCart = () => {
  if (!experience.value || isTourPaused.value || !hasAvailableDates.value || paxCount.value > maxPax.value) return;
  
  cartStore.addToCart({
    tourId: experience.value.id,
    tourTitle: experience.value.title,
    scheduleId: `sched-${selectedDate.value}`,
    scheduleDate: selectedDate.value,
    scheduleTime: experience.value.schedule || '08:00',
    tickets: [
      {
        type: 'adult',
        quantity: paxCount.value,
        unitPrice: experience.value.pricing.basePrice
      }
    ]
  });
};

const handleGoToWebpay = () => {
  if (!experience.value || isTourPaused.value || !hasAvailableDates.value || paxCount.value > maxPax.value) return;
  router.push({
    path: '/checkout',
    query: {
      mode: 'direct',
      slug: experience.value.slug,
      date: selectedDate.value,
      pax: paxCount.value.toString(),
      method: 'webpay'
    }
  });
};

const handleBookWhatsApp = () => {
  if (!experience.value) return;

  // Registrar prospecto de venta en el CRM
  contentStore.addBooking({
    customerName: 'Prospecto WhatsApp',
    customerEmail: 'contacto@whatsapp.com',
    customerPhone: '+' + (contentStore.content.contact.whatsappNumber || '56985673376'),
    experienceTitle: experience.value.title,
    bookingDate: selectedDate.value || 'Por confirmar',
    pax: paxCount.value,
    totalPrice: totalPriceCLP.value,
    status: 'pending',
    source: 'whatsapp',
    paymentMethod: 'whatsapp',
    buyOrder: `WAP-${Date.now().toString().slice(-6)}`,
    notes: `Lead iniciado desde detalle de tour para ${paxCount.value} pax (${selectedDate.value || 'Por confirmar'})`,
    passengers: []
  });

  const msg = encodeURIComponent(
    `Hola Wamani Experience, deseo reservar el tour: *${experience.value.title}*\n` +
    `📅 Fecha de excursión: *${selectedDate.value || 'Por confirmar según disponibilidad'}*\n` +
    `👥 Pasajeros: *${paxCount.value} ${paxCount.value === 1 ? 'persona' : 'personas'}*\n` +
    `🌐 Idiomas de guiado: *${formatLanguages(experience.value.languages)}*\n` +
    `💰 Monto Total: *${formatCLP(totalPriceCLP.value)}*\n\n` +
    `¿Me confirman disponibilidad y los datos para transferir? Muchas gracias.`
  );
  const wa = contentStore.content.contact.whatsappNumber || '56985673376';
  window.open(`https://wa.me/${wa}?text=${msg}`, '_blank', 'noopener,noreferrer');
};
</script>

<template>
  <div v-if="!experience" class="experience-detail-page min-vh-100 font-sans d-flex align-items-center justify-content-center px-3">
    <div class="container pt-4 pb-3 py-lg-5">
      <div class="row justify-content-center">
        <div class="col-12 col-md-8 col-lg-6">
          <div class="p-4 p-md-5 rounded-4 detail-editorial-card text-center">
            <h1 class="h2 fw-semibold font-serif mb-3" style="color: #1C1C1E;">Experiencia no encontrada</h1>
            <p class="mb-4" style="color: #4C4C4C;">
              La excursión solicitada no está disponible o cambió de ruta en nuestro catálogo actual.
            </p>
            <div class="d-flex flex-column flex-sm-row justify-content-center gap-3">
              <router-link to="/experiencias" class="btn-wamani-editorial text-decoration-none">
                Ver Todas las Experiencias
              </router-link>
              <router-link to="/" class="btn-wamani-ghost text-decoration-none">
                Volver al Inicio
              </router-link>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="experience-detail-page min-vh-100 font-sans">
    
    <!-- Hero Gallery / Cabecera Panorámica del Tour -->
    <div class="gallery-hero position-relative" :style="{ backgroundImage: `url(&quot;${heroBannerBackground}&quot;)` }">
      <!-- Capa de Oscurecimiento y Contraste Profesional -->
      <div class="hero-gradient-overlay position-absolute top-0 start-0 w-100 h-100"></div>

      <!-- Contenedor Centrado (Título, Subtítulo y Badges Debajo con diseño uniforme) -->
      <div class="container position-relative h-100 d-flex flex-column align-items-center justify-content-center py-5 text-center text-white z-index-1">
        
        <!-- Título Principal Centrado -->
        <h1 class="display-3 fw-semibold mb-3 text-white text-center tour-hero-title">
          {{ experience.title }}
        </h1>

        <!-- Subtítulo Centrado Ubicado Debajo del Título -->
        <p class="lead fw-normal text-center tour-hero-subtitle max-w-800 mx-auto mb-3">
          {{ experience.subtitle }}
        </p>

        <!-- Metadatos limpios en tipografía + Botón interactivo de compartir -->
        <div class="d-flex flex-wrap align-items-center justify-content-center gap-3 mb-3" style="font-size: 0.9375rem; color: #E3F0EE;">
          <span>{{ experience.tags && experience.tags.length ? experience.tags[0] : (experience.categories && experience.categories.length ? experience.categories[0] : 'Experiencia guiada') }}</span>
          <span class="opacity-50">·</span>
          <span>{{ formatDestinationName(experience.destinationId) }}</span>
          <span class="opacity-50">·</span>
          <span>{{ formatLanguages(experience.languages) }}</span>
        </div>

        <button 
          type="button" 
          class="btn hero-pill-badge shadow-sm text-decoration-none"
          @click="shareTour"
          aria-label="Compartir o copiar enlace del tour"
          title="Compartir o copiar enlace del tour"
        >
          <i :class="copyLinkToast ? 'bi bi-check2-circle text-success' : 'bi bi-share-fill'" aria-hidden="true"></i>
          <span>{{ copyLinkToast ? 'Enlace copiado' : 'Compartir tour' }}</span>
        </button>

      </div>
    </div>

    <div class="container pt-4 pb-3 py-lg-5">
      <div class="mb-3 mb-lg-4">
        <button
          type="button"
          class="btn-back-catalog d-inline-flex align-items-center gap-2"
          @click="goBackToCatalog"
        >
          <ArrowLeft :size="15" :stroke-width="1.9" aria-hidden="true" />
          <span>Volver al catálogo</span>
        </button>
      </div>
      <div class="row g-5">
        
        <!-- Contenido Principal -->
        <div class="col-lg-8">
          
          <!-- Barra Rápida de Atributos Clave (Key Facts Grid) -->
          <div class="row g-3 mb-5">
            <div class="col-6 col-md-4">
              <div class="p-4 rounded-4 h-100 text-center d-flex flex-column align-items-center justify-content-center key-fact-card">
                <i class="bi bi-clock-history fs-3 detail-fact-icon mb-2" aria-hidden="true"></i>
                <span class="small detail-fact-label fw-semibold">Duración</span>
                <strong class="detail-fact-value fs-6 mt-1">{{ experience.duration?.value }} {{ experience.duration?.unit === 'hours' ? 'horas' : 'días' }}</strong>
              </div>
            </div>
            <div class="col-6 col-md-4">
              <div class="p-4 rounded-4 h-100 text-center d-flex flex-column align-items-center justify-content-center key-fact-card">
                <i class="bi bi-people-fill fs-3 detail-fact-icon mb-2" aria-hidden="true"></i>
                <span class="small detail-fact-label fw-semibold">Tamaño de grupo</span>
                <strong class="detail-fact-value fs-6 mt-1 tabular-nums">{{ minPax }} a {{ maxPax }} personas</strong>
              </div>
            </div>
            <div class="col-12 col-md-4">
              <div class="p-4 rounded-4 h-100 text-center d-flex flex-column align-items-center justify-content-center key-fact-card">
                <i class="bi bi-translate fs-3 detail-fact-icon mb-2" aria-hidden="true"></i>
                <span class="small detail-fact-label fw-semibold">Idiomas</span>
                <strong class="detail-fact-value fs-6 mt-1">{{ formatLanguages(experience.languages) }}</strong>
              </div>
            </div>
          </div>

          <!-- Descripción -->
          <div class="p-4 p-md-5 rounded-4 detail-editorial-card mb-5">
            <h2 class="h3 fw-semibold mb-4 detail-section-heading">Sobre esta Experiencia</h2>
            <p class="detail-body-copy mb-0">{{ experience.description }}</p>
          </div>

          <!-- Itinerario -->
          <div v-if="experience.itinerary && experience.itinerary.length" class="p-4 p-md-5 rounded-4 detail-editorial-card mb-5">
            <h2 class="h3 fw-semibold mb-4 detail-section-heading">Itinerario Detallado</h2>
            <div v-for="(day, index) in experience.itinerary" :key="index" class="mb-4 d-flex gap-4 align-items-start detail-itinerary-row pb-4">
              <div class="flex-shrink-0">
                <div class="rounded-circle d-flex align-items-center justify-content-center fw-bold tabular-nums shadow-sm detail-step-circle">
                  {{ index + 1 }}
                </div>
              </div>
              <div class="mt-1">
                <h3 class="h5 fw-semibold detail-step-title mb-2 d-flex flex-wrap align-items-center gap-2">
                  <span v-if="day.dayOrTime" class="detail-time-pill tabular-nums">{{ day.dayOrTime }}</span>
                  <span>{{ day.title }}</span>
                </h3>
                <p class="detail-body-copy mb-0">{{ day.description }}</p>
              </div>
            </div>
          </div>

          <!-- Qué incluye / Qué no incluye -->
          <div class="p-4 p-md-5 rounded-4 detail-editorial-card mb-5">
            <div class="row g-5">
              <div class="col-md-6">
                <h3 class="h6 fw-bold detail-sub-heading mb-4 d-flex align-items-center gap-2">
                  <i class="bi bi-check-circle-fill detail-accent-icon fs-5" aria-hidden="true"></i>
                  <span>Qué incluye</span>
                </h3>
                <ul class="list-unstyled mb-0 feature-checklist">
                  <li v-for="(inc, i) in formattedIncluded" :key="i" class="feature-item">
                    <span class="feature-icon-box">
                      <i class="bi bi-check-lg detail-accent-icon" aria-hidden="true"></i>
                    </span>
                    <span class="feature-text">{{ inc }}</span>
                  </li>
                </ul>
              </div>
              <div class="col-md-6">
                <h3 class="h6 fw-bold detail-sub-heading mb-4 d-flex align-items-center gap-2">
                  <i class="bi bi-x-circle-fill detail-muted-icon fs-5" aria-hidden="true"></i>
                  <span>Qué no incluye</span>
                </h3>
                <ul class="list-unstyled mb-0 feature-checklist">
                  <li v-for="(ninc, i) in experience.notIncluded" :key="i" class="feature-item opacity-75">
                    <span class="feature-icon-box">
                      <i class="bi bi-x-lg detail-muted-icon" aria-hidden="true"></i>
                    </span>
                    <span class="feature-text">{{ ninc }}</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <!-- Punto de Encuentro y Política de Cancelación -->
          <div class="p-4 p-md-5 rounded-4 detail-editorial-card mb-5">
            <h2 class="h3 fw-semibold mb-4 detail-section-heading">Logística & Políticas de Reserva</h2>
            <div class="row g-4">
              <div class="col-md-6">
                <div class="p-4 rounded-4 h-100 detail-sand-box">
                  <h3 class="h6 fw-bold detail-sub-heading mb-2 d-flex align-items-center gap-2">
                    <i class="bi bi-geo-alt-fill detail-accent-icon" aria-hidden="true"></i> Punto de Encuentro y Retiro
                  </h3>
                  <p class="small detail-body-copy mb-0">
                    {{ experience.meetingPoint || 'Retiro en hoteles y hospedajes de Providencia, Las Condes, Vitacura y Santiago Centro (o punto de encuentro coordinado post-reserva).' }}
                  </p>
                </div>
              </div>
              <div class="col-md-6">
                <div class="p-4 rounded-4 h-100 detail-sand-box">
                  <h3 class="h6 fw-bold detail-sub-heading mb-2 d-flex align-items-center gap-2">
                    <i class="bi bi-calendar-check-fill detail-accent-icon" aria-hidden="true"></i> Cancelación y Reprogramación
                  </h3>
                  <p class="small detail-body-copy mb-0">
                    {{ experience.cancellationPolicy || 'Más de 48 horas antes: 100% de devolución o reprogramación gratuita. Entre 48 y 24 horas: 50% de devolución. Reprogramación o reembolso 100% por clima.' }}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <!-- Qué debes traer contigo / Equipamiento Sugerido -->
          <div class="p-4 p-md-5 rounded-4 detail-editorial-card mb-5">
            <h3 class="h4 fw-semibold mb-4 d-flex align-items-center gap-3 detail-section-heading">
              <i class="bi bi-backpack4-fill detail-accent-icon fs-4" aria-hidden="true"></i>
              <span>Qué debes traer contigo</span>
            </h3>
            <div class="row g-4 pt-2">
              <div class="col-md-6">
                <ul class="list-unstyled mb-0 feature-checklist">
                  <li v-for="(gear, gIdx) in recommendedGear.slice(0, 3)" :key="gIdx" class="feature-item">
                    <span class="feature-icon-box">
                      <i class="bi bi-check2 detail-accent-icon" aria-hidden="true"></i>
                    </span>
                    <span class="feature-text"><strong class="detail-strong-ink">{{ gear.label }}</strong> {{ gear.detail }}</span>
                  </li>
                </ul>
              </div>
              <div class="col-md-6">
                <ul class="list-unstyled mb-0 feature-checklist">
                  <li v-for="(gear, gIdx) in recommendedGear.slice(3)" :key="gIdx" class="feature-item">
                    <span class="feature-icon-box">
                      <i class="bi bi-check2 detail-accent-icon" aria-hidden="true"></i>
                    </span>
                    <span class="feature-text"><strong class="detail-strong-ink">{{ gear.label }}</strong> {{ gear.detail }}</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <!-- Galería Fotográfica de la Experiencia -->
          <div v-if="experience.gallery && experience.gallery.length > 0" class="p-4 p-md-5 rounded-4 detail-editorial-card mb-5">
            <h2 class="h3 fw-semibold mb-4 detail-section-heading">Galería Fotográfica</h2>
            <div class="row g-4">
              <div v-for="(img, index) in experience.gallery" :key="index" class="col-6 col-md-4">
                <div class="rounded-4 overflow-hidden shadow-sm ratio ratio-4x3 border border-light-subtle cursor-pointer hover-lift">
                  <img :src="img.url" :alt="img.alt || experience.title" loading="lazy" decoding="async" class="w-100 h-100 object-fit-cover hover-zoom">
                </div>
              </div>
            </div>
          </div>

          <!-- Bloque de Garantías Oficiales del Tour (Movido aquí para mantener la tarjeta sticky compacta y visible en todo el scroll) -->
          <div class="p-4 p-md-5 rounded-4 detail-editorial-card">
            <h2 class="h4 fw-semibold mb-4 d-flex align-items-center gap-2 detail-section-heading">
              <i class="bi bi-shield-check detail-accent-icon fs-4" aria-hidden="true"></i>
              <span>Garantías Oficiales del Tour</span>
            </h2>
            <ul class="list-unstyled mb-0 feature-checklist">
              <li v-for="(g, gIdx) in displayedGuarantees" :key="gIdx" class="feature-item">
                <span class="feature-icon-box">
                  <i class="bi bi-patch-check-fill detail-accent-icon" aria-hidden="true"></i>
                </span>
                <span class="feature-text">
                  <strong v-if="g.includes(':')" class="detail-strong-ink">{{ g.split(':')[0] }}:</strong>
                  {{ g.includes(':') ? g.slice(g.indexOf(':') + 1) : g }}
                </span>
              </li>
            </ul>
          </div>
        </div>

        <!-- Sidebar / Booking Widget Compacto Sticky -->
        <div id="booking-section" class="col-lg-4">
          <div class="sticky-top" style="top: 94px; z-index: 10;">
            <div class="booking-sidebar p-4 rounded-4 premium-green-card">
              
              <!-- Estado Pausado / Fuera de Temporada -->
              <div v-if="isTourPaused" class="text-center py-2">
                <span class="badge fw-bold px-3 py-2 mb-3 text-uppercase rounded-pill bg-warning text-dark" style="font-size: 0.72rem; letter-spacing: 0.08em;">
                  <i class="bi bi-pause-circle-fill me-1"></i>Fuera de Temporada
                </span>
                <h3 class="h4 fw-bold text-beige mb-3 display-6">Experiencia Pausada Temporalmente</h3>
                <p class="small text-beige-content mb-4 lh-base">
                  Este tour se encuentra fuera de temporada o con salidas pausadas por el momento. Explora nuestras experiencias disponibles o consúltanos por próximas fechas.
                </p>
                <div class="d-flex flex-column gap-3">
                  <router-link to="/experiencias" class="btn btn-beige-solid w-100 py-3 px-4 fw-bold rounded-pill text-decoration-none">
                    Ver Experiencias Disponibles
                  </router-link>
                  <button type="button" class="btn btn-whatsapp-custom w-100 py-3 fw-bold rounded-pill d-flex align-items-center justify-content-center gap-2" @click="handleBookWhatsApp">
                    <i class="bi bi-whatsapp fs-5" aria-hidden="true"></i> Consultar Próxima Temporada
                  </button>
                </div>
              </div>

              <template v-else>
              <h3 class="h3 fw-semibold mb-3 font-serif" style="color: #F6FAF9 !important;">Reserva tu cupo</h3>

              <!-- Controles de Fecha y Pasajeros -->
              <div class="p-3 rounded-4 mb-3 border border-light border-opacity-25 shadow-sm" style="background-color: rgba(24, 58, 56, 0.42);">
                <!-- Fecha -->
                <div class="mb-3">
                  <label for="detail-date-input" class="form-label small fw-bold text-beige mb-2 d-flex align-items-center">
                    <i class="bi bi-calendar-event me-2 text-beige" aria-hidden="true"></i>Fecha de Excursión
                  </label>
                  <AvailabilityDatePicker
                    input-id="detail-date-input"
                    v-model="selectedDate"
                    :availability="effectiveAvailability"
                    :booked-by-date="bookedByDate"
                    :loading="isLoadingAvailability"
                    @date-info="selectedDateStatus = $event"
                  />
                  <div v-if="!hasAvailableDates && !isLoadingAvailability" class="alert alert-warning py-2 px-3 small mt-2 mb-0 rounded-3 fw-semibold">
                    <i class="bi bi-info-circle-fill me-1"></i>No hay fechas disponibles por calendario. Escríbenos por WhatsApp para coordinar una salida.
                  </div>
                </div>

                <!-- Pasajeros con selector (+ / -) -->
                <div>
                  <label for="detail-pax-input" class="form-label small fw-bold text-beige mb-2 d-flex justify-content-between align-items-center">
                    <span><i class="bi bi-people-fill me-2 text-beige" aria-hidden="true"></i>Pasajeros ({{ minPax }}–{{ Math.max(minPax, maxPax) }})</span>
                    <span class="badge fw-bold" style="background-color: #CFE6E3 !important; color: #0D5B57 !important;">{{ paxCount }} {{ paxCount === 1 ? 'persona' : 'personas' }}</span>
                  </label>
                  <div class="d-flex align-items-center gap-3">
                    <button 
                      type="button" 
                      class="btn btn-outline-light rounded-circle fw-bold d-flex align-items-center justify-content-center transition-all flex-shrink-0" 
                      style="width: 42px; height: 42px; border-color: rgba(207, 230, 227,0.4); color: #CFE6E3;"
                      aria-label="Disminuir pasajeros"
                      @click="decrementPax"
                      :disabled="paxCount <= minPax"
                    >
                      <i class="bi bi-dash" aria-hidden="true"></i>
                    </button>
                    <input 
                      id="detail-pax-input"
                      v-model.number="paxCount" 
                      type="number" 
                      :min="minPax" 
                      :max="maxPax" 
                      class="form-control text-center fw-bold text-white premium-green-input flex-grow-1"
                    >
                    <button 
                      type="button" 
                      class="btn btn-outline-light rounded-circle fw-bold d-flex align-items-center justify-content-center transition-all flex-shrink-0" 
                      style="width: 42px; height: 42px; border-color: rgba(207, 230, 227,0.4); color: #CFE6E3;"
                      aria-label="Aumentar pasajeros"
                      @click="incrementPax"
                      :disabled="paxCount >= maxPax"
                    >
                      <i class="bi bi-plus" aria-hidden="true"></i>
                    </button>
                  </div>
                </div>
              </div>

              <!-- Desglose de Precios Compacto -->
              <div class="rounded-4 p-3 shadow-sm mb-3 border border-light border-opacity-25" style="background-color: rgba(24, 58, 56, 0.42);">
                <div class="d-flex justify-content-between align-items-center gap-3 mb-2 pb-2 border-bottom border-light border-opacity-25 small">
                  <span class="text-beige fw-medium">Tarifa adulto por persona:</span>
                  <span class="fw-bold text-white tabular-nums">{{ formatCLP(experience.pricing.basePrice) }}</span>
                </div>
                <div
                  v-if="experience.pricing.childPrice !== null && experience.pricing.childPrice !== undefined"
                  class="d-flex justify-content-between align-items-center gap-3 mb-2 pb-2 border-bottom border-light border-opacity-25 small"
                >
                  <span class="text-beige fw-medium">Tarifa niño (hasta {{ Math.min(13, experience.pricing.childMaxAge || 13) }} años):</span>
                  <span class="fw-bold tabular-nums" style="color: #CFE6E3;">{{ formatCLP(experience.pricing.childPrice) }}</span>
                </div>
                <div class="d-flex justify-content-between align-items-center gap-3 mb-2 pb-2 border-bottom border-light border-opacity-25 small">
                  <span class="text-beige fw-medium">Cantidad de viajeros:</span>
                  <span class="fw-bold text-white tabular-nums">× {{ paxCount }}</span>
                </div>
                <div class="d-flex justify-content-between align-items-center gap-3 mb-2 pb-2 border-bottom border-light border-opacity-25 small">
                  <span class="text-beige fw-medium">Idiomas de guiado:</span>
                  <span class="fw-bold text-white text-end">{{ formatLanguages(experience.languages) }}</span>
                </div>

                <!-- Total Principal en CLP + Monedas -->
                <div class="d-flex justify-content-between align-items-end gap-2 mt-2 pt-1">
                  <div>
                    <span class="small text-beige d-block text-uppercase fw-bold tracking-wide" style="font-size: 0.68rem;">Total Calculado</span>
                    <span class="fs-2 fw-bold text-white font-sans tabular-nums notranslate" translate="no">{{ formatCLP(totalPriceCLP) }}</span>
                  </div>
                  <div class="text-end tabular-nums">
                    <span class="d-block small text-white fw-semibold" style="font-size: 0.74rem;">USD {{ formattedUSD }}</span>
                    <span class="d-block small fw-bold" style="font-size: 0.74rem; color: #CFE6E3;">BRL {{ formattedBRL }}</span>
                  </div>
                </div>
              </div>

              <!-- Acciones de Pago -->
              <div class="d-flex flex-column gap-2">
                <button
                  type="button"
                  class="btn btn-beige-solid w-100 py-2 px-4 fw-bold fs-6 d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-pill transition-all kowalski-btn"
                  style="min-height: 46px;"
                  :disabled="!hasAvailableDates || isLoadingAvailability || maxPax < minPax"
                  @click="handleGoToWebpay"
                >
                  <span class="fw-bold fs-6">Pagar con</span>
                  <img src="/webpay-logo-transparent.png" alt="Webpay.cl Transbank" width="84" height="28" style="height: 28px; width: auto; object-fit: contain;" />
                </button>
                <button
                  type="button"
                  class="btn btn-outline-beige w-100 py-2 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-pill transition-all kowalski-btn"
                  style="min-height: 44px; font-size: 0.9rem;"
                  :disabled="!hasAvailableDates || isLoadingAvailability || maxPax < minPax"
                  @click="handleAddToCart"
                >
                  <i class="bi bi-cart-plus-fill" aria-hidden="true"></i> Añadir al Carrito
                </button>
                <button type="button" class="btn btn-whatsapp-custom w-100 py-2 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-pill transition-all kowalski-btn" style="min-height: 44px; font-size: 0.9rem;" @click="handleBookWhatsApp">
                  <i class="bi bi-whatsapp" aria-hidden="true"></i> Reservar vía WhatsApp
                </button>
              </div>
              </template>

            </div>
          </div>
        </div>

      </div>
    </div>

    <!-- Barra fija de reserva para móviles -->
    <div v-if="!isTourPaused" class="d-lg-none fixed-bottom p-3 border-top border-light border-opacity-25 shadow-lg" style="background-color: #0D5B57 !important; z-index: 1035;">
      <div class="d-flex align-items-center justify-content-between gap-2">
        <div>
          <span class="small text-beige opacity-75 d-block" style="font-size: 0.72rem; color: #CFE6E3 !important;">Desde</span>
          <strong class="fs-5 font-sans tabular-nums text-white notranslate" translate="no">{{ formatCLP(experience.pricing.basePrice) }}</strong>
          <span class="small text-beige opacity-75 ms-1" style="font-size: 0.7rem; color: #CFE6E3 !important;">/ pax</span>
        </div>
        <a href="#booking-section" class="btn btn-beige-gold px-4 py-2 fw-bold d-flex align-items-center gap-2 text-decoration-none shadow rounded-pill" style="font-size: 0.9rem;">
          <i class="bi bi-calendar2-check-fill" aria-hidden="true"></i> Reservar Cupos
        </a>
      </div>
    </div>

  </div>
</template>

<style scoped lang="scss">
@import '@/assets/styles/variables';

.experience-detail-page {
  background-color: var(--wamani-canvas) !important;
  color: var(--wamani-ink);
}

.btn-back-catalog {
  background-color: #FFFFFF;
  color: #0D5B57;
  border: 1px solid rgba(13, 91, 87, 0.18);
  border-radius: 999px;
  padding: 0.48rem 0.95rem;
  font-family: var(--font-sans);
  font-size: 0.84rem;
  font-weight: 600;
  box-shadow: 0 6px 16px -10px rgba(8, 52, 50, 0.18);
  transition: background-color 0.2s ease, border-color 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    background-color: #F1F7F6;
    border-color: rgba(13, 91, 87, 0.36);
    transform: translateX(-2px);
  }

  &:active {
    transform: scale(0.96);
  }
}

.gallery-hero {
  min-height: 480px;
  background-size: cover;
  background-position: center center;
  background-repeat: no-repeat;
  margin-top: -80px;
  padding-top: 100px;
  display: flex;
  align-items: center;
  position: relative;
  overflow: hidden;
}

.hero-gradient-overlay {
  background: linear-gradient(
    180deg, 
    rgba(9, 47, 45, 0.45) 0%, 
    rgba(9, 47, 45, 0.28) 45%, 
    rgba(9, 47, 45, 0.84) 100%
  );
}

.tour-hero-title {
  font-family: var(--font-display) !important;
  font-size: clamp(2.7rem, 5.2vw, 4.5rem) !important;
  font-weight: 600 !important;
  line-height: 1.06;
  letter-spacing: -0.015em;
  color: #F6FAF9 !important;
  text-shadow: 0 6px 28px rgba(0, 0, 0, 0.65);
  max-width: 950px;
}

.tour-hero-subtitle {
  color: #CFE6E3 !important;
  font-size: clamp(1.06rem, 1.75vw, 1.32rem);
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.75);
  font-family: var(--font-sans) !important;
  font-weight: 500;
  line-height: 1.48;
}

.hero-pills-row {
  gap: 1.25rem !important; // Mayor separación estética entre pastillas
  margin-top: 0.5rem;
}

.hero-pill-badge {
  background-color: #275A57 !important;
  color: #F1F7F6 !important;
  border: 1px solid rgba(207, 230, 227, 0.35) !important;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3) !important;
  backdrop-filter: blur(8px);
  font-family: var(--font-sans) !important;
  font-size: 0.86rem !important;
  font-weight: 700 !important;
  letter-spacing: 0.03em;
  
  // Mismo tamaño simétrico para todas (ancho y alto estandarizados)
  min-width: 185px;
  height: 48px;
  padding: 0 1.35rem !important;
  border-radius: 9999px !important;
  box-sizing: border-box;
  
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  transition: all 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  cursor: pointer;
  white-space: nowrap;

  i {
    color: #CFE6E3 !important;
    font-size: 1rem;
    flex-shrink: 0;
    transition: transform 0.25s ease, color 0.25s ease;
  }

  span {
    color: #F1F7F6 !important;
    line-height: 1;
  }

  &:hover {
    background-color: #0D5B57 !important;
    border-color: #CFE6E3 !important;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45), 0 0 12px rgba(207, 230, 227, 0.35) !important;
    transform: translateY(-2px);
    color: #FFFFFF !important;

    i {
      color: #FFFFFF !important;
      transform: scale(1.12);
    }

    span {
      color: #FFFFFF !important;
    }
  }

  &:active {
    transform: scale(0.97) translateY(0);
  }
}

@media (max-width: 576px) {
  .hero-pills-row {
    gap: 0.75rem !important;
  }
  .hero-pill-badge {
    min-width: 140px;
    max-width: 100%;
    height: auto;
    min-height: 44px;
    white-space: normal;
    text-align: center;
    font-size: 0.78rem !important;
    padding: 0.5rem 1rem !important;
  }
}

.hover-scale:hover {
  transform: translateY(-2px) scale(1.03);
}

.max-w-800 {
  max-width: 800px;
}

.z-index-1 {
  z-index: 1;
}

.text-beige {
  color: #CFE6E3 !important;
}

.text-beige-muted {
  color: #CFE6E3 !important;
  opacity: 0.85;
}

.text-beige-content {
  color: #F1F7F6 !important;
  font-size: 1.02rem;
  line-height: 1.8;
}

.feature-checklist {
  .feature-item {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    margin-bottom: 0.85rem;
    color: #4C4C4C;
    font-size: 0.98rem;
    line-height: 1.62;

    &:last-child {
      margin-bottom: 0;
    }

    .feature-icon-box {
      width: 20px;
      height: 20px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 3px;

      i {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 1.1rem;
        line-height: 1;

        &::before {
          vertical-align: 0 !important;
          line-height: 1 !important;
        }
      }
    }

    .feature-text {
      flex: 1;
      line-height: 1.62;
      color: #4C4C4C;
    }
  }
}

.detail-editorial-card {
  background-color: #FFFFFF !important;
  border: 1px solid rgba(20, 126, 121, 0.13) !important;
  box-shadow: 0 10px 30px -14px rgba(9, 47, 45, 0.1) !important;
  color: #1C1C1E !important;
}

.detail-section-heading {
  font-family: var(--font-display) !important;
  color: #0D5B57 !important;
  letter-spacing: -0.012em;
}

.detail-sub-heading {
  color: #0D5B57 !important;
  letter-spacing: 0.08em;
}

.detail-body-copy {
  color: #4C4C4C !important;
  font-size: 1.01rem;
  line-height: 1.78;
}

.detail-strong-ink {
  color: #1C1C1E !important;
}

.detail-accent-icon {
  color: #147E79 !important;
}

.detail-muted-icon {
  color: #6E6D68 !important;
}

.detail-sand-box {
  background-color: #F1F7F6;
  border: 1px solid rgba(20, 126, 121, 0.15);
}

.detail-itinerary-row {
  border-bottom: 1px solid rgba(20, 126, 121, 0.12);

  &:last-child {
    border-bottom: none;
    margin-bottom: 0 !important;
    padding-bottom: 0 !important;
  }
}

.detail-step-circle {
  width: 44px;
  height: 44px;
  background-color: #0D5B57;
  color: #F6FAF9;
}

.detail-step-title {
  font-family: var(--font-display) !important;
  font-size: 1.25rem;
  font-weight: 700;
  color: #1C1C1E !important;
}

.detail-step-time {
  color: #147E79 !important;
  font-weight: 600;
}

.detail-time-pill {
  display: inline-flex;
  align-items: center;
  background-color: #E3F0EE;
  color: #0D5B57;
  border: 1px solid rgba(20, 126, 121, 0.2);
  border-radius: 50px;
  padding: 0.2rem 0.7rem;
  font-family: var(--font-sans);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.premium-green-card {
  background: linear-gradient(155deg, #275A57 0%, #316A66 60%, #3A7671 100%) !important;
  border: 1px solid rgba(255, 255, 255, 0.16) !important;
  box-shadow: 0 18px 40px -16px rgba(31, 74, 71, 0.32) !important;
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.28s ease;
  color: #F8FCFB !important;
}

.key-fact-card {
  background-color: #FFFFFF !important;
  border: 1px solid rgba(20, 126, 121, 0.14) !important;
  box-shadow: 0 6px 20px -10px rgba(9, 47, 45, 0.1) !important;
  border-radius: 18px;
  color: #1C1C1E !important;

  &:hover {
    transform: translateY(-3px);
    border-color: rgba(20, 126, 121, 0.34) !important;
    box-shadow: 0 14px 28px -12px rgba(9, 47, 45, 0.18) !important;
  }
}

.detail-fact-icon {
  color: #147E79;
}

.detail-fact-label {
  color: #6E6D68;
  font-size: 0.7rem;
}

.detail-fact-value {
  color: #1C1C1E;
}

.premium-green-input {
  background-color: #1E4B48 !important;
  border: 1px solid rgba(207, 230, 227, 0.32) !important;
  color: #FFFFFF !important;
  
  &:focus {
    border-color: #CFE6E3 !important;
    box-shadow: 0 0 0 3px rgba(207, 230, 227, 0.22) !important;
    background-color: #245754 !important;
  }
}

.hover-lift:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 24px -8px rgba(0, 0, 0, 0.25);
}

.kowalski-btn {
  &:active {
    transform: scale(0.97) translateY(0);
  }
}

.btn-beige-solid,
.btn-beige-gold {
  background: #F6FAF9 !important;
  background-color: #F6FAF9 !important;
  color: #0A423F !important;
  border: 1px solid rgba(255, 255, 255, 0.65) !important;
  font-weight: 700;
  border-radius: 9999px !important;
  box-shadow: 0 6px 18px -6px rgba(7, 36, 34, 0.28) !important;
  cursor: pointer;

  span {
    color: #0A423F !important;
  }

  &:hover {
    background: #E3F0EE !important;
    background-color: #E3F0EE !important;
    border-color: #E3F0EE !important;
    color: #083432 !important;
    transform: translateY(-2px);
    box-shadow: 0 10px 24px -6px rgba(7, 36, 34, 0.36) !important;

    span {
      color: #083432 !important;
    }
  }

  &:active {
    transform: scale(0.97) translateY(0);
  }
}

.btn-outline-beige {
  background: transparent !important;
  color: #E3F0EE !important;
  border: 1.5px solid rgba(227, 240, 238, 0.62) !important;

  &:hover {
    background: rgba(227, 240, 238, 0.14) !important;
    color: #FFFFFF !important;
    border-color: #FFFFFF !important;
    transform: translateY(-2px);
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

.hover-zoom {
  transition: transform 0.6s cubic-bezier(0.22, 1, 0.36, 1);
  
  &:hover {
    transform: scale(1.04);
  }
}
</style>

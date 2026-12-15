<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { Check, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-vue-next';
import { useContentStore, type TourPackage } from '@/shared/stores/contentStore';
import { useCartStore } from '@/shared/stores/cartStore';
import { useEditorialReveal } from '@/shared/composables/useEditorialReveal';

const contentStore = useContentStore();
const cartStore = useCartStore();
const router = useRouter();
const sectionRef = ref<HTMLElement | null>(null);
const carouselRef = ref<HTMLElement | null>(null);
const activeSlide = ref(0);
const isCarouselPaused = ref(false);
let autoplayTimer: ReturnType<typeof setInterval> | null = null;
useEditorialReveal(sectionRef);

const packagesHeader = computed(() => {
  return contentStore.content.home.packagesSection || {
    badge: 'Ofertas Especiales',
    title: 'Paquetes & Combos de Expedición',
    description:
      'Combina múltiples experiencias guiadas y disfruta de tarifas preferenciales exclusivas en Chile Central y la Cordillera'
  };
});

// Paquetes activos
const activePackages = computed(() => {
  return contentStore.tourPackages.filter((p) => {
    if (!p.isActive) return false;
    const hasPausedTour = (p.includedTourIds || []).some((id) => {
      const tour = contentStore.experiences.find((e) => e.id === id || e.slug === id);
      return Boolean(tour && tour.status !== 'active');
    });
    return !hasPausedTour;
  });
});

const getTourById = (tourId: string) => {
  return contentStore.experiences.find((e) => e.id === tourId || e.slug === tourId);
};

const formatCurrency = (val: number, currency = 'CLP') => {
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0
  }).format(val);
};

const getPackageSavings = (pkg: TourPackage) => {
  return Math.max(0, (pkg.originalPrice || 0) - (pkg.bundlePrice || 0));
};

const handleCarouselScroll = () => {
  const el = carouselRef.value;
  if (!el) return;
  const items = Array.from(el.querySelectorAll('.packages-carousel-item')) as HTMLElement[];
  if (!items.length) return;
  const center = el.scrollLeft + el.clientWidth / 2;
  let closestIdx = 0;
  let closestDist = Infinity;
  items.forEach((item, idx) => {
    const itemCenter = item.offsetLeft + item.offsetWidth / 2;
    const dist = Math.abs(center - itemCenter);
    if (dist < closestDist) {
      closestDist = dist;
      closestIdx = idx;
    }
  });
  activeSlide.value = closestIdx;
};

const scrollCarousel = (direction: -1 | 1) => {
  const total = activePackages.value.length;
  if (total <= 1) return;
  const nextIndex = (activeSlide.value + direction + total) % total;
  scrollToSlide(nextIndex);
  resetAutoplay();
};

const scrollToSlide = (index: number, fromUser = true) => {
  const el = carouselRef.value;
  if (!el) return;
  const items = el.querySelectorAll('.packages-carousel-item');
  const target = items[index] as HTMLElement | undefined;
  if (target) {
    const isMobile = window.innerWidth < 768;
    const left = isMobile
      ? Math.max(0, target.offsetLeft - (el.clientWidth - target.offsetWidth) / 2)
      : target.offsetLeft;
    el.scrollTo({ left, behavior: 'smooth' });
    activeSlide.value = index;
  }
  if (fromUser) {
    resetAutoplay();
  }
};

const startAutoplay = () => {
  stopAutoplay();
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || activePackages.value.length <= 1) return;

  autoplayTimer = setInterval(() => {
    if (isCarouselPaused.value || selectedPackage.value) return;
    const total = activePackages.value.length;
    if (total <= 1) return;
    const nextIndex = (activeSlide.value + 1) % total;
    scrollToSlide(nextIndex, false);
  }, 3000);
};

const stopAutoplay = () => {
  if (autoplayTimer) {
    clearInterval(autoplayTimer);
    autoplayTimer = null;
  }
};

const resetAutoplay = () => {
  startAutoplay();
};

const pauseCarousel = () => {
  isCarouselPaused.value = true;
};

const resumeCarousel = () => {
  isCarouselPaused.value = false;
};

onMounted(() => {
  startAutoplay();
});

onUnmounted(() => {
  stopAutoplay();
});

// Modal State y Acciones (100% preservado)
const selectedPackage = ref<TourPackage | null>(null);
const expandedTourIds = ref<Record<string, boolean>>({});
const modalDate = ref(new Date().toISOString().split('T')[0]);
const todayDate = new Date().toISOString().split('T')[0];
const modalPax = ref(1);

const openPackageModal = (pkg: TourPackage) => {
  selectedPackage.value = pkg;
  expandedTourIds.value = {};
  modalPax.value = 1;
  modalDate.value = new Date().toISOString().split('T')[0];
  document.body.style.overflow = 'hidden';
};

const closePackageModal = () => {
  selectedPackage.value = null;
  expandedTourIds.value = {};
  document.body.style.overflow = '';
};

const toggleTourDetails = (tourId: string) => {
  expandedTourIds.value[tourId] = !expandedTourIds.value[tourId];
};

const incrementPax = () => {
  if (modalPax.value < 20) modalPax.value++;
};

const decrementPax = () => {
  if (modalPax.value > 1) modalPax.value--;
};

// Precios calculados
const totalModalPriceCLP = computed(() => {
  if (!selectedPackage.value) return 0;
  return selectedPackage.value.bundlePrice * modalPax.value;
});

const totalOriginalCLP = computed(() => {
  if (!selectedPackage.value) return 0;
  return selectedPackage.value.originalPrice * modalPax.value;
});

const totalSavingsCLP = computed(() => {
  return Math.max(0, totalOriginalCLP.value - totalModalPriceCLP.value);
});

const totalModalPriceUSD = computed(() => totalModalPriceCLP.value * 0.0011);
const totalModalPriceBRL = computed(() => totalModalPriceCLP.value * 0.0055);

const addToCartAction = () => {
  if (!selectedPackage.value) return;

  cartStore.addToCart({
    tourId: selectedPackage.value.id,
    tourTitle: selectedPackage.value.title,
    scheduleId: `pkg-${modalDate.value}`,
    scheduleDate: modalDate.value,
    scheduleTime: '08:00',
    tickets: [
      {
        type: 'adult',
        quantity: modalPax.value,
        unitPrice: selectedPackage.value.bundlePrice
      }
    ]
  });

  closePackageModal();
  cartStore.openCart();
};

const goToWebpay = () => {
  if (!selectedPackage.value) return;
  const pkg = selectedPackage.value;
  closePackageModal();
  router.push({
    path: '/checkout',
    query: {
      slug: pkg.id,
      date: modalDate.value,
      pax: modalPax.value.toString(),
      method: 'webpay',
      mode: 'package',
      isPackage: 'true'
    }
  });
};

const goToWhatsApp = () => {
  if (!selectedPackage.value) return;
  const pkg = selectedPackage.value;
  const formattedTotal = formatCurrency(totalModalPriceCLP.value, 'CLP');

  // Registrar automáticamente prospecto de paquete en el CRM
  contentStore.addBooking({
    customerName: 'Prospecto Paquete (WhatsApp)',
    customerEmail: 'contacto@whatsapp.com',
    customerPhone: '+' + (contentStore.content.contact.whatsappNumber || '56985673376'),
    experienceTitle: pkg.title,
    bookingDate: modalDate.value,
    pax: modalPax.value,
    totalPrice: totalModalPriceCLP.value,
    status: 'pending',
    source: 'whatsapp',
    paymentMethod: 'whatsapp',
    buyOrder: `WAP-${Date.now().toString().slice(-6)}`,
    notes: `Prospecto de paquete multitour vía WhatsApp: ${pkg.title} (${modalPax.value} pax)`,
    passengers: []
  });

  const toursList = pkg.includedTourIds
    .map((id, idx) => {
      const t = getTourById(id);
      return `   ${idx + 1}. ${t ? t.title : id}`;
    })
    .join('\n');

  const msg = encodeURIComponent(
    `Hola Wamani Experience, deseo reservar el paquete promocional:\n*${pkg.title}*\n\n` +
      `🎁 *Tours incluidos:*\n${toursList}\n\n` +
      `📅 Fecha de inicio deseada: *${modalDate.value}*\n` +
      `👥 Pasajeros: *${modalPax.value} personas*\n` +
      `💰 Monto Total Estimado: *${formattedTotal}*\n\n` +
      `¿Me podrían confirmar disponibilidad para coordinar las fechas de las excursiones? ¡Muchas gracias!`
  );
  const wa = contentStore.content.contact.whatsappNumber || '56985673376';
  window.open(`https://wa.me/${wa}?text=${msg}`, '_blank');
};
</script>

<template>
  <section
    v-if="activePackages.length > 0"
    id="paquetes"
    ref="sectionRef"
    class="packages-editorial-section editorial-section-ivory py-4 py-lg-5"
  >
    <div class="container py-2 py-lg-3">
      <!-- Encabezado directo en H2 -->
      <div class="text-center mb-5" data-reveal>
        <h2 class="editorial-heading display-5 mb-3">
          {{ packagesHeader.title }}
        </h2>
        <p class="editorial-lead max-w-700 mx-auto mb-0">
          {{ packagesHeader.description }}
        </p>
      </div>

      <!-- Vitrina Carrusel de Paquetes & Combos -->
      <div v-if="activePackages.length === 1" class="row justify-content-center" data-reveal-group>
        <div class="col-12 col-lg-10" data-reveal-item>
          <article
            class="package-editorial-card h-100 d-flex overflow-hidden cursor-pointer flex-column flex-lg-row"
            tabindex="0"
            role="button"
            :aria-label="`Ver detalles del paquete ${activePackages[0].title}`"
            @click="openPackageModal(activePackages[0])"
            @keydown.enter.prevent="openPackageModal(activePackages[0])"
            @keydown.space.prevent="openPackageModal(activePackages[0])"
          >
            <div class="package-media position-relative overflow-hidden package-media--split">
              <img
                :src="activePackages[0].imageUrl"
                :alt="activePackages[0].title"
                width="720"
                height="450"
                loading="lazy"
                decoding="async"
                class="w-100 h-100 object-fit-cover package-img"
                @error="($event.target as HTMLImageElement).src = '/hero-poster.jpg'"
              />
            </div>

            <div class="p-4 p-xl-4 d-flex flex-column flex-grow-1 justify-content-between">
              <div>
                <div class="pkg-meta-line mb-2">
                  <span v-if="activePackages[0].badgeText">{{ activePackages[0].badgeText }}</span>
                  <span v-if="activePackages[0].badgeText" class="mx-2 opacity-50">·</span>
                  <span class="tabular-nums">{{ activePackages[0].includedTourIds.length }} tours combinados</span>
                </div>
                <h3 class="pkg-title h4 mb-2">{{ activePackages[0].title }}</h3>
                <p v-if="activePackages[0].description" class="pkg-desc mb-3">
                  {{ activePackages[0].description }}
                </p>

                <div class="pkg-included-list pt-3 mb-4">
                  <span class="d-block pkg-included-label mb-2">Expediciones incluidas</span>
                  <ul class="list-unstyled mb-0 d-flex flex-column gap-2">
                    <li
                      v-for="tId in activePackages[0].includedTourIds.slice(0, 3)"
                      :key="tId"
                      class="d-flex align-items-center gap-2 pkg-included-item"
                    >
                      <Check :size="14" :stroke-width="2" class="flex-shrink-0 text-brand-teal" aria-hidden="true" />
                      <span class="text-truncate">{{ getTourById(tId)?.title || tId }}</span>
                    </li>
                  </ul>
                </div>
              </div>

              <div class="pt-3 d-flex justify-content-between align-items-end gap-3 pkg-footer-border">
                <div class="tabular-nums">
                  <div class="d-flex align-items-center gap-2 mb-1 flex-wrap">
                    <span class="text-decoration-line-through pkg-original-price notranslate" translate="no">
                      {{ formatCurrency(activePackages[0].originalPrice) }}
                    </span>
                    <span v-if="getPackageSavings(activePackages[0]) > 0" class="pkg-savings-text notranslate" translate="no">
                      Ahorras {{ formatCurrency(getPackageSavings(activePackages[0])) }}
                    </span>
                  </div>
                  <div class="d-flex align-items-baseline gap-1">
                    <strong class="pkg-bundle-price notranslate" translate="no">
                      {{ formatCurrency(activePackages[0].bundlePrice) }}
                    </strong>
                    <span class="pkg-per-pax">por persona</span>
                  </div>
                </div>

                <span class="pkg-text-link d-inline-flex align-items-center gap-1 flex-shrink-0">
                  <span>Ver combo</span>
                  <ArrowUpRight :size="15" :stroke-width="1.9" class="cta-arrow" aria-hidden="true" />
                </span>
              </div>
            </div>
          </article>
        </div>
      </div>

      <div
        v-else
        class="position-relative"
        data-reveal-group
        @mouseenter="pauseCarousel"
        @mouseleave="resumeCarousel"
        @touchstart.passive="pauseCarousel"
        @touchend.passive="resumeCarousel"
      >
        <div
          ref="carouselRef"
          class="packages-carousel-track"
          role="region"
          aria-label="Carrusel de paquetes y combos"
          @scroll.passive="handleCarouselScroll"
        >
          <div
            v-for="pkg in activePackages"
            :key="pkg.id"
            class="packages-carousel-item"
            :class="{ 'packages-carousel-item--two': activePackages.length === 2 }"
            data-reveal-item
          >
            <article
              class="package-editorial-card h-100 d-flex flex-column overflow-hidden cursor-pointer"
              tabindex="0"
              role="button"
              :aria-label="`Ver detalles del paquete ${pkg.title}`"
              @click="openPackageModal(pkg)"
              @keydown.enter.prevent="openPackageModal(pkg)"
              @keydown.space.prevent="openPackageModal(pkg)"
            >
              <!-- Fotografía Limpia 4:3 igual que Tours Individuales -->
              <div class="package-media position-relative overflow-hidden">
                <img
                  :src="pkg.imageUrl"
                  :alt="pkg.title"
                  width="640"
                  height="480"
                  loading="lazy"
                  decoding="async"
                  class="w-100 h-100 object-fit-cover package-img"
                  @error="($event.target as HTMLImageElement).src = '/hero-poster.jpg'"
                />
              </div>

              <!-- Contenido Estandarizado -->
              <div class="p-3 p-md-4 d-flex flex-column flex-grow-1">
                <div class="d-flex flex-wrap align-items-center gap-2 mb-2 pkg-meta-line">
                  <span v-if="pkg.badgeText">{{ pkg.badgeText }}</span>
                  <span v-if="pkg.badgeText" class="meta-dot" aria-hidden="true">·</span>
                  <span class="tabular-nums">{{ pkg.includedTourIds.length }} tours combinados</span>
                </div>

                <h3 class="pkg-title mb-2">{{ pkg.title }}</h3>
                <p v-if="pkg.description" class="pkg-desc mb-3">
                  {{ pkg.description }}
                </p>

                <!-- Tours Incluidos (compacto y limpio) -->
                <ul class="list-unstyled mb-0 d-flex flex-column gap-1 pkg-included-list pt-2">
                  <li
                    v-for="tId in pkg.includedTourIds.slice(0, 3)"
                    :key="tId"
                    class="d-flex align-items-center gap-2 pkg-included-item"
                  >
                    <Check :size="13" :stroke-width="2" class="flex-shrink-0 text-brand-teal" aria-hidden="true" />
                    <span class="text-truncate">{{ getTourById(tId)?.title || tId }}</span>
                  </li>
                </ul>

                <!-- Precios y CTA idénticos a Tours Individuales -->
                <div class="pt-3 mt-auto d-flex justify-content-between align-items-end gap-2 pkg-footer-border">
                  <div class="min-w-0 tabular-nums">
                    <span class="d-block pkg-per-pax">Desde por persona</span>
                    <div class="d-flex align-items-baseline gap-2 flex-wrap">
                      <strong class="pkg-bundle-price notranslate" translate="no">
                        {{ formatCurrency(pkg.bundlePrice) }}
                      </strong>
                      <span class="text-decoration-line-through pkg-original-price notranslate" translate="no">
                        {{ formatCurrency(pkg.originalPrice) }}
                      </span>
                    </div>
                    <div v-if="getPackageSavings(pkg) > 0" class="pkg-savings-text mt-1 notranslate" translate="no">
                      Ahorras {{ formatCurrency(getPackageSavings(pkg)) }}
                    </div>
                  </div>

                  <span class="pkg-text-link d-inline-flex align-items-center gap-1 flex-shrink-0">
                    <span>Ver combo</span>
                    <ArrowUpRight :size="15" :stroke-width="1.9" class="cta-arrow" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </article>
          </div>
        </div>

        <!-- Controles e Indicadores del Carrusel -->
        <div class="d-flex align-items-center justify-content-center gap-3 mt-3 mt-md-4">
          <button
            type="button"
            class="pkg-carousel-btn d-inline-flex align-items-center justify-content-center"
            aria-label="Paquete anterior"
            @click="scrollCarousel(-1)"
          >
            <ChevronLeft :size="18" :stroke-width="1.9" aria-hidden="true" />
          </button>

          <div class="d-flex align-items-center gap-2">
            <button
              v-for="(pkg, idx) in activePackages"
              :key="`dot-${pkg.id}`"
              type="button"
              class="pkg-carousel-dot"
              :class="{ 'is-active': activeSlide === idx }"
              :aria-label="`Ir al paquete ${idx + 1}`"
              @click="scrollToSlide(idx)"
            ></button>
          </div>

          <button
            type="button"
            class="pkg-carousel-btn d-inline-flex align-items-center justify-content-center"
            aria-label="Siguiente paquete"
            @click="scrollCarousel(1)"
          >
            <ChevronRight :size="18" :stroke-width="1.9" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>

    <!-- MODAL DETALLADO DE PAQUETE (TELEPORT AL BODY — FUNCIONALIDAD 100% INTACTA) -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="selectedPackage" class="custom-modal-backdrop" data-lenis-prevent @click="closePackageModal">
          <div class="custom-modal-content" data-lenis-prevent @click.stop>
            <!-- BOTÓN CERRAR -->
            <button class="modal-close-btn" @click="closePackageModal" aria-label="Cerrar ventana">
              <i class="bi bi-x-lg"></i>
            </button>

            <div class="modal-single-flow">
              <!-- SECCIÓN 1: DETALLES DE LOS TOURS INCLUIDOS -->
              <div class="custom-modal-info p-4 p-md-5" style="background-color: #FFFFFF !important; color: #147E79 !important;">
                <div class="mb-4">
                  <div class="d-flex flex-wrap gap-2 mb-2">
                    <span v-if="selectedPackage.badgeText" class="badge fw-bold px-3 py-1 text-uppercase" style="font-size: 0.72rem; letter-spacing: 0.1em; background-color: #CFE6E3; color: #0D5B57;">
                      {{ selectedPackage.badgeText }}
                    </span>
                    <span class="badge fw-bold px-3 py-1 text-uppercase" style="font-size: 0.72rem; background-color: #147E79; color: #FFFFFF;">
                      Combo Multitour
                    </span>
                  </div>
                  <h2 class="display-6 fw-bold mb-2 font-serif" style="color: #0D5B57 !important;">{{ selectedPackage.title }}</h2>
                  <p class="lead fw-normal mb-3" style="font-size: 1.05rem; color: #4C4C4C !important;">{{ selectedPackage.description }}</p>

                  <!-- BANNER DE AHORRO DESTACADO -->
                  <div class="p-3 rounded-4 d-flex align-items-center gap-3 mb-4" style="background: rgba(207, 230, 227, 0.35); border: 1px solid rgba(20, 126, 121, 0.25);">
                    <i class="bi bi-piggy-bank-fill fs-2" style="color: #147E79;"></i>
                    <div>
                      <div class="fw-bold mb-0" style="color: #0D5B57;">¡Ahorras {{ formatCurrency(totalSavingsCLP) }} en total!</div>
                      <div class="small" style="color: #4C4C4C;">Tarifa combinada preferencial para {{ modalPax }} {{ modalPax === 1 ? 'persona' : 'personas' }}.</div>
                    </div>
                  </div>
                </div>

                <!-- LISTA DETALLADA DE TOURS INCLUIDOS -->
                <h4 class="h5 fw-bold mb-3 d-flex align-items-center font-serif" style="color: #0D5B57 !important;">
                  <i class="bi bi-card-checklist me-2" style="color: #147E79;"></i>
                  Detalle de los {{ selectedPackage.includedTourIds.length }} Tours Incluidos:
                </h4>

                <div class="d-flex flex-column gap-3 mb-4">
                  <div
                    v-for="(tourId, idx) in selectedPackage.includedTourIds"
                    :key="tourId"
                    class="pkg-included-tour-card p-3 rounded-4 border cursor-pointer"
                    :class="{ 'is-expanded': expandedTourIds[tourId] }"
                    role="button"
                    tabindex="0"
                    :aria-expanded="Boolean(expandedTourIds[tourId])"
                    @click="toggleTourDetails(tourId)"
                    @keydown.enter.prevent="toggleTourDetails(tourId)"
                    @keydown.space.prevent="toggleTourDetails(tourId)"
                  >
                    <div class="d-flex flex-column flex-sm-row gap-3 align-items-start">
                      <div class="flex-shrink-0 rounded-3 overflow-hidden" style="width: 100px; height: 80px;">
                        <img
                          :src="getTourById(tourId)?.coverImage?.url || selectedPackage.imageUrl"
                          :alt="getTourById(tourId)?.title || tourId"
                          class="w-100 h-100 object-fit-cover"
                        >
                      </div>

                      <div class="flex-grow-1 w-100">
                        <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                          <span class="badge fw-bold px-2 py-0 small" style="font-size: 0.68rem; background-color: #CFE6E3; color: #0D5B57;">
                            Tour #{{ idx + 1 }}
                          </span>
                          <span class="fw-bold small" style="color: #147E79;">
                            Valor regular: {{ formatCurrency(getTourById(tourId)?.pricing.basePrice || 0) }}
                          </span>
                        </div>
                        <h5 class="h6 fw-bold mb-1" style="color: #1C1C1E !important;">
                          {{ getTourById(tourId)?.title || tourId }}
                        </h5>
                        <p
                          class="small mb-2"
                          :class="{ 'pkg-tour-summary': !expandedTourIds[tourId] }"
                          style="font-size: 0.82rem; color: #4C4C4C !important;"
                        >
                          {{ expandedTourIds[tourId] ? (getTourById(tourId)?.description || getTourById(tourId)?.summary) : (getTourById(tourId)?.summary || getTourById(tourId)?.description || 'Experiencia guiada con traslados y equipamiento.') }}
                        </p>

                        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
                          <span v-if="getTourById(tourId)?.duration" class="badge bg-light text-dark border px-2 py-1" style="font-size: 0.68rem;">
                            <i class="bi bi-clock me-1" style="color: #147E79;"></i>{{ getTourById(tourId)?.duration.value }} {{ getTourById(tourId)?.duration.unit === 'hours' ? 'horas' : 'días' }}
                          </span>
                          <span class="d-inline-flex align-items-center gap-1 fw-semibold small" style="font-size: 0.78rem; color: #0D5B57;">
                            <span>{{ expandedTourIds[tourId] ? 'Ocultar detalles' : 'Ver detalles del tour' }}</span>
                            <ChevronDown
                              :size="15"
                              :stroke-width="2"
                              class="pkg-tour-chevron"
                              :class="{ 'is-rotated': expandedTourIds[tourId] }"
                              aria-hidden="true"
                            />
                          </span>
                        </div>
                      </div>
                    </div>

                    <!-- Detalle expandible del tour -->
                    <div
                      v-if="expandedTourIds[tourId] && getTourById(tourId)"
                      class="mt-3 pt-3 border-top"
                      style="border-color: rgba(20, 126, 121, 0.16) !important;"
                      @click.stop
                    >
                      <div class="row g-2 mb-3 small" style="color: #364B49;">
                        <div v-if="getTourById(tourId)?.meetingPoint" class="col-12 col-sm-6">
                          <strong class="d-block" style="color: #0D5B57; font-size: 0.76rem;">Punto de encuentro</strong>
                          <span style="font-size: 0.8rem;">{{ getTourById(tourId)?.meetingPoint }}</span>
                        </div>
                        <div v-if="getTourById(tourId)?.languages?.length" class="col-12 col-sm-6">
                          <strong class="d-block" style="color: #0D5B57; font-size: 0.76rem;">Idiomas</strong>
                          <span style="font-size: 0.8rem;">{{ getTourById(tourId)?.languages.join(', ') }}</span>
                        </div>
                      </div>

                      <div v-if="getTourById(tourId)?.included?.length" class="mb-3">
                        <strong class="d-block mb-1" style="color: #0D5B57; font-size: 0.78rem;">Qué incluye</strong>
                        <ul class="list-unstyled mb-0 row g-1">
                          <li
                            v-for="inc in getTourById(tourId)?.included.slice(0, 6)"
                            :key="inc"
                            class="col-12 col-sm-6 d-flex align-items-start gap-1 small"
                            style="font-size: 0.78rem; color: #2D3D3B;"
                          >
                            <Check :size="13" :stroke-width="2.2" class="flex-shrink-0 mt-1 text-brand-teal" aria-hidden="true" />
                            <span>{{ inc }}</span>
                          </li>
                        </ul>
                      </div>

                      <div v-if="getTourById(tourId)?.itinerary?.length" class="mb-3">
                        <strong class="d-block mb-1" style="color: #0D5B57; font-size: 0.78rem;">Itinerario</strong>
                        <ul class="list-unstyled mb-0 d-flex flex-column gap-1">
                          <li
                            v-for="step in getTourById(tourId)?.itinerary.slice(0, 5)"
                            :key="`${step.dayOrTime}-${step.title}`"
                            class="small"
                            style="font-size: 0.78rem; color: #2D3D3B;"
                          >
                            <span class="fw-semibold" style="color: #147E79;">{{ step.dayOrTime }}</span>
                            <span class="mx-1">·</span>
                            <span>{{ step.title }}</span>
                          </li>
                        </ul>
                      </div>

                      <div class="d-flex justify-content-end">
                        <router-link
                          :to="`/experiencias/${getTourById(tourId)!.slug}`"
                          class="pkg-text-link d-inline-flex align-items-center gap-1 text-decoration-none"
                          style="font-size: 0.8rem;"
                          @click="closePackageModal"
                        >
                          <span>Ver ficha completa del tour</span>
                          <ArrowRight :size="14" :stroke-width="1.8" aria-hidden="true" />
                        </router-link>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Garantías y Beneficios -->
                <div class="p-3 rounded-4" style="background: rgba(20, 126, 121, 0.06);">
                  <div class="row g-2 text-dark small">
                    <div class="col-sm-6 d-flex align-items-center gap-2">
                      <i class="bi bi-shield-check text-success fs-5"></i>
                      <span><strong>Fechas Flexibles:</strong> Coordina los días de cada tour con tu asesor.</span>
                    </div>
                    <div class="col-sm-6 d-flex align-items-center gap-2">
                      <i class="bi bi-calendar-check text-success fs-5"></i>
                      <span><strong>Vigencia 6 meses:</strong> Tienes hasta medio año para completar los tours.</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- COLUMNA INFERIOR: SIDEBAR DE RESERVA DIRECTA -->
              <div class="custom-modal-sidebar p-4 p-md-5" style="background-color: #0D5B57 !important; color: #FFFFFF !important;">
                <div>
                  <span class="badge fw-bold px-3 py-1 mb-2 text-uppercase" style="font-size: 0.72rem; letter-spacing: 0.1em; background-color: #CFE6E3; color: #0D5B57;">
                    Reserva de Paquete
                  </span>
                  <h3 class="font-serif fw-bold display-6 mb-3 text-white" style="color: #FFFFFF !important;">Configura tu Viaje</h3>

                  <div class="row g-3 g-md-4 mb-4 align-items-stretch">
                    <div class="col-md-6 d-flex flex-column gap-3">
                      <div class="p-3 rounded-4" style="background-color: #1E4B48; border: 1px solid rgba(207, 230, 227, 0.3);">
                        <label class="form-label small fw-bold text-white mb-1 d-flex align-items-center" style="color: #FFFFFF !important;">
                          <i class="bi bi-calendar-event me-2" style="color: #CFE6E3;"></i>Fecha Estimada de Inicio
                        </label>
                        <input
                          v-model="modalDate"
                          type="date"
                          :min="todayDate"
                          class="form-control text-white fw-bold"
                          style="background-color: #1B4441; border-color: rgba(207, 230, 227, 0.4); color: #FFFFFF !important;"
                          required
                        >
                        <span class="small opacity-75 d-block mt-2" style="font-size: 0.72rem; color: #CFE6E3 !important;">* La fecha de cada excursión la coordinamos según el clima.</span>
                      </div>

                      <div class="p-3 rounded-4" style="background-color: #1E4B48; border: 1px solid rgba(207, 230, 227, 0.3);">
                        <label class="form-label small fw-bold text-white mb-2 d-flex justify-content-between align-items-center" style="color: #FFFFFF !important;">
                          <span><i class="bi bi-people-fill me-2" style="color: #CFE6E3;"></i>Número de Pasajeros</span>
                          <span class="badge fw-bold" style="background-color: #CFE6E3; color: #0D5B57;">{{ modalPax }} {{ modalPax === 1 ? 'persona' : 'personas' }}</span>
                        </label>
                        <div class="d-flex align-items-center justify-content-between gap-2">
                          <button
                            type="button"
                            class="btn btn-outline-light rounded-circle fw-bold d-flex align-items-center justify-content-center shadow-sm"
                            style="width: 44px; height: 44px;"
                            @click="decrementPax"
                            :disabled="modalPax <= 1"
                            aria-label="Reducir pasajeros"
                          >
                            <i class="bi bi-dash fs-5"></i>
                          </button>
                          <div class="text-center flex-grow-1">
                            <span class="fs-2 fw-bold text-white lh-1">{{ modalPax }}</span>
                            <span class="d-block small text-white text-opacity-75" style="font-size: 0.75rem;">{{ modalPax === 1 ? 'viajero' : 'viajeros' }}</span>
                          </div>
                          <button
                            type="button"
                            class="btn btn-outline-light rounded-circle fw-bold d-flex align-items-center justify-content-center shadow-sm"
                            style="width: 44px; height: 44px;"
                            @click="incrementPax"
                            aria-label="Aumentar pasajeros"
                          >
                            <i class="bi bi-plus fs-5"></i>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div class="col-md-6">
                      <div class="price-box-card rounded-4 p-4 shadow-sm h-100 d-flex flex-column justify-content-between" style="background-color: #1E4B48; border: 1px solid rgba(207, 230, 227, 0.35);">
                        <div>
                          <div class="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom border-white border-opacity-25">
                            <span class="small text-white fw-semibold">Tarifa Combo por persona</span>
                            <span class="fw-bold text-white">{{ formatCurrency(selectedPackage.bundlePrice, 'CLP') }}</span>
                          </div>
                          <div class="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom border-white border-opacity-25">
                            <span class="small text-white fw-semibold">Cantidad de viajeros</span>
                            <span class="fw-bold" style="color: #CFE6E3;">× {{ modalPax }}</span>
                          </div>
                          <div class="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom border-white border-opacity-25">
                            <span class="small text-white opacity-75">Ahorro total combo</span>
                            <span class="badge fw-bold" style="background-color: #CFE6E3; color: #0D5B57;">- {{ formatCurrency(totalSavingsCLP, 'CLP') }}</span>
                          </div>
                        </div>

                        <div class="d-flex justify-content-between align-items-end mt-3 pt-2 border-top border-white border-opacity-25">
                          <div>
                            <span class="d-block text-white small text-uppercase tracking-wide fw-bold" style="font-size: 0.72rem;">Total a Pagar</span>
                            <span class="fw-bold text-white fs-2 lh-1">{{ formatCurrency(totalModalPriceCLP, 'CLP') }}</span>
                          </div>
                          <div class="text-end">
                            <span class="d-block small text-white fw-semibold" style="font-size: 0.78rem;">USD {{ formatCurrency(totalModalPriceUSD, 'USD') }}</span>
                            <span class="d-block small fw-bold" style="font-size: 0.78rem; color: #CFE6E3;">BRL {{ formatCurrency(totalModalPriceBRL, 'BRL') }}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- ACCIONES DE COMPRA -->
                <div class="d-flex flex-column gap-3">
                  <button class="btn btn-outline-accent w-100 py-3 fw-bold fs-6 d-flex align-items-center justify-content-center gap-2 shadow-sm bg-transparent" @click="addToCartAction">
                    <i class="bi bi-cart-plus-fill fs-5"></i> Agregar Paquete al Carrito
                  </button>
                  <button type="button" class="btn btn-primary w-100 py-2 px-3 fw-bold fs-6 d-flex align-items-center justify-content-center gap-2 shadow rounded-pill" @click="goToWebpay">
                    <span class="text-white">Pagar con</span>
                    <img src="/webpay-logo-transparent.png" alt="Webpay.cl Transbank" style="height: 28px; width: auto; object-fit: contain;" />
                  </button>
                  <button
                    class="btn btn-whatsapp-custom w-100 py-3 px-4 fw-bold fs-6 d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-pill"
                    style="background: linear-gradient(135deg, #178F89 0%, #0F736E 100%); border: 1px solid rgba(207, 230, 227, 0.5);"
                    @click="goToWhatsApp"
                  >
                    <i class="bi bi-whatsapp fs-5" aria-hidden="true"></i>
                    <span>Reservar vía Transferencia</span>
                  </button>
                  <div class="d-flex align-items-center justify-content-center gap-2 text-white small mt-1 fw-medium">
                    <i class="bi bi-shield-lock-fill" style="color: #CFE6E3;"></i>
                    <span>Transacción protegida por cifrado SSL 256-bit</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </section>
</template>

<style scoped lang="scss">
.max-w-700 {
  max-width: 700px;
}

.cursor-pointer {
  cursor: pointer;
}

.package-editorial-card {
  background-color: #FFFFFF;
  border: 1px solid rgba(13, 91, 87, 0.14);
  border-radius: 18px;
  overflow: hidden;
  color: inherit;
  box-shadow: 0 10px 28px -16px rgba(9, 47, 45, 0.18);
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.22s ease, box-shadow 0.28s cubic-bezier(0.22, 1, 0.36, 1);

  .package-img {
    display: block;
    transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1);
  }

  &:hover {
    transform: translateY(-4px);
    border-color: rgba(13, 91, 87, 0.36);
    box-shadow: 0 22px 44px -18px rgba(9, 47, 45, 0.24);

    .package-img {
      transform: scale(1.04);
    }

    .pkg-text-link {
      color: #1D4B48;
    }

    .cta-arrow {
      transform: translate(2px, -2px);
    }
  }

  @media (max-width: 767.98px) {
    border-radius: 14px;
  }
}

.package-media {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  flex-shrink: 0;
  background-color: #DCECE9;

  &.package-media--split {
    @media (min-width: 992px) {
      width: 46%;
      aspect-ratio: auto;
      min-height: 320px;
    }
  }
}

.pkg-meta-line {
  font-family: var(--font-sans);
  font-size: 0.8125rem;
  font-weight: 500;
  color: #0D5B57;
}

.meta-dot {
  color: rgba(13, 91, 87, 0.45);
}

.pkg-title {
  font-family: var(--font-display);
  font-size: 1.55rem;
  font-weight: 600;
  color: #0F1C1B;
  line-height: 1.15;
  letter-spacing: -0.015em;
}

.pkg-desc {
  font-size: 0.9375rem;
  color: #464B4A;
  line-height: 1.62;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pkg-included-list {
  border-top: 1px solid rgba(13, 91, 87, 0.12);
}

.pkg-included-label {
  font-size: 0.8125rem;
  font-weight: 600;
  color: #0D5B57;
}

.pkg-included-item {
  font-size: 0.82rem;
  color: #364B49;
}

.text-brand-teal {
  color: #147E79;
}

.pkg-footer-border {
  margin-top: 1.15rem;
  border-top: 1px solid rgba(13, 91, 87, 0.12);
}

.pkg-original-price {
  font-size: 0.8125rem;
  color: #555D5B;
}

.pkg-savings-text {
  color: #0D5B57;
  font-size: 0.78rem;
  font-weight: 600;
}

.pkg-bundle-price {
  font-family: var(--font-sans);
  font-size: 1.15rem;
  font-weight: 700;
  color: #1D4B48;
  line-height: 1.1;
}

.pkg-per-pax {
  font-size: 0.78rem;
  color: #555D5B;
  font-weight: 500;
}

.pkg-text-link {
  color: #0D5B57;
  font-family: var(--font-sans);
  font-size: 0.875rem;
  font-weight: 600;
  border-bottom: 1px solid rgba(13, 91, 87, 0.35);
  padding-bottom: 2px;
  white-space: nowrap;
  transition: color 0.2s ease, border-color 0.2s ease;

  .cta-arrow {
    transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

.pkg-tour-summary {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pkg-included-tour-card {
  background: #F6FAF9;
  border-color: rgba(20, 126, 121, 0.16) !important;
  transition: border-color 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease;

  &:hover {
    border-color: rgba(20, 126, 121, 0.36) !important;
  }

  &.is-expanded {
    background: #FFFFFF;
    border-color: rgba(20, 126, 121, 0.4) !important;
    box-shadow: 0 10px 24px -14px rgba(8, 52, 50, 0.2);
  }
}

.pkg-tour-chevron {
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);

  &.is-rotated {
    transform: rotate(180deg);
  }
}

.packages-carousel-track {
  display: flex;
  gap: 0.85rem;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scroll-behavior: smooth;
  padding: 0.25rem 9% 0.75rem;
  scrollbar-width: none;
  -ms-overflow-style: none;

  @media (min-width: 768px) {
    gap: 1.25rem;
    padding: 0.25rem 0.125rem 0.75rem;
  }

  &::-webkit-scrollbar {
    display: none;
  }
}

.packages-carousel-item {
  flex: 0 0 82%;
  scroll-snap-align: center;

  @media (min-width: 576px) {
    flex: 0 0 72%;
  }

  @media (min-width: 768px) {
    flex: 0 0 calc(50% - 0.625rem);
    scroll-snap-align: start;
  }

  @media (min-width: 992px) {
    flex: 0 0 calc(33.3333% - 0.85rem);

    &.packages-carousel-item--two {
      flex: 0 0 calc(50% - 0.625rem);
    }
  }
}

.pkg-carousel-btn {
  width: 38px;
  height: 38px;
  border-radius: 999px;
  border: 1px solid rgba(20, 126, 121, 0.24);
  background-color: #F6FAF9;
  color: #0D5B57;
  box-shadow: 0 6px 16px -8px rgba(8, 52, 50, 0.22);
  transition: background-color 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s ease;

  &:hover {
    background-color: #D5E8E5;
    border-color: rgba(20, 126, 121, 0.45);
  }

  &:active {
    transform: scale(0.94);
  }
}

.pkg-carousel-dot {
  width: 8px;
  height: 8px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background-color: rgba(20, 126, 121, 0.26);
  transition: width 0.25s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.25s ease;

  &.is-active {
    width: 24px;
    background-color: #147E79;
  }
}
</style>

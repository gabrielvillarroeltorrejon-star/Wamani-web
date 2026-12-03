<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import HomeHero from '@/widgets/home-hero/HomeHero.vue';
import HomeServices from '@/widgets/home-services/HomeServices.vue';
import HomeTransport from '@/widgets/home-transport/HomeTransport.vue';
import HomeDestinations from '@/widgets/home-destinations/HomeDestinations.vue';
import HomeGallery from '@/widgets/home-gallery/HomeGallery.vue';
import HomePackages from '@/widgets/home-packages/HomePackages.vue';
import ReviewsCarousel from '@/widgets/reviews/ReviewsCarousel.vue';
import W3DCoverflowSlider from '@/shared/ui/W3DCoverflowSlider.vue';
import { useContentStore } from '@/shared/stores/contentStore';

const contentStore = useContentStore();

const featuredExperiences = computed(() => contentStore.experiences.slice(0, 9));
const reviewsSectionRef = ref<HTMLElement | null>(null);
const elfsightHostRef = ref<HTMLElement | null>(null);
const useFallbackReviews = ref(false);

let reviewsObserver: IntersectionObserver | null = null;
let elfsightCheckTimer: ReturnType<typeof setTimeout> | null = null;

const loadElfsightWidget = () => {
  if (!contentStore.content.home.reviews.elfsightWidgetId) {
    useFallbackReviews.value = true;
    return;
  }

  if (!document.getElementById('elfsight-platform-script')) {
    const script = document.createElement('script');
    script.id = 'elfsight-platform-script';
    script.src = 'https://elfsightcdn.com/platform.js';
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      useFallbackReviews.value = true;
    };
    document.head.appendChild(script);
  }

  // Fallback automático si bloqueador/ITP impide hidratar Elfsight en 3.5s
  elfsightCheckTimer = setTimeout(() => {
    const el = elfsightHostRef.value;
    if (!el || el.children.length === 0 || el.offsetHeight < 40) {
      useFallbackReviews.value = true;
    }
  }, 3500);
};

onMounted(() => {
  if (!contentStore.content.home.reviews.elfsightWidgetId) {
    useFallbackReviews.value = true;
    return;
  }

  if (typeof IntersectionObserver !== 'undefined' && reviewsSectionRef.value) {
    reviewsObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadElfsightWidget();
          reviewsObserver?.disconnect();
          reviewsObserver = null;
        }
      },
      { rootMargin: '400px 0px' }
    );
    reviewsObserver.observe(reviewsSectionRef.value);
  } else {
    loadElfsightWidget();
  }
});

onUnmounted(() => {
  reviewsObserver?.disconnect();
  if (elfsightCheckTimer) clearTimeout(elfsightCheckTimer);
});
</script>

<template>
  <div>
    <!-- 1. Hero Principal -->
    <HomeHero />

    <!-- Franja de Confianza Oficial (CRO) -->
    <section aria-label="Garantías y acreditaciones oficiales" class="trust-strip py-3 border-bottom border-light border-opacity-10">
      <div class="container">
        <div class="row g-2 justify-content-center align-items-center text-center small fw-semibold" style="color: #F7F4EC;">
          <div class="col-6 col-md-3 d-flex align-items-center justify-content-center gap-2">
            <i class="bi bi-patch-check-fill text-accent" aria-hidden="true"></i>
            <span>Registro SERNATUR N° {{ contentStore.content.legal.sernaturRegistry }}</span>
          </div>
          <div class="col-6 col-md-3 d-flex align-items-center justify-content-center gap-2">
            <i class="bi bi-credit-card-2-front-fill text-accent" aria-hidden="true"></i>
            <span>Pago Seguro Webpay Plus</span>
          </div>
          <div class="col-6 col-md-3 d-flex align-items-center justify-content-center gap-2">
            <i class="bi bi-calendar-check-fill text-accent" aria-hidden="true"></i>
            <span>Cancelación Gratuita 48h</span>
          </div>
          <div class="col-6 col-md-3 d-flex align-items-center justify-content-center gap-2">
            <i class="bi bi-award-fill text-accent" aria-hidden="true"></i>
            <span>Guías Certificados</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 2. TOURS DESTACADOS (SLIDER 3D COVERFLOW) -->
    <section class="featured-3d-section py-4 px-2 px-md-4">
      <div class="container-fluid px-lg-4">
        <W3DCoverflowSlider :experiences="featuredExperiences" />
      </div>
    </section>

    <!-- 3. Nuestros Servicios -->
    <HomeServices />

    <!-- 3.5. Transporte Exclusivo & Traslados -->
    <HomeTransport />

    <!-- 4. Buscador y Destinos -->
    <HomeDestinations />

    <!-- 4.5. Paquetes Promocionales -->
    <HomePackages />

    <!-- 4.8. Galería Visual de Expediciones -->
    <HomeGallery />

    <!-- 5. Opiniones y Social Proof -->
    <section id="opiniones" ref="reviewsSectionRef" class="py-5">
      <div class="container py-5" style="max-width: 1100px;">
        <div class="text-center mb-5">
          <h2 class="display-4 font-brush fw-bold mb-3 text-white" style="font-family: 'Caveat', cursive !important;">{{ contentStore.content.home.reviews.title }}</h2>
          <p class="lead fw-medium max-w-700 mx-auto" style="font-size: 1.15rem; color: #FAFAFA !important;">
            {{ contentStore.content.home.reviews.description }}
          </p>
        </div>

        <!-- Elfsight TripAdvisor Reviews Widget con reserva de altura (CLS) y fallback automático -->
        <div
          v-if="contentStore.content.home.reviews.elfsightWidgetId && !useFallbackReviews"
          class="elfsight-widget-wrapper mb-4"
          style="min-height: 420px;"
        >
          <div
            ref="elfsightHostRef"
            :key="contentStore.content.home.reviews.elfsightWidgetId"
            :class="'elfsight-app-' + contentStore.content.home.reviews.elfsightWidgetId"
            data-elfsight-app-lazy
          ></div>
        </div>
        <ReviewsCarousel v-else />
      </div>
    </section>
  </div>
</template>

<style scoped>
.max-w-700 {
  max-width: 700px;
}
.trust-strip {
  background-color: #0B4B48;
}
.text-accent {
  color: #E7DCC3;
}
</style>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import HomeHero from '@/widgets/home-hero/HomeHero.vue';
import HomeFeaturedCatalog from '@/widgets/home-featured/HomeFeaturedCatalog.vue';
import HomeDestinations from '@/widgets/home-destinations/HomeDestinations.vue';
import HomePackages from '@/widgets/home-packages/HomePackages.vue';
import HomeServices from '@/widgets/home-services/HomeServices.vue';
import HomeTransport from '@/widgets/home-transport/HomeTransport.vue';
import HomeGallery from '@/widgets/home-gallery/HomeGallery.vue';
import ReviewsCarousel from '@/widgets/reviews/ReviewsCarousel.vue';
import { useContentStore } from '@/shared/stores/contentStore';

const contentStore = useContentStore();

const reviewsSectionRef = ref<HTMLElement | null>(null);
const useFallbackReviews = ref(false);

let reviewsObserver: IntersectionObserver | null = null;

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
      { rootMargin: '600px 0px' }
    );
    reviewsObserver.observe(reviewsSectionRef.value);
  } else {
    loadElfsightWidget();
  }
});

onUnmounted(() => {
  reviewsObserver?.disconnect();
});
</script>

<template>
  <div>
    <!-- 1. Hero Cinematográfico -->
    <HomeHero />

    <!-- 2. Vitrina Directa del Catálogo de Experiencias (Blanco Andino) -->
    <HomeFeaturedCatalog />

    <!-- 3. Territorios / Destinos Emblemáticos (Arena Suave) -->
    <HomeDestinations />

    <!-- 4. Paquetes & Combos de Expedición (Blanco Andino) -->
    <HomePackages />

    <!-- 5. Nuestros Servicios (Arena Suave) -->
    <HomeServices />

    <!-- 6. Transporte Exclusivo & Traslados (Blanco Andino) -->
    <HomeTransport />

    <!-- 7. Galería Visual de Expediciones (Arena Suave) -->
    <HomeGallery />

    <!-- 8. Opiniones y Social Proof (Cierre limpio hacia MountainDivider) -->
    <section id="opiniones" ref="reviewsSectionRef" class="editorial-section-closing py-4 py-lg-5">
      <div class="container py-2 py-lg-3" style="max-width: 1120px;">
        <div class="text-center mb-5">
          <h2 class="editorial-heading display-5 mb-3">
            {{ contentStore.content.home.reviews.title }}
          </h2>
          <p class="editorial-lead max-w-700 mx-auto mb-0">
            {{ contentStore.content.home.reviews.description }}
          </p>
        </div>

        <!-- Elfsight TripAdvisor Reviews Widget con reserva de altura (CLS) -->
        <div
          v-if="contentStore.content.home.reviews.elfsightWidgetId && !useFallbackReviews"
          class="elfsight-widget-wrapper mb-2"
          style="min-height: 420px;"
        >
          <div
            :key="contentStore.content.home.reviews.elfsightWidgetId"
            :class="'elfsight-app-' + contentStore.content.home.reviews.elfsightWidgetId"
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
</style>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-vue-next';
import { useContentStore } from '@/shared/stores/contentStore';
import { useEditorialReveal } from '@/shared/composables/useEditorialReveal';

const contentStore = useContentStore();

const galleryHeader = computed(() => {
  return (
    contentStore.content.home.gallerySection || {
      badge: 'FOTOGRAFÍA & PAISAJES',
      title: 'Galería Visual de Expediciones',
      description:
        'Postales reales capturadas por nuestros guías y viajeros en la cordillera, valles vitivinícolas y costa central de Chile.'
    }
  );
});

const gallerySectionRef = ref<HTMLElement | null>(null);
const carouselRef = ref<HTMLElement | null>(null);
useEditorialReveal(gallerySectionRef);

let autoScrollTimer: ReturnType<typeof setInterval> | null = null;
let galleryObserver: IntersectionObserver | null = null;
const isHovered = ref(false);
const isVisibleInViewport = ref(true);

const startAutoScroll = () => {
  stopAutoScroll();
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  autoScrollTimer = setInterval(() => {
    if (!carouselRef.value || isHovered.value || !isVisibleInViewport.value || document.hidden) return;
    const el = carouselRef.value;
    const scrollStep = 380;

    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 15) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      el.scrollBy({ left: scrollStep, behavior: 'smooth' });
    }
  }, 4500);
};

const stopAutoScroll = () => {
  if (autoScrollTimer) {
    clearInterval(autoScrollTimer);
    autoScrollTimer = null;
  }
};

const scrollCarousel = (direction: 'left' | 'right') => {
  if (!carouselRef.value) return;
  const el = carouselRef.value;
  const scrollStep = 380;
  if (direction === 'left') {
    if (el.scrollLeft <= 10) {
      el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
    } else {
      el.scrollBy({ left: -scrollStep, behavior: 'smooth' });
    }
  } else {
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 15) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      el.scrollBy({ left: scrollStep, behavior: 'smooth' });
    }
  }
};

const handleMouseEnter = () => {
  isHovered.value = true;
};

const handleMouseLeave = () => {
  isHovered.value = false;
};

onMounted(() => {
  startAutoScroll();
  if (typeof IntersectionObserver !== 'undefined' && gallerySectionRef.value) {
    galleryObserver = new IntersectionObserver(
      (entries) => {
        isVisibleInViewport.value = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.1 }
    );
    galleryObserver.observe(gallerySectionRef.value);
  }
});

onUnmounted(() => {
  stopAutoScroll();
  galleryObserver?.disconnect();
});
</script>

<template>
  <section
    id="galeria"
    ref="gallerySectionRef"
    class="home-gallery-section editorial-section-sand py-4 py-lg-5 position-relative overflow-hidden"
  >
    <div class="container py-2 py-lg-3">
      <!-- ENCABEZADO DIRECTO EN H2 -->
      <div class="text-center mb-5" data-reveal>
        <h2 class="editorial-heading display-5 mb-3">
          {{ galleryHeader.title }}
        </h2>
        <p class="editorial-lead max-w-700 mx-auto mb-0">
          {{ galleryHeader.description }}
        </p>
      </div>

      <!-- CARRUSEL HORIZONTAL EDITORIAL -->
      <div
        class="gallery-carousel-wrapper position-relative"
        @mouseenter="handleMouseEnter"
        @mouseleave="handleMouseLeave"
        @touchstart.passive="handleMouseEnter"
        @touchend="handleMouseLeave"
      >
        <button
          type="button"
          class="gallery-nav-btn prev-btn shadow-sm"
          @click="scrollCarousel('left')"
          aria-label="Fotografía anterior"
        >
          <ChevronLeft :size="20" :stroke-width="1.8" aria-hidden="true" />
        </button>

        <div ref="carouselRef" class="gallery-carousel-track d-flex gap-4 py-2 px-1">
          <div
            v-for="(img, idx) in contentStore.galleryImages"
            :key="img.id || idx"
            class="gallery-card-item flex-shrink-0"
          >
            <!-- TARJETA FIJA / NO CLICKEABLE (Título y descripción completos) -->
            <div class="gallery-card editorial-card overflow-hidden position-relative d-flex flex-column">
              <div class="gallery-img-frame position-relative overflow-hidden">
                <img
                  :src="img.url"
                  :alt="img.title"
                  width="360"
                  height="280"
                  class="gallery-card-img w-100 h-100 object-fit-cover"
                  loading="lazy"
                  decoding="async"
                >
              </div>

              <div class="gallery-card-body p-4 d-flex flex-column justify-content-start flex-grow-1">
                <h3 class="h5 fw-semibold mb-2 gallery-title">
                  {{ img.title }}
                </h3>
                <p v-if="img.caption" class="gallery-caption mb-0 lh-base">
                  {{ img.caption }}
                </p>
              </div>
            </div>
          </div>

          <div v-if="contentStore.galleryImages.length === 0" class="w-100 text-center py-5">
            <ImageIcon :size="36" :stroke-width="1.4" class="mb-3 text-brand-teal" aria-hidden="true" />
            <p class="editorial-lead mb-0">
              Aún no hay fotografías publicadas en la galería oficial.
            </p>
          </div>
        </div>

        <button
          type="button"
          class="gallery-nav-btn next-btn shadow-sm"
          @click="scrollCarousel('right')"
          aria-label="Siguiente fotografía"
        >
          <ChevronRight :size="20" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.max-w-700 {
  max-width: 700px;
}

.text-brand-teal {
  color: #147E79;
}

.gallery-carousel-wrapper {
  position: relative;
  width: 100%;
}

.gallery-carousel-track {
  overflow-x: auto;
  scroll-behavior: smooth;
  scroll-snap-type: x mandatory;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.gallery-card-item {
  scroll-snap-align: start;
  width: 360px;
  max-width: 85vw;
}

/* TARJETA FIJA / NO CLICKEABLE */
.gallery-card {
  min-height: 430px;
  height: 100%;
  background-color: #FFFFFF;
  cursor: default;
  user-select: none;
}

.gallery-img-frame {
  height: 270px;
  flex-shrink: 0;
}

.gallery-card-img {
  display: block;
}

.gallery-card-body {
  background-color: #FFFFFF;
}

.gallery-title {
  font-family: var(--font-display) !important;
  color: #1C1C1E !important;
  font-size: 1.28rem;
  font-weight: 700;
  line-height: 1.22;
  word-wrap: break-word;
}

.gallery-caption {
  color: #4C4C4C !important;
  font-size: 0.86rem;
  line-height: 1.55;
  word-wrap: break-word;
  white-space: normal;
}

.gallery-nav-btn {
  position: absolute;
  top: 40%;
  transform: translateY(-50%);
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: rgba(246, 250, 249, 0.94);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(20, 126, 121, 0.25);
  color: #0D5B57;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 10;
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.22s ease, color 0.22s ease, box-shadow 0.22s ease;

  &:hover {
    background: #0D5B57;
    color: #F6FAF9;
    border-color: #0D5B57;
    transform: translateY(-50%) scale(1.06);
    box-shadow: 0 10px 24px rgba(9, 47, 45, 0.22);
  }

  &:active {
    transform: translateY(-50%) scale(0.95);
  }

  &.prev-btn {
    left: -18px;
  }

  &.next-btn {
    right: -18px;
  }
}

@media (max-width: 991.98px) {
  .gallery-card-item {
    width: 320px;
  }

  .gallery-nav-btn {
    width: 42px;
    height: 42px;

    &.prev-btn {
      left: 6px;
    }

    &.next-btn {
      right: 6px;
    }
  }
}

@media (max-width: 575.98px) {
  .gallery-card-item {
    width: 290px;
  }
}
</style>

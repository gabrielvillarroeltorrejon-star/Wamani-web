<script setup lang="ts">
import { ref } from 'vue';
import { ArrowRight } from 'lucide-vue-next';
import { useContentStore } from '@/shared/stores/contentStore';
import { useServiceCardSlideshow } from '@/shared/lib/serviceGallery';
import { useEditorialReveal } from '@/shared/composables/useEditorialReveal';
import ServiceDetailModal, { type ServiceModalItem } from '@/widgets/service-modal/ServiceDetailModal.vue';

const contentStore = useContentStore();
const sectionRef = ref<HTMLElement | null>(null);
useEditorialReveal(sectionRef);

const {
  getServiceSlideImages,
  getActiveSlideIndex,
  hoveredCardId
} = useServiceCardSlideshow(() => contentStore.content.home.services.items);

const selectedService = ref<ServiceModalItem | null>(null);

const openModal = (service: ServiceModalItem) => {
  selectedService.value = service;
};

const closeModal = () => {
  selectedService.value = null;
};
</script>

<template>
  <section id="servicios" ref="sectionRef" class="home-services editorial-section-sand py-4 py-lg-5 position-relative">
    <div class="container py-2 py-lg-3">
      <div class="text-center mb-3 mb-lg-4" data-reveal>
        <h2 class="editorial-heading display-5 mb-2">
          {{ contentStore.content.home.services.title }}
        </h2>
        <p class="editorial-lead max-w-700 mx-auto mb-0">
          {{ contentStore.content.home.services.description }}
        </p>
      </div>

      <!-- Fila 1: 3 Tarjetas Superiores -->
      <div class="row g-3 g-lg-4 justify-content-center mb-3 mb-lg-4" data-reveal-group>
        <div
          v-for="service in contentStore.content.home.services.items.slice(0, 3)"
          :key="service.id"
          class="col-12 col-md-6 col-lg-4"
          data-reveal-item
        >
          <div
            class="service-card position-relative overflow-hidden cursor-pointer"
            tabindex="0"
            role="button"
            :aria-label="`Ver detalles de ${service.title}`"
            @mouseenter="hoveredCardId = service.id"
            @mouseleave="hoveredCardId = null"
            @click="openModal(service)"
            @keydown.enter.prevent="openModal(service)"
            @keydown.space.prevent="openModal(service)"
          >
            <div class="card-image-wrapper position-absolute top-0 start-0 w-100 h-100">
              <img
                v-for="(slideUrl, slideIdx) in getServiceSlideImages(service).filter(Boolean)"
                :key="`${service.id}-s-${slideIdx}`"
                :src="slideUrl"
                :alt="service.title"
                width="480"
                height="480"
                loading="lazy"
                decoding="async"
                class="position-absolute top-0 start-0 w-100 h-100 object-fit-cover service-slide-img"
                :class="getActiveSlideIndex(service) === slideIdx ? 'opacity-100' : 'opacity-0'"
              >
              <div class="card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
              <div
                v-if="getServiceSlideImages(service).filter(Boolean).length > 1"
                class="position-absolute top-0 end-0 m-3 z-2 d-flex align-items-center gap-1"
                aria-hidden="true"
              >
                <span
                  v-for="(_, dotIdx) in getServiceSlideImages(service).filter(Boolean)"
                  :key="dotIdx"
                  class="service-slide-dot"
                  :class="{ 'is-active': getActiveSlideIndex(service) === dotIdx }"
                ></span>
              </div>
            </div>
            <div class="card-content position-relative z-2 d-flex flex-column justify-content-end align-items-start text-start h-100 p-4">
              <span class="service-subtitle font-sans mb-1 d-block">
                {{ service.subtitle }}
              </span>
              <h3 class="service-title h3 mb-0">
                {{ service.title }}
              </h3>
              <div class="mt-3 btn-anim">
                <span class="service-more-link d-inline-flex align-items-center gap-2">
                  <span>Ver detalles</span>
                  <ArrowRight :size="14" :stroke-width="1.8" aria-hidden="true" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Fila 2: Tarjetas Adicionales (simétricas para 2, grilla 3xN para 3+) -->
      <div v-if="contentStore.content.home.services.items.length > 3" class="row g-4 justify-content-center" data-reveal-group>
        <div
          v-for="service in contentStore.content.home.services.items.slice(3)"
          :key="service.id"
          :class="
            contentStore.content.home.services.items.slice(3).length === 2
              ? 'col-12 col-md-6 col-lg-6'
              : contentStore.content.home.services.items.slice(3).length === 1
                ? 'col-12 col-md-8 col-lg-6'
                : 'col-12 col-md-6 col-lg-4'
          "
          data-reveal-item
        >
          <div
            class="service-card service-card--wide position-relative overflow-hidden cursor-pointer"
            tabindex="0"
            role="button"
            :aria-label="`Ver detalles de ${service.title}`"
            @mouseenter="hoveredCardId = service.id"
            @mouseleave="hoveredCardId = null"
            @click="openModal(service)"
            @keydown.enter.prevent="openModal(service)"
            @keydown.space.prevent="openModal(service)"
          >
            <div class="card-image-wrapper position-absolute top-0 start-0 w-100 h-100">
              <img
                v-for="(slideUrl, slideIdx) in getServiceSlideImages(service).filter(Boolean)"
                :key="`${service.id}-s-${slideIdx}`"
                :src="slideUrl"
                :alt="service.title"
                width="640"
                height="360"
                loading="lazy"
                decoding="async"
                class="position-absolute top-0 start-0 w-100 h-100 object-fit-cover service-slide-img"
                :class="getActiveSlideIndex(service) === slideIdx ? 'opacity-100' : 'opacity-0'"
              >
              <div class="card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
              <div
                v-if="getServiceSlideImages(service).filter(Boolean).length > 1"
                class="position-absolute top-0 end-0 m-3 z-2 d-flex align-items-center gap-1"
                aria-hidden="true"
              >
                <span
                  v-for="(_, dotIdx) in getServiceSlideImages(service).filter(Boolean)"
                  :key="dotIdx"
                  class="service-slide-dot"
                  :class="{ 'is-active': getActiveSlideIndex(service) === dotIdx }"
                ></span>
              </div>
            </div>
            <div class="card-content position-relative z-2 d-flex flex-column justify-content-end align-items-start text-start h-100 p-4">
              <span class="service-subtitle font-sans mb-1 d-block">
                {{ service.subtitle }}
              </span>
              <h3 class="service-title h3 mb-0">
                {{ service.title }}
              </h3>
              <div class="mt-3 btn-anim">
                <span class="service-more-link d-inline-flex align-items-center gap-2">
                  <span>Ver detalles</span>
                  <ArrowRight :size="14" :stroke-width="1.8" aria-hidden="true" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Enlace directo al catálogo y servicios a medida -->
      <div class="text-center mt-4" data-reveal>
        <router-link
          :to="{ path: '/experiencias', hash: '#servicios' }"
          class="btn-wamani-ghost text-decoration-none"
        >
          <span>{{ contentStore.content.home.services.ctaText || 'Conoce Todos los Formatos & Cotiza a Medida' }}</span>
          <ArrowRight :size="16" :stroke-width="1.7" aria-hidden="true" />
        </router-link>
      </div>
    </div>

    <ServiceDetailModal
      :service="selectedService"
      cta-mode="catalog-and-whatsapp"
      @close="closeModal"
    />
  </section>
</template>

<style scoped lang="scss">
.max-w-700 {
  max-width: 700px;
}

.cursor-pointer {
  cursor: pointer;
}

.service-card {
  min-height: 220px;
  border-radius: 20px;
  background-color: #0D5B57;
  border: 1px solid rgba(20, 126, 121, 0.14);
  box-shadow: 0 12px 32px -14px rgba(9, 47, 45, 0.24);
  transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.38s cubic-bezier(0.22, 1, 0.36, 1);
  display: flex;
  flex-direction: column;

  @media (min-width: 768px) {
    min-height: clamp(210px, 27vh, 275px);
  }

  &.service-card--wide {
    @media (min-width: 992px) {
      min-height: clamp(195px, 24vh, 250px);
    }
  }
}

.card-content {
  flex: 1 1 auto;
}

.service-slide-img {
  transition: opacity 0.8s cubic-bezier(0.22, 1, 0.36, 1), transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
}

.service-slide-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: rgba(246, 250, 249, 0.5);
  transition: width 0.3s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.3s ease;

  &.is-active {
    width: 18px;
    background: #CFE6E3;
  }
}

.card-overlay {
  background: linear-gradient(
    180deg,
    rgba(9, 47, 45, 0.42) 0%,
    rgba(9, 47, 45, 0.5) 48%,
    rgba(9, 47, 45, 0.92) 100%
  );
  transition: background 0.35s ease;
}

.service-subtitle {
  font-size: 0.8125rem;
  font-weight: 500;
  letter-spacing: 0.01em;
  color: #CFE6E3;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}

.service-title {
  font-family: var(--font-display) !important;
  font-weight: 600;
  font-size: 1.75rem;
  line-height: 1.12;
  letter-spacing: -0.01em;
  color: #F6FAF9 !important;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}

.service-more-link {
  font-family: var(--font-sans);
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #CFE6E3;
  border-bottom: 1px solid rgba(207, 230, 227, 0.55);
  padding-bottom: 0.2rem;
}

.btn-anim {
  opacity: 0.9;
  transform: translateY(4px);
  transition: opacity 0.28s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.service-card:hover {
  transform: translateY(-5px);
  box-shadow: 0 22px 44px -14px rgba(9, 47, 45, 0.34);

  .card-image-wrapper img {
    transform: scale(1.05);
  }

  .btn-anim {
    opacity: 1;
    transform: translateY(0);
  }
}

.service-card:active {
  transform: scale(0.98);
}
</style>

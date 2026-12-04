<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useContentStore } from '@/shared/stores/contentStore';
import { useFocusTrap } from '@/shared/lib/useFocusTrap';

export interface ServiceModalItem {
  id: string;
  title: string;
  subtitle: string;
  coverImage: string;
  description: string[];
  targetAudience?: string;
  characteristics: string[];
  gallery: string[];
}

const props = defineProps<{
  service: ServiceModalItem | null;
  ctaMode?: 'catalog-and-whatsapp' | 'whatsapp-only';
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'whatsapp', serviceTitle: string): void;
}>();

const contentStore = useContentStore();
const dialogRef = ref<HTMLElement | null>(null);
const isOpen = computed(() => !!props.service);
const activePreviewImage = ref('');

const closeModal = () => {
  emit('close');
};

watch(
  () => props.service,
  (newService) => {
    activePreviewImage.value = newService?.coverImage || '';
  },
  { immediate: true }
);

watch(isOpen, (open) => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = open ? 'hidden' : '';
  }
});

useFocusTrap(dialogRef, isOpen, closeModal);
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="service"
        class="service-modal-backdrop"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`service-modal-title-${service.id}`"
        @click="closeModal"
      >
        <div
          ref="dialogRef"
          class="service-floating-card text-white shadow-lg"
          @click.stop
        >
          <button
            type="button"
            @click="closeModal"
            class="btn-close-floating shadow-sm"
            aria-label="Cerrar detalle de servicio"
          >
            <i class="bi bi-x-lg" aria-hidden="true"></i>
          </button>

          <div class="card-fixed-header position-relative overflow-hidden">
            <img :src="activePreviewImage || service.coverImage" :alt="service.title" width="580" height="200" class="w-100 h-100 object-fit-cover transition-all">
            <div class="header-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            <div class="position-absolute bottom-0 start-0 p-3 p-sm-4 w-100 pe-5 z-2">
              <span class="font-sans text-uppercase tracking-wider small mb-1 d-block fw-bold" style="color: #E7DCC3; font-size: 0.74rem;">
                {{ service.subtitle }}
              </span>
              <h2 :id="`service-modal-title-${service.id}`" class="font-brush fs-2 mb-0 text-white lh-1" style="font-family: 'Caveat', cursive !important;">
                {{ service.title }}
              </h2>
            </div>
          </div>

          <div class="card-scrollable-body p-3 p-sm-4 custom-scrollbar">
            <div class="mb-3">
              <h3 class="h6 text-uppercase fw-bold mb-2 d-flex align-items-center gap-2" style="letter-spacing: 0.08em; color: #E7DCC3;">
                <i class="bi bi-compass" aria-hidden="true"></i> La Experiencia
              </h3>
              <p v-for="(parrafo, idx) in service.description" :key="idx" class="font-sans text-white lh-base mb-2" style="font-size: 0.92rem;">
                {{ parrafo }}
              </p>
              <div v-if="service.targetAudience" class="p-3 rounded-3 border-start border-3 mt-3 shadow-sm" style="background-color: #0D5B57; border-color: #E7DCC3;">
                <span class="font-sans text-uppercase tracking-wide small mb-1 fw-bold d-block" style="color: #E7DCC3; font-size: 0.72rem;">Dirigido a:</span>
                <p class="font-sans mb-0 text-white small" style="font-size: 0.85rem;">{{ service.targetAudience }}</p>
              </div>
            </div>

            <div class="mb-3 pt-2 border-top border-white border-opacity-25">
              <h3 class="h6 text-uppercase fw-bold mb-2 d-flex align-items-center gap-2" style="letter-spacing: 0.08em; color: #E7DCC3;">
                <i class="bi bi-stars" aria-hidden="true"></i> Características Exclusivas
              </h3>
              <ul class="list-unstyled row g-2 mb-0">
                <li v-for="(char, idx) in service.characteristics" :key="idx" class="col-12 col-sm-6 d-flex align-items-start gap-2">
                  <span class="mt-1 p-1 rounded-circle shadow-sm d-flex align-items-center justify-content-center flex-shrink-0" style="background-color: #0D5B57; border: 1px solid #E7DCC3; color: #E7DCC3; width: 22px; height: 22px; font-size: 0.7rem;" aria-hidden="true">
                    <i class="bi bi-check-lg fw-bold"></i>
                  </span>
                  <span class="font-sans text-white small lh-sm pt-1" style="font-size: 0.84rem;">{{ char }}</span>
                </li>
              </ul>
            </div>

            <div v-if="service.gallery && service.gallery.length > 0" class="mb-3 pt-2 border-top border-white border-opacity-25">
              <h3 class="h6 text-uppercase fw-bold mb-2 d-flex align-items-center gap-2" style="letter-spacing: 0.08em; color: #E7DCC3;">
                <i class="bi bi-images" aria-hidden="true"></i> Galería
              </h3>
              <div class="row g-2">
                <div v-for="(img, idx) in service.gallery" :key="idx" :class="service.gallery.length >= 4 ? 'col-6 col-sm-3' : 'col-4'">
                  <button
                    type="button"
                    class="gallery-img-wrapper w-100 p-0 rounded-3 overflow-hidden shadow-sm position-relative border-0 bg-transparent cursor-pointer transition-all"
                    :style="{
                      height: '90px',
                      outline: (activePreviewImage || service.coverImage) === img ? '2px solid #E7DCC3' : '1px solid rgba(231, 220, 195, 0.3)',
                      outlineOffset: '-1px'
                    }"
                    :aria-label="`Ampliar fotografía ${idx + 1} de ${service.title}`"
                    @click="activePreviewImage = img"
                  >
                    <img :src="img" :alt="`${service.title} fotografía ${idx + 1}`" width="160" height="90" loading="lazy" decoding="async" class="w-100 h-100 object-fit-cover">
                  </button>
                </div>
              </div>
            </div>

            <div class="text-center pt-3 pb-1 d-flex flex-wrap gap-2 justify-content-center">
              <router-link
                v-if="ctaMode !== 'whatsapp-only'"
                to="/experiencias"
                class="btn btn-outline-light rounded-pill px-3 py-2 font-sans small d-inline-flex align-items-center gap-1 text-decoration-none fw-bold"
                @click="closeModal"
              >
                <i class="bi bi-calendar3" aria-hidden="true"></i>
                <span>Ver en Catálogo</span>
              </router-link>
              <a
                v-if="ctaMode !== 'whatsapp-only'"
                :href="`https://wa.me/${contentStore.content.contact.whatsappNumber || '56985673376'}?text=${encodeURIComponent('Hola Wamani Experience, deseo cotizar el servicio: ' + service.title)}`"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn-whatsapp-custom rounded-pill px-4 py-2 font-sans small d-inline-flex align-items-center gap-2 text-decoration-none fw-bold"
              >
                <i class="bi bi-whatsapp" aria-hidden="true"></i>
                <span>Cotizar por WhatsApp</span>
              </a>
              <button
                v-else
                type="button"
                class="btn btn-whatsapp-custom rounded-pill px-4 py-2 font-sans small d-inline-flex align-items-center gap-2 fw-bold"
                @click="emit('whatsapp', service.title)"
              >
                <i class="bi bi-whatsapp" aria-hidden="true"></i>
                <span>Cotizar {{ service.title }} por WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.service-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2050;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(10, 50, 48, 0.85);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.service-floating-card {
  width: 100%;
  max-width: 580px;
  max-height: 85dvh;
  background-color: #147E79;
  border: 1.5px solid rgba(231, 220, 195, 0.45);
  border-radius: 24px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  position: relative;
  animation: slideUpModal 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.btn-close-floating {
  position: absolute;
  top: 0.85rem;
  right: 0.85rem;
  z-index: 30;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(13, 91, 87, 0.9);
  border: 1px solid rgba(231, 220, 195, 0.5);
  color: #FAFAFA;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease;

  &:hover {
    background: #083D39;
    transform: scale(1.06);
  }
  &:active {
    transform: scale(0.96);
  }
}

.card-fixed-header {
  height: 200px;
  min-height: 200px;
  flex-shrink: 0;
  position: relative;

  .header-overlay {
    background: linear-gradient(180deg, rgba(0, 0, 0, 0.15) 0%, rgba(13, 91, 87, 0.95) 100%);
  }
}

.card-scrollable-body {
  overflow-y: auto;
  flex: 1 1 auto;
  -webkit-overflow-scrolling: touch;
  background-color: #147E79;
}

@keyframes slideUpModal {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>

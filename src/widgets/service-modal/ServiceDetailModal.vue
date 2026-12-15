<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Compass, Check, Images, Calendar, X, Sparkles } from 'lucide-vue-next';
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
        data-lenis-prevent
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`service-modal-title-${service.id}`"
        @click="closeModal"
      >
        <div
          ref="dialogRef"
          class="service-floating-card shadow-lg"
          data-lenis-prevent
          @click.stop
        >
          <button
            type="button"
            @click="closeModal"
            class="btn-close-floating shadow-sm"
            aria-label="Cerrar detalle de servicio"
          >
            <X :size="18" :stroke-width="1.9" aria-hidden="true" />
          </button>

          <div class="card-fixed-header position-relative overflow-hidden">
            <img :src="activePreviewImage || service.coverImage" :alt="service.title" width="580" height="200" class="w-100 h-100 object-fit-cover transition-all">
            <div class="header-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            <div class="position-absolute bottom-0 start-0 p-3 p-sm-4 w-100 pe-5 z-2">
              <span class="font-sans small mb-1 d-block fw-semibold" style="color: #CFE6E3; font-size: 0.76rem; letter-spacing: 0.04em;">
                {{ service.subtitle }}
              </span>
              <h2 :id="`service-modal-title-${service.id}`" class="service-modal-title mb-0 text-white lh-1 fw-semibold">
                {{ service.title }}
              </h2>
            </div>
          </div>

          <div class="card-scrollable-body p-3 p-sm-4 custom-scrollbar" data-lenis-prevent>
            <div class="mb-3">
              <h3 class="service-section-label mb-2 d-flex align-items-center gap-2">
                <Compass :size="15" :stroke-width="1.8" class="text-brand-teal" aria-hidden="true" />
                <span>La Experiencia</span>
              </h3>
              <p v-for="(parrafo, idx) in service.description" :key="idx" class="service-body-text mb-2">
                {{ parrafo }}
              </p>
              <div v-if="service.targetAudience" class="service-audience-box p-3 mt-3">
                <span class="d-block fw-semibold mb-1" style="color: #0D5B57; font-size: 0.78rem;">Dirigido a</span>
                <p class="mb-0" style="color: #2D3D3B; font-size: 0.86rem; line-height: 1.5;">{{ service.targetAudience }}</p>
              </div>
            </div>

            <div class="mb-3 pt-3 service-divider">
              <h3 class="service-section-label mb-2 d-flex align-items-center gap-2">
                <Sparkles :size="15" :stroke-width="1.8" class="text-brand-teal" aria-hidden="true" />
                <span>Características Exclusivas</span>
              </h3>
              <ul class="list-unstyled row g-2 mb-0">
                <li v-for="(char, idx) in service.characteristics" :key="idx" class="col-12 col-sm-6 d-flex align-items-start gap-2">
                  <span class="service-check-badge d-flex align-items-center justify-content-center flex-shrink-0 mt-1" aria-hidden="true">
                    <Check :size="12" :stroke-width="2.4" />
                  </span>
                  <span class="service-char-text">{{ char }}</span>
                </li>
              </ul>
            </div>

            <div v-if="service.gallery && service.gallery.length > 0" class="mb-3 pt-3 service-divider">
              <h3 class="service-section-label mb-2 d-flex align-items-center gap-2">
                <Images :size="15" :stroke-width="1.8" class="text-brand-teal" aria-hidden="true" />
                <span>Galería</span>
              </h3>
              <div class="row g-2">
                <div v-for="(img, idx) in service.gallery" :key="idx" :class="service.gallery.length >= 4 ? 'col-6 col-sm-3' : 'col-4'">
                  <button
                    type="button"
                    class="gallery-img-wrapper w-100 p-0 rounded-3 overflow-hidden position-relative border-0 bg-transparent cursor-pointer transition-all"
                    :style="{
                      height: '86px',
                      outline: (activePreviewImage || service.coverImage) === img ? '2px solid #147E79' : '1px solid rgba(13, 91, 87, 0.18)',
                      outlineOffset: '-1px'
                    }"
                    :aria-label="`Ampliar fotografía ${idx + 1} de ${service.title}`"
                    @click="activePreviewImage = img"
                  >
                    <img :src="img" :alt="`${service.title} fotografía ${idx + 1}`" width="160" height="86" loading="lazy" decoding="async" class="w-100 h-100 object-fit-cover">
                  </button>
                </div>
              </div>
            </div>

            <div class="pt-3 mt-1 service-divider d-flex flex-wrap gap-2 justify-content-center">
              <router-link
                v-if="ctaMode !== 'whatsapp-only'"
                to="/experiencias"
                class="btn-wamani-ghost text-decoration-none d-inline-flex align-items-center gap-2"
                @click="closeModal"
              >
                <Calendar :size="15" :stroke-width="1.8" aria-hidden="true" />
                <span>Ver en Catálogo</span>
              </router-link>
              <a
                v-if="ctaMode !== 'whatsapp-only'"
                :href="`https://wa.me/${contentStore.content.contact.whatsappNumber || '56985673376'}?text=${encodeURIComponent('Hola Wamani Experience, deseo cotizar el servicio: ' + service.title)}`"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn-whatsapp-custom rounded-pill px-4 py-2 font-sans small d-inline-flex align-items-center gap-2 text-decoration-none fw-semibold"
              >
                <i class="bi bi-whatsapp" aria-hidden="true"></i>
                <span>Cotizar por WhatsApp</span>
              </a>
              <button
                v-else
                type="button"
                class="btn btn-whatsapp-custom rounded-pill px-4 py-2 font-sans small d-inline-flex align-items-center gap-2 fw-semibold"
                @click="emit('whatsapp', service.title)"
              >
                <i class="bi bi-whatsapp" aria-hidden="true"></i>
                <span>Cotizar {{ service.title }}</span>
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
  padding: 0.75rem;
  background: rgba(8, 34, 33, 0.56);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  overscroll-behavior: contain;
}

.service-floating-card {
  width: 100%;
  max-width: 580px;
  max-height: 88dvh;
  background-color: #FFFFFF;
  color: #1C1C1E;
  border: 1px solid rgba(13, 91, 87, 0.16);
  border-radius: 22px;
  box-shadow: 0 24px 60px -12px rgba(8, 52, 50, 0.35);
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
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(246, 250, 249, 0.92);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(13, 91, 87, 0.2);
  color: #0D5B57;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease;

  &:hover {
    background: #FFFFFF;
    transform: scale(1.06);
  }
  &:active {
    transform: scale(0.95);
  }
}

.card-fixed-header {
  height: 190px;
  min-height: 190px;
  flex-shrink: 0;
  position: relative;

  .header-overlay {
    background: linear-gradient(180deg, rgba(8, 34, 33, 0.1) 0%, rgba(8, 52, 50, 0.88) 100%);
  }
}

.service-modal-title {
  font-family: var(--font-display);
  font-size: clamp(1.55rem, 4vw, 2rem);
  letter-spacing: -0.02em;
}

.card-scrollable-body {
  overflow-y: auto;
  min-height: 0;
  flex: 1 1 auto;
  overscroll-behavior: contain;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  background-color: #FFFFFF;
}

.service-section-label {
  font-family: var(--font-sans);
  font-size: 0.85rem;
  font-weight: 600;
  color: #0D5B57;
  margin-bottom: 0;
}

.text-brand-teal {
  color: #147E79;
}

.service-body-text {
  font-family: var(--font-sans);
  font-size: 0.92rem;
  line-height: 1.62;
  color: #464B4A;
}

.service-audience-box {
  background-color: #F1F7F6;
  border: 1px solid rgba(20, 126, 121, 0.14);
  border-radius: 14px;
}

.service-divider {
  border-top: 1px solid rgba(13, 91, 87, 0.12);
}

.service-check-badge {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background-color: rgba(20, 126, 121, 0.11);
  color: #0D5B57;
}

.service-char-text {
  font-family: var(--font-sans);
  font-size: 0.85rem;
  line-height: 1.45;
  color: #2D3D3B;
}

@keyframes slideUpModal {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>

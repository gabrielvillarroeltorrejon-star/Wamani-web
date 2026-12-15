<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { ShieldCheck } from 'lucide-vue-next';

const isVisible = ref(false);
let bannerTimer: ReturnType<typeof setTimeout> | null = null;

onMounted(() => {
  const consent = localStorage.getItem('wamani_cookie_consent');
  if (!consent) {
    bannerTimer = setTimeout(() => {
      isVisible.value = true;
    }, 1200);
  }
});

onUnmounted(() => {
  if (bannerTimer) {
    clearTimeout(bannerTimer);
    bannerTimer = null;
  }
});

const acceptAll = () => {
  localStorage.setItem('wamani_cookie_consent', 'all');
  isVisible.value = false;
};

const acceptEssential = () => {
  localStorage.setItem('wamani_cookie_consent', 'essential');
  isVisible.value = false;
};
</script>

<template>
  <Transition name="fade-slide">
    <aside
      v-if="isVisible"
      class="cookie-banner position-fixed"
      role="region"
      aria-label="Aviso de Cookies y Privacidad"
    >
      <div class="cookie-card p-3 p-md-4 rounded-4">
        <div class="d-flex align-items-start gap-2 mb-2">
          <div class="cookie-icon flex-shrink-0 d-inline-flex align-items-center justify-content-center rounded-circle">
            <ShieldCheck :size="17" :stroke-width="1.7" aria-hidden="true" />
          </div>
          <div>
            <p class="mb-1 fw-bold cookie-title">
              Privacidad y Cookies
            </p>
            <p class="mb-0 cookie-desc">
              Usamos cookies esenciales y analíticas para optimizar tu reserva.
              <router-link to="/politica-de-cookies" class="cookie-link">Ver política</router-link>.
            </p>
          </div>
        </div>

        <div class="d-flex align-items-center justify-content-end gap-2 mt-3">
          <button
            type="button"
            class="btn btn-sm cookie-btn-essential"
            @click="acceptEssential"
            aria-label="Aceptar solo cookies esenciales"
          >
            Solo Esenciales
          </button>
          <button
            type="button"
            class="btn btn-sm cookie-btn-accept"
            @click="acceptAll"
            aria-label="Aceptar todas las cookies"
          >
            Aceptar Todo
          </button>
        </div>
      </div>
    </aside>
  </Transition>
</template>

<style scoped lang="scss">
.cookie-banner {
  right: 5.75rem;
  bottom: 1.25rem;
  width: calc(100vw - 7rem);
  max-width: 380px;
  z-index: 1060 !important;
  pointer-events: none;

  @media (max-width: 991.98px) {
    left: 0.75rem;
    right: 0.75rem;
    bottom: 5.25rem;
    width: auto;
    max-width: 420px;
  }
}

.cookie-card {
  pointer-events: auto;
  background: rgba(246, 250, 249, 0.96);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(20, 126, 121, 0.18);
  box-shadow: 0 18px 42px -12px rgba(9, 47, 45, 0.28);
}

.cookie-icon {
  width: 32px;
  height: 32px;
  background-color: #F1F7F6;
  color: #0D5B57;
  border: 1px solid rgba(20, 126, 121, 0.16);
}

.cookie-title {
  font-size: 0.85rem;
  color: #0D5B57;
  letter-spacing: 0.02em;
}

.cookie-desc {
  font-size: 0.78rem;
  line-height: 1.5;
  color: #4C4C4C;
}

.cookie-link {
  color: #147E79;
  font-weight: 600;
  text-decoration: underline;
}

.cookie-btn-essential {
  background: transparent;
  color: #4C4C4C;
  border: 1px solid rgba(20, 126, 121, 0.25);
  border-radius: 50px;
  padding: 0.42rem 0.9rem;
  font-size: 0.76rem;
  font-weight: 600;

  &:hover {
    background-color: #F1F7F6;
    color: #0D5B57;
  }
}

.cookie-btn-accept {
  background-color: #0D5B57;
  color: #F6FAF9 !important;
  border: none;
  border-radius: 50px;
  padding: 0.44rem 1.05rem;
  font-size: 0.76rem;
  font-weight: 600;

  &:hover {
    background-color: #147E79;
  }
}

.fade-slide-enter-active,
.fade-slide-leave-active {
  transition: opacity 0.32s ease, transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
}

.fade-slide-enter-from,
.fade-slide-leave-to {
  opacity: 0;
  transform: translateY(18px);
}
</style>

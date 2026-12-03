<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';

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
      class="cookie-banner position-fixed bottom-0 start-0 w-100 p-3 p-md-4"
      role="region"
      aria-label="Aviso de Cookies y Privacidad"
    >
      <div class="container">
        <div class="cookie-card p-3 p-md-4 rounded-4 shadow-2xl text-white d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-3" style="background: linear-gradient(135deg, #147E79 0%, #0D5B57 100%); border: 1px solid rgba(231, 220, 195, 0.45); box-shadow: 0 10px 40px rgba(0,0,0,0.45);">
          
          <div class="d-flex align-items-start gap-3">
            <div class="cookie-icon flex-shrink-0 mt-1 d-none d-sm-flex align-items-center justify-content-center rounded-circle" style="width: 44px; height: 44px; background: rgba(231, 220, 195, 0.15); color: #E7DCC3;">
              <i class="bi bi-shield-check fs-4"></i>
            </div>
            <div>
              <p class="mb-1 fw-bold text-accent" style="font-size: 0.95rem; letter-spacing: 0.05em;">
                Privacidad y Cookies en Wamani Experience
              </p>
              <p class="mb-0 small text-white opacity-85 lh-base" style="font-size: 0.85rem;">
                Utilizamos cookies técnicas y analíticas para optimizar tu experiencia de reserva, garantizar la seguridad de tus transacciones y recordar tus preferencias. Conoce más en nuestra 
                <router-link to="/politica-de-cookies" class="text-accent text-decoration-underline ms-1">Política de Cookies</router-link>.
              </p>
            </div>
          </div>

          <div class="d-flex align-items-center gap-2 flex-shrink-0 justify-content-end">
            <button 
              type="button" 
              class="btn btn-outline-light btn-sm px-3 py-2 fw-medium rounded-3" 
              style="font-size: 0.82rem;" 
              @click="acceptEssential"
              aria-label="Aceptar solo cookies esenciales"
            >
              Solo Esenciales
            </button>
            <button 
              type="button" 
              class="btn btn-sm px-4 py-2 fw-bold text-dark rounded-3 shadow-sm" 
              style="background-color: #E7DCC3; color: #4C4C4C !important; font-size: 0.82rem;" 
              @click="acceptAll"
              aria-label="Aceptar todas las cookies"
            >
              Aceptar Todo
            </button>
          </div>

        </div>
      </div>
    </aside>
  </Transition>
</template>

<style scoped>
.text-accent {
  color: #E7DCC3 !important;
}
.cookie-banner {
  z-index: 1060 !important;
  pointer-events: none;
}
.cookie-card {
  pointer-events: auto;
}
.fade-slide-enter-active,
.fade-slide-leave-active {
  transition: all 0.4s ease;
}
.fade-slide-enter-from,
.fade-slide-leave-to {
  opacity: 0;
  transform: translateY(30px);
}
</style>

<script setup lang="ts">
import { useRouter } from 'vue-router';

const router = useRouter();
</script>

<template>
  <section class="not-found-page min-vh-100 d-flex align-items-center justify-content-center text-white font-sans px-3">
    <div class="container py-5">
      <div class="row justify-content-center">
        <div class="col-12 col-md-8 col-lg-6">
          <div class="not-found-card p-4 p-md-5 rounded-4 text-center shadow-lg">
            <span class="badge rounded-pill px-3 py-2 text-uppercase fw-bold mb-3 not-found-badge">
              Ruta no encontrada
            </span>
            <h1 class="display-1 fw-bold font-serif text-accent mb-2">404</h1>
            <h2 class="h4 fw-bold text-white mb-3">Esta senda no lleva a la cumbre</h2>
            <p class="text-white opacity-75 mb-4 lh-lg">
              La página o experiencia que buscas pudo haber cambiado de ruta o ya no se encuentra disponible en nuestro catálogo actual de Santiago y Chile Central.
            </p>
            <div class="d-flex flex-column flex-sm-row justify-content-center gap-3">
              <router-link to="/" class="btn btn-accent rounded-pill px-4 py-2 fw-bold text-decoration-none">
                <i class="bi bi-house-door-fill me-2" aria-hidden="true"></i>Volver al Inicio
              </router-link>
              <router-link to="/experiencias" class="btn btn-outline-light rounded-pill px-4 py-2 fw-bold text-decoration-none">
                <i class="bi bi-compass-fill me-2" aria-hidden="true"></i>Explorar Tours
              </router-link>
              <button type="button" class="btn btn-link text-accent text-decoration-none fw-semibold" @click="router.back()">
                Regresar atrás
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.not-found-page {
  background: linear-gradient(160deg, #082826 0%, #0d5b57 55%, #072220 100%);
  padding-top: 96px;
}

.not-found-card {
  background: rgba(8, 40, 38, 0.85);
  border: 1px solid rgba(231, 220, 195, 0.25);
  backdrop-filter: blur(12px);
}

.not-found-badge {
  background: rgba(231, 220, 195, 0.16);
  color: #E7DCC3;
  letter-spacing: 0.12em;
  font-size: 0.75rem;
}

.text-accent {
  color: #E7DCC3 !important;
}

.btn-accent {
  background-color: #E7DCC3;
  color: #0D5B57;
  border: 1px solid #E7DCC3;
}

.btn-accent:hover {
  background-color: #f4ebd8;
  color: #083d39;
}
</style>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import { Home, Compass, ArrowLeft } from 'lucide-vue-next';

const router = useRouter();
</script>

<template>
  <section class="not-found-page min-vh-100 d-flex align-items-center justify-content-center font-sans px-3">
    <div class="container py-5">
      <div class="row justify-content-center">
        <div class="col-12 col-md-8 col-lg-6">
          <div class="not-found-card editorial-card p-4 p-md-5 text-center">
            <span class="editorial-eyebrow mb-3">
              Ruta no encontrada
            </span>
            <h1 class="display-1 fw-semibold font-serif mb-2" style="color: #0D5B57;">404</h1>
            <h2 class="h3 font-serif fw-semibold mb-3" style="color: #1C1C1E;">Esta senda no lleva a la cumbre</h2>
            <p class="editorial-lead mb-4">
              La página o experiencia que buscas pudo haber cambiado de ruta o ya no se encuentra disponible en nuestro catálogo actual de Santiago y Chile Central.
            </p>
            <div class="d-flex flex-column flex-sm-row justify-content-center align-items-center gap-3">
              <router-link to="/" class="btn-wamani-editorial text-decoration-none">
                <Home :size="15" :stroke-width="1.8" aria-hidden="true" />
                <span>Volver al Inicio</span>
              </router-link>
              <router-link to="/experiencias" class="btn-wamani-ghost text-decoration-none">
                <Compass :size="15" :stroke-width="1.8" aria-hidden="true" />
                <span>Explorar Tours</span>
              </router-link>
            </div>
            <button type="button" class="btn btn-link mt-3 text-decoration-none fw-semibold d-inline-flex align-items-center gap-1" style="color: #147E79; font-size: 0.85rem;" @click="router.back()">
              <ArrowLeft :size="14" :stroke-width="1.8" aria-hidden="true" />
              <span>Regresar atrás</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.not-found-page {
  background-color: #F6FAF9;
  padding-top: 96px;
}

.not-found-card {
  background: #FFFFFF;
}
</style>

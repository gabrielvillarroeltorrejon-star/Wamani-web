<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  Check,
  MapPin,
  Flag,
  Plus,
  X,
  Calendar,
  Users
} from 'lucide-vue-next';
import {
  useContentStore,
  DEFAULT_TRANSPORT_QUICK_QUOTE,
  type TransportServiceCard
} from '@/shared/stores/contentStore';
import { useEditorialReveal } from '@/shared/composables/useEditorialReveal';

const contentStore = useContentStore();
const sectionRef = ref<HTMLElement | null>(null);
useEditorialReveal(sectionRef);

// Encabezado dinámico con fallback seguro
const transportHeader = computed(() => {
  return (
    contentStore.content.home?.transport || {
      badge: 'MOVILIDAD PRIVADA & CONFORT',
      title: 'Transporte Exclusivo & Traslados Cordilleranos',
      description:
        'Conectamos el Aeropuerto Internacional de Santiago (SCL) y los principales destinos de Chile Central con conductores profesionales, puntualidad rigurosa y vehículos acondicionados para montaña.',
      quickQuote: DEFAULT_TRANSPORT_QUICK_QUOTE,
      services: []
    }
  );
});

const quickQuoteCopy = computed(() => {
  return transportHeader.value.quickQuote || DEFAULT_TRANSPORT_QUICK_QUOTE;
});

const transportServices = computed<TransportServiceCard[]>(() => {
  return contentStore.content.home?.transport?.services || [];
});

// Formulario interactivo rápido de cotización de traslado (100% intacto)
const todayDate = new Date().toISOString().split('T')[0];
const transportOrigin = ref('');
const transportDestination = ref('');
const transportStops = ref<string[]>([]);
const transportDate = ref(new Date(Date.now() + 86400000).toISOString().split('T')[0]);
const transportPax = ref(1);
const quoteError = ref('');
const MAX_STOPS = 6;

const addStop = () => {
  if (transportStops.value.length < MAX_STOPS) {
    transportStops.value.push('');
  }
};

const removeStop = (index: number) => {
  transportStops.value.splice(index, 1);
};

const requestTransportWhatsApp = (serviceTitle?: string, customTag?: string) => {
  quoteError.value = '';
  const isDirectQuote = !serviceTitle && !customTag;
  const rawOrigin = transportOrigin.value.trim();
  const rawDest = transportDestination.value.trim();

  if (isDirectQuote && (!rawOrigin || !rawDest)) {
    quoteError.value = 'Por favor ingresa el origen y el destino de tu traslado.';
    return;
  }

  const origin = rawOrigin || 'Por definir';
  const dest = rawDest || 'Por definir';
  const validStops = transportStops.value.map((s) => s.trim()).filter(Boolean);
  const stopsBlock =
    validStops.length > 0
      ? `📌 Puntos intermedios:\n` +
        validStops.map((s, idx) => `   ${idx + 1}. *${s}*`).join('\n') +
        '\n'
      : '';
  const date = transportDate.value;
  const pax = transportPax.value;
  const tag = customTag || serviceTitle || '';
  const service = tag ? ` (${tag})` : '';

  const msg = encodeURIComponent(
    `🚐 *CONSULTA DE TRANSPORTE PRIVADO WAMANI${service}* 🚐\n` +
      `📍 Origen: *${origin}*\n` +
      stopsBlock +
      `🏁 Destino: *${dest}*\n` +
      `📅 Fecha requerida: *${date}*\n` +
      `👥 Pasajeros: *${pax} ${pax === 1 ? 'persona' : 'personas'}*\n\n` +
      `Hola Wamani, deseo cotizar este traslado privado. ¿Me podrían indicar tarifa y disponibilidad de chofer? ¡Muchas gracias!`
  );

  const phone = contentStore.content.contact.whatsappNumber || '56985673376';
  window.open(`https://wa.me/${phone}?text=${msg}`, '_blank', 'noopener,noreferrer');
};
</script>

<template>
  <section
    id="transporte"
    ref="sectionRef"
    class="home-transport-section editorial-section-ivory py-4 py-lg-5 position-relative"
  >
    <div class="container py-2 py-lg-3">
      <!-- ENCABEZADO DIRECTO EN H2 -->
      <div class="text-center mb-5" data-reveal>
        <h2 class="editorial-heading display-5 mb-3">
          {{ transportHeader.title }}
        </h2>
        <p class="editorial-lead max-w-700 mx-auto mb-0">
          {{ transportHeader.description }}
        </p>
      </div>

      <!-- CARDS DINÁMICAS DE SERVICIOS DE TRANSPORTE -->
      <div class="row g-2 g-md-4 mb-4 mb-md-5 justify-content-center" data-reveal-group>
        <div
          v-for="(srv, idx) in transportServices"
          :key="srv.id"
          :class="idx === 0 ? 'col-12 col-md-6 col-lg-4' : 'col-6 col-md-6 col-lg-4'"
          data-reveal-item
        >
          <div
            class="transport-card editorial-card h-100 overflow-hidden d-flex flex-column justify-content-between position-relative"
            :class="{ 'transport-card-featured': !!srv.featuredBadge, 'transport-card--half': idx > 0 }"
          >
            <div v-if="srv.imageUrl" class="transport-card-img-wrap position-relative overflow-hidden ratio ratio-16x9">
              <img :src="srv.imageUrl" :alt="srv.title" loading="lazy" decoding="async" class="w-100 h-100 object-fit-cover">
            </div>

            <div class="p-3 p-md-4 d-flex flex-column flex-grow-1 justify-content-between" :class="{ 'p-2 p-sm-3': idx > 0 }">
              <div>
                <div class="transport-meta-line mb-1 mb-md-2">
                  <span>{{ srv.badge }}</span>
                  <template v-if="srv.featuredBadge">
                    <span class="mx-2 opacity-50">·</span>
                    <span class="fw-semibold">{{ srv.featuredBadge }}</span>
                  </template>
                </div>

                <h3 class="transport-title h4 mb-2">{{ srv.title }}</h3>
                <p class="transport-desc mb-2 mb-md-3">
                  {{ srv.description }}
                </p>

                <ul v-if="srv.features && srv.features.length" class="list-unstyled mb-0 d-flex flex-column gap-1 gap-md-2">
                  <li v-for="(feat, fIdx) in srv.features" :key="fIdx" class="d-flex align-items-start gap-2 transport-feat-item">
                    <Check :size="14" :stroke-width="2" class="text-brand-teal flex-shrink-0 mt-1" aria-hidden="true" />
                    <span>{{ feat }}</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- CAJA INTERACTIVA DE COTIZACIÓN RÁPIDA DE TRASLADO -->
      <div class="quick-quote-container p-4 p-md-5 rounded-4 shadow-sm" data-reveal>
        <div class="row align-items-center g-4">
          <div class="col-12 col-lg-4">
            <h3 class="h3 fw-semibold text-white mb-2 font-serif" style="color: #F6FAF9 !important;">
              {{ quickQuoteCopy.title || 'Cotiza tu Traslado al Instante' }}
            </h3>
            <p class="mb-0" style="color: rgba(246, 250, 249, 0.88) !important; font-size: 0.9375rem; line-height: 1.62;">
              {{ quickQuoteCopy.description || 'Indícanos tu origen, destino y las paradas que necesites. Te responderemos en minutos con la mejor tarifa y disponibilidad asegurada.' }}
            </p>
          </div>

          <div class="col-12 col-lg-8">
            <div class="row g-2">
              <div class="col-12 col-sm-6">
                <label for="transport-origin" class="form-label small text-white fw-semibold mb-1 d-inline-flex align-items-center gap-1">
                  <MapPin :size="13" :stroke-width="1.8" style="color: #CFE6E3;" aria-hidden="true" />
                  <span>Origen</span>
                </label>
                <input
                  id="transport-origin"
                  v-model="transportOrigin"
                  type="text"
                  class="form-control form-control-sm transport-input"
                  placeholder="Ej: Aeropuerto SCL o tu dirección"
                  @input="quoteError = ''"
                >
              </div>

              <div class="col-12 col-sm-6">
                <label for="transport-destination" class="form-label small text-white fw-semibold mb-1 d-inline-flex align-items-center gap-1">
                  <Flag :size="13" :stroke-width="1.8" style="color: #CFE6E3;" aria-hidden="true" />
                  <span>Destino</span>
                </label>
                <input
                  id="transport-destination"
                  v-model="transportDestination"
                  type="text"
                  class="form-control form-control-sm transport-input"
                  placeholder="Ej: Hotel en Providencia, Farellones..."
                  @input="quoteError = ''"
                >
              </div>
            </div>

            <!-- PUNTOS INTERMEDIOS DINÁMICOS -->
            <TransitionGroup v-if="transportStops.length > 0" name="stop-list" tag="div" class="d-flex flex-column gap-2 mt-2">
              <div v-for="(_, idx) in transportStops" :key="idx" class="d-flex align-items-center gap-2">
                <span class="transport-stop-pill small fw-bold flex-shrink-0">
                  Punto {{ idx + 1 }}
                </span>
                <input
                  v-model="transportStops[idx]"
                  type="text"
                  class="form-control form-control-sm transport-input"
                  :placeholder="`Parada intermedia ${idx + 1} (ej: viña, mirador, hotel...)`"
                  :aria-label="`Punto intermedio ${idx + 1}`"
                >
                <button
                  type="button"
                  class="btn btn-sm transport-stop-remove-btn flex-shrink-0"
                  :aria-label="`Eliminar punto ${idx + 1}`"
                  title="Eliminar parada"
                  @click="removeStop(idx)"
                >
                  <X :size="14" :stroke-width="2" aria-hidden="true" />
                </button>
              </div>
            </TransitionGroup>

            <div class="row g-2 mt-2 align-items-end">
              <div class="col-12 col-sm-4 col-md-3">
                <button
                  type="button"
                  class="btn btn-sm transport-add-stop-btn w-100 fw-semibold d-flex align-items-center justify-content-center gap-1"
                  :disabled="transportStops.length >= MAX_STOPS"
                  @click="addStop"
                >
                  <Plus :size="14" :stroke-width="2" aria-hidden="true" />
                  <span>Agregar punto{{ transportStops.length > 0 ? ` (${transportStops.length}/${MAX_STOPS})` : '' }}</span>
                </button>
              </div>

              <div class="col-6 col-sm-4 col-md-3">
                <label for="transport-date" class="form-label small text-white fw-semibold mb-1 d-inline-flex align-items-center gap-1">
                  <Calendar :size="12" :stroke-width="1.8" style="color: #CFE6E3;" aria-hidden="true" />
                  <span>Fecha</span>
                </label>
                <input id="transport-date" v-model="transportDate" type="date" :min="todayDate" class="form-control form-control-sm transport-input">
              </div>

              <div class="col-6 col-sm-4 col-md-3">
                <label for="transport-pax" class="form-label small text-white fw-semibold mb-1 d-inline-flex align-items-center gap-1">
                  <Users :size="12" :stroke-width="1.8" style="color: #CFE6E3;" aria-hidden="true" />
                  <span>Pasajeros</span>
                </label>
                <input id="transport-pax" v-model.number="transportPax" type="number" min="1" max="25" class="form-control form-control-sm transport-input">
              </div>

              <div class="col-12 col-md-3 d-flex align-items-end">
                <button
                  type="button"
                  class="btn-quote-ivory w-100 py-2 fw-bold d-flex align-items-center justify-content-center gap-2"
                  @click="requestTransportWhatsApp()"
                >
                  <i class="bi bi-whatsapp" aria-hidden="true"></i>
                  <span>{{ quickQuoteCopy.buttonText || 'Cotizar' }}</span>
                </button>
              </div>
            </div>

            <div v-if="quoteError" class="small fw-semibold mt-2 d-flex align-items-center gap-2" style="color: #CFE6E3;" role="alert">
              <i class="bi bi-exclamation-circle-fill"></i>
              <span>{{ quoteError }}</span>
            </div>
          </div>
        </div>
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

.transport-card {
  background-color: #FFFFFF;

  .transport-card-img-wrap img {
    transition: transform 0.6s cubic-bezier(0.22, 1, 0.36, 1);
  }

  &:hover .transport-card-img-wrap img {
    transform: scale(1.05);
  }
}

.transport-card-featured {
  border: 1.5px solid rgba(20, 126, 121, 0.42);
  box-shadow: 0 18px 40px -14px rgba(13, 91, 87, 0.16);
}

.transport-meta-line {
  font-size: 0.8125rem;
  font-weight: 500;
  color: #0D5B57;
}

.transport-title {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 1.55rem;
  line-height: 1.15;
  color: #1C1C1E;
}

.transport-desc {
  font-size: 0.9375rem;
  line-height: 1.62;
  color: #4C4C4C;
}

.transport-feat-item {
  font-size: 0.9375rem;
  line-height: 1.5;
  color: #1C1C1E;
}

.quick-quote-container {
  background: linear-gradient(135deg, #275A57 0%, #316A66 58%, #3D7A75 100%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 16px 36px -18px rgba(31, 74, 71, 0.28);
  border-radius: 20px !important;
}

.transport-input {
  background: rgba(255, 255, 255, 0.12) !important;
  border: 1px solid rgba(246, 250, 249, 0.28) !important;
  color: #F6FAF9 !important;
  border-radius: 10px;
  min-height: 40px;

  &:focus {
    background: rgba(255, 255, 255, 0.18) !important;
    border-color: #CFE6E3 !important;
    box-shadow: 0 0 0 0.2rem rgba(207, 230, 227, 0.22) !important;
  }

  &::placeholder {
    color: rgba(246, 250, 249, 0.6);
  }
}

.transport-stop-pill {
  background: rgba(207, 230, 227, 0.14);
  border: 1px solid rgba(207, 230, 227, 0.3);
  color: #CFE6E3;
  border-radius: 8px;
  padding: 0.38rem 0.7rem;
  font-size: 0.74rem;
  white-space: nowrap;
}

.transport-add-stop-btn {
  background: rgba(207, 230, 227, 0.12);
  border: 1px dashed rgba(207, 230, 227, 0.55);
  color: #CFE6E3;
  border-radius: 10px;
  min-height: 40px;
  padding: 0.42rem 0.75rem;
  transition: background-color 0.22s ease, border-color 0.22s ease, color 0.22s ease;

  &:hover:not(:disabled) {
    background: rgba(207, 230, 227, 0.22);
    border-color: #CFE6E3;
    color: #FFFFFF;
  }
}

.transport-stop-remove-btn {
  width: 34px;
  height: 34px;
  padding: 0;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: #FFFFFF;

  &:hover {
    background: rgba(220, 53, 69, 0.85);
    border-color: rgba(220, 53, 69, 0.9);
  }
}

.btn-quote-ivory {
  background-color: #F6FAF9;
  color: #1D4B48 !important;
  border: none;
  border-radius: 50px;
  min-height: 40px;
  font-size: 0.875rem;
  letter-spacing: 0.01em;
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease;

  &:hover {
    background-color: #CFE6E3;
    transform: translateY(-1px);
  }

  &:active {
    transform: scale(0.97);
  }
}

.stop-list-enter-active,
.stop-list-leave-active {
  transition: opacity 0.22s cubic-bezier(0.22, 1, 0.36, 1), transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.stop-list-enter-from,
.stop-list-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 767.98px) {
  .transport-card {
    border-radius: 14px;
  }

  .transport-meta-line {
    font-size: 0.72rem;
  }

  .transport-title {
    font-size: 1.18rem !important;
    line-height: 1.18;
  }

  .transport-desc {
    font-size: 0.84rem;
    line-height: 1.48;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .transport-feat-item {
    font-size: 0.8rem;
    line-height: 1.38;
  }

  .transport-card--half {
    .transport-meta-line {
      font-size: 0.65rem;
    }

    .transport-title {
      font-size: 0.98rem !important;
      line-height: 1.15;
    }

    .transport-desc {
      font-size: 0.76rem;
      line-height: 1.4;
      -webkit-line-clamp: 2;
    }

    .transport-feat-item {
      font-size: 0.72rem;
      line-height: 1.32;
    }
  }
}
</style>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useContentStore, DEFAULT_DESTINATIONS, type DestinationItem } from '@/shared/stores/contentStore';

const router = useRouter();
const contentStore = useContentStore();

const destinations = computed<DestinationItem[]>(() => {
  const list = contentStore.content.destinations;
  if (Array.isArray(list) && list.length > 0) {
    const homeItems = list.filter(d => d.showInHome !== false);
    return homeItems.length > 0 ? homeItems : list;
  }
  return DEFAULT_DESTINATIONS.filter(d => d.showInHome !== false);
});

const destSection = computed(() => contentStore.content.home.destinations);

const getExperienceCount = (destId: string) => {
  return contentStore.activeExperiences.filter(e => {
    if (e.destinationId === destId) return true;
    if (destId === 'dest-vinas') {
      return ['dest-concha-y-toro', 'dest-casablanca', 'dest-santa-rita', 'dest-undurraga', 'dest-alyan'].includes(e.destinationId);
    }
    if (destId === 'dest-cordillera-santiago') {
      return ['dest-cordillera-santiago', 'dest-portillo'].includes(e.destinationId);
    }
    if (destId === 'dest-valparaiso-vina') {
      return ['dest-valparaiso-vina', 'dest-isla-negra'].includes(e.destinationId);
    }
    return false;
  }).length;
};

const totalExperiences = computed(() => contentStore.activeExperiences.length);

const goToAllExperiences = () => {
  router.push('/experiencias');
};
</script>

<template>
  <section id="destinos" class="home-destinations py-5 position-relative">
    <div class="container py-4">
      
      <!-- ENCABEZADO EDITORIAL DE DESTINOS -->
      <div class="text-center mb-5">
        <span class="text-uppercase tracking-wider small fw-bold" style="color: #E7DCC3; letter-spacing: 0.15em;">
          {{ destSection.badge || 'Territorios de Expedición' }}
        </span>
        <h2 class="display-4 font-brush fw-bold mb-3 text-white" style="font-family: 'Caveat', cursive !important; text-shadow: 0 3px 10px rgba(0,0,0,0.35);">
          {{ destSection.title || 'Nuestros Destinos Emblemáticos' }}
        </h2>
        <p class="lead text-white opacity-75 max-w-700 mx-auto" style="font-size: 1.15rem; color: #FFFFFF !important;">
          {{ destSection.description || 'Desde la Cordillera de los Andes hasta la costa del Pacífico, recorremos los paisajes más emblemáticos de Chile Central. Elige tu territorio y conoce sus expediciones guiadas.' }}
        </p>
      </div>

      <!-- GRILLA VISUAL DE DESTINOS (BENTO MODERNO) -->
      <div class="row g-4 mb-5">
        
        <!-- Tarjeta Grande 1 -->
        <div v-if="destinations[0]" class="col-12 col-lg-7">
          <router-link 
            :to="{ path: '/experiencias', query: { city: destinations[0].id } }"
            class="destination-showcase-card d-block text-decoration-none rounded-4 position-relative overflow-hidden shadow-lg h-100" 
            style="min-height: 380px;"
          >
            <img :src="destinations[0].image" :alt="destinations[0].name" width="800" height="600" loading="lazy" decoding="async" class="dest-card-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover">
            <div class="dest-card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            
            <div class="dest-card-content position-relative z-2 p-4 p-md-5 d-flex flex-column justify-content-between h-100 text-white">
              <div class="d-flex justify-content-between align-items-start">
                <span class="badge rounded-pill bg-dark bg-opacity-75 text-accent px-3 py-2 text-uppercase fw-bold border border-secondary border-opacity-50" style="color: #E7DCC3 !important; font-size: 0.75rem;">
                  <i class="bi bi-geo-alt-fill me-1" aria-hidden="true"></i> {{ destinations[0].tag }}
                </span>
                <span class="badge rounded-pill px-3 py-1 small fw-semibold" style="background: rgba(0, 0, 0, 0.65); color: #FFFFFF; border: 1px solid rgba(255, 255, 255, 0.35); backdrop-filter: blur(6px);">
                  {{ getExperienceCount(destinations[0].id) }} Expediciones
                </span>
              </div>

              <div>
                <span class="text-uppercase tracking-wider small fw-bold d-block mb-1" style="color: #E7DCC3; letter-spacing: 0.1em;">
                  {{ destinations[0].subtitle }}
                </span>
                <h3 class="display-6 fw-bold font-serif mb-2 text-white">{{ destinations[0].name }}</h3>
                <p class="mb-3 text-white opacity-75 max-w-500 d-none d-sm-block small">{{ destinations[0].description }}</p>
                <div class="d-inline-flex align-items-center gap-2 text-uppercase tracking-wide fw-bold border-bottom border-accent pb-1" style="font-size: 0.8rem; color: #E7DCC3;">
                  <span>Explorar {{ destinations[0].name }}</span>
                  <i class="bi bi-arrow-right" aria-hidden="true"></i>
                </div>
              </div>
            </div>
          </router-link>
        </div>

        <!-- Tarjeta Grande 2 -->
        <div v-if="destinations[3]" class="col-12 col-lg-5">
          <router-link 
            :to="{ path: '/experiencias', query: { city: destinations[3].id } }"
            class="destination-showcase-card d-block text-decoration-none rounded-4 position-relative overflow-hidden shadow-lg h-100" 
            style="min-height: 380px;"
          >
            <img :src="destinations[3].image" :alt="destinations[3].name" width="800" height="600" loading="lazy" decoding="async" class="dest-card-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover">
            <div class="dest-card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            
            <div class="dest-card-content position-relative z-2 p-4 p-md-5 d-flex flex-column justify-content-between h-100 text-white">
              <div class="d-flex justify-content-between align-items-start">
                <span class="badge rounded-pill bg-dark bg-opacity-75 text-accent px-3 py-2 text-uppercase fw-bold border border-secondary border-opacity-50" style="color: #E7DCC3 !important; font-size: 0.75rem;">
                  <i class="bi bi-geo-alt-fill me-1" aria-hidden="true"></i> {{ destinations[3].tag }}
                </span>
                <span class="badge rounded-pill px-3 py-1 small fw-semibold" style="background: rgba(0, 0, 0, 0.65); color: #FFFFFF; border: 1px solid rgba(255, 255, 255, 0.35); backdrop-filter: blur(6px);">
                  {{ getExperienceCount(destinations[3].id) }} Expediciones
                </span>
              </div>

              <div>
                <span class="text-uppercase tracking-wider small fw-bold d-block mb-1" style="color: #E7DCC3; letter-spacing: 0.1em;">
                  {{ destinations[3].subtitle }}
                </span>
                <h3 class="h2 fw-bold font-serif mb-2 text-white">{{ destinations[3].name }}</h3>
                <p class="mb-3 text-white opacity-75 d-none d-sm-block small">{{ destinations[3].description }}</p>
                <div class="d-inline-flex align-items-center gap-2 text-uppercase tracking-wide fw-bold border-bottom border-accent pb-1" style="font-size: 0.8rem; color: #E7DCC3;">
                  <span>Explorar {{ destinations[3].name }}</span>
                  <i class="bi bi-arrow-right" aria-hidden="true"></i>
                </div>
              </div>
            </div>
          </router-link>
        </div>

        <!-- 3 Tarjetas Inferiores -->
        <div v-if="destinations[1]" class="col-12 col-md-4">
          <router-link 
            :to="{ path: '/experiencias', query: { city: destinations[1].id } }"
            class="destination-showcase-card d-block text-decoration-none rounded-4 position-relative overflow-hidden shadow-lg" 
            style="height: 300px;"
          >
            <img :src="destinations[1].image" :alt="destinations[1].name" width="800" height="600" loading="lazy" decoding="async" class="dest-card-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover">
            <div class="dest-card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            
            <div class="dest-card-content position-relative z-2 p-4 d-flex flex-column justify-content-between h-100 text-white">
              <div>
                <span class="badge rounded-pill bg-dark bg-opacity-75 text-accent px-2 py-1 small fw-bold mb-2 border border-secondary border-opacity-50" style="color: #E7DCC3 !important; font-size: 0.68rem;">
                  {{ destinations[1].tag }}
                </span>
                <h3 class="h5 fw-bold font-serif mb-1 text-white">{{ destinations[1].name }}</h3>
                <span class="small opacity-75 d-block" style="font-size: 0.78rem;">{{ destinations[1].subtitle }}</span>
              </div>
              <div class="d-flex justify-content-between align-items-center pt-2 border-top border-white border-opacity-25">
                <span class="small opacity-75">{{ getExperienceCount(destinations[1].id) }} Tours</span>
                <span class="small fw-bold text-accent" style="color: #E7DCC3;">Ver destino <i class="bi bi-arrow-right" aria-hidden="true"></i></span>
              </div>
            </div>
          </router-link>
        </div>

        <div v-if="destinations[2]" class="col-12 col-md-4">
          <router-link 
            :to="{ path: '/experiencias', query: { city: destinations[2].id } }"
            class="destination-showcase-card d-block text-decoration-none rounded-4 position-relative overflow-hidden shadow-lg" 
            style="height: 300px;"
          >
            <img :src="destinations[2].image" :alt="destinations[2].name" width="800" height="600" loading="lazy" decoding="async" class="dest-card-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover">
            <div class="dest-card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            
            <div class="dest-card-content position-relative z-2 p-4 d-flex flex-column justify-content-between h-100 text-white">
              <div>
                <span class="badge rounded-pill bg-dark bg-opacity-75 text-accent px-2 py-1 small fw-bold mb-2 border border-secondary border-opacity-50" style="color: #E7DCC3 !important; font-size: 0.68rem;">
                  {{ destinations[2].tag }}
                </span>
                <h3 class="h5 fw-bold font-serif mb-1 text-white">{{ destinations[2].name }}</h3>
                <span class="small opacity-75 d-block" style="font-size: 0.78rem;">{{ destinations[2].subtitle }}</span>
              </div>
              <div class="d-flex justify-content-between align-items-center pt-2 border-top border-white border-opacity-25">
                <span class="small opacity-75">{{ getExperienceCount(destinations[2].id) }} Tours</span>
                <span class="small fw-bold text-accent" style="color: #E7DCC3;">Ver destino <i class="bi bi-arrow-right" aria-hidden="true"></i></span>
              </div>
            </div>
          </router-link>
        </div>

        <div v-if="destinations[4]" class="col-12 col-md-4">
          <router-link 
            :to="{ path: '/experiencias', query: { city: destinations[4].id } }"
            class="destination-showcase-card d-block text-decoration-none rounded-4 position-relative overflow-hidden shadow-lg" 
            style="height: 300px;"
          >
            <img :src="destinations[4].image" :alt="destinations[4].name" width="800" height="600" loading="lazy" decoding="async" class="dest-card-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover">
            <div class="dest-card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            
            <div class="dest-card-content position-relative z-2 p-4 d-flex flex-column justify-content-between h-100 text-white">
              <div>
                <span class="badge rounded-pill bg-dark bg-opacity-75 text-accent px-2 py-1 small fw-bold mb-2 border border-secondary border-opacity-50" style="color: #E7DCC3 !important; font-size: 0.68rem;">
                  {{ destinations[4].tag }}
                </span>
                <h3 class="h5 fw-bold font-serif mb-1 text-white">{{ destinations[4].name }}</h3>
                <span class="small opacity-75 d-block" style="font-size: 0.78rem;">{{ destinations[4].subtitle }}</span>
              </div>
              <div class="d-flex justify-content-between align-items-center pt-2 border-top border-white border-opacity-25">
                <span class="small opacity-75">{{ getExperienceCount(destinations[4].id) }} Tours</span>
                <span class="small fw-bold text-accent" style="color: #E7DCC3;">Ver destino <i class="bi bi-arrow-right" aria-hidden="true"></i></span>
              </div>
            </div>
          </router-link>
        </div>

        <!-- Tarjetas adicionales si se añaden más de 5 destinos en portada -->
        <div v-for="extra in destinations.slice(5)" :key="extra.id" class="col-12 col-md-4">
          <router-link 
            :to="{ path: '/experiencias', query: { city: extra.id } }"
            class="destination-showcase-card d-block text-decoration-none rounded-4 position-relative overflow-hidden shadow-lg" 
            style="height: 300px;"
          >
            <img :src="extra.image" :alt="extra.name" width="800" height="600" loading="lazy" decoding="async" class="dest-card-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover">
            <div class="dest-card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            <div class="dest-card-content position-relative z-2 p-4 d-flex flex-column justify-content-between h-100 text-white">
              <div>
                <span class="badge rounded-pill bg-dark bg-opacity-75 text-accent px-2 py-1 small fw-bold mb-2 border border-secondary border-opacity-50" style="color: #E7DCC3 !important; font-size: 0.68rem;">
                  {{ extra.tag }}
                </span>
                <h3 class="h5 fw-bold font-serif mb-1 text-white">{{ extra.name }}</h3>
                <span class="small opacity-75 d-block" style="font-size: 0.78rem;">{{ extra.subtitle }}</span>
              </div>
              <div class="d-flex justify-content-between align-items-center pt-2 border-top border-white border-opacity-25">
                <span class="small opacity-75">{{ getExperienceCount(extra.id) }} Tours</span>
                <span class="small fw-bold text-accent" style="color: #E7DCC3;">Ver destino <i class="bi bi-arrow-right" aria-hidden="true"></i></span>
              </div>
            </div>
          </router-link>
        </div>

      </div>

      <!-- CTA BANNER INTEGRAL: ACCESO DIRECTO AL CATÁLOGO UNIFICADO -->
      <div class="unified-catalog-cta-box p-4 p-md-5 rounded-4 shadow-xl text-center text-white position-relative overflow-hidden">
        <div class="position-relative z-2 max-w-700 mx-auto">
        <div class="d-inline-flex align-items-center gap-2 px-3 py-1 rounded-pill mb-3 shadow-sm" style="background: rgba(0, 0, 0, 0.45); border: 1px solid rgba(231, 220, 195, 0.5); backdrop-filter: blur(8px);">
          <i class="bi bi-compass" style="color: #E7DCC3; font-size: 0.85rem;"></i>
          <span class="fw-bold text-white small" style="letter-spacing: 0.05em; font-size: 0.8rem;">{{ destSection.ctaBadge || 'Catálogo Wamani Experience' }}</span>
        </div>
          <h3 class="display-6 fw-bold mb-3 font-brush" style="font-family: 'Caveat', cursive !important;">
            {{ destSection.ctaTitle || '¿Buscas una fecha, tour o cotización inmediata?' }}
          </h3>
          <p class="mb-4 opacity-95 lead" style="font-size: 1.05rem;">
            {{ destSection.ctaDescription || `Accede a nuestras más de ${totalExperiences} expediciones activas. Cotiza según el número de pasajeros, filtra por nivel de dificultad o modalidad privada/grupal y reserva en segundos.` }}
          </p>
          <div class="d-flex flex-wrap justify-content-center gap-3">
            <button 
              class="btn btn-accent-custom py-3 px-5 fw-bold text-uppercase rounded-pill shadow-lg d-inline-flex align-items-center gap-2"
              @click="goToAllExperiences"
            >
              <i class="bi bi-grid-3x3-gap-fill"></i>
              <span>{{ destSection.ctaButtonText || 'Ver Catálogo Completo & Reservar' }}</span>
            </button>
          </div>
        </div>
      </div>

    </div>
  </section>
</template>

<style scoped lang="scss">
@import '@/assets/styles/variables';

.max-w-700 { max-width: 700px; }
.max-w-500 { max-width: 500px; }

.destination-showcase-card {
  border: 1px solid rgba(231, 220, 195, 0.35);
  transition: transform 0.4s ease, box-shadow 0.4s ease, border-color 0.3s ease;

  .dest-card-img {
    transition: transform 0.7s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .dest-card-overlay {
    background: linear-gradient(180deg, rgba(0,0,0,0.15) 0%, rgba(13, 91, 87, 0.95) 85%);
    transition: background 0.4s ease;
  }

  &:hover {
    transform: translateY(-8px);
    border-color: #E7DCC3;
    box-shadow: 0 20px 40px rgba(0, 0, 0, 0.45) !important;

    .dest-card-img {
      transform: scale(1.08);
    }

    .dest-card-overlay {
      background: linear-gradient(180deg, rgba(20, 126, 121, 0.25) 0%, rgba(13, 91, 87, 0.98) 85%);
    }
  }
}

.unified-catalog-cta-box {
  background: linear-gradient(135deg, #0D5B57 0%, #147E79 50%, #0D5B57 100%);
  border: 1px solid #E7DCC3;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
}

.btn-accent-custom {
  background-color: #E7DCC3;
  color: #0D5B57;
  border: none;
  letter-spacing: 0.08em;
  font-size: 0.9rem;
  transition: all 0.3s ease;

  &:hover {
    background-color: #ffffff;
    color: #0D5B57;
    transform: translateY(-2px);
    box-shadow: 0 10px 24px rgba(231, 220, 195, 0.4);
  }
}
</style>

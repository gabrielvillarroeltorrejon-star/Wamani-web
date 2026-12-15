<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowRight } from 'lucide-vue-next';
import { useContentStore } from '@/shared/stores/contentStore';
import { useEditorialReveal } from '@/shared/composables/useEditorialReveal';

const router = useRouter();
const contentStore = useContentStore();
const sectionRef = ref<HTMLElement | null>(null);
useEditorialReveal(sectionRef);

interface DestinationSpot {
  id: string;
  name: string;
  subtitle: string;
  tag: string;
  image: string;
  description: string;
  featured: boolean;
}

const fallbackDestinations: DestinationSpot[] = [
  {
    id: 'dest-cordillera-santiago',
    name: 'Cordillera de Santiago & Farellones',
    subtitle: 'Miradores, Nieve y Atardeceres Andinos',
    tag: 'Cordillera Central',
    image: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
    description: 'Excursiones panorámicas por Farellones, atardeceres mágicos, centros de esquí y diversión en la nieve.',
    featured: true
  },
  {
    id: 'dest-cajon-maipo',
    name: 'Cajón del Maipo',
    subtitle: 'Termas, Rafting y Aventura Andina',
    tag: 'Aventura & Bienestar',
    image: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1200&q=80',
    description: 'Pozas termales minerales de Colina, rápidos en el río Maipo, motos de nieve y astroturismo bajo cielos limpios.',
    featured: false
  },
  {
    id: 'dest-valparaiso-vina',
    name: 'Valparaíso & Costa',
    subtitle: 'Patrimonio de la Humanidad y Brisa Marina',
    tag: 'Costa Central',
    image: 'https://images.unsplash.com/photo-1589394815804-964ed0be2eb5?auto=format&fit=crop&w=1200&q=80',
    description: 'Cerros pintorescos, funiculares patrimoniales, el Reloj de Flores y la magia poética de Isla Negra.',
    featured: false
  },
  {
    id: 'dest-vinas',
    name: 'Valles Vitivinícolas',
    subtitle: 'Maipo, Casablanca y Cavas Centenarias',
    tag: 'Vino & Gastronomía',
    image: 'https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?auto=format&fit=crop&w=1200&q=80',
    description: 'Grandes bodegas como Concha y Toro y Santa Rita, cata de espumantes en Casablanca y atardeceres en viñas boutique.',
    featured: true
  },
  {
    id: 'dest-santiago',
    name: 'Santiago Capital',
    subtitle: 'Historia Colonial y Vanguardia Moderna',
    tag: 'Cultura Urbana',
    image: 'https://images.unsplash.com/photo-1578852612716-854e527abf50?auto=format&fit=crop&w=1200&q=80',
    description: 'Palacio de La Moneda, recorridos peatonales históricos, buses panorámicos, sobrevuelos en helicóptero y el Templo Bahá’í.',
    featured: false
  }
];

const destinations = computed<DestinationSpot[]>(() => {
  const storeList = contentStore.content.destinations;
  if (Array.isArray(storeList) && storeList.length > 0) {
    const visible = storeList.filter((d) => d.showInHome !== false);
    if (visible.length >= 5) {
      return visible.slice(0, 5).map((d) => ({
        id: d.id,
        name: d.name,
        subtitle: d.subtitle,
        tag: d.tag,
        image: d.image,
        description: d.description,
        featured: Boolean(d.featured)
      }));
    }
  }
  return fallbackDestinations;
});

const destSection = computed(() => contentStore.content.home.destinations);

const handleDestinationImageError = (event: Event) => {
  const img = event.target as HTMLImageElement | null;
  if (img && !img.dataset.fallback) {
    img.dataset.fallback = '1';
    img.src = '/hero-poster.jpg';
  }
};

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
  <section id="destinos" ref="sectionRef" class="home-destinations editorial-section-sand py-4 py-lg-5 position-relative">
    <div class="container py-2 py-lg-3">
      
      <!-- ENCABEZADO DIRECTO DE DESTINOS -->
      <div class="text-center mb-5" data-reveal>
        <h2 class="editorial-heading display-5 mb-3">
          {{ destSection.title || 'Nuestros Destinos Emblemáticos' }}
        </h2>
        <p class="editorial-lead max-w-700 mx-auto mb-0">
          {{ destSection.description || 'Desde la Cordillera de los Andes hasta la costa del Pacífico, recorremos los paisajes más emblemáticos de Chile Central. Elige tu territorio y conoce sus expediciones guiadas.' }}
        </p>
      </div>

      <!-- GRILLA VISUAL DE DESTINOS (2 PRINCIPALES + 3 INFERIORES) -->
      <div class="row g-2 g-md-4 mb-4 mb-md-5" data-reveal-group>
        
        <!-- Tarjeta Grande 1: Cordillera de Santiago (Destacado) -->
        <div v-if="destinations[0]" class="col-6 col-lg-7" data-reveal-item>
          <router-link 
            :to="{ path: '/experiencias', query: { city: destinations[0].id } }"
            class="destination-showcase-card destination-showcase-card--lead d-block text-decoration-none position-relative overflow-hidden h-100" 
          >
            <img :src="destinations[0].image" :alt="destinations[0].name" width="800" height="600" loading="lazy" decoding="async" class="dest-card-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover" @error="handleDestinationImageError">
            <div class="dest-card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            
            <div class="dest-card-content position-relative z-2 p-3 p-md-4 p-lg-5 d-flex flex-column justify-content-end h-100 text-white">
              <div>
                <div class="dest-meta-line mb-1 mb-md-2">
                  <span class="d-none d-md-inline">{{ destinations[0].tag }}</span>
                  <span class="d-none d-md-inline mx-2 opacity-50">·</span>
                  <span class="tabular-nums">{{ getExperienceCount(destinations[0].id) }} expediciones</span>
                </div>
                <h3 class="dest-title dest-title--lead display-6 mb-2">{{ destinations[0].name }}</h3>
                <p class="dest-desc mb-3 max-w-500 d-none d-md-block">{{ destinations[0].description }}</p>
                <div class="dest-link d-inline-flex align-items-center gap-1 gap-md-2">
                  <span class="d-md-none">Explorar</span>
                  <span class="d-none d-md-inline">Explorar {{ destinations[0].name }}</span>
                  <ArrowRight :size="14" :stroke-width="1.8" class="dest-arrow" aria-hidden="true" />
                </div>
              </div>
            </div>
          </router-link>
        </div>

        <!-- Tarjeta Grande 2: Valles Vitivinícolas (Destacado) -->
        <div v-if="destinations[3]" class="col-6 col-lg-5" data-reveal-item>
          <router-link 
            :to="{ path: '/experiencias', query: { city: destinations[3].id } }"
            class="destination-showcase-card destination-showcase-card--lead d-block text-decoration-none position-relative overflow-hidden h-100" 
          >
            <img :src="destinations[3].image" :alt="destinations[3].name" width="800" height="600" loading="lazy" decoding="async" class="dest-card-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover" @error="handleDestinationImageError">
            <div class="dest-card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            
            <div class="dest-card-content position-relative z-2 p-3 p-md-4 p-lg-5 d-flex flex-column justify-content-end h-100 text-white">
              <div>
                <div class="dest-meta-line mb-1 mb-md-2">
                  <span class="d-none d-md-inline">{{ destinations[3].tag }}</span>
                  <span class="d-none d-md-inline mx-2 opacity-50">·</span>
                  <span class="tabular-nums">{{ getExperienceCount(destinations[3].id) }} expediciones</span>
                </div>
                <h3 class="dest-title dest-title--lead h2 mb-2">{{ destinations[3].name }}</h3>
                <p class="dest-desc mb-3 d-none d-md-block">{{ destinations[3].description }}</p>
                <div class="dest-link d-inline-flex align-items-center gap-1 gap-md-2">
                  <span class="d-md-none">Explorar</span>
                  <span class="d-none d-md-inline">Explorar {{ destinations[3].name }}</span>
                  <ArrowRight :size="14" :stroke-width="1.8" class="dest-arrow" aria-hidden="true" />
                </div>
              </div>
            </div>
          </router-link>
        </div>

        <!-- 3 Tarjetas Inferiores: Cajón del Maipo, Valparaíso, Santiago -->
        <div
          v-for="spot in [destinations[1], destinations[2], destinations[4]].filter(Boolean)"
          :key="spot.id"
          class="col-4 col-md-4"
          data-reveal-item
        >
          <router-link 
            :to="{ path: '/experiencias', query: { city: spot.id } }"
            class="destination-showcase-card destination-showcase-card--spot d-block text-decoration-none position-relative overflow-hidden" 
          >
            <img :src="spot.image" :alt="spot.name" width="800" height="600" loading="lazy" decoding="async" class="dest-card-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover" @error="handleDestinationImageError">
            <div class="dest-card-overlay position-absolute top-0 start-0 w-100 h-100"></div>
            
            <div class="dest-card-content position-relative z-2 p-2 p-md-4 d-flex flex-column justify-content-end h-100 text-white">
              <div>
                <div class="dest-meta-line dest-meta-line--spot mb-1">
                  <span class="d-none d-md-inline">{{ spot.tag }}</span>
                  <span class="d-none d-md-inline mx-1 opacity-50">·</span>
                  <span class="tabular-nums">{{ getExperienceCount(spot.id) }} tours</span>
                </div>
                <h3 class="dest-title dest-title--spot h4 mb-1 mb-md-1">{{ spot.name }}</h3>
                <span class="dest-mini-sub d-none d-md-block mb-3">{{ spot.subtitle }}</span>
                <div class="dest-link dest-link--spot d-inline-flex align-items-center gap-1 gap-md-2">
                  <span class="d-none d-md-inline">Ver destino</span>
                  <span class="d-md-none">Ver</span>
                  <ArrowRight :size="13" :stroke-width="1.8" class="dest-arrow" aria-hidden="true" />
                </div>
              </div>
            </div>
          </router-link>
        </div>

      </div>

      <!-- CTA BANNER INTEGRAL: ACCESO DIRECTO AL CATÁLOGO UNIFICADO -->
      <div class="unified-catalog-cta-box p-4 p-md-5 text-center text-white position-relative overflow-hidden" data-reveal>
        <div class="position-relative z-2 max-w-700 mx-auto py-2">
          <h3 class="cta-banner-title display-6 mb-3">
            {{ destSection.ctaTitle || '¿Buscas una fecha, tour o cotización inmediata?' }}
          </h3>
          <p class="cta-banner-desc mb-4 mx-auto">
            {{ destSection.ctaDescription || `Accede a nuestras más de ${totalExperiences} expediciones activas. Cotiza según el número de pasajeros, filtra por modalidad privada o grupal y reserva en segundos.` }}
          </p>
          <div class="d-flex flex-wrap justify-content-center gap-3">
            <button 
              type="button"
              class="btn-banner-ivory py-3 px-5 fw-semibold rounded-pill d-inline-flex align-items-center gap-2"
              @click="goToAllExperiences"
            >
              <span>{{ destSection.ctaButtonText || 'Ver catálogo completo y reservar' }}</span>
              <ArrowRight :size="16" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

    </div>
  </section>
</template>

<style scoped lang="scss">
.max-w-700 { max-width: 700px; }
.max-w-500 { max-width: 500px; }

.destination-showcase-card {
  border-radius: 20px;
  border: 1px solid rgba(20, 126, 121, 0.14);
  box-shadow: 0 12px 32px -14px rgba(9, 47, 45, 0.25);
  transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.4s cubic-bezier(0.22, 1, 0.36, 1);

  .dest-card-img {
    transition: transform 0.75s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .dest-card-overlay {
    background: linear-gradient(
      180deg,
      rgba(9, 47, 45, 0.08) 0%,
      rgba(9, 47, 45, 0.12) 38%,
      rgba(9, 47, 45, 0.88) 100%
    );
    transition: background 0.35s ease;
  }

  &:hover {
    transform: translateY(-5px);
    box-shadow: 0 22px 44px -14px rgba(9, 47, 45, 0.36);

    .dest-card-img {
      transform: scale(1.06);
    }

    .dest-arrow {
      transform: translateX(4px);
    }
  }
}

.dest-meta-line {
  font-family: var(--font-sans);
  font-size: 0.8125rem;
  font-weight: 500;
  color: #CFE6E3;
  letter-spacing: 0.01em;
}

.dest-title {
  font-family: var(--font-display) !important;
  font-weight: 600;
  color: #F6FAF9 !important;
  line-height: 1.08;
  letter-spacing: -0.02em;
}

.dest-desc {
  font-size: 0.9375rem;
  color: rgba(246, 250, 249, 0.9) !important;
  line-height: 1.58;
}

.dest-mini-sub {
  font-size: 0.875rem;
  color: rgba(207, 230, 227, 0.92);
}

.dest-link {
  font-family: var(--font-sans);
  font-size: 0.875rem;
  font-weight: 600;
  color: #F6FAF9;
  border-bottom: 1px solid rgba(207, 230, 227, 0.55);
  padding-bottom: 0.2rem;

  .dest-arrow {
    transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

.unified-catalog-cta-box {
  background: linear-gradient(135deg, #275A57 0%, #316A66 56%, #3D7A75 100%);
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 16px 36px -18px rgba(31, 74, 71, 0.3);
}

.cta-banner-title {
  font-family: var(--font-display) !important;
  font-weight: 600;
  color: #F6FAF9 !important;
  line-height: 1.08;
  letter-spacing: -0.02em;
}

.cta-banner-desc {
  color: rgba(246, 250, 249, 0.9) !important;
  font-size: 1rem;
  line-height: 1.65;
  max-width: 60ch;
}

.btn-banner-ivory {
  background-color: #F6FAF9;
  color: #1D4B48 !important;
  border: none;
  font-family: var(--font-sans);
  font-size: 0.9rem;
  letter-spacing: 0.01em;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.22);
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease;

  &:hover {
    background-color: #CFE6E3;
    transform: translateY(-2px);
  }

  &:active {
    transform: scale(0.97);
  }
}

.destination-showcase-card--lead {
  min-height: 410px;
}

.destination-showcase-card--spot {
  height: 320px;
}

@media (max-width: 767.98px) {
  .destination-showcase-card {
    border-radius: 14px;
  }

  .destination-showcase-card--lead {
    min-height: 225px;
  }

  .destination-showcase-card--spot {
    height: 168px;
  }

  .dest-meta-line {
    font-size: 0.6875rem;
  }

  .dest-meta-line--spot {
    font-size: 0.625rem;
  }

  .dest-title--lead {
    font-size: 1.12rem !important;
    line-height: 1.12;
  }

  .dest-title--spot {
    font-size: 0.88rem !important;
    line-height: 1.14;
  }

  .dest-link {
    font-size: 0.75rem;
  }

  .dest-link--spot {
    font-size: 0.7rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .destination-showcase-card,
  .dest-card-img,
  .dest-arrow,
  .btn-banner-ivory {
    transition: none;
  }
}
</style>

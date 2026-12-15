<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowUpRight, Compass, MapPin, ConciergeBell, Luggage } from 'lucide-vue-next';
import { useContentStore, DEFAULT_DESTINATIONS, type ServiceItem } from '@/shared/stores/contentStore';
import { useServiceCardSlideshow } from '@/shared/lib/serviceGallery';
import { DESTINATIONS_MAP, formatLanguages } from '@/shared/lib/formatters';
import type { Experience } from '@/entities/experience/model/schemas';
import ExperienceModal from '@/widgets/experience-modal/ExperienceModal.vue';
import HomePackages from '@/widgets/home-packages/HomePackages.vue';
import ServiceDetailModal from '@/widgets/service-modal/ServiceDetailModal.vue';

const route = useRoute();
const router = useRouter();
const contentStore = useContentStore();

const {
  getServiceSlideImages,
  getActiveSlideIndex,
  hoveredCardId
} = useServiceCardSlideshow(() => contentStore.content.home.services.items);

// Fechas por defecto
const todayDate = new Date().toISOString().split('T')[0];
const defaultNextDay = new Date(Date.now() + 86400000).toISOString().split('T')[0];

// State Buscador & Filtros
const searchQuery = ref('');
const searchDate = ref('');
const searchPax = ref(1);
const selectedCity = ref('');
const selectedZone = ref('all');
const selectedModality = ref('all'); // all, grupales, privadas, medida, transporte
const activeInfoDestinationId = ref<string | null>(null);

// Metadatos enriquecidos de Destinos Emblemáticos
interface DestinationMeta {
  id: string;
  name: string;
  subtitle: string;
  zone: string;
  zoneId: string;
  coverImage: string;
  description: string;
  highlights: string[];
  climate: string;
  bestSeason: string;
  altitude: string;
}

const destinationsMeta = computed<DestinationMeta[]>(() => {
  const list = (contentStore.content.destinations && contentStore.content.destinations.length > 0)
    ? contentStore.content.destinations
    : DEFAULT_DESTINATIONS;
  return list.map(d => ({
    id: d.id,
    name: d.name,
    subtitle: d.subtitle,
    zone: d.zone,
    zoneId: d.zoneId,
    coverImage: d.image,
    description: d.description,
    highlights: d.highlights || [],
    climate: d.climate,
    bestSeason: d.bestSeason,
    altitude: d.altitude
  }));
});

const listingContent = computed(() => {
  const l = contentStore.content.listing;
  return {
    heroImage: l?.heroImage || 'https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=1920&q=80',
    heroBadge: l?.heroBadge || 'Catálogo Wamani Experience',
    heroTitle: l?.heroTitle || 'Expediciones, Destinos & Servicios',
    heroSubtitle: l?.heroSubtitle || 'Descubre Santiago, la Cordillera de los Andes y la costa central. Selecciona tu territorio, elige tu formato de viaje (grupal, privado o a medida) y cotiza tu aventura en vivo con guías certificados y logística integral.',
    destinationsBadge: l?.destinationsBadge || 'Territorios Únicos',
    destinationsTitle: l?.destinationsTitle || 'Nuestros Destinos en Chile',
    destinationsSubtitle: l?.destinationsSubtitle || 'Explora los territorios más emblemáticos de Chile Central y conoce su geografía, clima y atractivos imperdibles.',
    catalogTitle: l?.catalogTitle || 'Explorar Expediciones',
    catalogSubtitle: l?.catalogSubtitle || 'Ajusta fecha y pasajeros para cotizar en tiempo real',
    corporateBanner: {
      badge: l?.corporateBanner?.badge || 'Empresas, Universidades & Grupos Privados',
      title: l?.corporateBanner?.title || '¿Necesitas una expedición personalizada o a medida?',
      description: l?.corporateBanner?.description || 'Diseñamos experiencias corporativas, salidas formativas, team building y logística de transporte privado con acompañamiento profesional en cualquier territorio de Chile.',
      buttonText: l?.corporateBanner?.buttonText || 'Cotizar Salida a Medida'
    }
  };
});

// Destino seleccionado solo para mostrar ficha informativa
const currentInfoDestination = computed(() => {
  if (!activeInfoDestinationId.value) return null;
  return destinationsMeta.value.find(d => d.id === activeInfoDestinationId.value) || null;
});

const toggleDestinationInfo = (destinationId: string) => {
  activeInfoDestinationId.value = activeInfoDestinationId.value === destinationId ? null : destinationId;
};

// Modalidades de viaje
const modalities = [
  { id: 'all', label: 'Todas las Salidas', icon: 'bi-collection' },
  { id: 'grupales', label: 'Salidas Grupales', icon: 'bi-people' },
  { id: 'privadas', label: 'Privadas VIP', icon: 'bi-gem' },
  { id: 'medida', label: 'A Medida / Empresas', icon: 'bi-briefcase' },
  { id: 'transporte', label: 'Transporte & Transfers', icon: 'bi-car-front' }
];

// Sub-navegación interna de la página estilo píldora
const subnavSections = [
  { id: 'catalogo', label: 'Ver Catálogo', icon: Compass },
  { id: 'destinos', label: 'Destinos', icon: MapPin },
  { id: 'servicios', label: 'Formatos de Servicio', icon: ConciergeBell },
  { id: 'paquetes', label: 'Paquetes & Combos', icon: Luggage }
];

const activeSubnav = ref('catalogo');

// Modal Detalle y Reserva de Tour
const selectedExperience = ref<Experience | null>(null);

// Modal de Información de Servicio
const selectedService = ref<ServiceItem | null>(null);

const openServiceModal = (service: ServiceItem) => {
  selectedService.value = service;
  document.body.style.overflow = 'hidden';
};

const closeServiceModal = () => {
  selectedService.value = null;
  document.body.style.overflow = '';
};

const getCityName = (id: string) => {
  const found = destinationsMeta.value.find(d => d.id === id);
  if (found) return found.name.split('&')[0].trim();
  if (DESTINATIONS_MAP[id]) return DESTINATIONS_MAP[id];
  return id.replace('dest-', '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
};

// Helper de correspondencia de destino para soportar clústeres
const isExperienceInDestination = (expDestinationId: string, targetDestId: string): boolean => {
  if (expDestinationId === targetDestId) return true;
  if (targetDestId === 'dest-vinas') {
    return ['dest-concha-y-toro', 'dest-casablanca', 'dest-santa-rita', 'dest-undurraga', 'dest-alyan'].includes(expDestinationId);
  }
  if (targetDestId === 'dest-cordillera-santiago') {
    return ['dest-cordillera-santiago', 'dest-portillo'].includes(expDestinationId);
  }
  if (targetDestId === 'dest-valparaiso-vina') {
    return ['dest-valparaiso-vina', 'dest-isla-negra'].includes(expDestinationId);
  }
  return false;
};

// Contador de experiencias por destino (solo activas)
const getExperienceCountByCity = (cityId: string) => {
  return contentStore.activeExperiences.filter(e => isExperienceInDestination(e.destinationId, cityId)).length;
};

// Filtrado reactivo completo
const filteredExperiences = computed(() => {
  return contentStore.activeExperiences.filter(exp => {
    // 1. Filtro de búsqueda por texto libre
    const query = searchQuery.value.trim().toLowerCase();
    const matchesSearch = query ? (
      exp.title.toLowerCase().includes(query) ||
      (exp.tags && exp.tags.some(t => t.toLowerCase().includes(query))) ||
      (exp.summary && exp.summary.toLowerCase().includes(query)) ||
      (exp.destinationId && getCityName(exp.destinationId).toLowerCase().includes(query))
    ) : true;

    // 2. Filtro por destino puntual (ciudad o clúster)
    const matchesCity = selectedCity.value ? isExperienceInDestination(exp.destinationId, selectedCity.value) : true;

    // 4. Filtro por macrozona de Chile
    const matchesZone = selectedZone.value === 'all' || exp.macroZone === selectedZone.value;

    // 5. Filtro por modalidad de servicio
    let matchesModality = true;
    if (selectedModality.value === 'privadas') {
      matchesModality = Boolean(exp.pricing?.privateTourPrice) ||
        exp.categories.some(c => /privad|premium|exclusiv|vip/i.test(c)) ||
        exp.tags.some(t => /privad|vip|helic|premium|noche|nocturno|sunset/i.test(t));
    } else if (selectedModality.value === 'grupales') {
      matchesModality = (exp.capacity?.max ?? 12) >= 6 &&
        !exp.tags.some(t => /helic|privad/i.test(t));
    } else if (selectedModality.value === 'medida') {
      matchesModality = exp.categories.some(c => /cultura|vino|aventura|ciudad/i.test(c));
    } else if (selectedModality.value === 'transporte') {
      matchesModality = exp.tags.some(t => /transfer|transporte|hop-on|bus/i.test(t)) ||
        exp.categories.some(c => /transporte|ciudad/i.test(c));
    }

    return matchesSearch && matchesCity && matchesZone && matchesModality;
  });
});

const getResponsivePageSize = () => (typeof window !== 'undefined' && window.innerWidth >= 992 ? 9 : 10);
const pageSize = ref(getResponsivePageSize());
const currentPage = ref(1);

const handleViewportResize = () => {
  const nextSize = getResponsivePageSize();
  if (pageSize.value !== nextSize) {
    pageSize.value = nextSize;
  }
};

const totalPages = computed(() => Math.max(1, Math.ceil(filteredExperiences.value.length / pageSize.value)));

const paginatedExperiences = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredExperiences.value.slice(start, start + pageSize.value);
});

const pageNumbers = computed(() => Array.from({ length: totalPages.value }, (_, i) => i + 1));

watch([searchQuery, selectedCity, selectedZone, selectedModality], () => {
  currentPage.value = 1;
});

watch(totalPages, (max) => {
  if (currentPage.value > max) currentPage.value = max;
});

const goToPage = (page: number) => {
  const clamped = Math.min(Math.max(1, page), totalPages.value);
  if (clamped === currentPage.value) return;
  currentPage.value = clamped;
  const el = document.getElementById('catalogo');
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

const resetFilters = () => {
  searchQuery.value = '';
  searchDate.value = '';
  searchPax.value = 1;
  selectedCity.value = '';
  selectedZone.value = 'all';
  selectedModality.value = 'all';
};

const hasActiveFilters = computed(() => {
  return searchQuery.value !== '' ||
    searchDate.value !== '' ||
    searchPax.value > 1 ||
    selectedCity.value !== '' ||
    selectedZone.value !== 'all' ||
    selectedModality.value !== 'all';
});

const closeModal = () => {
  selectedExperience.value = null;
  document.body.style.overflow = '';
};

// Formato y cálculos
const formatCurrency = (val: number, currency: string) => {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency, maximumFractionDigits: 0 }).format(val);
};

const contactCustomQuote = (serviceName?: string) => {
  const wa = contentStore.content.contact.whatsappNumber || '56985673376';
  const prefix = serviceName ? `Hola Wamani Experience, deseo cotizar el servicio de *${serviceName}*.` : 'Hola Wamani Experience, deseo solicitar una propuesta a medida para nuestro grupo.';
  const msg = encodeURIComponent(`${prefix}\n\nSomos aproximadamente ${searchPax.value} personas con fecha tentativa: ${searchDate.value || 'Por definir'}.\n¿Podrían brindarnos asesoría y disponibilidad?`);
  window.open(`https://wa.me/${wa}?text=${msg}`, '_blank');
};

const scrollToHash = () => {
  if (route.hash) {
    setTimeout(() => {
      const el = document.querySelector(route.hash);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 250);
  }
};

let sectionObserver: IntersectionObserver | null = null;

onMounted(() => {
  if (route.query.q) searchQuery.value = route.query.q as string;
  if (route.query.date) searchDate.value = route.query.date as string;
  if (route.query.pax) searchPax.value = Number(route.query.pax) || 1;
  if (route.query.city) {
    selectedCity.value = route.query.city as string;
    const dest = destinationsMeta.value.find(d => d.id === route.query.city);
    if (dest) selectedZone.value = dest.zoneId;
  }
  if (route.query.zone) selectedZone.value = route.query.zone as string;
  if (route.query.modality) selectedModality.value = route.query.modality as string;
  scrollToHash();

  if (route.hash) {
    const cleanHash = route.hash.replace('#', '');
    if (subnavSections.some(s => s.id === cleanHash)) {
      activeSubnav.value = cleanHash;
    }
  }

  // Observer de secciones para sincronizar la píldora activa con el scroll
  if (typeof IntersectionObserver !== 'undefined') {
    sectionObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.2) {
          activeSubnav.value = entry.target.id;
        }
      });
    }, { threshold: [0.2, 0.4] });

    subnavSections.forEach(s => {
      const el = document.getElementById(s.id);
      if (el) sectionObserver?.observe(el);
    });
  }

  window.addEventListener('resize', handleViewportResize, { passive: true });
});

onUnmounted(() => {
  sectionObserver?.disconnect();
  sectionObserver = null;
  window.removeEventListener('resize', handleViewportResize);
});

const getExperienceRoute = (slug: string) => ({
  path: `/experiencias/${slug}`,
  query: {
    ...(searchDate.value ? { date: searchDate.value } : {}),
    ...(searchPax.value > 1 ? { pax: String(searchPax.value) } : {})
  }
});

watch(() => route.hash, () => {
  scrollToHash();
});

watch(() => route.query, (newQ) => {
  if (newQ.city && newQ.city !== selectedCity.value) {
    selectedCity.value = newQ.city as string;
  }
});
</script>

<template>
  <div class="portfolio-page">
    
    <!-- 1. HERO INTEGRAL: EXPEDICIONES, DESTINOS & SERVICIOS -->
    <header
      class="portfolio-hero position-relative d-flex align-items-center justify-content-center text-center"
      :style="{ backgroundImage: `url(${listingContent.heroImage})` }"
    >
      <div class="hero-overlay"></div>
      <div class="position-relative z-1 text-white px-3 max-w-900 mx-auto">
        <h1 class="display-4 fw-semibold mb-3 font-serif text-white hero-editorial-title">
          {{ listingContent.heroTitle }}
        </h1>
        <p class="lead fw-normal text-white mb-4 hero-editorial-sub mx-auto" style="max-width: 680px;">
          {{ listingContent.heroSubtitle }}
        </p>

        <!-- Sub-navegación rápida interna -->
        <div class="pt-2 subnav-pills-bar mx-auto">
          <a 
            v-for="sec in subnavSections" 
            :key="sec.id"
            :href="'#' + sec.id" 
            class="btn btn-sm rounded-pill px-3 py-2 fw-semibold d-inline-flex align-items-center justify-content-center gap-2 text-decoration-none subnav-pill-item"
            :class="activeSubnav === sec.id ? 'btn-subnav-active' : 'btn-subnav'"
            @click="activeSubnav = sec.id"
          >
            <component :is="sec.icon" :size="15" :stroke-width="1.8" class="flex-shrink-0" aria-hidden="true" />
            <span class="text-truncate">{{ sec.label }}</span>
          </a>
        </div>
      </div>
    </header>

    <!-- 2. VITRINA INFORMATIVA DE DESTINOS EMBLEMÁTICOS -->
    <section id="destinos" class="py-4 py-lg-5 destinations-section editorial-section-sand position-relative">
      <div class="container py-2">
        <div class="text-center mb-4">
          <h2 class="editorial-heading display-5 mb-2">{{ listingContent.destinationsTitle }}</h2>
          <p class="editorial-lead mx-auto max-w-700 mb-0" style="font-size: 1rem;">
            {{ listingContent.destinationsSubtitle }}
          </p>
        </div>

        <!-- Fichas Visuales Informativas de Destinos (Grilla 2x3 en móvil, 3x2 en escritorio) -->
        <div class="row g-2 g-md-3 justify-content-center mb-4">
          <div 
            v-for="dest in destinationsMeta" 
            :key="dest.id" 
            class="col-6 col-lg-4"
          >
            <div 
              class="destination-pill-card p-3 rounded-4 cursor-pointer position-relative overflow-hidden text-white d-flex flex-column justify-content-end"
              :class="{ 'destination-active': activeInfoDestinationId === dest.id }"
              role="button"
              tabindex="0"
              :aria-expanded="activeInfoDestinationId === dest.id"
              @click="toggleDestinationInfo(dest.id)"
              @keydown.enter.prevent="toggleDestinationInfo(dest.id)"
              @keydown.space.prevent="toggleDestinationInfo(dest.id)"
            >
              <img :src="dest.coverImage" :alt="dest.name" width="400" height="220" loading="lazy" @error="($event.target as HTMLImageElement).src = '/hero-poster.jpg'" class="destination-bg-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover">
              <div class="destination-pill-overlay position-absolute top-0 start-0 w-100 h-100"></div>
              
              <div class="position-relative z-2">
                <div class="dest-card-meta d-block mb-1">
                  {{ dest.zone }} · {{ getExperienceCountByCity(dest.id) === 1 ? '1 expedición' : `${getExperienceCountByCity(dest.id)} expediciones` }}
                </div>
                <h3 class="dest-card-name font-serif fw-semibold mb-0 text-white">{{ dest.name }}</h3>
              </div>
            </div>
          </div>
        </div>

        <!-- Ficha Informativa Contextual del Destino Seleccionado (Diseño Editorial Luminoso) -->
        <div v-if="currentInfoDestination" class="destination-context-banner p-3 p-md-4 rounded-4 mb-4 position-relative">
          <button 
            type="button"
            class="dest-banner-close-btn rounded-circle position-absolute top-0 end-0 m-3 d-flex align-items-center justify-content-center"
            aria-label="Cerrar ficha del destino"
            @click="activeInfoDestinationId = null"
          >
            <i class="bi bi-x-lg" aria-hidden="true"></i>
          </button>
          
          <div class="row align-items-start g-3 g-lg-4">
            <div class="col-lg-8 pe-5 pe-lg-4">
              <span class="badge fw-semibold px-3 py-1 rounded-pill mb-2" style="background-color: #E3F0EE; color: #0D5B57; font-size: 0.75rem;">
                {{ currentInfoDestination.zone }}
              </span>
              <h3 class="display-6 font-serif fw-semibold mb-2 dest-banner-title">{{ currentInfoDestination.name }}</h3>
              <p class="mb-3 dest-banner-desc">{{ currentInfoDestination.description }}</p>
              
              <div class="row g-2 pt-1">
                <div class="col-12 col-sm-4">
                  <div class="dest-stat-pill p-2 px-3 h-100">
                    <span class="d-flex align-items-center gap-1 fw-semibold mb-1" style="font-size: 0.72rem; color: #0D5B57;">
                      <i class="bi bi-cloud-sun" style="color: #147E79;" aria-hidden="true"></i> Clima
                    </span>
                    <span class="d-block" style="font-size: 0.8rem; color: #1C1C1E;">{{ currentInfoDestination.climate }}</span>
                  </div>
                </div>
                <div class="col-12 col-sm-4">
                  <div class="dest-stat-pill p-2 px-3 h-100">
                    <span class="d-flex align-items-center gap-1 fw-semibold mb-1" style="font-size: 0.72rem; color: #0D5B57;">
                      <i class="bi bi-calendar-check" style="color: #147E79;" aria-hidden="true"></i> Mejor temporada
                    </span>
                    <span class="d-block" style="font-size: 0.8rem; color: #1C1C1E;">{{ currentInfoDestination.bestSeason }}</span>
                  </div>
                </div>
                <div class="col-12 col-sm-4">
                  <div class="dest-stat-pill p-2 px-3 h-100">
                    <span class="d-flex align-items-center gap-1 fw-semibold mb-1" style="font-size: 0.72rem; color: #0D5B57;">
                      <i class="bi bi-alt" style="color: #147E79;" aria-hidden="true"></i> Altitud
                    </span>
                    <span class="d-block" style="font-size: 0.8rem; color: #1C1C1E;">{{ currentInfoDestination.altitude }}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="col-lg-4 border-start-lg ps-lg-4 pt-2 pt-lg-0 dest-banner-highlights">
              <h4 class="h6 fw-semibold mb-2" style="color: #0D5B57;">Imperdibles en esta zona</h4>
              <ul class="list-unstyled mb-0 d-flex flex-column gap-2">
                <li v-for="(h, idx) in currentInfoDestination.highlights" :key="idx" class="d-flex align-items-start gap-2" style="font-size: 0.84rem; color: #2D3D3B;">
                  <i class="bi bi-check-circle-fill flex-shrink-0 mt-1" style="color: #147E79; font-size: 0.82rem;" aria-hidden="true"></i>
                  <span>{{ h }}</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

      </div>
    </section>

    <!-- 3. MOTOR DE BÚSQUEDA Y CATÁLOGO DE EXPEDICIONES -->
    <div id="catalogo" class="container py-4 py-lg-5">
      
      <!-- ENCABEZADO Y BUSCADOR CENTRADO EDITORIAL -->
      <div class="catalog-header-container text-center mb-4 mb-lg-5">
        <h2 class="editorial-heading display-5 mb-2">
          {{ listingContent.catalogTitle }}
        </h2>
        <p class="editorial-lead mb-4 mx-auto max-w-700">
          {{ listingContent.catalogSubtitle }}
        </p>

        <!-- CONTENEDOR BUSCADOR BOUTIQUE EN BLANCO ANDINO -->
        <div class="search-filter-box mx-auto p-3 p-md-4 rounded-4">
          <div class="row g-3 align-items-center">
            
            <!-- 1. Input de Búsqueda -->
            <div class="col-12" :class="hasActiveFilters ? 'col-lg-4' : 'col-lg-5'">
              <div class="input-icon-wrapper position-relative">
                <i class="bi bi-search search-icon" aria-hidden="true"></i>
                <input 
                  v-model="searchQuery" 
                  type="search" 
                  class="form-control custom-search-input fw-medium" 
                  placeholder="Tour, destino o actividad..."
                  aria-label="Buscar tour, destino o actividad"
                >
              </div>
            </div>

            <!-- 2. Selector de Fecha de Viaje -->
            <div class="col-12 col-sm-6 col-lg-3">
              <div class="input-icon-wrapper position-relative">
                <i class="bi bi-calendar3 select-icon" aria-hidden="true"></i>
                <input 
                  v-model="searchDate" 
                  type="date" 
                  :min="todayDate" 
                  class="form-control custom-select-input fw-medium" 
                  title="Fecha estimada de excursión"
                  aria-label="Seleccionar fecha"
                >
              </div>
            </div>

            <!-- 3. Selector de Pasajeros -->
            <div class="col-12 col-sm-6 col-lg-4">
              <div class="input-icon-wrapper position-relative">
                <i class="bi bi-people-fill select-icon" aria-hidden="true"></i>
                <select v-model="searchPax" class="form-select custom-select-input fw-medium" aria-label="Número de personas">
                  <option :value="1">1 Persona</option>
                  <option :value="2">2 Personas</option>
                  <option :value="3">3 Personas</option>
                  <option :value="4">4 Personas</option>
                  <option :value="5">5 Personas</option>
                  <option :value="6">6 Personas</option>
                  <option :value="8">8 Personas</option>
                  <option :value="10">10+ Grupo</option>
                </select>
              </div>
            </div>

            <!-- Botón Limpiar Filtros -->
            <div class="col-12 col-lg-1 d-flex align-items-center justify-content-center" v-if="hasActiveFilters">
              <button 
                type="button"
                class="btn btn-outline-primary btn-sm rounded-circle p-2 d-flex align-items-center justify-content-center fw-bold" 
                @click="resetFilters" 
                aria-label="Limpiar todos los filtros"
                title="Limpiar todos los filtros"
                style="width: 44px; height: 44px;"
              >
                <i class="bi bi-x-lg" aria-hidden="true"></i>
              </button>
            </div>

          </div>

          <!-- Contador de Resultados & Configuración de Viaje -->
          <div class="d-flex flex-wrap justify-content-between align-items-center mt-3 pt-3 search-meta-footer px-1 gap-2">
            <span class="small fw-semibold search-results-count">
              <i class="bi bi-compass me-1" style="color: #147E79;" aria-hidden="true"></i>
              <template v-if="totalPages > 1">
                Mostrando <strong style="color: #0D5B57;">{{ paginatedExperiences.length }}</strong> de <strong style="color: #0D5B57;">{{ filteredExperiences.length }}</strong> expediciones disponibles (Página {{ currentPage }} de {{ totalPages }})
              </template>
              <template v-else>
                Mostrando <strong style="color: #0D5B57;">{{ filteredExperiences.length }}</strong> {{ filteredExperiences.length === 1 ? 'expedición disponible' : 'expediciones disponibles' }}
              </template>
            </span>
            <div class="d-flex align-items-center gap-2">
              <span class="badge small px-3 py-1 fw-semibold search-meta-chip">
                <i class="bi bi-person-fill me-1" style="color: #147E79;" aria-hidden="true"></i> Cotizando para <strong>{{ searchPax }} {{ searchPax === 1 ? 'persona' : 'personas' }}</strong>
              </span>
              <span v-if="searchDate" class="badge small px-3 py-1 fw-semibold search-meta-chip">
                <i class="bi bi-calendar-event me-1" style="color: #147E79;" aria-hidden="true"></i> {{ searchDate }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- GRID EDITORIAL DE TARJETAS DE EXPEDICIÓN (2 columnas en móvil, 3 en escritorio) -->
      <div class="row g-3 g-md-4 g-xl-5 mb-4 mb-md-5">
        <div v-for="exp in paginatedExperiences" :key="exp.id" class="col-6 col-md-6 col-lg-4">
          <router-link
            :to="getExperienceRoute(exp.slug)"
            class="listing-exp-card h-100 d-flex flex-column text-decoration-none"
          >
            <div class="listing-exp-media position-relative overflow-hidden">
              <img
                :src="exp.coverImage.url"
                :alt="exp.coverImage.alt || exp.title"
                width="640"
                height="480"
                loading="lazy"
                decoding="async"
                @error="($event.target as HTMLImageElement).src = '/hero-poster.jpg'"
                class="w-100 h-100 object-fit-cover listing-exp-img"
              >
            </div>

            <div class="p-2 p-sm-3 p-md-4 d-flex flex-column flex-grow-1">
              <div class="d-flex flex-wrap align-items-center gap-1 gap-md-2 mb-1 mb-md-2 listing-meta-row">
                <span>{{ getCityName(exp.destinationId) }}</span>
                <template v-if="exp.duration">
                  <span class="opacity-50">·</span>
                  <span>
                    {{ exp.duration.value }}
                    <span class="d-md-none">{{ exp.duration.unit === 'hours' ? 'h' : 'd' }}</span>
                    <span class="d-none d-md-inline">{{ exp.duration.unit === 'hours' ? 'horas' : 'días' }}</span>
                  </span>
                </template>
                <template v-if="exp.languages && exp.languages.length">
                  <span class="opacity-50 d-none d-md-inline">·</span>
                  <span class="d-none d-md-inline">{{ formatLanguages(exp.languages) }}</span>
                </template>
              </div>

              <h3 class="listing-exp-title mb-2">
                {{ exp.title }}
              </h3>
              <p class="listing-exp-summary d-none d-md-block mb-0">
                {{ exp.summary }}
              </p>

              <div class="mt-auto pt-2 pt-md-3 listing-card-divider d-flex justify-content-between align-items-end gap-2">
                <div class="min-w-0 tabular-nums">
                  <span class="d-none d-md-block listing-price-label">
                    {{ searchPax > 1 ? `Total (${searchPax} personas)` : 'Desde por persona' }}
                  </span>
                  <strong class="listing-price-clp notranslate" translate="no">
                    {{ formatCurrency((exp.pricing ? exp.pricing.basePrice : 50000) * searchPax, 'CLP') }}
                  </strong>
                  <div
                    v-if="exp.pricing?.childPrice !== null && exp.pricing?.childPrice !== undefined"
                    class="listing-child-rate d-none d-md-block mt-1 notranslate"
                    translate="no"
                  >
                    Niños ≤{{ Math.min(13, exp.pricing.childMaxAge || 13) }} años: {{ formatCurrency(exp.pricing.childPrice, 'CLP') }}
                  </div>
                </div>
                <span class="listing-text-link d-inline-flex align-items-center gap-1 flex-shrink-0">
                  <span class="d-none d-md-inline">Ver tour</span>
                  <ArrowUpRight :size="15" :stroke-width="1.9" class="cta-arrow" aria-hidden="true" />
                </span>
              </div>
            </div>
          </router-link>
        </div>
        
        <!-- Estado Vacío -->
        <div v-if="filteredExperiences.length === 0" class="col-12 text-center py-5 editorial-card rounded-4 p-5">
          <i class="bi bi-search fs-1 d-block mb-3" style="color: #147E79;" aria-hidden="true"></i>
          <h3 class="h4 font-serif mb-2" style="color: #1C1C1E;">No se encontraron expediciones con los filtros actuales</h3>
          <p class="small mb-3" style="color: #4C4C4C;">Intenta cambiar la macrozona, destino o limpiar los criterios de búsqueda.</p>
          <button class="btn-wamani-editorial btn-sm px-4 py-2" @click="resetFilters">
            Restablecer Filtros
          </button>
        </div>
      </div>

      <!-- PAGINACIÓN 9 EN 9 (3x3) -->
      <nav v-if="totalPages > 1" aria-label="Paginación de expediciones" class="catalog-pagination d-flex flex-column align-items-center gap-2 mb-5">
        <div class="d-flex flex-wrap align-items-center justify-content-center gap-2">
          <button
            type="button"
            class="btn btn-sm rounded-pill px-3 py-2 fw-semibold d-inline-flex align-items-center gap-1 pagination-pill-btn"
            :disabled="currentPage === 1"
            aria-label="Página anterior"
            @click="goToPage(currentPage - 1)"
          >
            <i class="bi bi-chevron-left" aria-hidden="true"></i>
            <span>Anterior</span>
          </button>

          <button
            v-for="page in pageNumbers"
            :key="page"
            type="button"
            class="btn btn-sm rounded-circle fw-semibold d-inline-flex align-items-center justify-content-center pagination-pill-btn pagination-num-btn"
            :class="{ 'is-active': page === currentPage }"
            :aria-label="`Ir a página ${page}`"
            :aria-current="page === currentPage ? 'page' : undefined"
            @click="goToPage(page)"
          >
            {{ page }}
          </button>

          <button
            type="button"
            class="btn btn-sm rounded-pill px-3 py-2 fw-semibold d-inline-flex align-items-center gap-1 pagination-pill-btn"
            :disabled="currentPage === totalPages"
            aria-label="Página siguiente"
            @click="goToPage(currentPage + 1)"
          >
            <span>Siguiente</span>
            <i class="bi bi-chevron-right" aria-hidden="true"></i>
          </button>
        </div>
        <span class="small fw-medium" style="color: #6E6D68;">
          Página {{ currentPage }} de {{ totalPages }}
        </span>
      </nav>

    </div>

    <!-- 4. PAQUETES & COMBOS MULTIDÍA -->
    <div id="paquetes">
      <HomePackages />
    </div>

    <!-- 5. FORMATOS DE SERVICIO WAMANI & COTIZACIONES A MEDIDA -->
    <section id="servicios" class="services-unified-section editorial-section-sand py-4 py-lg-5 position-relative">
      <div class="container py-2 py-lg-3">
        
        <div class="text-center mb-4 mb-lg-5">
          <span class="editorial-eyebrow mb-2">Formatos y Modalidades</span>
          <h2 class="editorial-heading display-5 mb-3">
            {{ contentStore.content.home.services.title }}
          </h2>
          <p class="editorial-lead max-w-700 mx-auto mb-0">
            {{ contentStore.content.home.services.description }}
          </p>
        </div>

        <!-- Fila 1: 3 Tarjetas -->
        <div class="row g-4 justify-content-center mb-4">
          <div 
            v-for="service in contentStore.content.home.services.items.slice(0, 3)" 
            :key="service.id" 
            class="col-12 col-md-6 col-lg-4"
          >
            <div 
              class="service-card position-relative overflow-hidden cursor-pointer shadow-sm rounded-custom card-border" 
              @mouseenter="hoveredCardId = service.id"
              @mouseleave="hoveredCardId = null"
              @click="openServiceModal(service)"
            >
              <div class="card-image-wrapper position-absolute top-0 start-0 w-100 h-100">
                <img
                  v-for="(slideUrl, slideIdx) in getServiceSlideImages(service).filter(Boolean)"
                  :key="`${service.id}-ls-${slideIdx}`"
                  :src="slideUrl"
                  :alt="service.title"
                  class="position-absolute top-0 start-0 w-100 h-100 object-fit-cover service-slide-img"
                  :class="getActiveSlideIndex(service) === slideIdx ? 'opacity-100' : 'opacity-0'"
                >
                <div class="card-overlay position-absolute top-0 start-0 w-100 h-100 transition-all duration-500"></div>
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
                <span class="font-sans text-uppercase tracking-wide small mb-1 d-block fw-semibold" style="color: #CFE6E3; letter-spacing: 0.14em; font-size: 0.74rem;">
                  {{ service.subtitle }}
                </span>
                <h3 class="font-serif h3 text-white mb-0 fw-semibold" style="font-size: 1.55rem;">
                  {{ service.title }}
                </h3>
                
                <div class="mt-3 btn-anim">
                  <span class="d-inline-flex align-items-center gap-2 font-sans text-uppercase tracking-wide small pb-1 fw-bold" style="color: #CFE6E3; font-size: 0.74rem; letter-spacing: 0.1em; border-bottom: 1px solid rgba(207, 230, 227, 0.55);">
                    Ver Detalles 
                    <i class="bi bi-arrow-right"></i>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Fila 2: Resto de Tarjetas Panorámicas -->
        <div class="row g-4 justify-content-center">
          <div 
            v-for="service in contentStore.content.home.services.items.slice(3)" 
            :key="service.id" 
            class="col-12 col-md-6 col-lg-6"
          >
            <div 
              class="service-card service-card--wide position-relative overflow-hidden cursor-pointer shadow-sm rounded-custom card-border" 
              @mouseenter="hoveredCardId = service.id"
              @mouseleave="hoveredCardId = null"
              @click="openServiceModal(service)"
            >
              <div class="card-image-wrapper position-absolute top-0 start-0 w-100 h-100">
                <img
                  v-for="(slideUrl, slideIdx) in getServiceSlideImages(service).filter(Boolean)"
                  :key="`${service.id}-ls-${slideIdx}`"
                  :src="slideUrl"
                  :alt="service.title"
                  class="position-absolute top-0 start-0 w-100 h-100 object-fit-cover service-slide-img"
                  :class="getActiveSlideIndex(service) === slideIdx ? 'opacity-100' : 'opacity-0'"
                >
                <div class="card-overlay position-absolute top-0 start-0 w-100 h-100 transition-all duration-500"></div>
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
                <span class="font-sans text-uppercase tracking-wide small mb-1 d-block fw-semibold" style="color: #CFE6E3; letter-spacing: 0.14em; font-size: 0.74rem;">
                  {{ service.subtitle }}
                </span>
                <h3 class="font-serif h3 text-white mb-0 fw-semibold" style="font-size: 1.55rem;">
                  {{ service.title }}
                </h3>
                
                <div class="mt-3 btn-anim">
                  <span class="d-inline-flex align-items-center gap-2 font-sans text-uppercase tracking-wide small pb-1 fw-bold" style="color: #CFE6E3; font-size: 0.74rem; letter-spacing: 0.1em; border-bottom: 1px solid rgba(207, 230, 227, 0.55);">
                    Ver Detalles 
                    <i class="bi bi-arrow-right"></i>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Banner Especial de Cotización Corporativa / A Medida -->
        <div class="corporate-banner mt-5 p-4 p-md-5 rounded-4 shadow-lg text-white d-flex flex-column flex-md-row align-items-center justify-content-between gap-4">
          <div class="text-center text-md-start">
            <span class="badge bg-dark bg-opacity-75 text-accent px-3 py-1 rounded-pill mb-2 fw-bold" style="color: #CFE6E3 !important;">
              <i class="bi bi-buildings me-1"></i> {{ listingContent.corporateBanner.badge }}
            </span>
            <h3 class="h3 fw-bold mb-2 font-serif text-white">{{ listingContent.corporateBanner.title }}</h3>
            <p class="mb-0 text-white-50 max-w-700" style="color: rgba(255,255,255,0.85) !important;">
              {{ listingContent.corporateBanner.description }}
            </p>
          </div>
          <button 
            class="btn btn-whatsapp-custom py-3 px-4 fw-bold text-nowrap d-flex align-items-center gap-2 shadow-sm rounded-pill"
            @click="contactCustomQuote()"
          >
            <i class="bi bi-whatsapp fs-5"></i>
            <span>{{ listingContent.corporateBanner.buttonText }}</span>
          </button>
        </div>

      </div>
    </section>

    <ServiceDetailModal
      :service="selectedService"
      cta-mode="whatsapp-only"
      @close="closeServiceModal"
      @whatsapp="contactCustomQuote"
    />

    <!-- 6. MODAL FLOTANTE DE DETALLE Y RESERVA DE EXPEDICIÓN -->
    <ExperienceModal 
      :experience="selectedExperience" 
      :initial-date="searchDate || defaultNextDay" 
      :initial-pax="searchPax || 1" 
      @close="closeModal" 
    />

  </div>
</template>

<style scoped lang="scss">
@import '@/assets/styles/variables';

.max-w-700 { max-width: 700px; }
.max-w-900 { max-width: 900px; }

.portfolio-hero {
  height: auto;
  min-height: 420px;
  padding-top: 6.5rem;
  padding-bottom: 3rem;
  overflow: hidden;
  background: url('https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=1920&q=80') center/cover no-repeat;
  background-attachment: fixed;

  @media (max-width: 991.98px) {
    min-height: 360px;
    padding-top: 5.75rem;
    padding-bottom: 2.5rem;
    background-attachment: scroll;
  }
  
  .hero-overlay {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: linear-gradient(
      180deg,
      rgba(9, 47, 45, 0.42) 0%,
      rgba(9, 47, 45, 0.25) 45%,
      rgba(9, 47, 45, 0.84) 100%
    );
  }
}

.hero-badge-glass {
  background: rgba(9, 47, 45, 0.56);
  border: 1px solid rgba(207, 230, 227, 0.42);
  backdrop-filter: blur(8px);
}

.hero-editorial-title {
  font-family: var(--font-display) !important;
  color: #F6FAF9 !important;
  letter-spacing: -0.015em;
  line-height: 1.05;
  text-shadow: 0 6px 28px rgba(0, 0, 0, 0.55);
}

.hero-editorial-sub {
  color: rgba(246, 250, 249, 0.92) !important;
  font-size: 1.08rem;
  line-height: 1.6;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.55);
}

// Píldoras de sub-navegación sobre Hero oscuro
.btn-subnav {
  background: rgba(9, 47, 45, 0.52);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(246, 250, 249, 0.35);
  color: #F6FAF9 !important;
  font-size: 0.82rem;

  &:hover {
    background: rgba(246, 250, 249, 0.16);
    border-color: #CFE6E3;
  }
}

.btn-subnav-active {
  background-color: #F6FAF9 !important;
  color: #1D4B48 !important;
  border: 1px solid #F6FAF9 !important;
  font-size: 0.82rem;
}

.subnav-pills-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.65rem;

  @media (max-width: 767.98px) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.55rem;
    max-width: 390px;
  }
}

.subnav-pill-item {
  @media (max-width: 767.98px) {
    width: 100%;
    padding: 0.52rem 0.6rem !important;
    font-size: 0.77rem !important;
    gap: 0.4rem !important;
  }
}

// Píldoras de filtros sobre fondo claro (Macrozona & Modalidad)
.btn-macrozone-active {
  background-color: #0D5B57 !important;
  color: #F6FAF9 !important;
  border: 1px solid #0D5B57 !important;
  font-size: 0.84rem !important;
  box-shadow: 0 6px 16px -4px rgba(13, 91, 87, 0.32) !important;
  cursor: pointer;

  i, span {
    color: #F6FAF9 !important;
  }

  &:hover {
    background-color: #147E79 !important;
    border-color: #147E79 !important;
  }

  &:active {
    transform: scale(0.97);
  }
}

.btn-macrozone-inactive {
  background-color: #FFFFFF !important;
  color: #4C4C4C !important;
  border: 1px solid rgba(20, 126, 121, 0.2) !important;
  font-size: 0.84rem !important;
  box-shadow: 0 2px 8px rgba(13, 91, 87, 0.04);
  transition: all 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  cursor: pointer;
  
  i, span {
    color: #4C4C4C !important;
    transition: color 0.2s ease;
  }
  
  &:hover {
    background-color: #F6FAF9 !important;
    border-color: #147E79 !important;
    color: #0D5B57 !important;
    transform: translateY(-1px);

    i, span {
      color: #0D5B57 !important;
    }
  }

  &:active {
    transform: scale(0.97);
  }
}

.destinations-section {
  background: linear-gradient(180deg, var(--wamani-sand) 0%, var(--wamani-sand) 78%, var(--wamani-canvas) 100%);
  border-bottom: none;
}

// Columna 5 items en pantallas grandes (xl)
@media (min-width: 1200px) {
  .col-xl-2-4 {
    flex: 0 0 auto;
    width: 20%;
  }
}

.destination-pill-card {
  height: 205px;
  border: 1px solid rgba(20, 126, 121, 0.18);
  transition: all 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
  box-shadow: 0 10px 24px -12px rgba(9, 47, 45, 0.28);

  @media (max-width: 767.98px) {
    height: 138px;
  }

  .dest-card-meta {
    font-size: 0.78rem;
    color: #CFE6E3;
    font-weight: 500;

    @media (max-width: 767.98px) {
      font-size: 0.66rem;
    }
  }

  .dest-card-name {
    font-size: 1.25rem;

    @media (max-width: 767.98px) {
      font-size: 1.02rem;
      line-height: 1.15;
    }
  }

  .destination-bg-img {
    transition: transform 0.6s ease;
  }

  .destination-pill-overlay {
    background: linear-gradient(180deg, rgba(9, 47, 45, 0.08) 0%, rgba(9, 47, 45, 0.88) 85%);
    transition: background 0.35s ease;
  }

  &:hover {
    transform: translateY(-4px);
    border-color: #147E79;
    box-shadow: 0 16px 32px -12px rgba(9, 47, 45, 0.38);

    .destination-bg-img {
      transform: scale(1.06);
    }
  }

  &.destination-active {
    border: 2px solid #0D5B57 !important;
    box-shadow: 0 0 0 3px rgba(20, 126, 121, 0.22) !important;
    transform: translateY(-4px);

    .destination-pill-overlay {
      background: linear-gradient(180deg, rgba(20, 126, 121, 0.28) 0%, rgba(9, 47, 45, 0.94) 90%);
    }
  }
}

.destination-context-banner {
  background: #FFFFFF;
  color: #1C1C1E;
  border: 1px solid rgba(13, 91, 87, 0.16);
  box-shadow: 0 18px 42px -18px rgba(9, 47, 45, 0.22);
  animation: slideUp 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}

.dest-banner-close-btn {
  width: 36px;
  height: 36px;
  border: 1px solid rgba(13, 91, 87, 0.2);
  background: #F1F7F6;
  color: #0D5B57;
  transition: background-color 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    background: #E3F0EE;
  }

  &:active {
    transform: scale(0.94);
  }
}

.dest-banner-title {
  color: #0F1C1B !important;
  line-height: 1.1;
}

.dest-banner-desc {
  color: #364B49 !important;
  font-size: 0.94rem;
  line-height: 1.62;
}

.dest-stat-pill {
  background-color: #F1F7F6;
  border: 1px solid rgba(20, 126, 121, 0.14);
  border-radius: 12px;
}

.dest-banner-highlights {
  border-top: 1px solid rgba(13, 91, 87, 0.12);

  @media (min-width: 992px) {
    border-top: 0;
  }
}

@media (min-width: 992px) {
  .border-start-lg {
    border-left: 1px solid rgba(13, 91, 87, 0.14) !important;
  }
}

// Caja Buscador Boutique Luminosa
.search-filter-box {
  background: #FFFFFF !important;
  border: 1px solid rgba(20, 126, 121, 0.16) !important;
  box-shadow: 0 14px 36px -14px rgba(9, 47, 45, 0.14) !important;
  max-width: 1180px;
}

.search-meta-footer {
  border-top: 1px solid rgba(20, 126, 121, 0.12);
}

.search-results-count {
  color: #4C4C4C;
}

.search-meta-chip {
  background-color: #F1F7F6 !important;
  color: #1C1C1E !important;
  border: 1px solid rgba(20, 126, 121, 0.18);
}

.input-icon-wrapper {
  position: relative;
  
  .search-icon,
  .select-icon {
    position: absolute;
    top: 50%;
    left: 0.9rem;
    transform: translateY(-50%);
    color: #147E79 !important;
    font-size: 1rem !important;
    z-index: 5;
    pointer-events: none;
    opacity: 1 !important;
  }
}

.custom-search-input,
.custom-select-input {
  background-color: #F6FAF9 !important;
  border: 1px solid rgba(20, 126, 121, 0.22) !important;
  color: #1C1C1E !important;
  height: 48px !important;
  padding: 0.62rem 1rem 0.62rem 2.6rem !important;
  border-radius: 12px !important;
  font-size: 0.9rem !important;
  line-height: 1.4 !important;
  display: flex;
  align-items: center;
  color-scheme: light !important;

  &:focus {
    background-color: #FFFFFF !important;
    border-color: #147E79 !important;
    box-shadow: 0 0 0 3px rgba(20, 126, 121, 0.15) !important;
    color: #1C1C1E !important;
  }

  &::placeholder,
  &::-webkit-input-placeholder {
    color: #6E6D68 !important;
    opacity: 1 !important;
  }
}

select.custom-select-input {
  appearance: none !important;
  -webkit-appearance: none !important;
  -moz-appearance: none !important;
  white-space: nowrap !important;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 0.62rem 2.35rem 0.62rem 2.6rem !important;
  --bs-form-select-bg-img: none !important;
  --bs-form-select-bg-icon: none !important;
  background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%23147E79' stroke-linecap='round' stroke-linejoin='round' stroke-width='2.2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e") !important;
  background-repeat: no-repeat !important;
  background-position: right 0.9rem center !important;
  background-size: 13px 9px !important;
  cursor: pointer;

  &::-ms-expand {
    display: none;
  }

  &::picker-icon {
    display: none;
  }

  option {
    background-color: #F6FAF9 !important;
    color: #1C1C1E !important;
  }
}

input[type="date"]::-webkit-calendar-picker-indicator {
  cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' fill='%23147E79' viewBox='0 0 16 16'%3E%3Cpath d='M3.5 0a.5.5 0 0 1 .5.5V1h8V.5a.5.5 0 0 1 1 0V1h1a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2h1V.5a.5.5 0 0 1 .5-.5zM1 4v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V4H1z'/%3E%3C/svg%3E") !important;
  background-repeat: no-repeat !important;
  background-position: center !important;
  background-size: 18px 18px !important;
  filter: none !important;
  opacity: 1 !important;
  width: 22px !important;
  height: 22px !important;
}

// Tarjetas Editoriales del Catálogo (Sin conflictos Bootstrap)
.listing-exp-card {
  background-color: #FFFFFF;
  border: 1px solid rgba(13, 91, 87, 0.14);
  border-radius: 18px;
  overflow: hidden;
  color: inherit;
  box-shadow: 0 10px 28px -16px rgba(9, 47, 45, 0.18);
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.22s ease, box-shadow 0.28s cubic-bezier(0.22, 1, 0.36, 1);

  .listing-exp-img {
    display: block;
    transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1);
  }

  &:hover {
    transform: translateY(-4px);
    border-color: rgba(13, 91, 87, 0.36);
    box-shadow: 0 22px 44px -18px rgba(9, 47, 45, 0.24);

    .listing-exp-img {
      transform: scale(1.04);
    }

    .listing-text-link {
      color: #1D4B48;
    }

    .cta-arrow {
      transform: translate(2px, -2px);
    }
  }
}

.listing-exp-media {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  background-color: #DCECE9;
}

.listing-meta-row {
  font-family: var(--font-sans);
  font-size: 0.8125rem;
  font-weight: 500;
  color: #0D5B57;
}

.listing-exp-title {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 1.55rem;
  line-height: 1.15;
  letter-spacing: -0.015em;
  color: #0F1C1B;
}

.listing-exp-summary {
  font-size: 0.9375rem;
  color: #464B4A;
  line-height: 1.62;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.listing-card-divider {
  margin-top: 1.25rem;
  border-top: 1px solid rgba(13, 91, 87, 0.12);
}

.listing-price-label {
  font-size: 0.78rem;
  color: #555D5B;
  font-weight: 500;
}

.listing-price-clp {
  font-family: var(--font-sans);
  font-size: 1.18rem;
  font-weight: 700;
  color: #1D4B48;
}

.listing-child-rate {
  font-size: 0.78rem;
  color: #0D5B57;
  font-weight: 600;
}

@media (max-width: 767.98px) {
  .listing-exp-card {
    border-radius: 14px;
  }

  .listing-exp-media {
    aspect-ratio: 1 / 1;
  }

  .listing-meta-row {
    font-size: 0.6875rem;
    line-height: 1.25;
  }

  .listing-exp-title {
    font-size: 1.04rem;
    line-height: 1.18;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .listing-card-divider {
    margin-top: 0.65rem;
  }

  .listing-price-clp {
    font-size: 0.98rem;
  }
}

.listing-text-link {
  color: #0D5B57;
  font-family: var(--font-sans);
  font-size: 0.875rem;
  font-weight: 600;
  border-bottom: 1px solid rgba(13, 91, 87, 0.35);
  padding-bottom: 2px;
  white-space: nowrap;
  transition: color 0.2s ease, border-color 0.2s ease;

  .cta-arrow {
    transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

.card-image-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(to bottom, transparent 50%, rgba(9, 47, 45, 0.42) 100%);
  pointer-events: none;
  z-index: 1;
}

// Sección de Servicios (transición atmosférica sin corte brusco)
.services-unified-section {
  background: linear-gradient(180deg, var(--wamani-canvas) 0%, var(--wamani-sand) 18%, var(--wamani-sand) 82%, var(--wamani-canvas) 100%);
  border-top: none;
}

.services-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 1.5rem;
}

.service-card {
  min-height: 220px;
  background-color: #0D5B57;
  border-radius: 20px;
  border: 1px solid rgba(20, 126, 121, 0.16);
  transition: transform 0.4s ease, box-shadow 0.4s ease;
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

  .card-overlay {
    background: linear-gradient(to top, rgba(13, 91, 87, 0.95) 0%, rgba(13, 91, 87, 0.3) 50%, rgba(0, 0, 0, 0.08) 100%);
  }

  .service-slide-img {
    transition: opacity 0.8s cubic-bezier(0.22, 1, 0.36, 1), transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .service-slide-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.45);
    transition: width 0.3s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.3s ease;

    &.is-active {
      width: 18px;
      background: #CFE6E3;
    }
  }

  &:hover {
    transform: translateY(-8px);
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.4);

    img {
      transform: scale(1.08);
    }

    .btn-anim {
      opacity: 1 !important;
      transform: translateY(0);
    }
  }
}

.corporate-banner {
  background: linear-gradient(135deg, #275A57 0%, #316A66 56%, #3D7A75 100%);
  border: 1px solid rgba(255, 255, 255, 0.16);

  .btn-whatsapp-custom {
    background-color: #F6FAF9 !important;
    color: #0A423F !important;
    border: 1px solid rgba(255, 255, 255, 0.5) !important;
    box-shadow: 0 10px 24px -8px rgba(7, 36, 34, 0.28);
    transition: background-color 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.22s ease;

    &:hover {
      background-color: #E3F0EE !important;
      color: #083432 !important;
      transform: translateY(-2px);
      box-shadow: 0 14px 28px -8px rgba(7, 36, 34, 0.36);
    }
  }
}

.btn-whatsapp-custom {
  background-color: #016E73 !important;
  color: #FFFFFF !important;
  border: 1px solid rgba(227, 240, 238, 0.28) !important;
  transition: background-color 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.22s ease;

  &:hover {
    background-color: #028187 !important;
    color: #FFFFFF !important;
    transform: translateY(-2px);
    box-shadow: 0 8px 20px -4px rgba(1, 110, 115, 0.4);
  }
}

.btn-close-custom {
  background: rgba(0, 0, 0, 0.6);
  width: 44px;
  height: 44px;
  &:hover {
    background: rgba(0, 0, 0, 0.9);
    transform: rotate(90deg);
  }
}

.bg-gradient-dark-bottom {
  background: linear-gradient(180deg, transparent 40%, rgba(13, 91, 87, 0.95) 100%);
}

.decorative-line {
  display: inline-block;
  width: 40px;
  height: 3px;
  background-color: #CFE6E3;
  border-radius: 2px;
}

.divider-line {
  height: 1px;
  background: rgba(207, 230, 227, 0.35);
}

.custom-scrollbar {
  &::-webkit-scrollbar { width: 8px; }
  &::-webkit-scrollbar-thumb {
    background: rgba(207, 230, 227, 0.4);
    border-radius: 10px;
  }
}

.service-modal-backdrop {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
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
  max-height: 85vh;
  max-height: 85dvh;
  background-color: #147E79 !important;
  border: 1.5px solid rgba(207, 230, 227, 0.5) !important;
  border-radius: 24px !important;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.75) !important;
  overflow: hidden !important;
  display: flex;
  flex-direction: column;
  position: relative;
  animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}

.btn-close-floating {
  position: absolute;
  top: 1rem;
  right: 1rem;
  z-index: 30;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.35);
  color: #FFFFFF;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.22s ease;

  &:hover {
    background: rgba(0, 0, 0, 0.9);
    transform: rotate(90deg) scale(1.05);
    border-color: #CFE6E3;
  }
}

.card-fixed-header {
  height: 160px;
  min-height: 160px;
  flex-shrink: 0;
  position: relative;

  .header-overlay {
    background: linear-gradient(180deg, rgba(0, 0, 0, 0.15) 0%, rgba(13, 91, 87, 0.95) 100%);
  }
}

.card-scrollable-body {
  overflow-y: auto !important;
  flex: 1 1 auto;
  -webkit-overflow-scrolling: touch;
  background-color: #147E79 !important;

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: rgba(0, 0, 0, 0.15);
    border-radius: 10px;
  }
  &::-webkit-scrollbar-thumb {
    background: #CFE6E3;
    border-radius: 10px;
    &:hover {
      background: #FFFFFF;
    }
  }
}

.fade-enter-active, .fade-leave-active { transition: opacity 0.3s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.catalog-pagination {
  .pagination-pill-btn {
    background-color: #FFFFFF;
    border: 1px solid rgba(20, 126, 121, 0.2);
    color: #1C1C1E;
    transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1);

    &:hover:not(:disabled) {
      background-color: #F1F7F6;
      border-color: #147E79;
      color: #0D5B57;
      transform: translateY(-2px);
    }

    &:active:not(:disabled) {
      transform: scale(0.96);
    }

    &:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    &.is-active {
      background-color: #0D5B57 !important;
      border-color: #0D5B57 !important;
      color: #F6FAF9 !important;
      box-shadow: 0 6px 16px rgba(13, 91, 87, 0.25);
    }
  }

  .pagination-num-btn {
    width: 38px;
    height: 38px;
    padding: 0;
  }
}

@keyframes slideUp {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useContentStore, DEFAULT_DESTINATIONS, type ServiceItem } from '@/shared/stores/contentStore';
import { useServiceCardSlideshow } from '@/shared/lib/serviceGallery';
import { DESTINATIONS_MAP, formatLanguages } from '@/shared/lib/formatters';
import type { Experience } from '@/entities/experience/model/schemas';
import WCard from '@/shared/ui/WCard.vue';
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
const selectedDifficulty = ref('');
const selectedCity = ref('');
const selectedZone = ref('all');
const selectedModality = ref('all'); // all, grupales, privadas, medida, transporte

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
    destinationsSubtitle: l?.destinationsSubtitle || 'Haz clic en un destino para explorar sus expediciones y conocer detalles de su geografía y clima.',
    catalogTitle: l?.catalogTitle || 'Explorar Expediciones',
    catalogSubtitle: l?.catalogSubtitle || 'Ajusta fecha, pasajeros y dificultad para cotizar en tiempo real',
    corporateBanner: {
      badge: l?.corporateBanner?.badge || 'Empresas, Universidades & Grupos Privados',
      title: l?.corporateBanner?.title || '¿Necesitas una expedición personalizada o a medida?',
      description: l?.corporateBanner?.description || 'Diseñamos experiencias corporativas, salidas formativas, team building y logística de transporte privado con acompañamiento profesional en cualquier territorio de Chile.',
      buttonText: l?.corporateBanner?.buttonText || 'Cotizar Salida a Medida'
    }
  };
});

// Macrozonas de Chile
const macrozones = [
  { id: 'all', label: 'Todo el Catálogo', icon: 'bi-globe-americas' },
  { id: 'centro', label: 'Zona Central & Cordillera', icon: 'bi-compass-fill' }
];

// Modalidades de viaje
const modalities = [
  { id: 'all', label: 'Todas las Salidas', icon: 'bi-collection' },
  { id: 'grupales', label: 'Salidas Grupales', icon: 'bi-people' },
  { id: 'privadas', label: 'Privadas VIP', icon: 'bi-gem' },
  { id: 'medida', label: 'A Medida / Empresas', icon: 'bi-briefcase' },
  { id: 'transporte', label: 'Transporte & Transfers', icon: 'bi-car-front' }
];

// Sub-navegación interna de la página estilo píldora macrozona
const subnavSections = [
  { id: 'catalogo', label: 'Ver Catálogo', icon: 'bi-grid-3x3-gap-fill' },
  { id: 'destinos', label: 'Destinos', icon: 'bi-geo-alt-fill' },
  { id: 'servicios', label: 'Formatos de Servicio', icon: 'bi-stars' },
  { id: 'paquetes', label: 'Paquetes & Combos', icon: 'bi-box-seam-fill' }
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

// Destino seleccionado actualmente (metadata)
const currentDestinationMeta = computed(() => {
  if (!selectedCity.value) return null;
  return destinationsMeta.value.find(d => d.id === selectedCity.value) || null;
});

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

    // 2. Filtro por dificultad
    const matchesDiff = selectedDifficulty.value ? exp.difficulty === selectedDifficulty.value : true;

    // 3. Filtro por destino puntual (ciudad o clúster)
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

    return matchesSearch && matchesDiff && matchesCity && matchesZone && matchesModality;
  });
});

const PAGE_SIZE = 9;
const currentPage = ref(1);

const totalPages = computed(() => Math.max(1, Math.ceil(filteredExperiences.value.length / PAGE_SIZE)));

const paginatedExperiences = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE;
  return filteredExperiences.value.slice(start, start + PAGE_SIZE);
});

const pageNumbers = computed(() => Array.from({ length: totalPages.value }, (_, i) => i + 1));

watch([searchQuery, selectedDifficulty, selectedCity, selectedZone, selectedModality], () => {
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

const selectDestination = (destinationId: string) => {
  if (selectedCity.value === destinationId) {
    selectedCity.value = '';
  } else {
    selectedCity.value = destinationId;
    const dest = destinationsMeta.value.find(d => d.id === destinationId);
    if (dest) {
      selectedZone.value = dest.zoneId;
    }
  }
};

const selectZoneAction = (zoneId: string) => {
  selectedZone.value = zoneId;
  if (selectedCity.value) {
    const current = destinationsMeta.value.find(d => d.id === selectedCity.value);
    if (current && zoneId !== 'all' && current.zoneId !== zoneId) {
      selectedCity.value = '';
    }
  }
};

const resetFilters = () => {
  searchQuery.value = '';
  searchDate.value = '';
  searchPax.value = 1;
  selectedCity.value = '';
  selectedDifficulty.value = '';
  selectedZone.value = 'all';
  selectedModality.value = 'all';
};

const hasActiveFilters = computed(() => {
  return searchQuery.value !== '' ||
    searchDate.value !== '' ||
    searchPax.value > 1 ||
    selectedCity.value !== '' ||
    selectedDifficulty.value !== '' ||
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
  if (route.query.diff) selectedDifficulty.value = route.query.diff as string;
  if (route.query.city) {
    selectedCity.value = route.query.city as string;
    const dest = destinationsMeta.find(d => d.id === route.query.city);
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
});

onUnmounted(() => {
  sectionObserver?.disconnect();
  sectionObserver = null;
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
        <div class="d-inline-flex align-items-center gap-2 px-3 py-2 rounded-pill mb-3 shadow-sm" style="background: rgba(13, 91, 87, 0.85); border: 1px solid rgba(231, 220, 195, 0.5); backdrop-filter: blur(8px);">
          <i class="bi bi-compass" style="color: #E7DCC3; font-size: 0.9rem;"></i>
          <span class="fw-bold text-white tracking-wide" style="letter-spacing: 0.05em; font-size: 0.82rem;">{{ listingContent.heroBadge }}</span>
        </div>
        <h1 class="display-3 fw-bold mb-3 font-brush text-white" style="font-family: 'Caveat', cursive !important; text-shadow: 0 4px 16px rgba(0,0,0,0.85);">
          {{ listingContent.heroTitle }}
        </h1>
        <p class="lead fw-medium text-white mb-4" style="text-shadow: 0 2px 10px rgba(0,0,0,0.85); font-size: 1.18rem; line-height: 1.6;">
          {{ listingContent.heroSubtitle }}
        </p>

        <!-- Sub-navegación rápida interna estilo píldoras macrozona -->
        <div class="d-flex flex-wrap justify-content-center gap-2 pt-2 subnav-pills-bar">
          <a 
            v-for="sec in subnavSections" 
            :key="sec.id"
            :href="'#' + sec.id" 
            class="btn btn-sm rounded-pill px-3 py-2 fw-bold d-inline-flex align-items-center gap-2 shadow-sm transition-all text-decoration-none"
            :class="activeSubnav === sec.id ? 'btn-macrozone-active' : 'btn-macrozone-inactive'"
            @click="activeSubnav = sec.id"
          >
            <i :class="['bi', sec.icon]"></i>
            <span>{{ sec.label }}</span>
          </a>
        </div>
      </div>
    </header>

    <!-- 2. SELECTOR VISUAL DE DESTINOS & MACROZONAS -->
    <section id="destinos" class="py-5 destinations-section position-relative">
      <div class="container">
        
        <div class="text-center mb-4">
          <span class="text-uppercase tracking-wider small fw-bold" style="color: #E7DCC3; letter-spacing: 0.15em;">{{ listingContent.destinationsBadge }}</span>
          <h2 class="display-5 font-brush fw-bold text-white mb-2" style="font-family: 'Caveat', cursive !important;">{{ listingContent.destinationsTitle }}</h2>
          <p class="text-white opacity-85 mx-auto max-w-700 small mb-4">
            {{ listingContent.destinationsSubtitle }}
          </p>

          <!-- Filtro rápido por Macrozona -->
          <div class="macrozone-filter-bar d-flex justify-content-center flex-wrap gap-2 mb-4">
            <button 
              v-for="zone in macrozones" 
              :key="zone.id"
              type="button"
              class="btn rounded-pill px-3 py-2 fw-bold d-inline-flex align-items-center gap-2 shadow-sm transition-all"
              :class="selectedZone === zone.id ? 'btn-macrozone-active' : 'btn-macrozone-inactive'"
              @click="selectZoneAction(zone.id)"
            >
              <i :class="['bi', zone.icon]"></i>
              <span>{{ zone.label }}</span>
            </button>
          </div>
        </div>

        <!-- Fichas Visuales de Destinos -->
        <div class="row g-3 justify-content-center mb-4">
          <div 
            v-for="dest in destinationsMeta" 
            :key="dest.id" 
            class="col-12 col-sm-6 col-lg-4 col-xl-2-4"
            v-show="selectedZone === 'all' || dest.zoneId === selectedZone"
          >
            <div 
              class="destination-pill-card p-3 rounded-4 cursor-pointer transition-all position-relative overflow-hidden text-white h-100 d-flex flex-column justify-content-end"
              :class="{ 'destination-active': selectedCity === dest.id }"
              @click="selectDestination(dest.id)"
            >
              <img :src="dest.coverImage" :alt="dest.name" width="400" height="220" loading="lazy" @error="($event.target as HTMLImageElement).src = '/hero-poster.jpg'" class="destination-bg-img position-absolute top-0 start-0 w-100 h-100 object-fit-cover">
              <div class="destination-pill-overlay position-absolute top-0 start-0 w-100 h-100"></div>
              
              <div class="position-relative z-2">
                <span class="badge rounded-pill bg-dark bg-opacity-75 text-accent px-2 py-1 small mb-1 fw-bold border border-secondary border-opacity-25" style="font-size: 0.68rem; color: #E7DCC3 !important;">
                  {{ dest.zone }}
                </span>
                <h3 class="h6 fw-bold mb-1 text-white">{{ dest.name }}</h3>
                <span class="small opacity-85 d-block" style="font-size: 0.75rem;">
                  <i class="bi bi-compass me-1 text-accent" aria-hidden="true"></i>{{ getExperienceCountByCity(dest.id) === 1 ? '1 expedición' : `${getExperienceCountByCity(dest.id)} expediciones` }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- Banner Contextual del Destino Seleccionado -->
        <div v-if="currentDestinationMeta" class="destination-context-banner p-4 rounded-4 shadow-lg mb-4 text-white position-relative">
          <button 
            class="btn btn-outline-light btn-sm rounded-circle position-absolute top-0 end-0 m-3 d-flex align-items-center justify-content-center"
            style="width: 36px; height: 36px;"
            @click="selectedCity = ''"
            title="Quitar filtro de destino"
          >
            <i class="bi bi-x-lg"></i>
          </button>
          
          <div class="row align-items-center g-4">
            <div class="col-lg-8">
              <span class="badge bg-accent text-dark fw-bold px-3 py-1 rounded-pill mb-2" style="background-color: #E7DCC3 !important; color: #0D5B57 !important;">
                Destino Activo: {{ currentDestinationMeta.zone }}
              </span>
              <h3 class="display-6 font-brush text-white mb-2" style="font-family: 'Caveat', cursive !important;">{{ currentDestinationMeta.name }}</h3>
              <p class="mb-3 opacity-90 lh-base" style="font-size: 0.95rem;">{{ currentDestinationMeta.description }}</p>
              
              <div class="d-flex flex-wrap gap-3 small pt-1">
                <div class="d-flex align-items-center gap-1">
                  <i class="bi bi-cloud-sun text-accent" style="color: #E7DCC3;"></i>
                  <span><strong>Clima:</strong> {{ currentDestinationMeta.climate }}</span>
                </div>
                <div class="d-flex align-items-center gap-1">
                  <i class="bi bi-calendar-check text-accent" style="color: #E7DCC3;"></i>
                  <span><strong>Mejor temporada:</strong> {{ currentDestinationMeta.bestSeason }}</span>
                </div>
                <div class="d-flex align-items-center gap-1">
                  <i class="bi bi-alt text-accent" style="color: #E7DCC3;"></i>
                  <span><strong>Altitud:</strong> {{ currentDestinationMeta.altitude }}</span>
                </div>
              </div>
            </div>

            <div class="col-lg-4 border-start-lg border-white border-opacity-25 ps-lg-4">
              <h4 class="h6 text-uppercase fw-bold mb-2" style="letter-spacing: 0.1em; color: #E7DCC3;">Imperdibles en esta zona:</h4>
              <ul class="list-unstyled mb-0 small opacity-95">
                <li v-for="(h, idx) in currentDestinationMeta.highlights" :key="idx" class="d-flex align-items-center gap-2 mb-1">
                  <i class="bi bi-check-circle-fill text-accent" style="color: #E7DCC3;"></i>
                  <span>{{ h }}</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

      </div>
    </section>

    <!-- 3. MOTOR DE BÚSQUEDA Y CATÁLOGO DE EXPEDICIONES -->
    <div id="catalogo" class="container py-4">
      
      <!-- ENCABEZADO Y BUSCADOR CENTRADO ESTILO WAMANI DE LUJO -->
      <div class="catalog-header-container text-center mb-5">
        <h2 class="display-4 font-brush text-white fw-bold mb-2" style="font-family: 'Caveat', cursive !important; text-shadow: 0 3px 10px rgba(0,0,0,0.35);">
          {{ listingContent.catalogTitle }}
        </h2>
        <p class="lead text-white fw-medium mb-4" style="font-size: 1.15rem; color: #FFFFFF !important; text-shadow: 0 1px 4px rgba(0,0,0,0.3);">
          {{ listingContent.catalogSubtitle }}
        </p>

        <!-- Filtro por Modalidad de Servicio (Pills) -->
        <div class="d-flex justify-content-center flex-wrap gap-2 mb-3">
          <button 
            v-for="mod in modalities" 
            :key="mod.id"
            type="button"
            class="btn btn-sm rounded-pill px-3 py-2 fw-bold d-inline-flex align-items-center gap-2 shadow-sm transition-all"
            :class="selectedModality === mod.id ? 'btn-macrozone-active' : 'btn-macrozone-inactive'"
            @click="selectedModality = mod.id"
          >
            <i :class="['bi', mod.icon]"></i>
            <span>{{ mod.label }}</span>
          </button>
        </div>

        <!-- CONTENEDOR BUSCADOR EN VERDE WAMANI #147E79 -->
        <div class="search-filter-box mx-auto p-3 p-md-4 rounded-4 shadow-lg">
          <div class="row g-3 align-items-center">
            
            <!-- 1. Input de Búsqueda -->
            <div class="col-12" :class="hasActiveFilters ? 'col-lg-3' : 'col-lg-4'">
              <div class="input-icon-wrapper position-relative">
                <i class="bi bi-search search-icon" style="color: #E7DCC3 !important;" aria-hidden="true"></i>
                <input 
                  v-model="searchQuery" 
                  type="search" 
                  class="form-control custom-search-input text-white fw-medium" 
                  placeholder="Tour, destino o actividad..."
                  aria-label="Buscar tour, destino o actividad"
                >
              </div>
            </div>

            <!-- 2. Selector de Fecha de Viaje -->
            <div class="col-12 col-sm-6 col-lg-2">
              <div class="input-icon-wrapper position-relative">
                <i class="bi bi-calendar3 select-icon" style="color: #E7DCC3 !important;" aria-hidden="true"></i>
                <input 
                  v-model="searchDate" 
                  type="date" 
                  :min="todayDate" 
                  class="form-control custom-select-input text-white fw-medium" 
                  title="Fecha estimada de excursión"
                  aria-label="Seleccionar fecha"
                >
              </div>
            </div>

            <!-- 3. Selector de Pasajeros -->
            <div class="col-12 col-sm-6 col-lg-3">
              <div class="input-icon-wrapper position-relative">
                <i class="bi bi-people-fill select-icon" style="color: #E7DCC3 !important;" aria-hidden="true"></i>
                <select v-model="searchPax" class="form-select custom-select-input text-white fw-medium" aria-label="Número de personas">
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

            <!-- 4. Selector de Dificultad -->
            <div class="col-12 col-sm-6 col-lg-3">
              <div class="input-icon-wrapper position-relative">
                <i class="bi bi-speedometer2 select-icon" style="color: #E7DCC3 !important;" aria-hidden="true"></i>
                <select v-model="selectedDifficulty" class="form-select custom-select-input text-white fw-medium" aria-label="Nivel de exigencia">
                  <option value="">Cualquier dificultad</option>
                  <option value="easy">Fácil / Familiar</option>
                  <option value="moderate">Moderada</option>
                  <option value="hard">Exigente / Alta montaña</option>
                </select>
              </div>
            </div>

            <!-- Botón Limpiar Filtros -->
            <div class="col-12 col-lg-1 d-flex align-items-center justify-content-center" v-if="hasActiveFilters">
              <button 
                type="button"
                class="btn btn-outline-light btn-sm rounded-circle p-2 d-flex align-items-center justify-content-center fw-bold" 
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
          <div class="d-flex flex-wrap justify-content-between align-items-center mt-3 pt-3 border-top border-light border-opacity-25 px-1 gap-2">
            <span class="small text-white fw-semibold">
              <i class="bi bi-compass me-1 text-accent" style="color: #E7DCC3 !important;" aria-hidden="true"></i>
              <template v-if="totalPages > 1">
                Mostrando <strong class="text-white fw-bold">{{ paginatedExperiences.length }}</strong> de <strong class="text-white fw-bold">{{ filteredExperiences.length }}</strong> expediciones disponibles (Página {{ currentPage }} de {{ totalPages }})
              </template>
              <template v-else>
                Mostrando <strong class="text-white fw-bold">{{ filteredExperiences.length }}</strong> {{ filteredExperiences.length === 1 ? 'expedición disponible' : 'expediciones disponibles' }}
              </template>
            </span>
            <div class="d-flex align-items-center gap-2">
              <span class="badge bg-dark bg-opacity-75 text-white border border-secondary border-opacity-50 small px-3 py-1 fw-bold">
                <i class="bi bi-person-fill text-accent me-1" style="color: #E7DCC3;"></i> Cotizando para <strong class="text-white">{{ searchPax }} {{ searchPax === 1 ? 'persona' : 'personas' }}</strong>
              </span>
              <span v-if="searchDate" class="badge bg-dark bg-opacity-75 text-accent border border-secondary border-opacity-50 small px-3 py-1 fw-bold" style="color: #E7DCC3 !important;">
                <i class="bi bi-calendar-event me-1"></i> {{ searchDate }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- GRID DE TARJETAS DE EXPEDICIÓN -->
      <div class="row g-4 mb-5">
        <div v-for="exp in paginatedExperiences" :key="exp.id" class="col-md-6 col-lg-4">
          <WCard
            no-padding
            class="h-100 cursor-pointer catalog-card border-0"
            tabindex="0"
            role="link"
            :aria-label="`Ver tour ${exp.title}`"
            @click="router.push(getExperienceRoute(exp.slug))"
            @keydown.enter.prevent="router.push(getExperienceRoute(exp.slug))"
          >
            <div class="position-relative overflow-hidden card-img-wrapper">
              <img :src="exp.coverImage.url" :alt="exp.coverImage.alt || exp.title" width="400" height="220" loading="lazy" decoding="async" @error="($event.target as HTMLImageElement).src = '/hero-poster.jpg'" class="w-100 object-fit-cover transition-transform" style="height: 220px;">
              <div class="card-image-overlay"></div>
              <span class="badge bg-dark bg-opacity-75 text-accent position-absolute top-0 start-0 m-3 px-3 py-2 text-uppercase tracking-wide fw-bold border border-secondary border-opacity-25" style="font-size: 0.72rem; color: #E7DCC3 !important;">
                <i class="bi bi-geo-alt-fill me-1" aria-hidden="true"></i>{{ getCityName(exp.destinationId) }}
              </span>
              <span v-if="exp.difficulty" class="badge bg-dark bg-opacity-75 text-white position-absolute top-0 end-0 m-3 px-2 py-1 text-uppercase fw-semibold" style="font-size: 0.68rem;">
                {{ exp.difficulty === 'hard' ? 'Alta Exigencia' : exp.difficulty === 'moderate' ? 'Moderada' : 'Fácil' }}
              </span>
            </div>
            <div class="p-4 d-flex flex-column flex-grow-1 justify-content-between">
              <div>
                <div class="d-flex align-items-center justify-content-between mb-1">
                  <p class="small text-accent mb-0 text-uppercase fw-bold" style="color: #147E79 !important; font-size: 0.78rem; letter-spacing: 0.08em;">
                    {{ exp.tags && exp.tags.length ? exp.tags[0] : 'EXPERIENCIA' }}
                  </p>
                  <span v-if="exp.languages && exp.languages.length" class="small fw-semibold opacity-75 d-inline-flex align-items-center" style="color: #147E79 !important; font-size: 0.74rem;">
                    <i class="bi bi-translate me-1" aria-hidden="true"></i>{{ formatLanguages(exp.languages) }}
                  </span>
                </div>
                <h3 class="h5 fw-bold mb-2" style="font-size: 1.25rem; color: #1C1C1E !important; font-family: 'Montserrat', sans-serif !important;">
                  {{ exp.title }}
                </h3>
                <p class="small mb-3 text-truncate fw-medium" style="color: #4C4C4C !important; font-size: 0.88rem;">
                  {{ exp.summary }}
                </p>
              </div>
              
              <div class="mt-auto pt-3 border-top d-flex justify-content-between align-items-center">
                <div>
                  <span class="small d-block fw-semibold" style="font-size: 0.8rem; color: #4C4C4C !important;">
                    {{ searchPax > 1 ? `Total (${searchPax} pax)` : 'Por persona' }}
                  </span>
                  <span class="fw-bold fs-5" style="color: #147E79 !important;">
                    {{ formatCurrency((exp.pricing ? exp.pricing.basePrice : 50000) * searchPax, 'CLP') }}
                  </span>
                </div>
                <router-link 
                  :to="getExperienceRoute(exp.slug)" 
                  class="btn btn-sm btn-tour-beige px-3 py-2 fw-bold rounded-pill shadow-sm d-inline-flex align-items-center gap-1 transition-all"
                  @click.stop
                >
                  <span>Ver Tour</span>
                  <i class="bi bi-arrow-right" aria-hidden="true"></i>
                </router-link>
              </div>
            </div>
          </WCard>
        </div>
        
        <!-- Estado Vacío -->
        <div v-if="filteredExperiences.length === 0" class="col-12 text-center py-5 text-white fw-bold bg-dark bg-opacity-25 rounded-4 p-5">
          <i class="bi bi-search fs-1 d-block mb-3" style="color: #E7DCC3;" aria-hidden="true"></i>
          <h3 class="h5 text-white mb-2">No se encontraron expediciones con los filtros actuales</h3>
          <p class="small text-white opacity-75 mb-3">Intenta cambiar la macrozona, destino o limpiar los criterios de búsqueda.</p>
          <button class="btn btn-sm px-4 py-2 fw-bold rounded-pill" style="background-color: #E7DCC3; color: #0D5B57;" @click="resetFilters">
            Restablecer Filtros
          </button>
        </div>
      </div>

      <!-- PAGINACIÓN 9 EN 9 (3x3) -->
      <nav v-if="totalPages > 1" aria-label="Paginación de expediciones" class="catalog-pagination d-flex flex-column align-items-center gap-2 mb-5">
        <div class="d-flex flex-wrap align-items-center justify-content-center gap-2">
          <button
            type="button"
            class="btn btn-sm rounded-pill px-3 py-2 fw-bold d-inline-flex align-items-center gap-1 pagination-pill-btn"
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
            class="btn btn-sm rounded-circle fw-bold d-inline-flex align-items-center justify-content-center pagination-pill-btn pagination-num-btn"
            :class="{ 'is-active': page === currentPage }"
            :aria-label="`Ir a página ${page}`"
            :aria-current="page === currentPage ? 'page' : undefined"
            @click="goToPage(page)"
          >
            {{ page }}
          </button>

          <button
            type="button"
            class="btn btn-sm rounded-pill px-3 py-2 fw-bold d-inline-flex align-items-center gap-1 pagination-pill-btn"
            :disabled="currentPage === totalPages"
            aria-label="Página siguiente"
            @click="goToPage(currentPage + 1)"
          >
            <span>Siguiente</span>
            <i class="bi bi-chevron-right" aria-hidden="true"></i>
          </button>
        </div>
        <span class="small text-white opacity-75 fw-medium">
          Página {{ currentPage }} de {{ totalPages }}
        </span>
      </nav>

    </div>

    <!-- 4. PAQUETES & COMBOS MULTIDÍA -->
    <div id="paquetes">
      <HomePackages />
    </div>

    <!-- 5. FORMATOS DE SERVICIO WAMANI & COTIZACIONES A MEDIDA -->
    <section id="servicios" class="services-unified-section py-5 position-relative">
      <div class="container py-4">
        
        <div class="text-center mb-5">
          <span class="text-uppercase tracking-wider small fw-bold" style="color: #E7DCC3; letter-spacing: 0.15em;">Formatos y Modalidades</span>
          <h2 class="display-4 font-brush fw-bold mb-3 text-white" style="font-family: 'Caveat', cursive !important;">
            {{ contentStore.content.home.services.title }}
          </h2>
          <p class="lead text-white opacity-85 max-w-700 mx-auto" style="font-size: 1.15rem;">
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
              class="service-card position-relative overflow-hidden cursor-pointer shadow-sm rounded-custom card-border h-100" 
              @mouseenter="hoveredCardId = service.id"
              @mouseleave="hoveredCardId = null"
              @click="openServiceModal(service)"
            >
              <div class="card-image-wrapper position-absolute top-0 start-0 w-100 h-100">
                <img
                  v-for="(slideUrl, slideIdx) in getServiceSlideImages(service)"
                  :key="`${service.id}-ls-${slideIdx}`"
                  :src="slideUrl"
                  :alt="service.title"
                  class="position-absolute top-0 start-0 w-100 h-100 object-fit-cover service-slide-img"
                  :class="getActiveSlideIndex(service) === slideIdx ? 'opacity-100' : 'opacity-0'"
                >
                <div class="card-overlay position-absolute top-0 start-0 w-100 h-100 transition-all duration-500"></div>
                <div
                  v-if="getServiceSlideImages(service).length > 1"
                  class="position-absolute top-0 end-0 m-3 z-2 d-flex align-items-center gap-1"
                  aria-hidden="true"
                >
                  <span
                    v-for="(_, dotIdx) in getServiceSlideImages(service)"
                    :key="dotIdx"
                    class="service-slide-dot"
                    :class="{ 'is-active': getActiveSlideIndex(service) === dotIdx }"
                  ></span>
                </div>
              </div>
              <div class="card-content position-relative z-2 d-flex flex-column justify-content-end align-items-center text-center h-100 p-4">
                <span class="font-sans text-uppercase text-white tracking-wide small mb-2 d-block subtitle-anim fw-bold" style="letter-spacing: 0.12em; font-size: 0.8rem; text-shadow: 0 2px 6px rgba(0,0,0,0.5);">
                  {{ service.subtitle }}
                </span>
                <h3 class="font-sans h3 text-white mb-0 title-anim fw-bold" style="font-size: 1.65rem; text-shadow: 0 2px 10px rgba(0,0,0,0.6);">
                  {{ service.title }}
                </h3>
                
                <div class="mt-3 opacity-0 btn-anim">
                  <span class="d-inline-flex align-items-center gap-2 font-sans text-uppercase tracking-wide small text-white border-bottom border-white pb-1 px-3 fw-bold" style="font-size: 0.75rem; letter-spacing: 0.1em; text-shadow: 0 1px 4px rgba(0,0,0,0.7);">
                    Ver Detalles 
                    <i class="bi bi-arrow-right"></i>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Fila 2: Resto de Tarjetas Centradas -->
        <div class="row g-4 justify-content-center">
          <div 
            v-for="service in contentStore.content.home.services.items.slice(3)" 
            :key="service.id" 
            class="col-12 col-md-6 col-lg-4"
          >
            <div 
              class="service-card position-relative overflow-hidden cursor-pointer shadow-sm rounded-custom card-border h-100" 
              @mouseenter="hoveredCardId = service.id"
              @mouseleave="hoveredCardId = null"
              @click="openServiceModal(service)"
            >
              <div class="card-image-wrapper position-absolute top-0 start-0 w-100 h-100">
                <img
                  v-for="(slideUrl, slideIdx) in getServiceSlideImages(service)"
                  :key="`${service.id}-ls-${slideIdx}`"
                  :src="slideUrl"
                  :alt="service.title"
                  class="position-absolute top-0 start-0 w-100 h-100 object-fit-cover service-slide-img"
                  :class="getActiveSlideIndex(service) === slideIdx ? 'opacity-100' : 'opacity-0'"
                >
                <div class="card-overlay position-absolute top-0 start-0 w-100 h-100 transition-all duration-500"></div>
                <div
                  v-if="getServiceSlideImages(service).length > 1"
                  class="position-absolute top-0 end-0 m-3 z-2 d-flex align-items-center gap-1"
                  aria-hidden="true"
                >
                  <span
                    v-for="(_, dotIdx) in getServiceSlideImages(service)"
                    :key="dotIdx"
                    class="service-slide-dot"
                    :class="{ 'is-active': getActiveSlideIndex(service) === dotIdx }"
                  ></span>
                </div>
              </div>
              <div class="card-content position-relative z-2 d-flex flex-column justify-content-end align-items-center text-center h-100 p-4">
                <span class="font-sans text-uppercase text-white tracking-wide small mb-2 d-block subtitle-anim fw-bold" style="letter-spacing: 0.12em; font-size: 0.8rem; text-shadow: 0 2px 6px rgba(0,0,0,0.5);">
                  {{ service.subtitle }}
                </span>
                <h3 class="font-sans h3 text-white mb-0 title-anim fw-bold" style="font-size: 1.65rem; text-shadow: 0 2px 10px rgba(0,0,0,0.6);">
                  {{ service.title }}
                </h3>
                
                <div class="mt-3 opacity-0 btn-anim">
                  <span class="d-inline-flex align-items-center gap-2 font-sans text-uppercase tracking-wide small text-white border-bottom border-white pb-1 px-3 fw-bold" style="font-size: 0.75rem; letter-spacing: 0.1em; text-shadow: 0 1px 4px rgba(0,0,0,0.7);">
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
            <span class="badge bg-dark bg-opacity-75 text-accent px-3 py-1 rounded-pill mb-2 fw-bold" style="color: #E7DCC3 !important;">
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
  height: 52vh;
  min-height: 420px;
  overflow: hidden;
  background: url('https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=1920&q=80') center/cover no-repeat;
  background-attachment: fixed;

  @media (max-width: 991.98px) {
    background-attachment: scroll;
  }
  
  .hero-overlay {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: linear-gradient(to bottom, rgba(13, 91, 87, 0.65) 0%, rgba(20, 126, 121, 0.95) 100%);
  }
}

// Píldoras de Navegación y Filtros (Idénticos al diseño macrozonas)
.btn-macrozone-active,
.btn-subnav.active,
.btn-subnav-active {
  background-color: #E7DCC3 !important;
  color: #0D5B57 !important;
  border: 1px solid #E7DCC3 !important;
  font-weight: 700 !important;
  font-size: 0.88rem !important;
  box-shadow: 0 4px 14px rgba(231, 220, 195, 0.45) !important;
  transform: translateY(-2px);
  cursor: pointer;

  i, span {
    color: #0D5B57 !important;
  }

  &:hover {
    background-color: #F7F1E1 !important;
    color: #083D39 !important;
    border-color: #F7F1E1 !important;
    box-shadow: 0 6px 18px rgba(231, 220, 195, 0.6) !important;
    transform: translateY(-2px);

    i, span {
      color: #083D39 !important;
    }
  }

  &:active {
    transform: scale(0.97) translateY(0);
  }
}

.btn-macrozone-inactive,
.btn-subnav {
  background-color: rgba(13, 91, 87, 0.85) !important;
  color: #ffffff !important;
  border: 1px solid rgba(231, 220, 195, 0.35) !important;
  backdrop-filter: blur(8px);
  font-weight: 600;
  font-size: 0.88rem !important;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  transition: all 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  cursor: pointer;
  
  i, span {
    color: #ffffff !important;
    transition: color 0.2s ease;
  }
  
  &:hover {
    background-color: #E7DCC3 !important;
    border-color: #E7DCC3 !important;
    color: #0D5B57 !important;
    transform: translateY(-2px);
    box-shadow: 0 6px 16px rgba(231, 220, 195, 0.45) !important;

    i, span {
      color: #0D5B57 !important;
    }
  }

  &:active {
    transform: scale(0.97) translateY(0);
  }
}

.destinations-section {
  background: rgba(13, 91, 87, 0.25);
  border-bottom: 1px solid rgba(231, 220, 195, 0.2);
}

// Columna 5 items en pantallas grandes (xl)
@media (min-width: 1200px) {
  .col-xl-2-4 {
    flex: 0 0 auto;
    width: 20%;
  }
}

.destination-pill-card {
  height: 160px;
  border: 1px solid rgba(231, 220, 195, 0.3);
  transition: all 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);

  .destination-bg-img {
    transition: transform 0.6s ease;
  }

  .destination-pill-overlay {
    background: linear-gradient(180deg, rgba(0,0,0,0.1) 0%, rgba(13, 91, 87, 0.9) 80%);
    transition: background 0.35s ease;
  }

  &:hover {
    transform: translateY(-4px);
    border-color: #E7DCC3;
    box-shadow: 0 14px 30px rgba(0, 0, 0, 0.35);

    .destination-bg-img {
      transform: scale(1.08);
    }
  }

  &.destination-active {
    border: 2px solid #E7DCC3 !important;
    box-shadow: 0 0 20px rgba(231, 220, 195, 0.5) !important;
    transform: translateY(-4px);

    .destination-pill-overlay {
      background: linear-gradient(180deg, rgba(20, 126, 121, 0.4) 0%, rgba(13, 91, 87, 0.95) 90%);
    }
  }
}

.destination-context-banner {
  background: linear-gradient(135deg, rgba(13, 91, 87, 0.95) 0%, rgba(20, 126, 121, 0.95) 100%);
  border: 1px solid rgba(231, 220, 195, 0.4);
  backdrop-filter: blur(12px);
  animation: slideUp 0.35s ease;
}

@media (min-width: 992px) {
  .border-start-lg {
    border-left: 1px solid rgba(231, 220, 195, 0.35) !important;
  }
}

.macrozone-filter-bar {
  // Las reglas de .btn-macrozone-active y .btn-macrozone-inactive aplican de forma global
}

// Caja Buscador
.search-filter-box {
  background: #147E79 !important;
  border: 1px solid rgba(231, 220, 195, 0.45);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35) !important;
  max-width: 1180px;
}

.input-icon-wrapper {
  position: relative;
  
  .search-icon,
  .select-icon {
    position: absolute;
    top: 50%;
    left: 0.9rem;
    transform: translateY(-50%);
    color: #E7DCC3 !important;
    font-size: 1.05rem !important;
    z-index: 5;
    pointer-events: none;
    opacity: 1 !important;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
  }
}

.custom-search-input,
.custom-select-input {
  background-color: #0D5B57 !important;
  border: 1.5px solid rgba(231, 220, 195, 0.6) !important;
  color: #FFFFFF !important;
  height: 48px !important;
  padding: 0 1rem 0 2.55rem !important;
  border-radius: 14px !important;
  font-size: 0.92rem !important;
  line-height: 1.25 !important;
  color-scheme: dark !important;

  &:focus {
    background-color: #083D3A !important;
    border-color: #E7DCC3 !important;
    box-shadow: 0 0 0 3px rgba(231, 220, 195, 0.4) !important;
    color: #FFFFFF !important;
  }

  &::placeholder,
  &::-webkit-input-placeholder {
    color: rgba(255, 255, 255, 0.85) !important;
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
  padding: 0 2.25rem 0 2.5rem !important;
  --bs-form-select-bg-img: none !important;
  --bs-form-select-bg-icon: none !important;
  background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%23E7DCC3' stroke-linecap='round' stroke-linejoin='round' stroke-width='2.2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e") !important;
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
    background-color: #0D5B57 !important;
    color: #FAFAFA !important;
  }
}

/* Indicador nativo de calendario SVG Beige Tierra en alta resolución */
input[type="date"]::-webkit-calendar-picker-indicator {
  cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' fill='%23E7DCC3' viewBox='0 0 16 16'%3E%3Cpath d='M3.5 0a.5.5 0 0 1 .5.5V1h8V.5a.5.5 0 0 1 1 0V1h1a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2h1V.5a.5.5 0 0 1 .5-.5zM1 4v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V4H1z'/%3E%3C/svg%3E") !important;
  background-repeat: no-repeat !important;
  background-position: center !important;
  background-size: 18px 18px !important;
  filter: none !important;
  opacity: 1 !important;
  width: 22px !important;
  height: 22px !important;
}

// Tarjetas Catalog
.catalog-card {
  background-color: #FFFFFF !important;
  border-radius: 22px !important;
  border: 1px solid rgba(0, 0, 0, 0.06) !important;
  box-shadow: 0 4px 24px -4px rgba(0, 0, 0, 0.03);
  transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.4s cubic-bezier(0.22, 1, 0.36, 1);
  color: var(--bs-body-color);
  
  &:hover {
    transform: translateY(-6px);
    box-shadow: 0 16px 40px -8px rgba(0, 0, 0, 0.08);
    
    .transition-transform {
      transform: scale(1.04);
    }
  }
  
  .transition-transform {
    transition: transform 0.6s cubic-bezier(0.22, 1, 0.36, 1);
  }
  
  .card-img-wrapper {
    border-top-left-radius: 22px;
    border-top-right-radius: 22px;
    overflow: hidden;
  }
  
  h3, .h5 {
    color: #1C1C1E !important;
    font-family: var(--bs-font-sans-serif) !important;
    font-weight: 700 !important;
  }
  
  .text-muted, p:not(.text-accent) {
    color: #4C4C4C !important;
  }
  
  .text-accent {
    color: #147E79 !important;
  }
  
  .border-top {
    border-top-color: rgba(0, 0, 0, 0.08) !important;
  }
}

.btn-tour-beige {
  background-color: #E7DCC3 !important;
  color: #0D5B57 !important;
  border: 1px solid #E7DCC3 !important;
  font-weight: 700 !important;
  box-shadow: 0 4px 12px rgba(231, 220, 195, 0.45) !important;
  letter-spacing: 0.02em;

  span {
    color: #0D5B57 !important;
  }

  i {
    color: #0D5B57 !important;
    font-size: 1.05rem;
    transition: transform 0.25s ease;
  }

  &:hover {
    background-color: #F7F1E1 !important;
    color: #083D39 !important;
    border-color: #F7F1E1 !important;
    box-shadow: 0 6px 18px rgba(231, 220, 195, 0.65) !important;
    transform: translateY(-2px);

    span, i {
      color: #083D39 !important;
    }

    i {
      transform: translateX(3px);
    }
  }

  &:active {
    transform: scale(0.96);
  }
}

.card-image-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(to bottom, transparent 50%, rgba(26, 26, 26, 0.4) 100%);
  pointer-events: none;
  z-index: 1;
}

// Sección de Servicios
.services-unified-section {
  background: rgba(13, 91, 87, 0.35);
  border-top: 1px solid rgba(231, 220, 195, 0.2);
}

.services-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 1.5rem;
}

.service-card {
  aspect-ratio: 1 / 1;
  min-height: 340px;
  background-color: #0D5B57;
  border-radius: 24px;
  border: 1px solid rgba(231, 220, 195, 0.25);
  transition: transform 0.4s ease, box-shadow 0.4s ease;
  display: flex;
  flex-direction: column;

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
      background: #E7DCC3;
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
  background: linear-gradient(135deg, #0D5B57 0%, #147E79 100%);
  border: 1px solid #E7DCC3;
}

.btn-whatsapp-custom {
  background-color: #25D366;
  color: #ffffff;
  border: none;
  transition: all 0.3s ease;

  &:hover {
    background-color: #20BA5A;
    color: #ffffff;
    transform: translateY(-2px);
    box-shadow: 0 8px 20px rgba(37, 211, 102, 0.4);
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
  background-color: #E7DCC3;
  border-radius: 2px;
}

.divider-line {
  height: 1px;
  background: rgba(231, 220, 195, 0.35);
}

.custom-scrollbar {
  &::-webkit-scrollbar { width: 8px; }
  &::-webkit-scrollbar-thumb {
    background: rgba(231, 220, 195, 0.4);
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
  border: 1.5px solid rgba(231, 220, 195, 0.5) !important;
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
  transition: all 0.25s ease;

  &:hover {
    background: rgba(0, 0, 0, 0.9);
    transform: rotate(90deg) scale(1.05);
    border-color: #E7DCC3;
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
    background: #E7DCC3;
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
    background-color: rgba(13, 91, 87, 0.78);
    border: 1px solid rgba(231, 220, 195, 0.35);
    color: #FFFFFF;
    transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1);

    &:hover:not(:disabled) {
      background-color: #147E79;
      border-color: #E7DCC3;
      color: #E7DCC3;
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
      background-color: #E7DCC3 !important;
      border-color: #E7DCC3 !important;
      color: #0D5B57 !important;
      box-shadow: 0 6px 16px rgba(231, 220, 195, 0.35);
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

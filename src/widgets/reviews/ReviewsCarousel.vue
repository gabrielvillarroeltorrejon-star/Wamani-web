<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import WCard from '@/shared/ui/WCard.vue';
import { useContentStore } from '@/shared/stores/contentStore';

const contentStore = useContentStore();
const tripadvisorUrl = computed(() => {
  return contentStore.content.contact.tripadvisorUrl || 'https://www.tripadvisor.cl/Attraction_Review-g294305-d33952297-Reviews-Wamani_experience-Santiago_Santiago_Metropolitan_Region.html';
});
const mockReviews = ref<any[]>([]);

// Auto-scroll logic for carousel
const carouselRef = ref<HTMLElement | null>(null);
let autoScrollInterval: ReturnType<typeof setInterval>;

const startAutoScroll = () => {
  autoScrollInterval = setInterval(() => {
    if (!carouselRef.value) return;
    const el = carouselRef.value;
    const scrollAmount = 350; 
    
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 10) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      el.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  }, 4000);
};

const pauseAutoScroll = () => {
  clearInterval(autoScrollInterval);
};

const scrollCarousel = (direction: 'left' | 'right') => {
  if (!carouselRef.value) return;
  const el = carouselRef.value;
  const scrollAmount = 380;
  if (direction === 'left') {
    el.scrollBy({ left: -scrollAmount, behavior: 'smooth' });
  } else {
    el.scrollBy({ left: scrollAmount, behavior: 'smooth' });
  }
};

onMounted(() => {
  startAutoScroll();
});

onUnmounted(() => {
  pauseAutoScroll();
});
</script>

<template>
  <div class="carousel-container position-relative">
    <!-- Botón de Navegación Izquierda -->
    <button class="carousel-nav-btn prev-btn" @click="scrollCarousel('left')" aria-label="Anterior">
      <i class="bi bi-chevron-left" aria-hidden="true"></i>
    </button>
    
    <div class="reviews-carousel pb-4 px-2" ref="carouselRef" @mouseenter="pauseAutoScroll" @mouseleave="startAutoScroll" @touchstart="pauseAutoScroll" @touchend="startAutoScroll">
      <template v-if="mockReviews.length > 0">
        <div v-for="review in mockReviews" :key="review.id" class="review-item">
          <WCard class="h-100 border-0 shadow-sm review-card d-flex flex-column align-items-center text-center p-4">
            <!-- Estrellas Amarillas -->
            <div class="stars d-flex gap-1 justify-content-center mb-3">
              <i v-for="n in review.rating" :key="n" class="bi bi-star-fill text-warning" style="font-size: 1.1rem;"></i>
            </div>
            
            <!-- Título del review (Negrita en Carbón Oscuro) -->
            <h4 class="h6 fw-bold mb-2 px-1" style="color: #1C1C1E !important; font-size: 1.05rem;">"{{ review.title }}"</h4>
            
            <!-- Extracto del review (Gris Piedra) -->
            <p class="small lh-lg flex-grow-1 mb-2 text-center fw-medium" style="color: #4C4C4C !important; font-size: 0.88rem; max-height: 120px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical;">
              {{ review.text }}
            </p>
            
            <!-- Enlace Leer Más en Verde Wamani -->
            <a :href="tripadvisorUrl" target="_blank" rel="noopener noreferrer" class="text-decoration-none small fw-bold d-block mb-3" style="color: #147E79 !important;" aria-label="Leer más opiniones reales en TripAdvisor">Leer más en TripAdvisor <i class="bi bi-arrow-up-right-square ms-1"></i></a>
            
            <!-- Autor y Avatar -->
            <div class="d-flex flex-column align-items-center mt-auto pt-3 border-top border-dark border-opacity-10 w-100">
              <img :src="review.avatar" :alt="review.name" class="rounded-circle object-fit-cover shadow-sm mb-2" style="width: 48px; height: 48px; border: 2px solid #147E79;" />
              <h5 class="fw-bold mb-0" style="font-size: 0.95rem; color: #1C1C1E !important;">{{ review.name }}</h5>
              <span class="small opacity-75 mt-1" style="font-size: 0.75rem; color: #707070 !important;">{{ review.date }}</span>
              
              <!-- Loguito TripAdvisor -->
              <div class="d-flex align-items-center justify-content-center gap-1 mt-2 fw-semibold" style="font-size: 0.78rem; color: #147E79 !important;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="#147E79" xmlns="http://www.w3.org/2000/svg" class="d-inline-block align-middle me-1" aria-hidden="true">
                  <path d="M12 0c-6.627 0-12 5.373-12 12s5.373 12 12 12 12-5.373 12-12-5.373-12-12-12zm-3.5 17c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5zm0-4c-.827 0-1.5.673-1.5 1.5s.673 1.5 1.5 1.5 1.5-.673 1.5-1.5-.673-1.5-1.5-1.5zm7 4c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5zm0-4c-.827 0-1.5.673-1.5 1.5s.673 1.5 1.5 1.5 1.5-.673 1.5-1.5-.673-1.5-1.5-1.5zm.5-4h-8v-2h8v2z"/>
                </svg>
                <span>Tripadvisor Verificado</span>
              </div>
            </div>
          </WCard>
        </div>
      </template>
      <div v-else class="w-100 text-center py-5 editorial-card px-4">
        <i class="bi bi-chat-square-quote fs-1 mb-3 d-block" style="color: #147E79;" aria-hidden="true"></i>
        <p class="mb-2 fw-medium" style="color: #1C1C1E;">Las reseñas están siendo validadas y se sincronizarán pronto.</p>
        <a :href="tripadvisorUrl" target="_blank" rel="noopener noreferrer" class="fw-semibold text-decoration-underline small d-inline-block" style="color: #0D5B57;">Ver opiniones directamente en TripAdvisor</a>
      </div>
    </div>

    <!-- Botón de Navegación Derecha -->
    <button class="carousel-nav-btn next-btn" @click="scrollCarousel('right')" aria-label="Siguiente">
      <i class="bi bi-chevron-right" aria-hidden="true"></i>
    </button>
  </div>
</template>

<style scoped lang="scss">
@import '@/assets/styles/variables';

.carousel-container {
  width: 100%;
}

.reviews-carousel {
  display: flex;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  gap: 1.5rem;
  padding: 1rem 0.5rem;
  
  &::-webkit-scrollbar {
    height: 8px;
  }
  &::-webkit-scrollbar-track {
    background: rgba(0,0,0,0.05);
    border-radius: 10px;
  }
  &::-webkit-scrollbar-thumb {
    background: rgba($primary, 0.4);
    border-radius: 10px;
    
    &:hover {
      background: $primary;
    }
  }
  
  .review-item {
    flex: 0 0 300px;
    scroll-snap-align: center;
    
    @media (min-width: 768px) {
      flex: 0 0 360px;
    }
  }

  .review-card {
    background-color: #FFFFFF !important;
    border-radius: 22px !important;
    transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.4s cubic-bezier(0.22, 1, 0.36, 1);
    border: 1px solid rgba(0, 0, 0, 0.06) !important;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08) !important;
    
    &:hover {
      transform: translateY(-6px);
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.15) !important;
    }
  }
}

.carousel-nav-btn {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(3, 62, 59, 0.85); /* Fondo verde bosque translúcido */
  color: white;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 5;
  transition: all 0.3s ease;
  cursor: pointer;
  box-shadow: 0 4px 10px rgba(0,0,0,0.15);
  
  &:hover {
    background: $primary;
    color: white;
    transform: translateY(-50%) scale(1.1);
  }
  
  &:active {
    transform: translateY(-50%) scale(0.95);
  }
}

.prev-btn {
  left: -15px;
  @media (min-width: 768px) {
    left: -25px;
  }
}

.next-btn {
  right: -15px;
  @media (min-width: 768px) {
    right: -25px;
  }
}
</style>

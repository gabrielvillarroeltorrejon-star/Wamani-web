<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { formatLanguages } from '@/shared/lib/formatters';
import type { Experience } from '@/entities/experience/model/schemas';

const router = useRouter();

const props = defineProps<{
  experiences: Experience[];
  autoPlayInterval?: number;
  title?: string;
  subtitle?: string;
}>();

const emit = defineEmits<{
  (e: 'open', exp: Experience): void;
}>();

const wrapperRef = ref<HTMLElement | null>(null);
const currentIndex = ref(0);
const isHovered = ref(false);
const isPaused = ref(false);
const isVisibleInViewport = ref(true);
let autoPlayTimer: ReturnType<typeof setInterval> | null = null;
let viewportObserver: IntersectionObserver | null = null;

// Touch Swipe State
let touchStartX = 0;
let touchEndX = 0;

const totalExperiences = computed(() => props.experiences.length);

const nextSlide = () => {
  if (totalExperiences.value === 0) return;
  currentIndex.value = (currentIndex.value + 1) % totalExperiences.value;
};

const prevSlide = () => {
  if (totalExperiences.value === 0) return;
  currentIndex.value = (currentIndex.value - 1 + totalExperiences.value) % totalExperiences.value;
};

const goToSlide = (index: number) => {
  currentIndex.value = index;
};

const handleCardClick = (index: number, exp: Experience) => {
  if (currentIndex.value === index) {
    // Si ya está activa en el centro, navegar directamente a la página del tour
    router.push(`/experiencias/${exp.slug}`);
  } else {
    // Si es lateral, traer al centro
    goToSlide(index);
  }
};

// Touch Handlers
const onTouchStart = (e: TouchEvent) => {
  touchStartX = e.touches[0].clientX;
  isHovered.value = true;
};

const onTouchMove = (e: TouchEvent) => {
  touchEndX = e.touches[0].clientX;
};

const onTouchEnd = () => {
  isHovered.value = false;
  const swipeDistance = touchEndX - touchStartX;
  if (Math.abs(swipeDistance) > 35) {
    if (swipeDistance > 0) {
      prevSlide();
    } else {
      nextSlide();
    }
  }
  touchStartX = 0;
  touchEndX = 0;
};

// Helper para calcular posición y transformaciones 3D
const getCardStyle = (index: number) => {
  const total = totalExperiences.value;
  if (total === 0) return {};

  let diff = (index - currentIndex.value) % total;
  if (diff > total / 2) diff -= total;
  if (diff < -total / 2) diff += total;

  // Calculamos el estilo según la distancia al centro con apertura amplia
  if (diff === 0) {
    // Centro Activo
    return {
      transform: 'translateX(0px) translateZ(100px) rotateY(0deg) scale(1.12)',
      zIndex: 10,
      opacity: 1,
      filter: 'brightness(1)',
      cursor: 'pointer',
      visibility: 'visible' as const
    };
  } else if (diff === 1) {
    // Inmediata Derecha
    return {
      transform: 'translateX(clamp(130px, 24vw, 290px)) translateZ(-40px) rotateY(-36deg) scale(0.88)',
      zIndex: 8,
      opacity: 0.85,
      filter: 'brightness(0.68)',
      cursor: 'pointer',
      visibility: 'visible' as const
    };
  } else if (diff === -1) {
    // Inmediata Izquierda
    return {
      transform: 'translateX(clamp(-290px, -24vw, -130px)) translateZ(-40px) rotateY(36deg) scale(0.88)',
      zIndex: 8,
      opacity: 0.85,
      filter: 'brightness(0.68)',
      cursor: 'pointer',
      visibility: 'visible' as const
    };
  } else if (diff === 2) {
    // Extrema Derecha
    return {
      transform: 'translateX(clamp(240px, 44vw, 540px)) translateZ(-140px) rotateY(-46deg) scale(0.72)',
      zIndex: 6,
      opacity: 0.55,
      filter: 'brightness(0.45)',
      cursor: 'pointer',
      visibility: 'visible' as const
    };
  } else if (diff === -2) {
    // Extrema Izquierda
    return {
      transform: 'translateX(clamp(-540px, -44vw, -240px)) translateZ(-140px) rotateY(46deg) scale(0.72)',
      zIndex: 6,
      opacity: 0.55,
      filter: 'brightness(0.45)',
      cursor: 'pointer',
      visibility: 'visible' as const
    };
  } else {
    // Ocultas fuera de vista
    const direction = diff > 0 ? 1 : -1;
    return {
      transform: `translateX(${direction * 700}px) translateZ(-250px) scale(0.5)`,
      zIndex: 1,
      opacity: 0,
      pointerEvents: 'none' as const,
      visibility: 'hidden' as const
    };
  }
};

const startAutoPlay = () => {
  stopAutoPlay();
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    isPaused.value = true;
    return;
  }
  const interval = props.autoPlayInterval || 4500;
  autoPlayTimer = setInterval(() => {
    if (!isHovered.value && !isPaused.value && isVisibleInViewport.value && !document.hidden) {
      nextSlide();
    }
  }, interval);
};

const stopAutoPlay = () => {
  if (autoPlayTimer) {
    clearInterval(autoPlayTimer);
    autoPlayTimer = null;
  }
};

const toggleAutoPlay = () => {
  isPaused.value = !isPaused.value;
};

const handleVisibilityChange = () => {
  if (document.hidden) {
    stopAutoPlay();
  } else if (!isPaused.value) {
    startAutoPlay();
  }
};

onMounted(() => {
  startAutoPlay();
  document.addEventListener('visibilitychange', handleVisibilityChange);
  if (typeof IntersectionObserver !== 'undefined' && wrapperRef.value) {
    viewportObserver = new IntersectionObserver(
      (entries) => {
        isVisibleInViewport.value = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.1 }
    );
    viewportObserver.observe(wrapperRef.value);
  }
});

onUnmounted(() => {
  stopAutoPlay();
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  viewportObserver?.disconnect();
});
</script>

<template>
  <div 
    ref="wrapperRef"
    class="coverflow-3d-wrapper position-relative"
    @mouseenter="isHovered = true"
    @mouseleave="isHovered = false"
    @touchstart.passive="onTouchStart"
    @touchmove.passive="onTouchMove"
    @touchend="onTouchEnd"
  >
    <!-- Fondo Ambiental Ligero (gradiente GPU-friendly sin blur 45px costoso) -->
    <div class="coverflow-ambient-bg" aria-hidden="true">
      <div class="ambient-overlay"></div>
    </div>

    <!-- TÍTULO INTEGRADO DENTRO DEL CARRUSEL -->
    <div class="coverflow-header text-center mb-2 z-3 position-relative">
      <h2 class="coverflow-section-title font-brush display-3 text-white mb-1" style="font-family: 'Caveat', cursive !important; text-shadow: 0 3px 12px rgba(0,0,0,0.85);">
        {{ title || 'Tours Destacados' }}
      </h2>
      <p class="text-white fw-semibold small mb-0 font-sans" style="color: #FFFFFF !important; font-size: 0.95rem; text-shadow: 0 2px 6px rgba(0,0,0,0.85);">
        {{ subtitle || 'Explora nuestras experiencias más exclusivas y cotizadas' }}
      </p>
    </div>

    <!-- Escenario 3D Central con Altura Dinámica -->
    <div class="coverflow-stage">
      <div 
        v-for="(exp, idx) in experiences" 
        :key="exp.id"
        class="coverflow-card"
        :style="getCardStyle(idx)"
        tabindex="0"
        role="button"
        :aria-label="idx === currentIndex ? `Ver ${exp.title}` : `Seleccionar ${exp.title}`"
        @click="handleCardClick(idx, exp)"
        @keydown.enter.prevent="handleCardClick(idx, exp)"
        @keydown.space.prevent="handleCardClick(idx, exp)"
      >
        <!-- Imagen de Portada -->
        <img 
          :src="exp.coverImage.url" 
          :alt="exp.coverImage.alt || exp.title"
          width="320"
          height="480"
          class="coverflow-card-img"
          loading="lazy"
          decoding="async"
        >

        <!-- Contenido y Textos Inferiores -->
        <div class="coverflow-info">
          <div v-if="exp.languages && exp.languages.length" class="mb-1">
            <span class="badge bg-dark bg-opacity-75 border border-secondary border-opacity-40 px-2 py-1" style="font-size: 0.72rem; color: #E7DCC3 !important;">
              <i class="bi bi-translate me-1"></i>{{ formatLanguages(exp.languages) }}
            </span>
          </div>
          <h3 class="coverflow-title font-brush">{{ exp.title }}</h3>
          <p class="coverflow-subtitle">{{ exp.subtitle || exp.summary }}</p>
          <div class="coverflow-action-row mt-2" v-if="idx === currentIndex">
            <button 
              type="button" 
              class="coverflow-direct-btn"
              @click.stop="router.push(`/experiencias/${exp.slug}`)"
            >
              <span>Ver Tour Completo</span>
              <i class="bi bi-arrow-right"></i>
            </button>
          </div>
        </div>

        <!-- Borde sutil de brillo -->
        <div class="coverflow-glow-border"></div>
      </div>
    </div>

    <!-- Flechas Circulares de Navegación (< y >) -->
    <button 
      class="coverflow-nav-btn prev-btn" 
      @click.stop="prevSlide" 
      aria-label="Experiencia anterior"
    >
      <i class="bi bi-chevron-left"></i>
    </button>
    
    <button 
      class="coverflow-nav-btn next-btn" 
      @click.stop="nextSlide" 
      aria-label="Siguiente experiencia"
    >
      <i class="bi bi-chevron-right"></i>
    </button>

    <!-- Indicadores de Puntos Inferiores + Control Pausa -->
    <div class="coverflow-indicators d-flex align-items-center justify-content-center gap-2 mt-2 z-3">
      <button
        type="button"
        class="btn btn-sm btn-outline-light rounded-pill px-2 py-1 d-inline-flex align-items-center gap-1 me-2"
        style="font-size: 0.72rem; min-height: 32px;"
        @click="toggleAutoPlay"
        :aria-label="isPaused ? 'Reanudar presentación' : 'Pausar presentación'"
      >
        <i class="bi" :class="isPaused ? 'bi-play-fill' : 'bi-pause-fill'" aria-hidden="true"></i>
        <span class="d-none d-sm-inline">{{ isPaused ? 'Reanudar' : 'Pausar' }}</span>
      </button>
      <button 
        v-for="(_, index) in experiences" 
        :key="`dot-${index}`"
        type="button"
        class="coverflow-dot"
        :class="{ active: index === currentIndex }"
        @click="goToSlide(index)"
        :aria-label="`Ir a tour ${index + 1}`"
      ></button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@import '@/assets/styles/variables';

.coverflow-3d-wrapper {
  width: 100%;
  min-height: 85vh;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 3rem 1.5rem 2rem 1.5rem;
  border-radius: 28px;
  overflow: hidden;
  position: relative;
  background: rgba($verde-wamani, 0.45);
  backdrop-filter: blur(18px);
  border: 1px solid rgba($beige-tierra, 0.3);
  box-shadow: 0 25px 60px rgba(13, 91, 87, 0.45);
  user-select: none;

  @media (max-width: 768px) {
    min-height: 75vh;
    padding: 2rem 0.75rem 1.5rem 0.75rem;
    border-radius: 20px;
  }
}

.coverflow-header {
  .coverflow-section-title {
    font-size: clamp(2.2rem, 4vw, 3.8rem);
    text-shadow: 0 4px 15px rgba(0, 0, 0, 0.5);
    letter-spacing: 0.02em;
    color: $blanco-andino !important;
  }
}

// Fondo Dinámico Suave
.coverflow-ambient-bg {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 1;
  overflow: hidden;
  pointer-events: none;

  .ambient-overlay {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: radial-gradient(circle at center, rgba($verde-wamani, 0.35) 0%, rgba($verde-wamani-dark, 0.9) 100%);
  }
}

// Escenario con Perspectiva 3D Realista
.coverflow-stage {
  position: relative;
  height: clamp(400px, 56vh, 540px);
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  perspective: 1400px;
  perspective-origin: 50% 50%;
  transform-style: preserve-3d;
  z-index: 5;
  margin: 1rem 0;

  @media (max-width: 768px) {
    height: 360px;
    margin: 0.5rem 0;
  }
}

// Tarjetas 3D
.coverflow-card {
  position: absolute;
  width: clamp(220px, 24vw, 320px);
  height: clamp(340px, 50vh, 480px);
  border-radius: 20px;
  overflow: hidden;
  background-color: $verde-wamani-dark;
  box-shadow: 0 25px 50px rgba(0, 0, 0, 0.5);
  transform-origin: center center;
  transition: transform 0.45s cubic-bezier(0.25, 1, 0.5, 1),
              opacity 0.45s cubic-bezier(0.25, 1, 0.5, 1),
              filter 0.45s cubic-bezier(0.25, 1, 0.5, 1),
              box-shadow 0.45s ease;
  will-change: transform, opacity;
  touch-action: pan-y;

  @media (max-width: 768px) {
    width: clamp(190px, 58vw, 240px);
    height: 330px;
    border-radius: 16px;
  }

  .coverflow-card-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  // Gradiente y Textos
  .coverflow-info {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    padding: 3rem 1.75rem 1.75rem 1.75rem;
    background: linear-gradient(
      to top,
      rgba($verde-wamani-dark, 0.98) 0%,
      rgba($verde-wamani-dark, 0.75) 45%,
      rgba($verde-wamani-dark, 0.2) 75%,
      transparent 100%
    );
    z-index: 2;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;

    @media (max-width: 768px) {
      padding: 1.5rem 1rem 1rem 1rem;
    }

    .coverflow-title {
      font-size: clamp(1.4rem, 2vw, 2rem);
      line-height: 1.15;
      color: $blanco-andino !important;
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.7);
      margin-bottom: 0.4rem;

      @media (max-width: 768px) {
        font-size: 1.3rem;
        margin-bottom: 0.2rem;
      }
    }

    .coverflow-subtitle {
      font-size: 0.88rem;
      color: $beige-tierra !important;
      font-weight: 500;
      margin-bottom: 0;
      line-height: 1.35;
      text-shadow: 0 1px 6px rgba(0, 0, 0, 0.8);

      @media (max-width: 768px) {
        font-size: 0.78rem;
      }
    }

    .coverflow-action-row {
      display: flex;
      justify-content: center;
      margin-top: 0.6rem;
    }

    .coverflow-direct-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 1.25rem;
      border-radius: 9999px;
      background-color: #E7DCC3 !important;
      color: #0D5B57 !important;
      font-weight: 700;
      font-size: 0.85rem;
      letter-spacing: 0.02em;
      border: 1px solid #E7DCC3;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
      cursor: pointer;
      transition: all 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);

      span, i {
        color: #0D5B57 !important;
      }

      &:hover {
        transform: translateY(-2px) scale(1.04);
        box-shadow: 0 6px 20px rgba(231, 220, 195, 0.6);
        background-color: #F7F1E1 !important;
        color: #083D39 !important;
        border-color: #F7F1E1;

        span, i {
          color: #083D39 !important;
        }
      }

      &:active {
        transform: scale(0.97);
      }
    }
  }

  .coverflow-glow-border {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    border: 1px solid rgba($beige-tierra, 0.3);
    border-radius: inherit;
    pointer-events: none;
    transition: border-color 0.4s ease;
  }

  &:hover {
    .coverflow-glow-border {
      border-color: $beige-tierra;
    }
  }
}

// Botones de Navegación (< y >)
.coverflow-nav-btn {
  position: absolute;
  top: 52%;
  transform: translateY(-50%);
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: rgba($verde-wamani-dark, 0.85);
  border: 1px solid rgba($beige-tierra, 0.5);
  color: $blanco-andino;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.35rem;
  z-index: 20;
  cursor: pointer;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.4);
  transition: all 0.3s ease;
  backdrop-filter: blur(10px);

  &.prev-btn {
    left: 2rem;
  }

  &.next-btn {
    right: 2rem;
  }

  &:hover {
    background: $beige-tierra;
    color: $gris-piedra;
    border-color: $beige-tierra;
    box-shadow: 0 0 20px rgba($beige-tierra, 0.7);
    transform: translateY(-50%) scale(1.1);
  }

  @media (max-width: 768px) {
    width: 40px;
    height: 40px;
    font-size: 1.1rem;

    &.prev-btn { left: 0.5rem; }
    &.next-btn { right: 0.5rem; }
  }
}

// Puntos Indicadores
.coverflow-indicators {
  position: relative;
  z-index: 10;

  .coverflow-dot {
    width: 10px;
    height: 10px;
    border-radius: 20px;
    background: rgba(255, 255, 255, 0.3);
    border: none;
    padding: 0;
    cursor: pointer;
    transition: all 0.3s ease;

    &.active {
      width: 36px;
      background: $beige-tierra;
      box-shadow: 0 0 12px rgba($beige-tierra, 0.8);
    }

    &:hover:not(.active) {
      background: rgba(255, 255, 255, 0.6);
    }
  }
}
</style>

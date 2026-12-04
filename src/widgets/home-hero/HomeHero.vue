<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useContentStore } from '@/shared/stores/contentStore';

const contentStore = useContentStore();
const videoRef = ref<HTMLVideoElement | null>(null);

const videoSrc = computed(() => {
  const url = (contentStore.content.home.hero.videoUrl || '').trim();
  if (!url || url === '/hero-video.mp4') return '';
  return url.startsWith('https://') || url.startsWith('/') ? url : '';
});

const heroPoster = computed(() => {
  return contentStore.content.home.hero.posterImage || '/hero-poster.jpg';
});

const heroCtaText = computed(() => {
  return contentStore.content.home.hero.ctaText || 'Ver Expediciones';
});

const heroCtaLink = computed(() => {
  return contentStore.content.home.hero.ctaLink || '#destinos';
});

const forcePlay = () => {
  if (videoRef.value) {
    videoRef.value.muted = true;
    videoRef.value.defaultMuted = true;
    const playPromise = videoRef.value.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {});
    }
  }
};

onMounted(() => {
  if (!videoSrc.value) return;
  const prefersReduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) return;

  forcePlay();
  window.addEventListener('touchstart', forcePlay, { once: true, passive: true });
  window.addEventListener('click', forcePlay, { once: true, passive: true });
});

onUnmounted(() => {
  window.removeEventListener('touchstart', forcePlay);
  window.removeEventListener('click', forcePlay);
});
</script>

<template>
  <section class="hero-section position-relative d-flex align-items-center justify-content-center overflow-hidden">
    <!-- Imagen Hero inmediata para LCP óptimo -->
    <img
      :src="heroPoster"
      alt="Paisaje andino de expediciones Wamani Experience en Chile"
      width="1280"
      height="720"
      fetchpriority="high"
      decoding="sync"
      class="hero-video position-absolute top-0 start-0 w-100 h-100 object-fit-cover"
    />

    <!-- Video opcional únicamente si existe URL válida -->
    <video
      v-if="videoSrc"
      ref="videoRef"
      :key="videoSrc"
      autoplay
      loop
      muted
      playsinline
      preload="none"
      :poster="heroPoster"
      class="hero-video position-absolute top-0 start-0 w-100 h-100 object-fit-cover"
      aria-label="Video de fondo de experiencias en la naturaleza"
    >
      <source :src="videoSrc" type="video/mp4">
    </video>

    <div class="overlay position-absolute top-0 start-0 w-100 h-100 z-1"></div>

    <div class="container position-relative z-2 text-center text-white d-flex flex-column align-items-center justify-content-center h-100 pt-5 pb-5">
      <!-- Logo Wamani encima del título -->
      <div class="hero-logo-wrapper mb-3">
        <img src="/Logo Wamani.png" alt="Wamani Experience Logo" width="180" height="180" class="hero-brand-logo" />
      </div>

      <!-- Título principal visible desde frame 0 para LCP -->
      <h1 class="font-brush hero-title mb-0">
        {{ contentStore.content.home.hero.title }}
      </h1>
      <p class="hero-subtitle font-sans text-uppercase mt-2 slide-up delay-1">
        {{ contentStore.content.home.hero.subtitle }}
      </p>

      <!-- CTA Button Principal -->
      <div class="mt-4 slide-up delay-2 d-flex flex-column align-items-center gap-3">
        <a :href="heroCtaLink" class="btn btn-hero-glass px-5 py-3 fs-6 font-sans text-uppercase rounded-pill text-decoration-none shadow-sm fw-bold">
          {{ heroCtaText }}
        </a>

        <a href="#destinos" class="hero-scroll-cue text-white text-decoration-none mt-2 d-inline-flex flex-column align-items-center gap-1" aria-label="Explorar expediciones de Chile">
          <i class="bi bi-chevron-down fs-5 scroll-bounce text-white opacity-75" aria-hidden="true"></i>
        </a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero-section {
  height: 100vh;
  min-height: 700px;
  max-height: 1000px;
  background-color: #0D5B57;
}

.hero-video {
  z-index: 0;
  pointer-events: none;
  filter: contrast(1.06) brightness(0.92);
}

.overlay {
  background: radial-gradient(circle at center, rgba(13, 91, 87, 0.15) 0%, rgba(13, 91, 87, 0.65) 100%);
  pointer-events: none;
}

.hero-brand-logo {
  height: clamp(88px, 14vw, 180px);
  width: auto;
  object-fit: contain;
  filter: drop-shadow(0 6px 18px rgba(0, 0, 0, 0.5));
  transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
}

.hero-brand-logo:hover {
  transform: scale(1.03);
}

.hero-title {
  font-family: 'Caveat', cursive !important;
  font-size: clamp(3.5rem, 8.5vw, 7.2rem);
  font-weight: 700;
  line-height: 1.05;
  color: #FAFAFA !important;
  text-shadow: 0 4px 20px rgba(0, 0, 0, 0.45), 0 0 40px rgba(20, 126, 121, 0.4);
  letter-spacing: 0.02em;
}

.hero-subtitle {
  font-family: 'Montserrat', sans-serif;
  font-size: clamp(0.85rem, 1.8vw, 1.35rem);
  letter-spacing: 0.35em;
  color: #E7DCC3 !important;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
  font-weight: 600;
}

.slide-up {
  opacity: 0;
  transform: translateY(18px);
  animation: fadeSlideUp 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.delay-1 { animation-delay: 0.08s; }
.delay-2 { animation-delay: 0.16s; }

@keyframes fadeSlideUp {
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.btn-hero-glass {
  background: rgba(13, 91, 87, 0.65);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1.5px solid rgba(231, 220, 195, 0.6);
  color: #FAFAFA !important;
  letter-spacing: 0.15em;
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.25);
}

.btn-hero-glass:hover {
  background: #0D5B57;
  border-color: #E7DCC3;
  transform: translateY(-2px);
  box-shadow: 0 12px 30px rgba(13, 91, 87, 0.55);
}

.btn-hero-glass:active {
  transform: scale(0.96);
}

.hero-scroll-cue {
  opacity: 0.85;
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.hero-scroll-cue:hover {
  opacity: 1;
  transform: translateY(2px);
}

.scroll-bounce {
  animation: bounceCue 2s infinite;
}

@keyframes bounceCue {
  0%, 20%, 50%, 80%, 100% { transform: translateY(0); }
  40% { transform: translateY(6px); }
  60% { transform: translateY(3px); }
}
</style>

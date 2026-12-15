<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useContentStore } from '@/shared/stores/contentStore';

gsap.registerPlugin(ScrollTrigger);

const contentStore = useContentStore();
const heroRef = ref<HTMLElement | null>(null);
const mediaRef = ref<HTMLElement | null>(null);
const videoRef = ref<HTMLVideoElement | null>(null);
const videoFailed = ref(false);
const videoReady = ref(false);

let ctx: gsap.Context | null = null;

const posterSrc = computed(() => {
  return contentStore.content.home.hero.posterImage || '/hero-poster.jpg';
});

const videoSrc = computed(() => {
  const url = (contentStore.content.home.hero.videoUrl || '').trim();
  if (!url) return '/hero-video.mp4';
  if (url.startsWith('https://') || url.startsWith('/')) {
    return url;
  }
  return '/hero-video.mp4';
});

watch(videoSrc, () => {
  videoFailed.value = false;
  videoReady.value = false;
});

const handleVideoError = () => {
  videoFailed.value = true;
  videoReady.value = false;
};

const handleVideoCanPlay = () => {
  videoReady.value = true;
  forcePlay();
};

const forcePlay = () => {
  if (videoRef.value && !videoFailed.value) {
    videoRef.value.muted = true;
    videoRef.value.defaultMuted = true;
    videoRef.value.playsInline = true;
    const playPromise = videoRef.value.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {});
    }
  }
};

onMounted(() => {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 992;

  if (!prefersReduced && heroRef.value) {
    ctx = gsap.context(() => {
      gsap.from('[data-hero-stagger]', {
        y: 26,
        opacity: 0,
        duration: 0.9,
        stagger: 0.1,
        ease: 'power3.out',
        clearProps: 'transform,opacity'
      });

      if (mediaRef.value && isDesktop) {
        gsap.to(mediaRef.value, {
          yPercent: 12,
          ease: 'none',
          scrollTrigger: {
            trigger: heroRef.value,
            start: 'top top',
            end: 'bottom top',
            scrub: true
          }
        });
      }
    }, heroRef.value);
  }

  if (videoSrc.value && !prefersReduced) {
    if (videoRef.value && videoRef.value.readyState >= 2) {
      videoReady.value = true;
    }
    forcePlay();
    window.addEventListener('touchstart', forcePlay, { once: true, passive: true });
    window.addEventListener('click', forcePlay, { once: true, passive: true });
  }
});

onUnmounted(() => {
  ctx?.revert();
  ctx = null;
  window.removeEventListener('touchstart', forcePlay);
  window.removeEventListener('click', forcePlay);
});
</script>

<template>
  <section ref="heroRef" class="hero-section position-relative d-flex align-items-end overflow-hidden">
    <!-- Capa Visual Cinematográfica con Parallax y Ken Burns sutil -->
    <div ref="mediaRef" class="hero-media-layer position-absolute top-0 start-0 w-100 h-100">
      <img
        :src="posterSrc"
        alt="Paisaje andino de expediciones Wamani Experience en Chile"
        width="1920"
        height="1080"
        fetchpriority="high"
        decoding="sync"
        class="hero-poster-img w-100 h-100 object-fit-cover"
      />

      <video
        v-if="videoSrc && !videoFailed"
        ref="videoRef"
        :key="videoSrc"
        autoplay
        loop
        muted
        playsinline
        webkit-playsinline
        disablepictureinpicture
        disableremoteplayback
        preload="auto"
        :poster="posterSrc"
        class="hero-video position-absolute top-0 start-0 w-100 h-100"
        :class="{ 'is-ready': videoReady }"
        aria-label="Video de fondo de experiencias en la naturaleza"
        @loadeddata="handleVideoCanPlay"
        @canplay="handleVideoCanPlay"
        @playing="videoReady = true"
        @error="handleVideoError"
      >
        <source :src="videoSrc" type="video/mp4" @error="handleVideoError">
      </video>
    </div>

    <!-- Viñeta botánica calibrada: deja el volcán y el cielo despejados -->
    <div class="hero-scrim position-absolute top-0 start-0 w-100 h-100 z-1" aria-hidden="true"></div>
    <!-- Transición suave hacia el lienzo mineral de la primera sección -->
    <div class="hero-bottom-mist position-absolute bottom-0 start-0 w-100 z-1" aria-hidden="true"></div>

    <!-- Composición Editorial Asimétrica Inferior-Izquierda -->
    <div class="container position-relative z-2 pb-5 pt-5">
      <div class="row align-items-end pb-4 pb-md-5 mb-2">
        <div class="col-12 col-lg-10 text-start">
          <div data-hero-stagger class="hero-brand-lockup d-flex align-items-center gap-3 mb-3">
            <img
              src="/Logo Wamani.png"
              alt="Wamani Experience Logo"
              width="64"
              height="64"
              class="hero-brand-logo"
            />
            <span class="hero-eyebrow font-sans">
              {{ contentStore.content.home.hero.subtitle }}
            </span>
          </div>

          <h1 data-hero-stagger class="hero-title mb-0">
            {{ contentStore.content.home.hero.title }}
          </h1>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.hero-section {
  height: 100svh;
  min-height: 640px;
  max-height: 980px;
  background-color: #083432;
}

.hero-media-layer {
  z-index: 0;
  pointer-events: none;
  will-change: transform;
}

.hero-poster-img {
  object-fit: cover;
  object-position: 50% 42%;
  filter: contrast(1.04) saturate(1.02) brightness(0.96);
  animation: heroKenBurns 26s ease-in-out infinite alternate;
  transform-origin: center center;
}

.hero-video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 42%;
  opacity: 0;
  transition: opacity 0.7s ease;
  pointer-events: none;
  filter: contrast(1.03) brightness(0.95);

  &.is-ready {
    opacity: 1;
  }
}

@keyframes heroKenBurns {
  0% {
    transform: scale(1) translate3d(0, 0, 0);
  }
  100% {
    transform: scale(1.06) translate3d(-0.8%, -0.8%, 0);
  }
}

.hero-scrim {
  pointer-events: none;
  background:
    linear-gradient(
      180deg,
      rgba(8, 52, 50, 0.28) 0%,
      rgba(8, 52, 50, 0.02) 34%,
      rgba(8, 52, 50, 0.42) 66%,
      rgba(8, 52, 50, 0.84) 94%,
      rgba(8, 52, 50, 0.9) 100%
    ),
    linear-gradient(
      90deg,
      rgba(8, 52, 50, 0.56) 0%,
      rgba(8, 52, 50, 0.16) 46%,
      rgba(8, 52, 50, 0) 78%
    );
}

.hero-bottom-mist {
  height: 72px;
  bottom: 0 !important;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(197, 223, 219, 0) 0%,
    rgba(197, 223, 219, 0.56) 56%,
    var(--wamani-canvas, #C5DFDB) 88%,
    var(--wamani-canvas, #C5DFDB) 100%
  );
}

.hero-brand-logo {
  height: clamp(50px, 5.8vw, 64px);
  width: auto;
  object-fit: contain;
  filter: drop-shadow(0 6px 16px rgba(0, 0, 0, 0.36));
}

.hero-eyebrow {
  font-size: clamp(0.95rem, 1.35vw, 1.08rem);
  letter-spacing: 0.03em;
  color: #E3F0EE;
  font-weight: 500;
  text-shadow: 0 2px 12px rgba(9, 47, 45, 0.55);
}

.hero-title {
  font-family: var(--font-display) !important;
  font-size: clamp(3.6rem, 8.8vw, 7.5rem);
  font-weight: 500;
  line-height: 0.94;
  letter-spacing: -0.025em;
  color: #F6FAF9 !important;
  text-shadow: 0 12px 36px rgba(9, 47, 45, 0.5);
  max-width: 14ch;
}

@media (prefers-reduced-motion: reduce) {
  .hero-poster-img {
    animation: none;
  }
}

@media (max-width: 767.98px) {
  .hero-section {
    height: 70svh;
    min-height: 470px;
    max-height: 580px;

    > .container {
      padding-bottom: 3.25rem !important;
    }
  }

  .hero-poster-img,
  .hero-video {
    object-position: 76% 32%;
  }

  .hero-brand-logo {
    height: 46px;
  }

  .hero-eyebrow {
    font-size: 0.875rem;
  }

  .hero-title {
    font-size: clamp(2.55rem, 11vw, 3.6rem);
    line-height: 0.98;
  }
}

@media (max-width: 479.98px) {
  .hero-section {
    height: 66svh;
    min-height: 440px;
    max-height: 530px;
  }
}
</style>

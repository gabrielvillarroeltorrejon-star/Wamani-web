import { onMounted, onUnmounted, watch, type Ref } from 'vue';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

interface UseSmoothScrollOptions {
  disabled: Ref<boolean>;
}

/**
 * Inicializa scroll inercial suave con Lenis sincronizado con GSAP ScrollTrigger.
 * Se desactiva automáticamente si prefers-reduced-motion está activo, en /admin,
 * o cuando un modal/drawer bloquea el scroll del documento.
 */
export function useSmoothScroll({ disabled }: UseSmoothScrollOptions) {
  let lenis: Lenis | null = null;
  let rafCallback: ((time: number) => void) | null = null;
  let bodyObserver: MutationObserver | null = null;

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const syncModalLock = () => {
    if (!lenis || typeof document === 'undefined') return;
    const isLocked = document.body.style.overflow === 'hidden';
    if (isLocked) {
      lenis.stop();
    } else {
      lenis.start();
    }
  };

  const destroyLenis = () => {
    if (bodyObserver) {
      bodyObserver.disconnect();
      bodyObserver = null;
    }
    if (rafCallback) {
      gsap.ticker.remove(rafCallback);
      rafCallback = null;
    }
    if (lenis) {
      lenis.destroy();
      lenis = null;
    }
    if (typeof document !== 'undefined') {
      document.documentElement.classList.remove('lenis', 'lenis-smooth');
    }
  };

  const initLenis = () => {
    if (typeof window === 'undefined' || disabled.value || prefersReducedMotion()) {
      destroyLenis();
      return;
    }

    if (lenis) return;

    lenis = new Lenis({
      lerp: 0.085,
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.4
    });

    lenis.on('scroll', ScrollTrigger.update);

    if (!window.location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      lenis.scrollTo(0, { immediate: true, force: true });
    }

    rafCallback = (time: number) => {
      lenis?.raf(time * 1000);
    };
    gsap.ticker.add(rafCallback);
    gsap.ticker.lagSmoothing(0);

    bodyObserver = new MutationObserver(syncModalLock);
    bodyObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['style']
    });
    syncModalLock();
  };

  const scrollTo = (target: string | number | HTMLElement, immediate = false) => {
    if (lenis && !disabled.value) {
      lenis.scrollTo(target, { immediate, force: immediate });
    }
    if (immediate && target === 0 && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } else if ((!lenis || disabled.value) && typeof window !== 'undefined') {
      if (typeof target === 'number') {
        window.scrollTo({ top: target, behavior: immediate ? 'instant' as ScrollBehavior : 'smooth' });
      }
    }
  };

  onMounted(() => {
    initLenis();
  });

  watch(disabled, (isDisabled) => {
    if (isDisabled) {
      destroyLenis();
    } else {
      initLenis();
    }
  });

  onUnmounted(() => {
    destroyLenis();
  });

  return {
    scrollTo,
    refreshScrollTrigger: () => ScrollTrigger.refresh()
  };
}

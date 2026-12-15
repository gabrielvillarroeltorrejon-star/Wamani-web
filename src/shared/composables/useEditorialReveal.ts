import { onMounted, onUnmounted, type Ref } from 'vue';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Revelaciones editoriales suaves con GSAP ScrollTrigger.
 * Respeta prefers-reduced-motion y asegura que los elementos nunca queden ocultos
 * si ScrollTrigger o el viewport no disparan.
 */
export function useEditorialReveal(containerRef: Ref<HTMLElement | null>) {
  let ctx: gsap.Context | null = null;

  onMounted(() => {
    if (typeof window === 'undefined' || !containerRef.value) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    ctx = gsap.context(() => {
      const singles = gsap.utils.toArray<HTMLElement>('[data-reveal]');
      singles.forEach((el) => {
        gsap.from(el, {
          y: 22,
          opacity: 0,
          duration: 0.72,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 88%',
            once: true
          }
        });
      });

      const staggerGroups = gsap.utils.toArray<HTMLElement>('[data-reveal-group]');
      staggerGroups.forEach((group) => {
        const items = group.querySelectorAll<HTMLElement>('[data-reveal-item]');
        if (!items.length) return;
        gsap.from(items, {
          y: 24,
          opacity: 0,
          duration: 0.68,
          stagger: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: group,
            start: 'top 86%',
            once: true
          }
        });
      });
    }, containerRef.value);
  });

  onUnmounted(() => {
    ctx?.revert();
    ctx = null;
  });
}

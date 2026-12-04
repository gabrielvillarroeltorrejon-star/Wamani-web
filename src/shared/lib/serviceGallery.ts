import { ref, onMounted, onUnmounted } from 'vue';
import type { ServiceItem } from '@/shared/stores/contentStore';

/**
 * Devuelve las imágenes de carrusel para una tarjeta de servicio solo cuando
 * cuenta con galería propia (p. ej. Experiencias Privadas o fotos personalizadas).
 */
export function getServiceSlideImages(service?: Partial<ServiceItem> | null): string[] {
  if (!service) return [];
  const rawList = [service.coverImage, ...(Array.isArray(service.gallery) ? service.gallery : [])]
    .filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
  const unique = Array.from(new Set(rawList));
  if (unique.length <= 1) return unique;

  const hasCustomGallery =
    service.id === 'privadas' ||
    service.id === 'grupales' ||
    service.id === 'medida' ||
    service.id === 'aliado' ||
    service.id === 'transporte' ||
    unique.some((url) => !url.includes('images.unsplash.com'));

  return hasCustomGallery ? unique : [unique[0]];
}

export function useServiceCardSlideshow(getItems: () => ServiceItem[] | undefined, intervalMs = 4200) {
  const slideOffsets = ref<Record<string, number>>({});
  const hoveredCardId = ref<string | null>(null);
  let timer: ReturnType<typeof setInterval> | null = null;

  const getActiveSlideIndex = (service: ServiceItem): number => {
    const imgs = getServiceSlideImages(service);
    if (imgs.length <= 1) return 0;
    return (slideOffsets.value[service.id] || 0) % imgs.length;
  };

  onMounted(() => {
    timer = setInterval(() => {
      const items = getItems();
      if (!Array.isArray(items)) return;
      for (const svc of items) {
        if (hoveredCardId.value === svc.id) continue;
        const imgs = getServiceSlideImages(svc);
        if (imgs.length > 1) {
          slideOffsets.value[svc.id] = ((slideOffsets.value[svc.id] || 0) + 1) % imgs.length;
        }
      }
    }, intervalMs);
  });

  onUnmounted(() => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  });

  return {
    getServiceSlideImages,
    getActiveSlideIndex,
    hoveredCardId
  };
}

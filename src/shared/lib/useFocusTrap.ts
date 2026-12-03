import { onUnmounted, watch, type Ref } from 'vue';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

export function useFocusTrap(
  containerRef: Ref<HTMLElement | null>,
  isOpen: Ref<boolean>,
  onClose?: () => void
) {
  let previousFocused: HTMLElement | null = null;

  const getFocusable = () => {
    const el = containerRef.value;
    if (!el) return [];
    return Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      (node) => node.offsetParent !== null || node === document.activeElement
    );
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!isOpen.value) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      onClose?.();
      return;
    }

    if (e.key === 'Tab') {
      const items = getFocusable();
      if (items.length === 0) return;

      const first = items[0];
      const last = items[items.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !containerRef.value?.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !containerRef.value?.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  watch(isOpen, (open) => {
    if (typeof document === 'undefined') return;

    if (open) {
      previousFocused = document.activeElement as HTMLElement | null;
      document.addEventListener('keydown', handleKeyDown);
      requestAnimationFrame(() => {
        const items = getFocusable();
        if (items.length > 0) {
          items[0].focus();
        }
      });
    } else {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocused && typeof previousFocused.focus === 'function') {
        previousFocused.focus();
        previousFocused = null;
      }
    }
  }, { immediate: true });

  onUnmounted(() => {
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', handleKeyDown);
    }
  });
}

export function safeReadStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[storageSafe] Error leyendo "${key}", usando fallback:`, err);
    return fallback;
  }
}

export function safeWriteStorage(key: string, value: unknown): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const serialized = JSON.stringify(value);
    // Evitar saturar la cuota de localStorage (~5MB) con payloads gigantes
    if (serialized.length > 2_200_000) {
      console.warn(`[storageSafe] Payload demasiado grande para "${key}" (${serialized.length} bytes); omitido en caché local.`);
      return false;
    }
    window.localStorage.setItem(key, serialized);
    return true;
  } catch (err) {
    console.warn(`[storageSafe] Cuota excedida o error escribiendo "${key}":`, err);
    return false;
  }
}

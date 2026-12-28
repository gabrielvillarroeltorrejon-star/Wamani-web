<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import {
  useContentStore,
  DEFAULT_TRANSPORT_QUICK_QUOTE,
  type ServiceItem,
  type Advisor,
  type GalleryImage,
  type TransportServiceCard,
  type DestinationItem,
  type ListingPageContent,
  type FooterContent,
  type TransportQuickQuoteContent
} from '@/shared/stores/contentStore';
import { uploadImageToStorageOrBase64, uploadMultipleImagesToStorage } from '@/shared/lib/supabaseStorage';
import { formatLanguages } from '@/shared/lib/formatters';
import {
  DEFAULT_CLP_PER_UNIT,
  CURRENCY_META,
  convertCLPByRate,
  formatMoney,
  type SupportedCurrency
} from '@/shared/lib/currency';
import type { Experience, ExperienceAvailability } from '@/entities/experience/model/schemas';
import {
  normalizeAvailability,
  getDateAvailability,
  getEffectiveQuotaForDate,
  getChileTodayDateStr,
  hasCustomAvailabilityRules,
  getDayOfWeek
} from '@/shared/lib/availability';

import { supabase } from '@/shared/api/supabaseClient';
import { buildCrmCsvContent } from '@/features/admin/exportCrmCsv';

const contentStore = useContentStore();

// Security / Authentication State (Supabase Auth JWT)
const isAuthenticated = ref(false);
const adminUserEmail = ref('');
const adminEmail = ref('');
const adminPassword = ref('');
const loginError = ref(false);
const loginErrorMsg = ref('');
const isLoggingIn = ref(false);
const isCheckingSession = ref(true);
const isSyncingCloud = ref(false);
const isMigratingMedia = ref(false);

const verifyAdminWriteAccess = async (accessToken?: string): Promise<{ authorized: boolean; error?: string }> => {
  if (!supabase) {
    return { authorized: false, error: 'Supabase Auth no está configurado en este entorno.' };
  }
  let token = accessToken || '';
  if (!token) {
    try {
      const { data } = await supabase.auth.getSession();
      token = data?.session?.access_token || '';
    } catch {
      token = '';
    }
  }
  if (!token) {
    return { authorized: false, error: 'No hay sesión activa válida.' };
  }

  try {
    const res = await fetch('/api/admin-content', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 401 || res.status === 403) {
      let msg = 'Tu cuenta no tiene permisos de administrador en Supabase.';
      try {
        const payload = await res.json();
        if (payload?.error) msg = payload.error;
      } catch {}
      return { authorized: false, error: msg };
    }
    if (res.ok) {
      const payload = await res.json();
      if (payload?.authorized === true) {
        return { authorized: true };
      }
      return { authorized: false, error: payload?.error || 'Cuenta sin permisos administrativos.' };
    }
  } catch {
    // Fallback al RPC directo si el endpoint serverless aún no responde (ej. preview estático)
  }

  try {
    const { data: isAdminRpc, error: rpcErr } = await supabase.rpc('is_admin');
    if (!rpcErr && isAdminRpc === false) {
      return {
        authorized: false,
        error: 'Tu cuenta no está registrada como administrador en public.admin_users en Supabase.'
      };
    }
  } catch {
    // Continuar solo si el RPC no existe en local
  }
  return { authorized: true };
};

const activateAdminSession = async (accessToken?: string, email?: string) => {
  const perm = await verifyAdminWriteAccess(accessToken);
  if (!perm.authorized) {
    if (supabase) await supabase.auth.signOut();
    isAuthenticated.value = false;
    adminUserEmail.value = '';
    loginError.value = true;
    loginErrorMsg.value = perm.error || 'Tu cuenta no tiene permisos de administrador.';
    return false;
  }

  isAuthenticated.value = true;
  if (email) adminUserEmail.value = email;
  loginError.value = false;
  loginErrorMsg.value = '';

  const [, bookingsRes] = await Promise.all([
    contentStore.syncFromSupabase(),
    contentStore.fetchAdminBookings()
  ]);
  if (!bookingsRes.ok && bookingsRes.error) {
    console.warn('Aviso al cargar reservas admin:', bookingsRes.error);
  }
  fetchSavedQuotes();
  return true;
};

const handleLogin = async () => {
  loginError.value = false;
  loginErrorMsg.value = '';

  if (!supabase) {
    loginError.value = true;
    loginErrorMsg.value = 'Supabase Auth no está configurado en este entorno.';
    return;
  }

  isLoggingIn.value = true;
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: adminEmail.value.trim(),
      password: adminPassword.value
    });

    if (error || !data.session) {
      loginError.value = true;
      loginErrorMsg.value = 'Credenciales inválidas o usuario sin permisos administrativos.';
      adminPassword.value = '';
      return;
    }

    adminPassword.value = '';
    await activateAdminSession(data.session.access_token, data.user?.email || adminEmail.value.trim());
  } catch {
    loginError.value = true;
    loginErrorMsg.value = 'Error de conexión al verificar credenciales.';
  } finally {
    isLoggingIn.value = false;
  }
};

const handleLogout = async () => {
  if (supabase) {
    await supabase.auth.signOut();
  }
  isAuthenticated.value = false;
  adminUserEmail.value = '';
};

const handleManualCloudSync = async () => {
  if (isSyncingCloud.value) return;
  isSyncingCloud.value = true;
  try {
    await contentStore.syncFromSupabase();
    await contentStore.fetchAdminBookings();
    fetchSavedQuotes();
    triggerToast('Datos sincronizados correctamente desde Supabase.', 'success');
  } catch (err: any) {
    triggerToast(`Error al sincronizar con la nube: ${err?.message || 'Error de conexión'}`, 'error');
  } finally {
    isSyncingCloud.value = false;
  }
};

const handleMigrateLegacyMedia = async () => {
  if (isMigratingMedia.value) return;
  isMigratingMedia.value = true;
  triggerToast('Optimizando y subiendo fotos heredadas a Supabase Storage...', 'warning');
  try {
    const res = await contentStore.migrateLegacyEmbeddedImages('all');
    if (res.ok) {
      triggerToast(
        res.migratedCount > 0
          ? `¡Listo! Se optimizaron y migraron ${res.migratedCount} fotos a la nube.`
          : 'No se encontraron fotos heredadas pendientes de migración.',
        'success'
      );
    } else {
      triggerToast(`Migración parcial (${res.migratedCount} migradas). Error: ${res.error}`, 'error');
    }
  } catch (err: any) {
    triggerToast(`Error migrando fotos: ${err?.message || ''}`, 'error');
  } finally {
    isMigratingMedia.value = false;
  }
};

// Tabs & Workspace Group State
type SalesTabId = 'crm' | 'quote-generator' | 'services' | 'packages' | 'promotions' | 'gateway';
type WebsiteTabId = 'content-home' | 'cards-home' | 'destinations-mgmt' | 'listing-page' | 'transport-mgmt' | 'gallery-mgmt' | 'content-about' | 'advisors' | 'contact' | 'legal';
type AdminTabId = SalesTabId | WebsiteTabId;
type AdminGroupId = 'sales' | 'website';

const SALES_TABS: SalesTabId[] = ['crm', 'quote-generator', 'services', 'packages', 'promotions', 'gateway'];

const adminGroup = ref<AdminGroupId>('sales');
const activeTab = ref<AdminTabId>('services');
const lastTabByGroup = ref<{ sales: SalesTabId; website: WebsiteTabId }>({
  sales: 'services',
  website: 'content-home'
});

const switchAdminGroup = (group: AdminGroupId) => {
  adminGroup.value = group;
  activeTab.value = lastTabByGroup.value[group];
};

watch(activeTab, (tab) => {
  if ((SALES_TABS as string[]).includes(tab)) {
    adminGroup.value = 'sales';
    lastTabByGroup.value.sales = tab as SalesTabId;
  } else {
    adminGroup.value = 'website';
    lastTabByGroup.value.website = tab as WebsiteTabId;
  }
});

onMounted(async () => {
  if (!supabase) {
    isCheckingSession.value = false;
    return;
  }
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session) {
      await activateAdminSession(data.session.access_token, data.session.user?.email || '');
    }
    supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session) {
        if (!isAuthenticated.value) {
          await activateAdminSession(session.access_token, session.user?.email || '');
        }
      } else {
        isAuthenticated.value = false;
        adminUserEmail.value = '';
      }
    });
  } finally {
    isCheckingSession.value = false;
  }
});


// Notification State
const toastMessage = ref('');
const toastType = ref<'success' | 'error' | 'warning'>('success');
const showToast = ref(false);
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const triggerToast = (msg: string, type: 'success' | 'error' | 'warning' = 'success') => {
  if (toastTimer) clearTimeout(toastTimer);
  toastMessage.value = msg;
  toastType.value = type;
  showToast.value = true;
  toastTimer = setTimeout(() => {
    showToast.value = false;
  }, type === 'error' ? 7000 : type === 'warning' ? 5000 : 3200);
};

// --- 1. EXPERIENCES CATALOG MANAGEMENT ---
const showExpModal = ref(false);
const modalMode = ref<'add' | 'edit'>('add');
const editingExpId = ref<string | null>(null);
const expSearchQuery = ref('');
const expStatusFilter = ref<'all' | 'active' | 'paused'>('all');

const expForm = ref({
  title: '',
  subtitle: '',
  summary: '',
  description: '',
  destinationId: 'dest-cordillera-santiago',
  difficulty: 'moderate' as 'easy' | 'moderate' | 'hard' | 'expert',
  basePrice: 50000,
  childPrice: null as number | null,
  childMaxAge: 13 as number | null,
  durationValue: 8,
  durationUnit: 'hours' as 'hours' | 'days',
  minPax: 1,
  maxPax: 12,
  coverImageUrl: '',
  heroBannerUrl: '',
  galleryUrls: [] as string[],
  galleryUrlInput: '',
  languages: ['Español', 'Inglés'] as string[],
  customLanguageInput: '',
  tags: '',
  categories: '',
  schedule: '',
  meetingPoint: 'Recogida directamente en tu hotel dentro del perímetro o puntos fijos Metro Baquedano y Metro Tobalaba.',
  cancellationPolicy: 'Cancelación gratuita con al menos 48 horas de anticipación.',
  itineraryRaw: '',
  includedRaw: '',
  notIncludedRaw: '',
  guaranteesRaw: ''
});

// Opciones de Idiomas para Guiado de Tours
const availableLanguageOptions = [
  { id: 'Español', label: 'Español', flag: '🇪🇸' },
  { id: 'Inglés', label: 'Inglés', flag: '🇬🇧' },
  { id: 'Portugués', label: 'Portugués', flag: '🇧🇷' },
  { id: 'Francés', label: 'Francés', flag: '🇫🇷' },
  { id: 'Alemán', label: 'Alemán', flag: '🇩🇪' },
  { id: 'Italiano', label: 'Italiano', flag: '🇮🇹' }
];

const isLanguageSelected = (langName: string): boolean => {
  return expForm.value.languages.some(l => {
    const lLower = l.toLowerCase();
    const nameLower = langName.toLowerCase();
    return (
      lLower === nameLower ||
      (nameLower === 'español' && lLower === 'es') ||
      (nameLower === 'inglés' && lLower === 'en') ||
      (nameLower === 'portugués' && lLower === 'pt') ||
      (nameLower === 'francés' && lLower === 'fr') ||
      (nameLower === 'alemán' && lLower === 'de') ||
      (nameLower === 'italiano' && lLower === 'it')
    );
  });
};

const toggleLanguage = (langName: string) => {
  const idx = expForm.value.languages.findIndex(l => {
    const lLower = l.toLowerCase();
    const nameLower = langName.toLowerCase();
    return (
      lLower === nameLower ||
      (nameLower === 'español' && lLower === 'es') ||
      (nameLower === 'inglés' && lLower === 'en') ||
      (nameLower === 'portugués' && lLower === 'pt') ||
      (nameLower === 'francés' && lLower === 'fr') ||
      (nameLower === 'alemán' && lLower === 'de') ||
      (nameLower === 'italiano' && lLower === 'it')
    );
  });

  if (idx !== -1) {
    expForm.value.languages.splice(idx, 1);
  } else {
    expForm.value.languages.push(langName);
  }
};

const addCustomLanguage = () => {
  const val = expForm.value.customLanguageInput?.trim();
  if (!val) return;
  const exists = expForm.value.languages.some(l => l.toLowerCase() === val.toLowerCase());
  if (!exists) {
    expForm.value.languages.push(val);
    triggerToast(`Idioma "${val}" añadido.`);
  }
  expForm.value.customLanguageInput = '';
};

const removeLanguage = (index: number) => {
  expForm.value.languages.splice(index, 1);
};

const addGalleryUrl = () => {
  if (expForm.value.galleryUrlInput.trim()) {
    expForm.value.galleryUrls.push(expForm.value.galleryUrlInput.trim());
    expForm.value.galleryUrlInput = '';
    triggerToast('Foto añadida a la galería del tour.');
  }
};

const removeGalleryImage = (index: number) => {
  expForm.value.galleryUrls.splice(index, 1);
};

// Estado reactivo de guardado y carga de imágenes en Tours
const isSavingExp = ref(false);
const isUploadingCover = ref(false);
const isUploadingHero = ref(false);
const isUploadingGallery = ref(false);

const handleMultipleGalleryUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = input.files;
  if (files && files.length > 0) {
    isUploadingGallery.value = true;
    triggerToast(`Optimizando y subiendo ${files.length} fotos a la nube...`, 'warning');
    try {
      const urls = await uploadMultipleImagesToStorage(files, { maxWidth: 900, quality: 0.75, folder: 'gallery' });
      urls.forEach(url => {
        expForm.value.galleryUrls.push(url);
      });
      triggerToast('¡Imágenes subidas y añadidas a la galería!');
    } catch (err: any) {
      triggerToast(`Error al subir imágenes: ${err?.message || 'Revisa tu conexión y sesión admin.'}`, 'error');
    } finally {
      isUploadingGallery.value = false;
      input.value = '';
    }
  }
};

const pausedExperiencesCount = computed(() =>
  contentStore.experiences.filter(exp => exp.status === 'paused').length
);

const filteredExperiences = computed(() => {
  let list = contentStore.experiences;
  if (expStatusFilter.value === 'active') {
    list = list.filter(exp => exp.status === 'active');
  } else if (expStatusFilter.value === 'paused') {
    list = list.filter(exp => exp.status === 'paused');
  }
  if (!expSearchQuery.value.trim()) return list;
  const q = expSearchQuery.value.toLowerCase();
  return list.filter(exp => 
    exp.title.toLowerCase().includes(q) ||
    exp.destinationId.toLowerCase().includes(q) ||
    exp.summary.toLowerCase().includes(q) ||
    exp.tags.some(t => t.toLowerCase().includes(q))
  );
});

// --- 1B. PAUSADOR Y CALENDARIO DE OPERACIÓN / CUPOS DIARIOS ---
const handleToggleExpStatus = async (exp: Experience) => {
  const res = await contentStore.toggleExperienceStatus(exp.id);
  if (!res.ok) {
    triggerToast(`No se pudo cambiar el estado del tour: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  if (res.status === 'paused') {
    triggerToast(`Tour "${exp.title}" pausado (oculto del sitio público).`);
  } else if (res.status === 'active') {
    triggerToast(`Tour "${exp.title}" reactivado y publicado nuevamente.`);
  }
};

const showAvailabilityModal = ref(false);
const availabilityTargetExp = ref<Experience | null>(null);
const isSavingAvailability = ref(false);
const availDraft = ref(normalizeAvailability(undefined));
const adminTodayStr = ref(getChileTodayDateStr());
const availCalendarYear = ref(Number(adminTodayStr.value.slice(0, 4)));
const availCalendarMonth = ref(Number(adminTodayStr.value.slice(5, 7)) - 1);
const selectedCalendarDate = ref(adminTodayStr.value);
const selectedDayQuotaInput = ref('');

const WEEKDAY_OPTIONS = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mié' },
  { value: 4, label: 'Jue' },
  { value: 5, label: 'Vie' },
  { value: 6, label: 'Sáb' },
  { value: 0, label: 'Dom' }
];

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const availMonthTitle = computed(() => `${MONTH_NAMES_ES[availCalendarMonth.value]} ${availCalendarYear.value}`);

const canGoPrevAvailMonth = computed(() => {
  const curY = Number(adminTodayStr.value.slice(0, 4));
  const curM = Number(adminTodayStr.value.slice(5, 7)) - 1;
  return availCalendarYear.value > curY || (availCalendarYear.value === curY && availCalendarMonth.value > curM);
});

const prevAvailMonth = () => {
  if (!canGoPrevAvailMonth.value) return;
  if (availCalendarMonth.value === 0) {
    availCalendarMonth.value = 11;
    availCalendarYear.value -= 1;
  } else {
    availCalendarMonth.value -= 1;
  }
};

const nextAvailMonth = () => {
  if (availCalendarMonth.value === 11) {
    availCalendarMonth.value = 0;
    availCalendarYear.value += 1;
  } else {
    availCalendarMonth.value += 1;
  }
};

const availConfirmedBookedMap = computed<Record<string, number>>(() => {
  const target = availabilityTargetExp.value;
  if (!target) return {};
  const map: Record<string, number> = {};
  const slugLower = target.slug.toLowerCase();
  const idLower = target.id.toLowerCase();
  const titleLower = target.title.toLowerCase();

  for (const b of contentStore.bookings) {
    if (b.status !== 'confirmed') continue;
    const bSlug = (b.experienceSlug || '').toLowerCase();
    const bTitle = (b.experienceTitle || '').toLowerCase();
    if (bSlug === slugLower || bSlug === idLower || (!bSlug && bTitle === titleLower) || (bSlug !== 'cart' && bTitle === titleLower)) {
      if (b.bookingDate) {
        map[b.bookingDate] = (map[b.bookingDate] || 0) + (Number(b.pax) || 0);
      }
    } else if (bSlug === 'cart' && b.notes) {
      const lines = b.notes.split(/\r?\n/);
      for (const line of lines) {
        const structured = line.match(/\[tour:([^|\]]+)\|(\d{4}-\d{2}-\d{2})\|(\d+)\]/i);
        if (structured) {
          const key = structured[1].trim().toLowerCase();
          if (key === slugLower || key === idLower) {
            map[structured[2]] = (map[structured[2]] || 0) + Number(structured[3]);
          }
          continue;
        }
        const bullet = line.match(/^\s*•\s*(.+?)\s*—\s*(\d{4}-\d{2}-\d{2})\b.*?×\s*(\d+)\s*pax/i);
        if (bullet && bullet[1].trim().toLowerCase() === titleLower) {
          map[bullet[2]] = (map[bullet[2]] || 0) + Number(bullet[3]);
        }
      }
    }
  }
  return map;
});

const syncSelectedDayQuotaInput = (dateStr: string) => {
  if (dateStr && Object.prototype.hasOwnProperty.call(availDraft.value.dailyQuotas, dateStr)) {
    selectedDayQuotaInput.value = String(availDraft.value.dailyQuotas[dateStr]);
  } else {
    selectedDayQuotaInput.value = '';
  }
};

const openAvailabilityModal = async (exp: Experience) => {
  adminTodayStr.value = getChileTodayDateStr();
  availabilityTargetExp.value = exp;
  availDraft.value = normalizeAvailability(exp.availability);
  availCalendarYear.value = Number(adminTodayStr.value.slice(0, 4));
  availCalendarMonth.value = Number(adminTodayStr.value.slice(5, 7)) - 1;
  selectedCalendarDate.value = adminTodayStr.value;
  syncSelectedDayQuotaInput(selectedCalendarDate.value);
  showAvailabilityModal.value = true;
  if (contentStore.bookings.length === 0) {
    await contentStore.fetchAdminBookings();
  }
};

const selectAdminCalendarDate = (dateStr: string) => {
  selectedCalendarDate.value = dateStr;
  syncSelectedDayQuotaInput(dateStr);
};

const setAdminDateEnabled = (dateStr: string, shouldEnable: boolean) => {
  const blocked = new Set(availDraft.value.blockedDates);
  const enabled = new Set(availDraft.value.enabledDates);

  if (availDraft.value.mode === 'allowlist') {
    blocked.delete(dateStr);
    if (shouldEnable) {
      enabled.add(dateStr);
    } else {
      enabled.delete(dateStr);
    }
  } else {
    if (shouldEnable) {
      blocked.delete(dateStr);
      const dow = getDayOfWeek(dateStr);
      if (!availDraft.value.weekdays.includes(dow)) {
        enabled.add(dateStr);
      }
    } else {
      enabled.delete(dateStr);
      blocked.add(dateStr);
    }
  }

  availDraft.value.blockedDates = [...blocked].sort();
  availDraft.value.enabledDates = [...enabled].sort();
};

const toggleAdminWeekday = (dayVal: number) => {
  const set = new Set(availDraft.value.weekdays);
  if (set.has(dayVal)) {
    set.delete(dayVal);
  } else {
    set.add(dayVal);
  }
  availDraft.value.weekdays = [...set].sort((a, b) => a - b);
};

const applySelectedDayQuota = () => {
  const dateStr = selectedCalendarDate.value;
  if (!dateStr) return;
  const raw = String(selectedDayQuotaInput.value ?? '').trim();
  const nextQuotas = { ...availDraft.value.dailyQuotas };
  if (raw === '') {
    delete nextQuotas[dateStr];
  } else {
    const num = Math.max(0, Math.floor(Number(raw) || 0));
    nextQuotas[dateStr] = num;
    selectedDayQuotaInput.value = String(num);
  }
  availDraft.value.dailyQuotas = nextQuotas;
};

const clearSelectedDayQuota = () => {
  const dateStr = selectedCalendarDate.value;
  if (!dateStr) return;
  const nextQuotas = { ...availDraft.value.dailyQuotas };
  delete nextQuotas[dateStr];
  availDraft.value.dailyQuotas = nextQuotas;
  selectedDayQuotaInput.value = '';
};

const availCalendarCells = computed(() => {
  const year = availCalendarYear.value;
  const month = availCalendarMonth.value;
  const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const leadingEmpty = (firstDow + 6) % 7; // lunes = 0
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const cells: Array<{
    empty: boolean;
    key: string;
    dateStr?: string;
    dayNum?: number;
    isPast?: boolean;
    isToday?: boolean;
    isSelected?: boolean;
    hasCustomQuota?: boolean;
    bookedPax?: number;
    quota?: number | null;
    enabled?: boolean;
    reason?: string | null;
  }> = [];

  for (let i = 0; i < leadingEmpty; i++) {
    cells.push({ empty: true, key: `empty-${i}` });
  }

  const mm = String(month + 1).padStart(2, '0');
  for (let day = 1; day <= daysInMonth; day++) {
    const dd = String(day).padStart(2, '0');
    const dateStr = `${year}-${mm}-${dd}`;
    const isPast = dateStr < adminTodayStr.value;
    const bookedPax = availConfirmedBookedMap.value[dateStr] || 0;
    const status = getDateAvailability(availDraft.value, dateStr, bookedPax, adminTodayStr.value);
    const hasCustomQuota = Object.prototype.hasOwnProperty.call(availDraft.value.dailyQuotas, dateStr);
    const quota = getEffectiveQuotaForDate(availDraft.value, dateStr);

    cells.push({
      empty: false,
      key: dateStr,
      dateStr,
      dayNum: day,
      isPast,
      isToday: dateStr === adminTodayStr.value,
      isSelected: dateStr === selectedCalendarDate.value,
      hasCustomQuota,
      bookedPax,
      quota,
      enabled: status.reason !== 'blocked' && status.reason !== 'not_enabled' && status.reason !== 'weekday_closed' && !isPast,
      reason: status.reason
    });
  }

  return cells;
});

const selectedDayStatus = computed(() => {
  const dateStr = selectedCalendarDate.value;
  if (!dateStr) return null;
  const booked = availConfirmedBookedMap.value[dateStr] || 0;
  return getDateAvailability(availDraft.value, dateStr, booked, adminTodayStr.value);
});

const formatSelectedCalendarLabel = (dateStr: string) => {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(dt);
};

const applyAvailMonthQuickAction = (action: 'enable-all' | 'enable-weekends' | 'block-all' | 'reset') => {
  if (action === 'reset') {
    availDraft.value = normalizeAvailability(undefined);
    syncSelectedDayQuotaInput(selectedCalendarDate.value);
    return;
  }

  const year = availCalendarYear.value;
  const month = availCalendarMonth.value;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const mm = String(month + 1).padStart(2, '0');

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${mm}-${String(day).padStart(2, '0')}`;
    if (dateStr < adminTodayStr.value) continue;
    const dow = getDayOfWeek(dateStr);
    if (action === 'enable-all') {
      setAdminDateEnabled(dateStr, true);
    } else if (action === 'block-all') {
      setAdminDateEnabled(dateStr, false);
    } else if (action === 'enable-weekends') {
      if (dow === 0 || dow === 6) {
        setAdminDateEnabled(dateStr, true);
      }
    }
  }
};

const summarizeTourAvailability = (exp: Experience) => {
  if (!hasCustomAvailabilityRules(exp.availability)) return '';
  const norm = normalizeAvailability(exp.availability);
  const parts: string[] = [];
  if (norm.mode === 'allowlist') {
    parts.push(`Solo ${norm.enabledDates.length} fecha(s)`);
  } else {
    if (norm.weekdays.length < 7) parts.push(`${norm.weekdays.length} días/sem`);
    if (norm.blockedDates.length > 0) parts.push(`${norm.blockedDates.length} bloq.`);
  }
  if (norm.defaultDailyQuota) {
    parts.push(`Cupo ${norm.defaultDailyQuota}/día`);
  } else if (Object.keys(norm.dailyQuotas).length > 0) {
    parts.push(`${Object.keys(norm.dailyQuotas).length} cupos esp.`);
  }
  return parts.join(' · ') || 'Calendario activo';
};

const saveExperienceAvailability = async () => {
  if (!availabilityTargetExp.value) return;
  isSavingAvailability.value = true;
  try {
    const cleaned = normalizeAvailability(availDraft.value);
    const payload: ExperienceAvailability | undefined = hasCustomAvailabilityRules(cleaned)
      ? cleaned
      : undefined;
    const res = await contentStore.updateExperienceAvailability(availabilityTargetExp.value.id, payload);
    if (!res.ok) {
      triggerToast(`No se pudo guardar el calendario: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    showAvailabilityModal.value = false;
    if (res.warning) {
      triggerToast(res.warning, 'warning');
    } else {
      triggerToast(`Calendario y cupos de "${availabilityTargetExp.value.title}" guardados.`);
    }
  } finally {
    isSavingAvailability.value = false;
  }
};

const openAddModal = () => {
  modalMode.value = 'add';
  editingExpId.value = null;
  expForm.value = {
    title: '',
    subtitle: '',
    summary: '',
    description: '',
    destinationId: 'dest-cordillera-santiago',
    difficulty: 'moderate',
    basePrice: 50000,
    childPrice: null,
    childMaxAge: 13,
    durationValue: 8,
    durationUnit: 'hours',
    minPax: 1,
    maxPax: 12,
    coverImageUrl: 'https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=600&q=80',
    heroBannerUrl: 'https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=1920&q=85',
    galleryUrls: [
      'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=600&q=80',
      'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=600&q=80'
    ],
    galleryUrlInput: '',
    languages: ['Español', 'Inglés'],
    customLanguageInput: '',
    tags: 'Cordillera, Naturaleza',
    categories: 'Naturaleza, Cordillera',
    schedule: '08:00 - 18:00',
    meetingPoint: 'Recogida directamente en tu hotel dentro del perímetro o puntos fijos Metro Baquedano y Metro Tobalaba.',
    cancellationPolicy: 'Cancelación gratuita con al menos 48 horas de anticipación.',
    itineraryRaw: '08:00 - Salida desde Santiago - Inicio del traslado según la recogida coordinada.\n10:30 - Miradores cordilleranos - Parada fotográfica y paisajes de alta montaña.\n13:00 - Almuerzo / Picnic - Tiempo libre para fotografías y descanso.\n17:30 - Regreso a Santiago - Retorno al punto de inicio.',
    includedRaw: 'Transporte ida y vuelta desde Santiago\nGuía turístico profesional en idiomas seleccionados\nSeguro de accidentes personales y asistencia\nParada en rental / actividades descritas',
    notIncludedRaw: 'Alimentación adicional o bebidas no descritas\nGastos personales y compras\nPropinas voluntarias',
    guaranteesRaw: 'Prestador SERNATUR: Registro Oficial de Turismo N° 84219\nSeguro Incluido: Cobertura de rescate y asistencia en montaña\nGarantía Climática: Reprogramación 100% garantizada por condiciones de clima\nPago Cifrado: Transbank Webpay Plus estándar internacional PCI-DSS'
  };
  showExpModal.value = true;
};

const openEditModal = (exp: Experience) => {
  modalMode.value = 'edit';
  editingExpId.value = exp.id;
  
  const itineraryText = exp.itinerary
    ? exp.itinerary.map(i => `${i.dayOrTime} - ${i.title} - ${i.description}`).join('\n')
    : '';

  expForm.value = {
    title: exp.title,
    subtitle: exp.subtitle || '',
    summary: exp.summary,
    description: exp.description,
    destinationId: exp.destinationId,
    difficulty: exp.difficulty,
    basePrice: exp.pricing.basePrice,
    childPrice: exp.pricing?.childPrice ?? null,
    childMaxAge: exp.pricing?.childMaxAge ? Math.min(13, exp.pricing.childMaxAge) : 13,
    durationValue: exp.duration?.value || 8,
    durationUnit: exp.duration?.unit || 'hours',
    minPax: exp.capacity?.min || 1,
    maxPax: exp.capacity?.max || 12,
    coverImageUrl: exp.coverImage.url,
    heroBannerUrl: exp.heroBannerUrl || exp.coverImage.url,
    galleryUrls: exp.gallery ? exp.gallery.map(g => g.url) : [],
    galleryUrlInput: '',
    languages: exp.languages && exp.languages.length > 0 ? [...exp.languages] : ['Español', 'Inglés'],
    customLanguageInput: '',
    tags: exp.tags.join(', '),
    categories: exp.categories.join(', '),
    schedule: exp.schedule || '',
    meetingPoint: exp.meetingPoint || 'Recogida directamente en tu hotel dentro del perímetro.',
    cancellationPolicy: exp.cancellationPolicy || 'Cancelación gratuita con al menos 48 horas de anticipación.',
    itineraryRaw: itineraryText,
    includedRaw: (exp.included && exp.included.length > 0)
      ? exp.included.join('\n')
      : 'Guía profesional certificado\nSeguro de accidentes personales\nEquipo técnico completo',
    notIncludedRaw: (exp.notIncluded && exp.notIncluded.length > 0)
      ? exp.notIncluded.join('\n')
      : 'Propinas voluntarias\nGastos personales',
    guaranteesRaw: (exp.guarantees && exp.guarantees.length > 0)
      ? exp.guarantees.join('\n')
      : 'Prestador SERNATUR: Registro Oficial de Turismo N° 84219\nSeguro Incluido: Cobertura de rescate y asistencia en montaña\nGarantía Climática: Reprogramación 100% garantizada por condiciones de clima\nPago Cifrado: Transbank Webpay Plus estándar internacional PCI-DSS'
  };
  showExpModal.value = true;
};

const handleHeroBannerUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    isUploadingHero.value = true;
    triggerToast('Optimizando y subiendo fondo de cabecera panorámico...', 'warning');
    try {
      const url = await uploadImageToStorageOrBase64(file, { maxWidth: 1440, quality: 0.78, folder: 'banners' });
      expForm.value.heroBannerUrl = url;
      triggerToast('¡Fondo de cabecera subido y listo!');
    } catch (err: any) {
      triggerToast(`Error al subir banner: ${err?.message || 'Revisa tu sesión admin.'}`, 'error');
    } finally {
      isUploadingHero.value = false;
      input.value = '';
    }
  }
};

const handleImageUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    isUploadingCover.value = true;
    triggerToast('Optimizando y subiendo imagen de portada...', 'warning');
    try {
      const url = await uploadImageToStorageOrBase64(file, { maxWidth: 1000, quality: 0.76, folder: 'covers' });
      expForm.value.coverImageUrl = url;
      triggerToast('¡Imagen de portada subida con éxito!');
    } catch (err: any) {
      triggerToast(`Error al subir portada: ${err?.message || 'Revisa tu sesión admin.'}`, 'error');
    } finally {
      isUploadingCover.value = false;
      input.value = '';
    }
  }
};

const saveExperience = async () => {
  if (isSavingExp.value) return;
  isSavingExp.value = true;
  triggerToast('Guardando tour en la nube...');

  try {
    const itinerary = expForm.value.itineraryRaw
      .split('\n')
      .filter(line => line.trim() !== '')
      .map(line => {
        const match = line.match(/^([^-]+)-([^-]+)-([\s\S]+)$/);
        if (match) {
          return {
            dayOrTime: match[1].trim() || 'Todo el día',
            title: match[2].trim() || 'Actividad',
            description: match[3].trim() || 'Sin descripción'
          };
        }
        const parts = line.split('-').map(p => p.trim());
        return {
          dayOrTime: parts[0] || 'Todo el día',
          title: parts[1] || 'Actividad',
          description: parts.slice(2).join(' - ') || parts[1] || 'Sin descripción'
        };
      });

    const gallery = expForm.value.galleryUrls.map((url, i) => ({
      url,
      alt: `${expForm.value.title} - Foto ${i + 1}`
    }));

    const included = expForm.value.includedRaw
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);

    const notIncluded = expForm.value.notIncludedRaw
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);

    const guarantees = expForm.value.guaranteesRaw
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);

    const rawChildPrice = expForm.value.childPrice;
    const parsedChildPrice =
      rawChildPrice !== null &&
      rawChildPrice !== undefined &&
      String(rawChildPrice) !== '' &&
      Number.isFinite(Number(rawChildPrice)) &&
      Number(rawChildPrice) >= 0
        ? Math.round(Number(rawChildPrice))
        : null;
    const parsedChildMaxAge =
      expForm.value.childMaxAge !== null &&
      expForm.value.childMaxAge !== undefined &&
      String(expForm.value.childMaxAge) !== ''
        ? Math.max(1, Math.min(13, Math.floor(Number(expForm.value.childMaxAge) || 13)))
        : 13;

    const matchedDest = (contentStore.content.destinations || []).find(
      (d) => d.id === expForm.value.destinationId || d.name === expForm.value.destinationId
    );
    const existingExp = editingExpId.value
      ? contentStore.experiences.find((e) => e.id === editingExpId.value)
      : undefined;

    const parsedExp: Omit<Experience, 'id' | 'slug'> = {
      status: existingExp?.status || 'active',
      title: expForm.value.title.trim(),
      subtitle: expForm.value.subtitle,
      summary: expForm.value.summary,
      description: expForm.value.description,
      destinationId: matchedDest ? matchedDest.id : expForm.value.destinationId,
      macroZone: matchedDest?.zoneId || existingExp?.macroZone || 'centro',
      difficulty: expForm.value.difficulty,
      pricing: {
        currency: 'CLP',
        basePrice: Number(expForm.value.basePrice),
        childPrice: parsedChildPrice,
        childMaxAge: parsedChildMaxAge
      },
      coverImage: {
        url: expForm.value.coverImageUrl || 'https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=600&q=80',
        alt: expForm.value.title
      },
      heroBannerUrl: expForm.value.heroBannerUrl || expForm.value.coverImageUrl || '',
      guarantees: guarantees.length > 0 ? guarantees : [
        'Prestador SERNATUR: Registro Oficial de Turismo N° 84219',
        'Seguro Incluido: Cobertura de rescate y asistencia en montaña',
        'Garantía Climática: Reprogramación 100% garantizada por clima',
        'Pago Cifrado: Transbank Webpay Plus estándar PCI-DSS'
      ],
      gallery,
      tags: expForm.value.tags.split(',').map(t => t.trim()).filter(Boolean),
      categories: expForm.value.categories.split(',').map(c => c.trim()).filter(Boolean),
      schedule: expForm.value.schedule,
      meetingPoint: expForm.value.meetingPoint,
      cancellationPolicy: expForm.value.cancellationPolicy,
      itinerary,
      duration: {
        value: Math.max(1, Number(expForm.value.durationValue) || 8),
        unit: expForm.value.durationUnit || 'hours'
      },
      languages: expForm.value.languages && expForm.value.languages.length > 0 ? [...expForm.value.languages] : ['Español', 'Inglés'],
      capacity: {
        min: Math.max(1, Number(expForm.value.minPax) || 1),
        max: Math.max(Math.max(1, Number(expForm.value.minPax) || 1), Number(expForm.value.maxPax) || 12)
      },
      included: included.length > 0 ? included : ['Guía certificado', 'Seguro de accidentes', 'Equipo técnico'],
      notIncluded: notIncluded.length > 0 ? notIncluded : ['Propinas', 'Gastos personales']
    };

    if (modalMode.value === 'add') {
      const res = await contentStore.addExperience(parsedExp);
      if (!res.ok) {
        triggerToast(`No se pudo crear el tour en la nube: ${res.error || 'Error desconocido'}`, 'error');
        return;
      }
      showExpModal.value = false;
      triggerToast(
        res.warning ? res.warning : '¡Servicio añadido al catálogo y publicado en la nube!',
        res.warning ? 'warning' : 'success'
      );
    } else if (editingExpId.value) {
      const res = await contentStore.updateExperience(editingExpId.value, parsedExp);
      if (!res.ok) {
        triggerToast(`No se pudo actualizar el tour en la nube: ${res.error || 'Error desconocido'}`, 'error');
        return;
      }
      showExpModal.value = false;
      triggerToast(
        res.warning ? res.warning : '¡Servicio actualizado correctamente en la nube!',
        res.warning ? 'warning' : 'success'
      );
    }
  } catch (err: any) {
    triggerToast(`Error al guardar el tour: ${err?.message || 'Error desconocido'}`, 'error');
  } finally {
    isSavingExp.value = false;
  }
};

const copyTourLink = async (exp: Experience) => {
  const url = `${window.location.origin}/experiencias/${exp.slug}`;
  try {
    await navigator.clipboard.writeText(url);
    triggerToast('¡Enlace directo copiado al portapapeles!');
  } catch {
    prompt('Copia este enlace directo del tour:', url);
  }
};

const shareTourWhatsApp = (exp: Experience) => {
  const url = `${window.location.origin}/experiencias/${exp.slug}`;
  const text = encodeURIComponent(
    `🏔️ *${exp.title}* - Wamani Experience\n` +
    `📍 Destino: ${exp.destinationId}\n` +
    `💰 Valor: ${formatPrice(exp.pricing.basePrice)}\n\n` +
    `Revisa todos los detalles, qué incluye e itinerario aquí:\n${url}`
  );
  window.open(`https://wa.me/?text=${text}`, '_blank');
};

const duplicateExperience = async (exp: Experience) => {
  const cloned: Omit<Experience, 'id' | 'slug'> = {
    status: exp.status,
    title: `${exp.title} (Copia)`,
    subtitle: exp.subtitle,
    summary: exp.summary,
    description: exp.description,
    destinationId: exp.destinationId,
    macroZone: exp.macroZone || 'centro',
    difficulty: exp.difficulty,
    pricing: { ...exp.pricing },
    coverImage: { ...exp.coverImage },
    heroBannerUrl: exp.heroBannerUrl || exp.coverImage.url,
    guarantees: exp.guarantees ? [...exp.guarantees] : [],
    gallery: [...(exp.gallery || [])],
    tags: [...exp.tags],
    categories: [...exp.categories],
    schedule: exp.schedule,
    meetingPoint: exp.meetingPoint,
    cancellationPolicy: exp.cancellationPolicy,
    itinerary: exp.itinerary ? JSON.parse(JSON.stringify(exp.itinerary)) : [],
    duration: { ...exp.duration },
    languages: [...exp.languages],
    capacity: { ...exp.capacity },
    included: [...exp.included],
    notIncluded: [...exp.notIncluded]
  };
  const res = await contentStore.addExperience(cloned);
  if (!res.ok) {
    triggerToast(`No se pudo duplicar el tour: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast(
    res.warning ? res.warning : '¡Tour duplicado con éxito en el catálogo!',
    res.warning ? 'warning' : 'success'
  );
};

const deleteExp = async (id: string) => {
  if (confirm('¿Estás seguro de que deseas eliminar este servicio del catálogo?')) {
    const res = await contentStore.deleteExperience(id);
    if (!res.ok) {
      triggerToast(`No se pudo eliminar el tour: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast(res.warning ? res.warning : 'Servicio eliminado de la nube.', res.warning ? 'warning' : 'success');
  }
};

// --- 2. HOME CARDS / SERVICES MANAGEMENT ---
const showServiceItemModal = ref(false);
const serviceItemMode = ref<'add' | 'edit'>('add');
const editingServiceItemId = ref<string | null>(null);
const isUploadingServiceCover = ref(false);
const isUploadingServiceGallery = ref(false);
const isSavingServiceItem = ref(false);

const serviceItemForm = ref({
  id: '',
  title: '',
  subtitle: '',
  coverImage: '',
  descriptionRaw: '',
  targetAudience: '',
  characteristicsRaw: '',
  galleryUrls: [] as string[],
  galleryUrlInput: ''
});

const openAddServiceItemModal = () => {
  serviceItemMode.value = 'add';
  editingServiceItemId.value = null;
  serviceItemForm.value = {
    id: `serv-${Date.now()}`,
    title: '',
    subtitle: '',
    coverImage: 'https://images.unsplash.com/photo-1576082761138-0cc8404a3487?auto=format&fit=crop&w=1200&q=80',
    descriptionRaw: '',
    targetAudience: '',
    characteristicsRaw: '',
    galleryUrls: [],
    galleryUrlInput: ''
  };
  showServiceItemModal.value = true;
};

const openEditServiceItemModal = (item: ServiceItem) => {
  serviceItemMode.value = 'edit';
  editingServiceItemId.value = item.id;
  serviceItemForm.value = {
    id: item.id,
    title: item.title,
    subtitle: item.subtitle,
    coverImage: item.coverImage,
    descriptionRaw: item.description ? item.description.join('\n\n') : '',
    targetAudience: item.targetAudience || '',
    characteristicsRaw: item.characteristics ? item.characteristics.join('\n') : '',
    galleryUrls: Array.isArray(item.gallery) ? [...item.gallery] : [],
    galleryUrlInput: ''
  };
  showServiceItemModal.value = true;
};

const handleServiceCoverUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    isUploadingServiceCover.value = true;
    triggerToast('Optimizando y subiendo portada del servicio...', 'warning');
    try {
      serviceItemForm.value.coverImage = await uploadImageToStorageOrBase64(file, { maxWidth: 1000, quality: 0.76, folder: 'services' });
      triggerToast('¡Imagen de portada subida con éxito!');
    } catch (err: any) {
      triggerToast(`Error al subir portada: ${err?.message || 'Revisa tu sesión admin.'}`, 'error');
    } finally {
      isUploadingServiceCover.value = false;
      input.value = '';
    }
  }
};

const handleServiceGalleryUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = input.files;
  if (files && files.length > 0) {
    isUploadingServiceGallery.value = true;
    triggerToast(`Optimizando y subiendo ${files.length} foto(s) a la nube...`, 'warning');
    try {
      const urls = await uploadMultipleImagesToStorage(files, { maxWidth: 1000, quality: 0.78, folder: 'services' });
      urls.forEach((url) => serviceItemForm.value.galleryUrls.push(url));
      triggerToast('¡Fotos añadidas a la galería del servicio!');
    } catch (err: any) {
      triggerToast(`Error al subir fotos: ${err?.message || 'Revisa tu sesión admin.'}`, 'error');
    } finally {
      isUploadingServiceGallery.value = false;
      input.value = '';
    }
  }
};

const addServiceGalleryUrl = () => {
  const url = serviceItemForm.value.galleryUrlInput.trim();
  if (!url) return;
  serviceItemForm.value.galleryUrls.push(url);
  serviceItemForm.value.galleryUrlInput = '';
  triggerToast('Foto añadida a la galería del servicio.');
};

const removeServiceGalleryImage = (idx: number) => {
  serviceItemForm.value.galleryUrls.splice(idx, 1);
};

const saveServiceItemForm = async () => {
  if (isSavingServiceItem.value || isUploadingServiceCover.value || isUploadingServiceGallery.value) return;
  isSavingServiceItem.value = true;
  try {
    const itemData: ServiceItem = {
      id: serviceItemForm.value.id || `serv-${Date.now()}`,
      title: serviceItemForm.value.title.trim(),
      subtitle: serviceItemForm.value.subtitle.trim(),
      coverImage: serviceItemForm.value.coverImage.trim(),
      description: serviceItemForm.value.descriptionRaw.split('\n\n').map(p => p.trim()).filter(Boolean),
      targetAudience: serviceItemForm.value.targetAudience.trim(),
      characteristics: serviceItemForm.value.characteristicsRaw.split('\n').map(c => c.trim()).filter(Boolean),
      gallery: serviceItemForm.value.galleryUrls.map(g => g.trim()).filter(Boolean)
    };

    const res = await contentStore.saveServiceItem(itemData);
    if (!res.ok) {
      triggerToast(`No se pudo guardar la tarjeta en la nube: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('¡Tarjeta de Inicio guardada en la nube con éxito!');
    showServiceItemModal.value = false;
  } finally {
    isSavingServiceItem.value = false;
  }
};

const deleteServiceItem = async (id: string) => {
  if (confirm('¿Deseas eliminar esta tarjeta de la página de inicio?')) {
    const res = await contentStore.deleteServiceItem(id);
    if (!res.ok) {
      triggerToast(`No se pudo eliminar la tarjeta: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('Tarjeta eliminada de la nube.');
  }
};

// --- 2.1 TRANSPORTE & TRASLADOS MANAGEMENT ---
const transportHeaderForm = ref({
  badge: 'MOVILIDAD PRIVADA & CONFORT',
  title: 'Transporte Exclusivo & Traslados Cordilleranos',
  description: 'Conectamos los principales aeropuertos y destinos de Chile Central y la Cordillera con conductores profesionales, puntualidad rigurosa y vehículos acondicionados para la montaña.',
  quickQuote: { ...DEFAULT_TRANSPORT_QUICK_QUOTE } as TransportQuickQuoteContent
});

watch(() => contentStore.content.home?.transport, (val) => {
  if (val) {
    transportHeaderForm.value = {
      badge: val.badge || 'MOVILIDAD PRIVADA & CONFORT',
      title: val.title || 'Transporte Exclusivo & Traslados Cordilleranos',
      description: val.description || '',
      quickQuote: {
        ...DEFAULT_TRANSPORT_QUICK_QUOTE,
        ...(val.quickQuote || {})
      }
    };
  }
}, { immediate: true, deep: true });

const saveTransportHeader = async () => {
  const res = await contentStore.updateTransportHeader({ ...transportHeaderForm.value });
  if (!res.ok) {
    triggerToast(`No se pudo guardar el encabezado de transporte: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast('¡Encabezado y Cotizador de Transporte actualizados en la nube!');
};

const showTransportModal = ref(false);
const transportModalMode = ref<'add' | 'edit'>('add');
const editingTransportId = ref<string | null>(null);
const isUploadingTransportImg = ref(false);
const isSavingTransport = ref(false);

const transportCardForm = ref<TransportServiceCard>({
  id: '',
  badge: '',
  featuredBadge: '',
  title: '',
  description: '',
  icon: 'bi-car-front-fill',
  imageUrl: '',
  features: [],
  buttonText: 'Cotizar Traslado',
  buttonStyle: 'outline',
  whatsAppTag: ''
});

const transportFeaturesText = ref('');

const openAddTransportModal = () => {
  transportModalMode.value = 'add';
  editingTransportId.value = null;
  transportCardForm.value = {
    id: `trans-${Date.now()}`,
    badge: 'Aeropuertos SCL / Viña',
    featuredBadge: '',
    title: '',
    description: '',
    icon: 'bi-airplane-engines',
    imageUrl: '',
    features: [
      'Monitoreo de vuelo en tiempo real',
      'Recepción personalizada con letrero',
      'Asistencia completa con equipaje'
    ],
    buttonText: 'Cotizar Traslado',
    buttonStyle: 'outline',
    whatsAppTag: ''
  };
  transportFeaturesText.value = transportCardForm.value.features.join('\n');
  showTransportModal.value = true;
};

const openEditTransportModal = (srv: TransportServiceCard) => {
  transportModalMode.value = 'edit';
  editingTransportId.value = srv.id;
  transportCardForm.value = {
    id: srv.id,
    badge: srv.badge || '',
    featuredBadge: srv.featuredBadge || '',
    title: srv.title || '',
    description: srv.description || '',
    icon: srv.icon || 'bi-car-front-fill',
    imageUrl: srv.imageUrl || '',
    features: Array.isArray(srv.features) ? [...srv.features] : [],
    buttonText: srv.buttonText || 'Cotizar Traslado',
    buttonStyle: srv.buttonStyle || 'outline',
    whatsAppTag: srv.whatsAppTag || ''
  };
  transportFeaturesText.value = transportCardForm.value.features.join('\n');
  showTransportModal.value = true;
};

const handleTransportImageUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    isUploadingTransportImg.value = true;
    triggerToast('Optimizando y subiendo fotografía del servicio...', 'warning');
    try {
      const url = await uploadImageToStorageOrBase64(file, { maxWidth: 1000, quality: 0.76, folder: 'transport' });
      transportCardForm.value.imageUrl = url;
      triggerToast('¡Fotografía subida y cargada!');
    } catch (err: any) {
      triggerToast(`Error al subir imagen: ${err?.message || 'Revisa tu sesión admin.'}`, 'error');
    } finally {
      isUploadingTransportImg.value = false;
      input.value = '';
    }
  }
};

const removeTransportImage = () => {
  transportCardForm.value.imageUrl = '';
};

const saveTransportCardForm = async () => {
  if (isSavingTransport.value || isUploadingTransportImg.value) return;
  isSavingTransport.value = true;
  try {
    const lines = transportFeaturesText.value
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0);

    const serviceToSave: TransportServiceCard = {
      ...transportCardForm.value,
      id: editingTransportId.value || transportCardForm.value.id || `trans-${Date.now()}`,
      features: lines
    };

    const res = await contentStore.saveTransportService(serviceToSave);
    if (!res.ok) {
      triggerToast(`No se pudo guardar el servicio de transporte: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    showTransportModal.value = false;
    triggerToast(transportModalMode.value === 'add' ? '¡Servicio de transporte añadido en la nube!' : '¡Servicio de transporte actualizado en la nube!');
  } finally {
    isSavingTransport.value = false;
  }
};

const deleteTransportService = async (id: string) => {
  if (confirm('¿Estás seguro de que deseas eliminar este servicio de transporte?')) {
    const res = await contentStore.deleteTransportService(id);
    if (!res.ok) {
      triggerToast(`No se pudo eliminar el servicio: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('Servicio de transporte eliminado de la nube.');
  }
};

// --- 3. ADVISORS & TEAM MANAGEMENT ---
const showAdvisorModal = ref(false);
const advisorMode = ref<'add' | 'edit'>('add');
const editingAdvisorId = ref<string | null>(null);
const isUploadingAdvisorImg = ref(false);
const isSavingAdvisor = ref(false);

const advisorForm = ref({
  id: '',
  name: '',
  role: '',
  image: '',
  bio: ''
});

const openAddAdvisorModal = () => {
  advisorMode.value = 'add';
  editingAdvisorId.value = null;
  advisorForm.value = {
    id: `adv-${Date.now()}`,
    name: '',
    role: '',
    image: 'https://images.unsplash.com/photo-1551632811-561732d1e306?auto=format&fit=crop&w=800&q=80',
    bio: ''
  };
  showAdvisorModal.value = true;
};

const openEditAdvisorModal = (adv: Advisor) => {
  advisorMode.value = 'edit';
  editingAdvisorId.value = adv.id;
  advisorForm.value = {
    id: adv.id,
    name: adv.name,
    role: adv.role,
    image: adv.image,
    bio: adv.bio
  };
  showAdvisorModal.value = true;
};

const handleAdvisorImageUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    if (file.size > 10000000) {
      triggerToast('La imagen supera los 10MB.', 'warning');
      input.value = '';
      return;
    }
    isUploadingAdvisorImg.value = true;
    triggerToast('Optimizando y subiendo fotografía del integrante...', 'warning');
    try {
      advisorForm.value.image = await uploadImageToStorageOrBase64(file, { maxWidth: 600, quality: 0.8, folder: 'advisors' });
      triggerToast('Imagen de integrante subida a la nube.');
    } catch (err: any) {
      triggerToast(`No se pudo subir la fotografía: ${err?.message || 'Revisa tu sesión admin.'}`, 'error');
    } finally {
      isUploadingAdvisorImg.value = false;
      input.value = '';
    }
  }
};

const saveAdvisorForm = async () => {
  if (isSavingAdvisor.value || isUploadingAdvisorImg.value) return;
  isSavingAdvisor.value = true;
  try {
    const advData: Advisor = {
      id: advisorForm.value.id || `adv-${Date.now()}`,
      name: advisorForm.value.name.trim(),
      role: advisorForm.value.role.trim(),
      image: advisorForm.value.image.trim(),
      bio: advisorForm.value.bio.trim()
    };

    const res = await contentStore.saveAdvisor(advData);
    if (!res.ok) {
      triggerToast(`No se pudo guardar el integrante: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('¡Ficha de Integrante guardada en la nube!');
    showAdvisorModal.value = false;
  } finally {
    isSavingAdvisor.value = false;
  }
};

const deleteAdvisor = async (id: string) => {
  if (confirm('¿Eliminar a este integrante del equipo/advisors?')) {
    const res = await contentStore.deleteAdvisor(id);
    if (!res.ok) {
      triggerToast(`No se pudo eliminar el integrante: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('Integrante eliminado de la nube.');
  }
};

// --- 4. CRM & BOOKINGS ---
const showCrmModal = ref(false);
const crmSearchQuery = ref('');
const crmStatusFilter = ref<'all' | 'pending' | 'confirmed' | 'cancelled'>('all');

const crmForm = ref({
  customerName: '',
  customerEmail: '',
  customerPhone: '',
  customerRut: '',
  experienceTitle: '',
  bookingDate: '',
  pax: 2,
  totalPrice: 100000,
  paymentMethod: 'manual' as 'webpay' | 'transfer' | 'cash' | 'manual',
  status: 'pending' as 'pending' | 'confirmed' | 'cancelled',
  notes: ''
});

// CRM State & Details Modal
const selectedBookingForDetails = ref<any | null>(null);
const showBookingDetailsModal = ref(false);

const openBookingDetailsModal = (booking: any) => {
  selectedBookingForDetails.value = booking;
  showBookingDetailsModal.value = true;
};

const copyManifestToClipboard = () => {
  if (!selectedBookingForDetails.value) return;
  const b = selectedBookingForDetails.value;
  let text = `📋 FICHA DE RESERVA WAMANI - ${b.buyOrder || b.id}\n`;
  text += `Tour/Expedición: ${b.experienceTitle}\n`;
  text += `Fecha de Salida: ${b.bookingDate} | Pasajeros: ${b.pax} PAX\n`;
  text += `Titular: ${b.customerName} (${b.customerRut || 'N/A'}) | Tel: ${b.customerPhone || 'N/A'} | Email: ${b.customerEmail || 'N/A'}\n`;
  text += `Estado: ${b.status?.toUpperCase()} | Pago: ${b.paymentMethod?.toUpperCase()} | Monto: $${(b.totalPrice || 0).toLocaleString('es-CL')}\n`;
  if (b.notes) text += `Notas: ${b.notes}\n`;
  text += `\n--- NÓMINA OFICIAL DE PASAJEROS ---\n`;
  if (b.passengers && b.passengers.length > 0) {
    b.passengers.forEach((p: any, idx: number) => {
      text += `[PAX #${idx + 1}] ${p.fullName} | DOC: ${p.documentNumber || p.documentId || 'N/A'} | EDAD: ${p.age || 'N/A'} | TEL: ${p.phone || 'N/A'}\n`;
      if (p.emergencyContactName || p.emergencyContactPhone) {
        text += `   ↳ Contacto Emergencia: ${p.emergencyContactName || ''} (${p.emergencyContactPhone || ''})\n`;
      }
      if (p.medicalConditions) {
        text += `   ↳ Ficha Médica / Alergias: ${p.medicalConditions}\n`;
      }
    });
  } else {
    text += `[PAX #1 - Titular] ${b.customerName} | DOC: ${b.customerRut || 'N/A'} | TEL: ${b.customerPhone || 'N/A'}\n`;
  }
  navigator.clipboard.writeText(text);
  triggerToast('¡Nómina de pasajeros copiada al portapapeles!');
};

// Fuente de verdad unificada de todas las reservas y prospectos
const allCrmBookings = computed(() => {
  const storeList = contentStore.bookings.map(b => ({
    id: b.id,
    buyOrder: b.buyOrder || `WAM-${b.id.slice(-6)}`,
    customerName: b.customerName,
    customerEmail: b.customerEmail,
    customerPhone: b.customerPhone,
    customerRut: b.customerRut || 'N/A',
    customerDocumentType: b.customerDocumentType || 'rut',
    experienceTitle: b.experienceTitle,
    bookingDate: b.bookingDate,
    pax: b.pax || 1,
    totalPrice: b.totalPrice || 0,
    paymentMethod: b.paymentMethod || 'manual',
    status: b.status || 'pending',
    source: b.source || 'automatic',
    authorizationCode: b.authorizationCode,
    cardLast4: b.cardLast4,
    notes: b.notes,
    passengers: b.passengers || [],
    createdAt: b.createdAt
  }));

  return storeList;
});

const totalRevenue = computed(() => {
  return allCrmBookings.value
    .filter(b => b.status === 'confirmed')
    .reduce((sum, b) => sum + (b.totalPrice || 0), 0);
});

const pendingBookingsCount = computed(() => {
  return allCrmBookings.value.filter(b => b.status === 'pending').length;
});

const totalPax = computed(() => {
  return allCrmBookings.value
    .filter(b => b.status !== 'cancelled')
    .reduce((sum, b) => sum + (b.pax || 0), 0);
});

const filteredBookings = computed(() => {
  return allCrmBookings.value.filter(b => {
    const q = crmSearchQuery.value.toLowerCase();
    const matchesSearch = (b.customerName || '').toLowerCase().includes(q) || 
                          (b.customerEmail || '').toLowerCase().includes(q) ||
                          (b.customerRut || '').toLowerCase().includes(q) ||
                          (b.buyOrder || '').toLowerCase().includes(q) ||
                          (b.experienceTitle || '').toLowerCase().includes(q);
    const matchesStatus = crmStatusFilter.value === 'all' || b.status === crmStatusFilter.value;
    return matchesSearch && matchesStatus;
  });
});

const openAddCrmModal = () => {
  crmForm.value = {
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    customerRut: '',
    experienceTitle: contentStore.experiences[0]?.title || 'Full Day Cordillera & Farellones',
    bookingDate: new Date().toISOString().split('T')[0],
    pax: 2,
    totalPrice: 120000,
    paymentMethod: 'manual',
    status: 'confirmed',
    notes: ''
  };
  showCrmModal.value = true;
};

const saveBooking = () => {
  const buyOrder = `WAM-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
  contentStore.addBooking({
    customerName: crmForm.value.customerName,
    customerEmail: crmForm.value.customerEmail,
    customerPhone: crmForm.value.customerPhone,
    customerRut: crmForm.value.customerRut,
    experienceTitle: crmForm.value.experienceTitle,
    bookingDate: crmForm.value.bookingDate,
    pax: Number(crmForm.value.pax),
    totalPrice: Number(crmForm.value.totalPrice),
    paymentMethod: crmForm.value.paymentMethod,
    status: crmForm.value.status,
    buyOrder,
    notes: crmForm.value.notes,
    source: 'manual',
    passengers: [
      {
        fullName: crmForm.value.customerName,
        documentType: 'rut',
        documentNumber: crmForm.value.customerRut || 'N/A',
        phone: crmForm.value.customerPhone
      }
    ]
  });
  triggerToast('Venta registrada manualmente en el CRM.');
  showCrmModal.value = false;
};

const updateBookingStatus = async (id: string, status: 'pending' | 'confirmed' | 'cancelled') => {
  const res = await contentStore.updateBookingStatus(id, status);
  if (res.ok) {
    triggerToast('Estado de reserva actualizado en base de datos.');
  } else {
    triggerToast(`Error al actualizar estado: ${res.error || 'Verifica tu sesión admin'}`);
  }
};

const deleteBooking = async (id: string) => {
  if (confirm('¿Deseas eliminar este registro de reserva del CRM?')) {
    const res = await contentStore.deleteBooking(id);
    if (res.ok) {
      triggerToast('Reserva eliminada de base de datos.');
    } else {
      triggerToast(`Error al eliminar reserva: ${res.error || 'Verifica tu sesión admin'}`);
    }
  }
};

const exportCrmToCsv = () => {
  const csvBody = buildCrmCsvContent(allCrmBookings.value);
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `reservas_wamani_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  triggerToast('Archivo CSV oficial de reservas descargado.');
};

const formatPrice = (val: number) => {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(val);
};

// --- 5. SECTIONS FORMS (HOME, ABOUT, CONTACT, LISTING, FOOTER, DESTINATIONS, GATEWAY) ---
const homeForm = ref(JSON.parse(JSON.stringify(contentStore.content.home)));
const aboutForm = ref({ ...contentStore.content.about });
const contactForm = ref({ ...contentStore.content.contact });
const listingForm = ref<ListingPageContent>(JSON.parse(JSON.stringify(contentStore.content.listing)));
const footerForm = ref<FooterContent>({
  brandDescription: contentStore.content.footer?.brandDescription || '',
  operationTagline: contentStore.content.footer?.operationTagline || '',
  mobileTagline: contentStore.content.footer?.mobileTagline || ''
});
const gatewayForm = ref({ 
  transbank: { ...contentStore.content.gateway.transbank },
  bankTransfer: { ...contentStore.content.gateway.bankTransfer },
  emailNotifications: { ...contentStore.content.gateway.emailNotifications }
});

watch(() => contentStore.content.about, (newAbout) => {
  if (newAbout) {
    aboutForm.value = { ...newAbout, advisors: [...(newAbout.advisors || [])] };
  }
}, { deep: true });

watch(() => contentStore.content.home, (newHome) => {
  if (newHome) {
    homeForm.value = JSON.parse(JSON.stringify(newHome));
  }
}, { deep: true });

watch(() => contentStore.content.contact, (newContact) => {
  if (newContact) {
    contactForm.value = { ...newContact };
  }
}, { deep: true });

watch(() => contentStore.content.listing, (newListing) => {
  if (newListing) {
    listingForm.value = JSON.parse(JSON.stringify(newListing));
  }
}, { deep: true });

watch(() => contentStore.content.footer, (newFooter) => {
  if (newFooter) {
    footerForm.value = { ...newFooter };
  }
}, { deep: true });

watch(() => contentStore.content.gateway, (newGateway) => {
  if (newGateway) {
    gatewayForm.value = {
      transbank: { ...newGateway.transbank },
      bankTransfer: { ...newGateway.bankTransfer },
      emailNotifications: { ...newGateway.emailNotifications }
    };
  }
}, { deep: true });

const isUploadingHomePoster = ref(false);
const isUploadingListingHero = ref(false);
const isUploadingAboutHero = ref(false);
const isUploadingAboutHistory = ref(false);

const handleHomeHeroPosterUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    if (file.size > 10000000) {
      triggerToast('La imagen supera los 10MB.', 'warning');
      input.value = '';
      return;
    }
    isUploadingHomePoster.value = true;
    triggerToast('Optimizando y subiendo portada del Hero...', 'warning');
    try {
      homeForm.value.hero.posterImage = await uploadImageToStorageOrBase64(file, { maxWidth: 1600, quality: 0.82, folder: 'home' });
      triggerToast('Imagen de portada del Hero subida a la nube.');
    } catch (err: any) {
      triggerToast(`No se pudo subir la imagen: ${err?.message || ''}`, 'error');
    } finally {
      isUploadingHomePoster.value = false;
      input.value = '';
    }
  }
};

const handleListingHeroUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    if (file.size > 10000000) {
      triggerToast('La imagen supera los 10MB.', 'warning');
      input.value = '';
      return;
    }
    isUploadingListingHero.value = true;
    triggerToast('Optimizando y subiendo cabecera del Catálogo...', 'warning');
    try {
      listingForm.value.heroImage = await uploadImageToStorageOrBase64(file, { maxWidth: 1600, quality: 0.82, folder: 'listing' });
      triggerToast('Imagen de cabecera del Catálogo subida a la nube.');
    } catch (err: any) {
      triggerToast(`No se pudo subir la imagen: ${err?.message || ''}`, 'error');
    } finally {
      isUploadingListingHero.value = false;
      input.value = '';
    }
  }
};

const handleAboutHeroUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    if (file.size > 10000000) {
      triggerToast('La imagen supera los 10MB.', 'warning');
      input.value = '';
      return;
    }
    isUploadingAboutHero.value = true;
    triggerToast('Optimizando y subiendo cabecera de Nosotros...', 'warning');
    try {
      aboutForm.value.heroImage = await uploadImageToStorageOrBase64(file, { maxWidth: 1200, quality: 0.8, folder: 'about' });
      triggerToast('Imagen de cabecera de Nosotros subida a la nube.');
    } catch (err: any) {
      triggerToast(`No se pudo subir la imagen: ${err?.message || ''}`, 'error');
    } finally {
      isUploadingAboutHero.value = false;
      input.value = '';
    }
  }
};

const handleAboutHistoryUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    if (file.size > 10000000) {
      triggerToast('La imagen supera los 10MB.', 'warning');
      input.value = '';
      return;
    }
    isUploadingAboutHistory.value = true;
    triggerToast('Optimizando y subiendo imagen de historia...', 'warning');
    try {
      aboutForm.value.historyImage = await uploadImageToStorageOrBase64(file, { maxWidth: 1000, quality: 0.8, folder: 'about' });
      triggerToast('Imagen de historia subida a la nube.');
    } catch (err: any) {
      triggerToast(`No se pudo subir la imagen: ${err?.message || ''}`, 'error');
    } finally {
      isUploadingAboutHistory.value = false;
      input.value = '';
    }
  }
};

const saveHomeContent = async () => {
  if (isUploadingHomePoster.value) return;
  const mergedHome = {
    ...homeForm.value,
    services: {
      ...homeForm.value.services,
      items: contentStore.content.home.services.items
    },
    transport: contentStore.content.home.transport
  };
  const res = await contentStore.updateContent({ home: mergedHome });
  if (!res.ok) {
    triggerToast(`No se pudieron guardar los contenidos del Inicio: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast('¡Contenidos de la Página de Inicio guardados en la nube!');
};

const saveAboutContent = async () => {
  if (isUploadingAboutHero.value || isUploadingAboutHistory.value) return;
  const res = await contentStore.updateContent({
    about: {
      ...aboutForm.value,
      advisors: contentStore.content.about.advisors
    }
  });
  if (!res.ok) {
    triggerToast(`No se pudieron guardar los contenidos de Nosotros: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast('¡Contenidos de la Página Nosotros guardados en la nube!');
};

const saveContactContent = async () => {
  const res = await contentStore.updateContent({
    contact: contactForm.value,
    footer: { ...footerForm.value }
  });
  if (!res.ok) {
    triggerToast(`No se pudo guardar Contacto y Footer: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast('¡Información de Contacto y Footer guardada en la nube!');
};

const saveListingContent = async () => {
  if (isUploadingListingHero.value) return;
  const res = await contentStore.updateContent({ listing: JSON.parse(JSON.stringify(listingForm.value)) });
  if (!res.ok) {
    triggerToast(`No se pudieron guardar los contenidos de Catálogo: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast('¡Contenidos de Catálogo & Destinos guardados en la nube!');
};

// --- DESTINATIONS MANAGEMENT ---
const showDestinationModal = ref(false);
const destinationMode = ref<'add' | 'edit'>('add');
const isUploadingDestImg = ref(false);
const isSavingDestination = ref(false);
const destinationForm = ref<DestinationItem>({
  id: '',
  slug: '',
  name: '',
  subtitle: '',
  tag: 'Cordillera',
  badge: '',
  zone: 'Cordillera Central',
  zoneId: 'centro',
  description: '',
  image: '',
  highlights: [],
  climate: '',
  bestSeason: 'Todo el año',
  altitude: '',
  showInHome: true
});

const openAddDestinationModal = () => {
  destinationMode.value = 'add';
  destinationForm.value = {
    id: '',
    slug: '',
    name: '',
    subtitle: '',
    tag: 'Cordillera',
    badge: '',
    zone: 'Cordillera Central',
    zoneId: 'centro',
    description: '',
    image: 'https://images.unsplash.com/photo-1548263594-a71ea65a85b3?auto=format&fit=crop&w=1000&q=80',
    highlights: [],
    climate: 'Mediterráneo cordillerano',
    bestSeason: 'Todo el año',
    altitude: '',
    showInHome: true
  };
  showDestinationModal.value = true;
};

const openEditDestinationModal = (dest: DestinationItem) => {
  destinationMode.value = 'edit';
  destinationForm.value = {
    ...dest,
    tag: dest.tag || dest.badge || 'Cordillera',
    badge: dest.badge || dest.tag || '',
    zone: dest.zone || 'Chile Central',
    zoneId: dest.zoneId || 'centro',
    highlights: Array.isArray(dest.highlights) ? [...dest.highlights] : [],
    climate: dest.climate || '',
    bestSeason: dest.bestSeason || 'Todo el año',
    altitude: dest.altitude || '',
    showInHome: dest.showInHome !== false
  };
  showDestinationModal.value = true;
};

const handleDestinationImageUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    isUploadingDestImg.value = true;
    triggerToast('Optimizando y subiendo imagen del destino...', 'warning');
    try {
      destinationForm.value.image = await uploadImageToStorageOrBase64(file, { maxWidth: 1200, quality: 0.8, folder: 'destinations' });
      triggerToast('¡Imagen de destino subida a la nube!');
    } catch (err: any) {
      triggerToast(`Error al subir imagen: ${err?.message || 'Revisa tu sesión admin.'}`, 'error');
    } finally {
      isUploadingDestImg.value = false;
      input.value = '';
    }
  }
};

const saveDestinationForm = async () => {
  if (!destinationForm.value.name.trim() || isSavingDestination.value || isUploadingDestImg.value) return;
  isSavingDestination.value = true;
  try {
    const slug = (destinationForm.value.slug || destinationForm.value.name)
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const resolvedTag = destinationForm.value.badge || destinationForm.value.tag || 'Cordillera';
    const payload: DestinationItem = {
      ...destinationForm.value,
      id: destinationForm.value.id || `dest-${slug || Date.now()}`,
      slug,
      tag: resolvedTag,
      badge: resolvedTag,
      zone: destinationForm.value.zone || 'Chile Central',
      zoneId: destinationForm.value.zoneId || 'centro',
      highlights: Array.isArray(destinationForm.value.highlights) ? [...destinationForm.value.highlights] : []
    };
    const res = await contentStore.saveDestinationItem(payload);
    if (!res.ok) {
      triggerToast(`No se pudo guardar el destino: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('¡Destino guardado en la nube con éxito!');
    showDestinationModal.value = false;
  } finally {
    isSavingDestination.value = false;
  }
};

const deleteDestination = async (id: string) => {
  if (confirm('¿Deseas eliminar este destino? Las experiencias asociadas mantendrán su registro hasta ser reasignadas.')) {
    const res = await contentStore.deleteDestinationItem(id);
    if (!res.ok) {
      triggerToast(`No se pudo eliminar el destino: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('Destino eliminado de la nube.');
  }
};

const saveGatewayContent = async () => {
  const res = await contentStore.updateGatewaySettings(gatewayForm.value);
  if (!res.ok) {
    triggerToast(`No se pudo guardar la pasarela: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast('¡Configuración de Pasarela y Transferencias guardada en la nube!');
};

// --- PROMOTIONS & DISCOUNT CODES ---
const showDiscountModal = ref(false);
const discountMode = ref<'add' | 'edit'>('add');
const editingDiscountId = ref<string | null>(null);

const discountForm = ref({
  code: '',
  type: 'percentage' as 'percentage' | 'fixed_amount',
  value: 10,
  isActive: true
});

const openAddDiscountModal = () => {
  discountMode.value = 'add';
  editingDiscountId.value = null;
  discountForm.value = {
    code: '',
    type: 'percentage',
    value: 10,
    isActive: true
  };
  showDiscountModal.value = true;
};

const openEditDiscountModal = (discount: any) => {
  discountMode.value = 'edit';
  editingDiscountId.value = discount.id;
  discountForm.value = {
    code: discount.code,
    type: discount.type,
    value: discount.value,
    isActive: discount.isActive
  };
  showDiscountModal.value = true;
};

const saveDiscount = async () => {
  if (discountMode.value === 'add') {
    const res = await contentStore.addDiscountCode({
      code: discountForm.value.code.toUpperCase(),
      type: discountForm.value.type,
      value: Number(discountForm.value.value),
      isActive: discountForm.value.isActive
    });
    if (!res.ok) {
      triggerToast(`No se pudo crear el código: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('Código de descuento añadido exitosamente.');
  } else if (editingDiscountId.value) {
    const res = await contentStore.updateDiscountCode(editingDiscountId.value, {
      code: discountForm.value.code.toUpperCase(),
      type: discountForm.value.type,
      value: Number(discountForm.value.value),
      isActive: discountForm.value.isActive
    });
    if (!res.ok) {
      triggerToast(`No se pudo actualizar el código: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('Código de descuento actualizado.');
  }
  showDiscountModal.value = false;
};

const deleteDiscount = async (id: string) => {
  if (confirm('¿Deseas eliminar este código de descuento?')) {
    const res = await contentStore.deleteDiscountCode(id);
    if (!res.ok) {
      triggerToast(`No se pudo eliminar el código: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('Código eliminado de la nube.');
  }
};

const toggleDiscountStatus = async (id: string, currentStatus: boolean) => {
  const res = await contentStore.updateDiscountCode(id, { isActive: !currentStatus });
  if (!res.ok) {
    triggerToast(`No se pudo actualizar el estado del código: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast(currentStatus ? 'Código desactivado.' : 'Código activado.');
};

// --- 10. PACKAGES MANAGEMENT ---
const showPackageModal = ref(false);
const packageMode = ref<'add' | 'edit'>('add');
const editingPackageId = ref<string | null>(null);
const isUploadingPackageImg = ref(false);
const isSavingPackage = ref(false);

const packageForm = ref({
  title: '',
  description: '',
  imageUrl: '',
  includedTourIds: [] as string[],
  badgeText: '',
  pricingType: 'percentage' as 'percentage' | 'fixed_discount' | 'manual',
  discountPercentage: 15,
  fixedDiscountAmount: 20000,
  manualBundlePrice: 0,
  isActive: true
});

// Suma total original calculada en vivo según los tours seleccionados
const calculatedOriginalPrice = computed(() => {
  let total = 0;
  for (const tourId of packageForm.value.includedTourIds) {
    const exp = contentStore.experiences.find(e => e.id === tourId || e.slug === tourId);
    if (exp) {
      total += exp.pricing.basePrice;
    }
  }
  return total;
});

// Precio de oferta final calculado automáticamente
const calculatedBundlePrice = computed(() => {
  const orig = calculatedOriginalPrice.value;
  if (orig <= 0) return 0;
  
  if (packageForm.value.pricingType === 'percentage') {
    const pct = Math.min(100, Math.max(0, packageForm.value.discountPercentage));
    return Math.round(orig * (1 - pct / 100));
  } else if (packageForm.value.pricingType === 'fixed_discount') {
    return Math.max(0, orig - packageForm.value.fixedDiscountAmount);
  } else {
    return Math.max(0, packageForm.value.manualBundlePrice);
  }
});

// Ahorro total calculado
const calculatedSavings = computed(() => {
  return Math.max(0, calculatedOriginalPrice.value - calculatedBundlePrice.value);
});

// Porcentaje efectivo de ahorro
const calculatedEffectivePercentage = computed(() => {
  if (calculatedOriginalPrice.value <= 0) return 0;
  return Math.round((calculatedSavings.value / calculatedOriginalPrice.value) * 100);
});

const openAddPackageModal = () => {
  packageMode.value = 'add';
  editingPackageId.value = null;
  packageForm.value = {
    title: '',
    description: '',
    imageUrl: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1200&q=80',
    includedTourIds: [],
    badgeText: 'Ahorra 15%',
    pricingType: 'percentage',
    discountPercentage: 15,
    fixedDiscountAmount: 20000,
    manualBundlePrice: 0,
    isActive: true
  };
  showPackageModal.value = true;
};

const openEditPackageModal = (pkg: any) => {
  packageMode.value = 'edit';
  editingPackageId.value = pkg.id;
  
  const orig = pkg.originalPrice || 0;
  const bundle = pkg.bundlePrice || 0;
  const savings = Math.max(0, orig - bundle);
  const pct = orig > 0 ? Math.round((savings / orig) * 100) : 15;

  packageForm.value = {
    title: pkg.title,
    description: pkg.description,
    imageUrl: pkg.imageUrl,
    includedTourIds: [...pkg.includedTourIds],
    badgeText: pkg.badgeText || '',
    pricingType: 'percentage',
    discountPercentage: pct > 0 ? pct : 15,
    fixedDiscountAmount: savings,
    manualBundlePrice: bundle,
    isActive: pkg.isActive
  };
  showPackageModal.value = true;
};

const toggleTourSelection = (tourId: string) => {
  const index = packageForm.value.includedTourIds.indexOf(tourId);
  if (index >= 0) {
    packageForm.value.includedTourIds.splice(index, 1);
  } else {
    packageForm.value.includedTourIds.push(tourId);
  }
};

const handlePackageImageUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    isUploadingPackageImg.value = true;
    triggerToast('Optimizando y subiendo portada del paquete...', 'warning');
    try {
      packageForm.value.imageUrl = await uploadImageToStorageOrBase64(file, { maxWidth: 1200, quality: 0.78, folder: 'packages' });
      triggerToast('¡Imagen de paquete subida a la nube!');
    } catch (err: any) {
      triggerToast(`Error al subir imagen: ${err?.message || 'Revisa tu sesión admin.'}`, 'error');
    } finally {
      isUploadingPackageImg.value = false;
      input.value = '';
    }
  }
};

const savePackage = async () => {
  if (isSavingPackage.value || isUploadingPackageImg.value) return;
  if (packageForm.value.includedTourIds.length === 0) {
    triggerToast('Debes seleccionar al menos 1 tour para armar el paquete.', 'warning');
    return;
  }

  isSavingPackage.value = true;
  try {
    const finalBundlePrice = calculatedBundlePrice.value > 0 ? calculatedBundlePrice.value : 50000;
    const finalOriginalPrice = calculatedOriginalPrice.value > 0 ? calculatedOriginalPrice.value : finalBundlePrice;

    let badge = packageForm.value.badgeText.trim();
    if (!badge && calculatedEffectivePercentage.value > 0) {
      badge = `Ahorra ${calculatedEffectivePercentage.value}%`;
    }

    const dataToSave = {
      title: packageForm.value.title.trim(),
      description: packageForm.value.description.trim(),
      imageUrl: packageForm.value.imageUrl.trim() || 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1200&q=80',
      includedTourIds: [...packageForm.value.includedTourIds],
      badgeText: badge,
      bundlePrice: finalBundlePrice,
      originalPrice: finalOriginalPrice,
      isActive: packageForm.value.isActive
    };

    if (packageMode.value === 'add') {
      const res = await contentStore.addPackage(dataToSave);
      if (!res.ok) {
        triggerToast(`No se pudo crear el paquete: ${res.error || 'Error desconocido'}`, 'error');
        return;
      }
      triggerToast('Paquete de tours creado en la nube exitosamente.');
    } else if (editingPackageId.value) {
      const res = await contentStore.updatePackage(editingPackageId.value, dataToSave);
      if (!res.ok) {
        triggerToast(`No se pudo actualizar el paquete: ${res.error || 'Error desconocido'}`, 'error');
        return;
      }
      triggerToast('Paquete de tours actualizado en la nube.');
    }

    showPackageModal.value = false;
  } finally {
    isSavingPackage.value = false;
  }
};

const deletePackage = async (id: string) => {
  if (confirm('¿Estás seguro de que deseas eliminar este paquete promocional?')) {
    const res = await contentStore.deletePackage(id);
    if (!res.ok) {
      triggerToast(`No se pudo eliminar el paquete: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('Paquete eliminado de la nube.');
  }
};

const togglePackageStatus = async (id: string, currentStatus: boolean) => {
  const res = await contentStore.updatePackage(id, { isActive: !currentStatus });
  if (!res.ok) {
    triggerToast(`No se pudo actualizar el estado del paquete: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast(currentStatus ? 'Paquete desactivado.' : 'Paquete publicado.');
};

// Formulario de Información Legal & SERNATUR
const legalForm = ref({
  businessName: contentStore.content.legal.businessName,
  rut: contentStore.content.legal.rut,
  sernaturRegistry: contentStore.content.legal.sernaturRegistry,
  sernaturUrl: contentStore.content.legal.sernaturUrl,
  addressLegal: contentStore.content.legal.addressLegal,
  city: contentStore.content.legal.city,
  region: contentStore.content.legal.region,
  legalRepresentative: contentStore.content.legal.legalRepresentative,
  supportEmail: contentStore.content.legal.supportEmail,
  emergencyPhone: contentStore.content.legal.emergencyPhone,
  insurancePolicy: contentStore.content.legal.insurancePolicy
});

watch(() => contentStore.content.legal, (newLegal) => {
  if (newLegal) {
    legalForm.value = { ...newLegal };
  }
}, { deep: true });

const saveLegalContent = async () => {
  const res = await contentStore.updateContent({ legal: { ...legalForm.value } });
  if (!res.ok) {
    triggerToast(`No se pudieron guardar los datos legales: ${res.error || 'Error desconocido'}`, 'error');
    return;
  }
  triggerToast('¡Datos Legales y Registro SERNATUR guardados en la nube!');
};

// ==============================================================================
// 12. COTIZADOR OFICIAL DE SERVICIOS (ENTERPRISE QUOTE GENERATOR)
// ==============================================================================
export interface QuoteItem {
  id: string;
  tourId?: string;
  title: string;
  description: string;
  quantity: number;
  adultsCount?: number;
  childrenCount?: number;
  unitPrice: number;
  childUnitPrice?: number | null;
  childMaxAge?: number | null;
  childAges?: (number | '')[];
  defaultDate?: string;
  defaultTimeSlot?: string;
}

export interface SavedCustomQuote {
  id: string;
  code: string;
  status: 'pending' | 'paid' | 'expired' | 'cancelled';
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  clientRut?: string;
  destination: string;
  defaultPax: number;
  discountAmount: number;
  taxMode: string;
  currency?: SupportedCurrency;
  exchangeRate?: number;
  notes?: string;
  validUntil: string;
  items: QuoteItem[];
  buyOrder: string | null;
  createdAt: string;
}

const defaultQuoteActivityDate = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];

const quoteCurrencyOptions: SupportedCurrency[] = ['CLP', 'USD', 'BRL', 'EUR'];

const quoteForm = ref({
  quoteNumber: `COT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
  date: new Date().toISOString().split('T')[0],
  validUntil: new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0],
  clientName: '',
  clientRut: '',
  clientEmail: '',
  clientPhone: '',
  clientCity: 'Chile',
  destination: 'Santiago / Chile Central',
  activityDate: defaultQuoteActivityDate,
  paxTotal: 1,
  taxMode: 'iva_incluido' as 'iva_incluido' | 'factura' | 'exento' | 'neto_mas_iva',
  currency: 'CLP' as SupportedCurrency,
  exchangeRate: 1,
  discountAmount: 0,
  notes: 'Valores finales con IVA incluido (19%). Incluye transporte privado según programa y acompañamiento de guía certificado.',
  items: [
    {
      id: 'it-1',
      title: 'Andes Panorámico',
      description: 'Excursión guiada hacia la Cordillera de los Andes con miradores estratégicos y recogida coordinada.',
      quantity: 1,
      adultsCount: 1,
      childrenCount: 0,
      unitPrice: 35000,
      childUnitPrice: null,
      childMaxAge: 13,
      childAges: [],
      defaultDate: defaultQuoteActivityDate,
      defaultTimeSlot: 'AM'
    }
  ] as QuoteItem[]
});

export interface LiveRateEntry {
  rate: number;
  source: string;
  updatedAt: string;
  isLive: boolean;
}

const isLoadingRates = ref(false);
const hasFetchedRates = ref(false);
const ratesError = ref('');
const ratesFetchedAt = ref('');

const liveRates = ref<Record<SupportedCurrency, LiveRateEntry>>({
  CLP: { rate: 1, source: 'Base CLP', updatedAt: '', isLive: true },
  USD: { rate: DEFAULT_CLP_PER_UNIT.USD, source: 'Referencia local', updatedAt: '', isLive: false },
  BRL: { rate: DEFAULT_CLP_PER_UNIT.BRL, source: 'Referencia local', updatedAt: '', isLive: false },
  EUR: { rate: DEFAULT_CLP_PER_UNIT.EUR, source: 'Referencia local', updatedAt: '', isLive: false }
});

const activeCurrencyRateMeta = computed(() => liveRates.value[quoteForm.value.currency] || liveRates.value.CLP);

const fetchLiveExchangeRates = async (forceRefresh = false) => {
  isLoadingRates.value = true;
  ratesError.value = '';
  try {
    const res = await fetch(`/api/exchange-rates${forceRefresh ? '?refresh=1' : ''}`);
    const data = await res.json();
    if (res.ok && data?.rates) {
      for (const cur of quoteCurrencyOptions) {
        if (data.rates[cur]) {
          liveRates.value[cur] = data.rates[cur];
        }
      }
      hasFetchedRates.value = true;
      ratesFetchedAt.value = data.fetchedAt || '';
      quoteForm.value.exchangeRate =
        quoteForm.value.currency === 'CLP'
          ? 1
          : Number(liveRates.value[quoteForm.value.currency]?.rate) || DEFAULT_CLP_PER_UNIT[quoteForm.value.currency];
      if (forceRefresh) {
        triggerToast(
          data.isLive
            ? 'Tipo de cambio chileno actualizado en tiempo real.'
            : 'Sin conexión en vivo; se mantiene tarifa de referencia.'
        );
      }
    } else {
      ratesError.value = data?.error || 'No se pudo obtener el tipo de cambio del día.';
    }
  } catch {
    ratesError.value = 'No se pudo consultar la fuente chilena de divisas.';
  } finally {
    isLoadingRates.value = false;
  }
};

const handleQuoteCurrencyChange = () => {
  const cur = quoteForm.value.currency;
  if (cur === 'CLP') {
    quoteForm.value.exchangeRate = 1;
    return;
  }
  quoteForm.value.exchangeRate = liveRates.value[cur]?.rate || DEFAULT_CLP_PER_UNIT[cur] || 1;
  if (!hasFetchedRates.value) {
    fetchLiveExchangeRates(false);
  }
};

const getItemAdults = (item: QuoteItem): number => {
  if (item.adultsCount !== undefined) {
    return Math.max(0, Math.floor(Number(item.adultsCount) || 0));
  }
  return Math.max(1, Math.floor(Number(item.quantity) || 1));
};

const getItemChildren = (item: QuoteItem): number => {
  return Math.max(0, Math.floor(Number(item.childrenCount) || 0));
};

const getItemTotalPax = (item: QuoteItem): number => {
  return Math.max(1, getItemAdults(item) + getItemChildren(item));
};

const getItemEffectiveChildPrice = (item: QuoteItem): number => {
  if (
    item.childUnitPrice !== null &&
    item.childUnitPrice !== undefined &&
    String(item.childUnitPrice) !== '' &&
    Number.isFinite(Number(item.childUnitPrice)) &&
    Number(item.childUnitPrice) >= 0
  ) {
    return Math.round(Number(item.childUnitPrice));
  }
  return Math.round(Number(item.unitPrice) || 0);
};

const getItemLineTotalCLP = (item: QuoteItem): number => {
  const adults = getItemAdults(item);
  const children = getItemChildren(item);
  const adultTotal = adults * (Number(item.unitPrice) || 0);
  const childTotal = children * getItemEffectiveChildPrice(item);
  return adultTotal + childTotal;
};

const getItemChildSavingsCLP = (item: QuoteItem): number => {
  const children = getItemChildren(item);
  if (children <= 0) return 0;
  const adultPrice = Number(item.unitPrice) || 0;
  const childPrice = getItemEffectiveChildPrice(item);
  return adultPrice > childPrice ? children * (adultPrice - childPrice) : 0;
};

const syncItemPax = (item: QuoteItem) => {
  const adults = getItemAdults(item);
  const children = getItemChildren(item);
  item.adultsCount = adults;
  item.childrenCount = children;
  item.quantity = Math.max(1, adults + children);
  if (!Array.isArray(item.childAges)) {
    item.childAges = [];
  }
  while (item.childAges.length < children) {
    item.childAges.push('');
  }
  if (item.childAges.length > children) {
    item.childAges.splice(children);
  }
};

const getItemInvalidChildAges = (item: QuoteItem): { index: number; age: number; maxAge: number }[] => {
  const maxAge = Math.max(1, Math.min(13, Math.floor(Number(item.childMaxAge) || 13)));
  if (!Array.isArray(item.childAges)) return [];
  return item.childAges
    .map((raw, index) => ({ index, age: raw === '' ? 0 : Number(raw) }))
    .filter((entry) => Number.isFinite(entry.age) && entry.age > 0 && entry.age > maxAge)
    .map((entry) => ({ ...entry, maxAge }));
};

const promoteChildToAdult = (item: QuoteItem, childIndex: number) => {
  const children = getItemChildren(item);
  if (children <= 0) return;
  item.childrenCount = children - 1;
  item.adultsCount = getItemAdults(item) + 1;
  if (Array.isArray(item.childAges)) {
    item.childAges.splice(childIndex, 1);
  }
  syncItemPax(item);
  triggerToast('Pasajero ajustado a tarifa adulto por superar la edad infantil máxima.');
};

const hasInvalidChildAgesInQuote = computed(() =>
  quoteForm.value.items.some((item) => getItemInvalidChildAges(item).length > 0)
);

const effectiveExchangeRate = computed(() => {
  if (quoteForm.value.currency === 'CLP') return 1;
  const rate = Number(quoteForm.value.exchangeRate);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_CLP_PER_UNIT[quoteForm.value.currency] || 1;
});

const formatQuoteMoney = (amountCLP: number): string => {
  const cur = quoteForm.value.currency;
  const rate = effectiveExchangeRate.value;
  const converted = convertCLPByRate(amountCLP, cur, rate);
  return formatMoney(converted, cur, { decimals: cur === 'CLP' ? 0 : 2 });
};

const formatTourCatalogPricingOption = (tour: Experience): string => {
  const adult = formatPrice(tour.pricing.basePrice);
  const child = tour.pricing.childPrice;
  if (child !== null && child !== undefined && child >= 0) {
    const maxAge = Math.min(13, tour.pricing.childMaxAge || 13);
    return `${tour.title} (${adult} Adulto · ${formatPrice(child)} Niño ≤${maxAge}a)`;
  }
  return `${tour.title} (${adult} p/p)`;
};

const selectedTourToQuote = ref('');
const selectedPackageToQuote = ref('');

const addTourToQuote = () => {
  if (!selectedTourToQuote.value) return;
  const tour = contentStore.experiences.find(e => e.id === selectedTourToQuote.value);
  if (tour) {
    const hasChild = tour.pricing.childPrice !== null && tour.pricing.childPrice !== undefined && tour.pricing.childPrice >= 0;
    const defaultAdults = quoteForm.value.paxTotal || 1;
    quoteForm.value.items.push({
      id: `it-${Date.now()}`,
      tourId: tour.id,
      title: tour.title,
      description: tour.summary || `Experiencia guiada en ${tour.destinationId}.`,
      quantity: defaultAdults,
      adultsCount: defaultAdults,
      childrenCount: 0,
      unitPrice: tour.pricing.basePrice,
      childUnitPrice: hasChild ? Number(tour.pricing.childPrice) : null,
      childMaxAge: tour.pricing.childMaxAge ? Math.min(13, tour.pricing.childMaxAge) : 13,
      childAges: [],
      defaultDate: quoteForm.value.activityDate,
      defaultTimeSlot: quoteForm.value.items.length % 2 === 1 ? 'PM' : 'AM'
    });
    selectedTourToQuote.value = '';
    triggerToast('Tour añadido a la cotización.');
  }
};

const addPackageToQuote = () => {
  if (!selectedPackageToQuote.value) return;
  const pkg = contentStore.tourPackages.find(p => p.id === selectedPackageToQuote.value);
  if (pkg) {
    quoteForm.value.items.push({
      id: `it-${Date.now()}`,
      title: `Paquete: ${pkg.title}`,
      description: pkg.description || 'Paquete combinado de experiencias con tarifa promocional.',
      quantity: 1,
      adultsCount: 1,
      childrenCount: 0,
      unitPrice: pkg.bundlePrice,
      childUnitPrice: null,
      childMaxAge: 13,
      childAges: [],
      defaultDate: quoteForm.value.activityDate,
      defaultTimeSlot: 'Full Day'
    });
    selectedPackageToQuote.value = '';
    triggerToast('¡Paquete de tours añadido a la cotización!');
  }
};

const addCustomItemToQuote = () => {
  const defaultAdults = quoteForm.value.paxTotal || 1;
  quoteForm.value.items.push({
    id: `it-${Date.now()}`,
    title: 'Tour Personalizado / Experiencia Especial',
    description: 'Programa a medida con guiado certificado y logística coordinada.',
    quantity: defaultAdults,
    adultsCount: defaultAdults,
    childrenCount: 0,
    unitPrice: 65000,
    childUnitPrice: null,
    childMaxAge: 13,
    childAges: [],
    defaultDate: quoteForm.value.activityDate,
    defaultTimeSlot: quoteForm.value.items.length % 2 === 1 ? 'PM' : 'AM'
  });
};

const removeQuoteItem = (index: number) => {
  if (quoteForm.value.items.length > 1) {
    quoteForm.value.items.splice(index, 1);
  } else {
    alert('La cotización debe tener al menos un ítem.');
  }
};

// Subtotal de los ítems con tarifas adulto + niño en CLP base
const quoteSubtotal = computed(() => {
  return quoteForm.value.items.reduce((sum, item) => sum + getItemLineTotalCLP(item), 0);
});

const quoteTotalChildSavings = computed(() => {
  return quoteForm.value.items.reduce((sum, item) => sum + getItemChildSavingsCLP(item), 0);
});

const quoteDiscount = computed(() => {
  return Number(quoteForm.value.discountAmount) || 0;
});

const quoteBase = computed(() => {
  return Math.max(0, quoteSubtotal.value - quoteDiscount.value);
});

// Los precios publicados ya tienen el IVA (19%) incluido por defecto en Chile
const quoteNeto = computed(() => {
  if (quoteForm.value.taxMode === 'neto_mas_iva' || quoteForm.value.taxMode === 'exento') {
    return quoteBase.value;
  }
  return Math.round(quoteBase.value / 1.19);
});

const quoteIva = computed(() => {
  if (quoteForm.value.taxMode === 'exento') {
    return 0;
  }
  if (quoteForm.value.taxMode === 'neto_mas_iva') {
    return Math.round(quoteBase.value * 0.19);
  }
  return quoteBase.value - quoteNeto.value;
});

const quoteTotal = computed(() => {
  if (quoteForm.value.taxMode === 'neto_mas_iva') {
    return quoteBase.value + quoteIva.value;
  }
  return quoteBase.value;
});

const printQuote = () => {
  window.print();
};

const isGeneratingPdf = ref(false);
const showWhatsAppPdfModal = ref(false);

const downloadQuotePdf = async (): Promise<File | null> => {
  const element = document.getElementById('quote-preview-paper');
  if (!element) return null;

  isGeneratingPdf.value = true;
  triggerToast('Generando PDF oficial en 1 sola página...');

  try {
    const html2pdfModule = await import('html2pdf.js');
    const html2pdf = html2pdfModule.default || html2pdfModule;

    const opt = {
      margin: [6, 8, 6, 8] as [number, number, number, number],
      filename: `Cotizacion-${quoteForm.value.quoteNumber}.pdf`,
      image: { type: 'png' as const, quality: 1 },
      html2canvas: {
        scale: 3,
        useCORS: true,
        logging: false,
        letterRendering: true,
        backgroundColor: '#FFFFFF',
        scrollY: 0
      },
      jsPDF: { unit: 'mm' as const, format: 'letter' as const, orientation: 'portrait' as const }
    };

    const worker = html2pdf().set(opt).from(element);
    const pdfBlob: Blob = await worker.output('blob');
    await worker.save();

    triggerToast('¡PDF oficial de 1 página descargado con éxito!');
    return new File([pdfBlob], `Cotizacion-${quoteForm.value.quoteNumber}.pdf`, { type: 'application/pdf' });
  } catch (err: any) {
    console.error('Error al generar PDF con html2pdf:', err);
    triggerToast('Abriendo ventana de impresión oficial...');
    window.print();
    return null;
  } finally {
    isGeneratingPdf.value = false;
  }
};

const formatQuoteItemWhatsappLine = (it: QuoteItem, idx: number): string => {
  const adults = getItemAdults(it);
  const children = getItemChildren(it);
  const childPrice = getItemEffectiveChildPrice(it);
  const lineTotal = getItemLineTotalCLP(it);
  const parts: string[] = [];
  if (adults > 0) parts.push(`${adults} Adulto${adults > 1 ? 's' : ''} x ${formatQuoteMoney(it.unitPrice)}`);
  if (children > 0) {
    const ageTag = it.childMaxAge ? ` ≤${it.childMaxAge}a` : '';
    parts.push(`${children} Niño${children > 1 ? 's' : ''}${ageTag} x ${formatQuoteMoney(childPrice)}`);
  }
  const breakdown = parts.length > 0 ? parts.join(' + ') : `${getItemTotalPax(it)} pax x ${formatQuoteMoney(it.unitPrice)}`;
  return `${idx + 1}. *${it.title}*\n   • ${breakdown} = *${formatQuoteMoney(lineTotal)}*`;
};

const sendQuoteWhatsApp = async () => {
  if (hasInvalidChildAgesInQuote.value) {
    triggerToast('Revisa las edades infantiles: hay niños que superan la edad máxima de su tour.');
    return;
  }
  // Descarga y genera el PDF de 1 página
  const pdfFile = await downloadQuotePdf();

  const itemsText = quoteForm.value.items.map((it, idx) => formatQuoteItemWhatsappLine(it, idx)).join('\n');
  const cur = quoteForm.value.currency;
  const fxNote = cur !== 'CLP'
    ? `\n💱 *Tipo de cambio aplicado:* 1 ${cur} = ${formatPrice(effectiveExchangeRate.value)} CLP\n💵 *Equivalente Webpay CLP:* ${formatPrice(quoteTotal.value)} CLP`
    : '';
  const savingsNote = quoteTotalChildSavings.value > 0
    ? `🎁 Ahorro Tarifa Infantil: -${formatQuoteMoney(quoteTotalChildSavings.value)}\n`
    : '';

  const text = encodeURIComponent(
    `🏔️ *COTIZACIÓN OFICIAL WAMANI EXPERIENCE* 🏔️\n` +
    `*Folio:* ${quoteForm.value.quoteNumber}\n` +
    `*Cliente:* ${quoteForm.value.clientName || 'Estimado(a) Viajero(a)'}\n` +
    `*Fecha Propuesta:* ${quoteForm.value.activityDate || 'A coordinar'}\n` +
    `*Pasajeros:* ${quoteForm.value.paxTotal} personas\n` +
    `*Destino:* ${quoteForm.value.destination}\n` +
    `*Moneda:* ${CURRENCY_META[cur].label}\n\n` +
    `📋 *DETALLE DE SERVICIOS:*\n${itemsText}\n\n` +
    savingsNote +
    (quoteDiscount.value > 0 ? `🔹 Descuento Especial: -${formatQuoteMoney(quoteDiscount.value)}\n` : '') +
    `💰 *TOTAL FINAL:* *${formatQuoteMoney(quoteTotal.value)} ${cur}*` +
    (cur === 'CLP' ? ` _(Neto: ${formatQuoteMoney(quoteNeto.value)} + IVA 19%: ${formatQuoteMoney(quoteIva.value)})_` : fxNote) + `\n\n` +
    `📎 *Te adjuntamos el archivo PDF formal de 1 página con membrete oficial, itinerarios y datos bancarios.*\n\n` +
    `📌 *Condiciones:* ${quoteForm.value.notes}\n` +
    `📅 *Validez:* Oferta vigente hasta ${quoteForm.value.validUntil}\n\n` +
    (generatedQuoteLink.value ? `🔗 *Revisa tu propuesta, completa tus datos y paga directo en Webpay Plus aquí:*\n${generatedQuoteLink.value}\n\n` : '') +
    `💳 *Datos de Pago:* Webpay Plus o Transferencia Bancaria.\n\n` +
    `_${contentStore.content.legal.businessName} • Reg. SERNATUR N° ${contentStore.content.legal.sernaturRegistry} • ${contentStore.content.legal.city}, Chile_`
  );

  const phone = quoteForm.value.clientPhone.replace(/[^0-9]/g, '');
  const waUrl = phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;

  // Si el navegador soporta compartir archivos directamente (móvil o Web Share API con files)
  if (pdfFile && navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
    try {
      await navigator.share({
        files: [pdfFile],
        title: `Cotización ${quoteForm.value.quoteNumber} - Wamani Experience`,
        text: decodeURIComponent(text)
      });
      return;
    } catch (shareErr: any) {
      if (shareErr.name === 'AbortError') return;
      console.warn('Share falló, procediendo por web:', shareErr);
    }
  }

  // En navegador web de escritorio: abre WhatsApp y muestra modal para adjuntar el PDF descargado
  window.open(waUrl, '_blank');
  showWhatsAppPdfModal.value = true;
};

const sendQuoteEmail = () => {
  if (hasInvalidChildAgesInQuote.value) {
    triggerToast('Revisa las edades infantiles: hay niños que superan la edad máxima de su tour.');
    return;
  }
  const cur = quoteForm.value.currency;
  const subject = encodeURIComponent(`Cotización Oficial Wamani Experience - ${quoteForm.value.quoteNumber}`);
  const itemsText = quoteForm.value.items.map((it, idx) => {
    const adults = getItemAdults(it);
    const children = getItemChildren(it);
    const childPrice = getItemEffectiveChildPrice(it);
    const parts: string[] = [];
    if (adults > 0) parts.push(`${adults} Adulto(s) x ${formatQuoteMoney(it.unitPrice)}`);
    if (children > 0) parts.push(`${children} Niño(s)${it.childMaxAge ? ` ≤${it.childMaxAge}a` : ''} x ${formatQuoteMoney(childPrice)}`);
    return `${idx + 1}. ${it.title} (${parts.join(' + ')}) = ${formatQuoteMoney(getItemLineTotalCLP(it))}`;
  }).join('\n');

  const fxLine = cur !== 'CLP'
    ? `Tipo de Cambio Aplicado: 1 ${cur} = ${formatPrice(effectiveExchangeRate.value)} CLP (Equivalente CLP: ${formatPrice(quoteTotal.value)} CLP)\n`
    : `Neto: ${formatQuoteMoney(quoteNeto.value)} | IVA (19%): ${formatQuoteMoney(quoteIva.value)}\n`;

  const body = encodeURIComponent(
    `Estimado(a) ${quoteForm.value.clientName || 'Cliente'},\n\n` +
    `Junto con saludar, enviamos la cotización oficial para sus actividades con Wamani Experience.\n\n` +
    `Folio: ${quoteForm.value.quoteNumber}\n` +
    `Fecha de Emisión: ${quoteForm.value.date}\n` +
    `Fecha Estimada de Actividad: ${quoteForm.value.activityDate}\n` +
    `Total Pasajeros: ${quoteForm.value.paxTotal}\n` +
    `Destino: ${quoteForm.value.destination}\n` +
    `Moneda de Cotización: ${CURRENCY_META[cur].label}\n\n` +
    `DETALLE DE SERVICIOS:\n` +
    `${itemsText}\n\n` +
    (quoteTotalChildSavings.value > 0 ? `Ahorro Tarifa Infantil: -${formatQuoteMoney(quoteTotalChildSavings.value)}\n` : '') +
    (quoteDiscount.value > 0 ? `Descuento Aplicado: -${formatQuoteMoney(quoteDiscount.value)}\n` : '') +
    `TOTAL FINAL A PAGAR: ${formatQuoteMoney(quoteTotal.value)} ${cur}\n` +
    `${fxLine}\n` +
    `CONDICIONES Y NOTAS:\n${quoteForm.value.notes}\n\n` +
    (generatedQuoteLink.value ? `LINK DIRECTO PARA RESERVAR Y PAGAR CON WEBPAY PLUS:\n${generatedQuoteLink.value}\n\n` : '') +
    `Correo de Notificación: ${contentStore.content.contact.email}\n\n` +
    `Atentamente,\n` +
    `Equipo ${contentStore.content.legal.businessName}\n` +
    `${contentStore.content.legal.city}, Chile\n` +
    `Registro Oficial SERNATUR N° ${contentStore.content.legal.sernaturRegistry}`
  );

  window.location.href = `mailto:${quoteForm.value.clientEmail}?subject=${subject}&body=${body}`;
};

// --- LINKS DE COTIZACIÓN Y PAGO PERSONALIZADOS (/cotizar/:code) ---
const savedQuotes = ref<SavedCustomQuote[]>([]);
const isLoadingQuotes = ref(false);
const isPublishingQuote = ref(false);
const generatedQuoteLink = ref('');
const generatedQuoteCode = ref('');
const quoteLinkError = ref('');
const editingQuoteSource = ref<{ id: string; code: string; status: string } | null>(null);

const getAdminAuthHeaders = async (): Promise<Record<string, string>> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  return headers;
};

const fetchSavedQuotes = async () => {
  if (!isAuthenticated.value) return;
  isLoadingQuotes.value = true;
  quoteLinkError.value = '';
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/quotes', { headers });
    const data = await res.json();
    if (res.ok && Array.isArray(data.quotes)) {
      savedQuotes.value = data.quotes;
    } else if (res.status === 503 && data?.error) {
      quoteLinkError.value = data.error;
    }
  } catch {
    console.warn('No se pudieron cargar las cotizaciones guardadas.');
  } finally {
    isLoadingQuotes.value = false;
  }
};

watch(activeTab, (tab) => {
  if (tab === 'quote-generator') {
    if (isAuthenticated.value) {
      fetchSavedQuotes();
    }
    if (!hasFetchedRates.value) {
      fetchLiveExchangeRates(false);
    }
  }
});

const publishInteractiveQuoteLink = async () => {
  quoteLinkError.value = '';
  if (hasInvalidChildAgesInQuote.value) {
    quoteLinkError.value = 'Hay niños con edad superior al máximo permitido en su tour. Ajusta la edad o pásalos a tarifa adulto antes de generar el link.';
    return;
  }
  isPublishingQuote.value = true;
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch('/api/quotes', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        clientName: quoteForm.value.clientName,
        clientEmail: quoteForm.value.clientEmail,
        clientPhone: quoteForm.value.clientPhone,
        clientRut: quoteForm.value.clientRut,
        destination: quoteForm.value.destination,
        defaultPax: Math.max(1, Number(quoteForm.value.paxTotal) || 1),
        discountAmount: Math.max(0, Number(quoteForm.value.discountAmount) || 0),
        taxMode: quoteForm.value.taxMode,
        currency: quoteForm.value.currency,
        exchangeRate: effectiveExchangeRate.value,
        notes: quoteForm.value.notes,
        validUntil: quoteForm.value.validUntil,
        replacesQuoteId: editingQuoteSource.value?.status === 'pending' ? editingQuoteSource.value.id : undefined,
        items: quoteForm.value.items.map((it) => {
          const adultsCount = getItemAdults(it);
          const childrenCount = getItemChildren(it);
          const hasChildPrice =
            it.childUnitPrice !== null &&
            it.childUnitPrice !== undefined &&
            String(it.childUnitPrice) !== '' &&
            Number(it.childUnitPrice) >= 0;
          return {
            id: it.id,
            tourId: it.tourId,
            title: it.title,
            description: it.description,
            quantity: Math.max(1, adultsCount + childrenCount),
            adultsCount,
            childrenCount,
            unitPrice: Math.round(Number(it.unitPrice) || 0),
            childUnitPrice: hasChildPrice ? Math.round(Number(it.childUnitPrice)) : null,
            childMaxAge: it.childMaxAge ? Math.max(1, Math.min(13, Math.floor(Number(it.childMaxAge)))) : null,
            defaultDate: it.defaultDate || quoteForm.value.activityDate,
            defaultTimeSlot: it.defaultTimeSlot || 'AM'
          };
        })
      })
    });
    const data = await res.json();
    if (!res.ok || !data.quote) {
      quoteLinkError.value = data?.error || 'No se pudo generar el link personalizado.';
      return;
    }

    const origin = window.location.hostname === 'localhost'
      ? window.location.origin
      : 'https://www.wamani.cl';
    const wasEditingCode = editingQuoteSource.value?.code;
    editingQuoteSource.value = null;
    generatedQuoteCode.value = data.quote.code;
    generatedQuoteLink.value = `${origin}/cotizar/${data.quote.code}`;
    if (data.warning) {
      quoteLinkError.value = data.warning;
    }

    try {
      await navigator.clipboard.writeText(generatedQuoteLink.value);
      triggerToast(
        wasEditingCode
          ? `¡Nuevo link ${data.quote.code} generado (reemplaza a ${wasEditingCode}) y copiado!`
          : `¡Link ${data.quote.code} generado y copiado al portapapeles!`
      );
    } catch {
      triggerToast(`¡Link ${data.quote.code} generado!`);
    }

    await fetchSavedQuotes();
  } catch {
    quoteLinkError.value = 'Error de red al guardar la cotización en el servidor.';
  } finally {
    isPublishingQuote.value = false;
  }
};

const editSavedQuote = (sq: SavedCustomQuote) => {
  quoteLinkError.value = '';
  generatedQuoteLink.value = '';
  generatedQuoteCode.value = '';
  editingQuoteSource.value = { id: sq.id, code: sq.code, status: sq.status };

  const fallbackDate = sq.items?.[0]?.defaultDate || defaultQuoteActivityDate;
  const savedCurrency = (['CLP', 'USD', 'BRL', 'EUR'].includes(String(sq.currency || '')) ? sq.currency : 'CLP') as SupportedCurrency;
  const savedRate = savedCurrency === 'CLP'
    ? 1
    : (Number(sq.exchangeRate) > 0 ? Number(sq.exchangeRate) : DEFAULT_CLP_PER_UNIT[savedCurrency]);

  quoteForm.value = {
    ...quoteForm.value,
    clientName: sq.clientName || '',
    clientRut: sq.clientRut || '',
    clientEmail: sq.clientEmail || '',
    clientPhone: sq.clientPhone || '',
    destination: sq.destination || 'Santiago / Chile Central',
    activityDate: fallbackDate,
    paxTotal: Math.max(1, Number(sq.defaultPax) || 1),
    taxMode: (['iva_incluido', 'factura', 'exento', 'neto_mas_iva'].includes(sq.taxMode) ? sq.taxMode : 'iva_incluido') as 'iva_incluido' | 'factura' | 'exento' | 'neto_mas_iva',
    currency: savedCurrency,
    exchangeRate: savedRate,
    discountAmount: Math.max(0, Number(sq.discountAmount) || 0),
    notes: sq.notes ?? quoteForm.value.notes,
    validUntil: sq.validUntil || new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0],
    items: (Array.isArray(sq.items) ? sq.items : []).map((it, idx) => {
      const hasSplit = it.adultsCount !== undefined || it.childrenCount !== undefined;
      const adultsCount = hasSplit
        ? Math.max(0, Number(it.adultsCount) || 0)
        : Math.max(1, Number(it.quantity) || Number(sq.defaultPax) || 1);
      const childrenCount = hasSplit ? Math.max(0, Number(it.childrenCount) || 0) : 0;
      return {
        id: it.id || `it-${Date.now()}-${idx}`,
        tourId: it.tourId,
        title: it.title || '',
        description: it.description || '',
        quantity: Math.max(1, adultsCount + childrenCount),
        adultsCount,
        childrenCount,
        unitPrice: Math.round(Number(it.unitPrice) || 0),
        childUnitPrice: it.childUnitPrice !== undefined && it.childUnitPrice !== null ? Math.round(Number(it.childUnitPrice)) : null,
        childMaxAge: it.childMaxAge ? Math.min(13, it.childMaxAge) : 13,
        childAges: Array.from({ length: childrenCount }, () => ''),
        defaultDate: it.defaultDate || fallbackDate,
        defaultTimeSlot: it.defaultTimeSlot || 'AM'
      };
    })
  };

  setTimeout(() => {
    const el = document.getElementById('quote-generator-top');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 60);
  triggerToast(`Cotización ${sq.code} cargada para editar. Ajusta los datos y genera el nuevo link.`);
};

const cancelEditingQuote = () => {
  editingQuoteSource.value = null;
};

const copyQuoteLink = async (url: string) => {
  try {
    await navigator.clipboard.writeText(url);
    triggerToast('Link copiado listo para enviar por Meta / WhatsApp.');
  } catch {
    triggerToast(url);
  }
};

const sendGeneratedLinkWhatsApp = () => {
  if (!generatedQuoteLink.value) return;
  const phone = quoteForm.value.clientPhone.replace(/[^0-9]/g, '');
  const itemsText = quoteForm.value.items.map((it, idx) =>
    `${idx + 1}. *${it.title}* (${formatPrice(it.unitPrice)} p/p)`
  ).join('\n');
  const text = encodeURIComponent(
    `Hola${quoteForm.value.clientName ? ` ${quoteForm.value.clientName}` : ''}! Te comparto tu link personalizado de Wamani Experience para revisar el detalle de tu propuesta, completar tus datos de pasajero y pagar directo con Webpay Plus:\n\n` +
    `${itemsText}\n\n` +
    `🔗 *Abre tu cotización aquí:*\n${generatedQuoteLink.value}`
  );
  const waUrl = phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
  window.open(waUrl, '_blank', 'noopener,noreferrer');
};

const deleteSavedQuote = async (id: string) => {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(`/api/quotes?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers
    });
    if (res.ok) {
      savedQuotes.value = savedQuotes.value.filter((q) => q.id !== id);
      triggerToast('Cotización eliminada.');
    }
  } catch {
    triggerToast('No se pudo eliminar la cotización.');
  }
};

const formatQuoteStatus = (status: string) => {
  const map: Record<string, { label: string; style: string }> = {
    pending: { label: 'Pendiente de Pago', style: 'background-color: #F5C451; color: #082826;' },
    paid: { label: 'Pagada y Reservada', style: 'background-color: #198754; color: #FFFFFF;' },
    expired: { label: 'Vencida', style: 'background-color: #6C757D; color: #FFFFFF;' },
    cancelled: { label: 'Anulada / Reemplazada', style: 'background-color: #DC3545; color: #FFFFFF;' }
  };
  return map[status] || map.pending;
};

// ==============================================================================
// 13. GESTOR DE GALERÍA FOTOGRÁFICA
// ==============================================================================
const isUploadingGalleryMain = ref(false);
const isSavingGalleryMain = ref(false);
const galleryUrlInputMain = ref('');
const newGalleryForm = ref({
  title: '',
  category: 'Montaña',
  caption: '',
  images: [] as string[]
});

const handleGalleryFilesUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = input.files;
  if (files && files.length > 0) {
    isUploadingGalleryMain.value = true;
    triggerToast(`Optimizando y subiendo ${files.length} fotografía(s) a la nube...`, 'warning');
    try {
      const urls = await uploadMultipleImagesToStorage(files, { maxWidth: 1200, quality: 0.78, folder: 'gallery_main' });
      urls.forEach(url => {
        newGalleryForm.value.images.push(url);
      });
      triggerToast('¡Fotografías subidas y listas para publicar!');
    } catch (err: any) {
      triggerToast(`Error al subir fotografías: ${err?.message || 'Revisa tu sesión admin.'}`, 'error');
    } finally {
      isUploadingGalleryMain.value = false;
      input.value = '';
    }
  }
};

const addGalleryUrlMain = () => {
  const url = galleryUrlInputMain.value.trim();
  if (!url) return;
  newGalleryForm.value.images.push(url);
  galleryUrlInputMain.value = '';
  triggerToast('URL añadida a la cola de publicación.');
};

const removeNewGalleryImg = (index: number) => {
  newGalleryForm.value.images.splice(index, 1);
};

const saveGalleryImages = async () => {
  if (isSavingGalleryMain.value || isUploadingGalleryMain.value) return;
  if (newGalleryForm.value.images.length === 0) {
    triggerToast('Por favor selecciona o agrega al menos una fotografía para publicar.', 'warning');
    return;
  }

  isSavingGalleryMain.value = true;
  try {
    const baseCount = contentStore.galleryImages.length;
    const batch = newGalleryForm.value.images.map((url, i) => ({
      url,
      title: newGalleryForm.value.title.trim() || `Fotografía Wamani ${baseCount + i + 1}`,
      category: newGalleryForm.value.category,
      caption: newGalleryForm.value.caption.trim()
    }));

    const res = await contentStore.addGalleryImages(batch);
    if (!res.ok) {
      triggerToast(`No se pudieron publicar las fotografías en la nube: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }

    newGalleryForm.value = {
      title: '',
      category: 'Montaña',
      caption: '',
      images: []
    };

    triggerToast('¡Fotografías publicadas exitosamente en la galería web!');
  } finally {
    isSavingGalleryMain.value = false;
  }
};

const deleteGalleryImg = async (id: string) => {
  if (confirm('¿Estás seguro de que deseas eliminar esta fotografía de la galería pública?')) {
    const res = await contentStore.deleteGalleryImage(id);
    if (!res.ok) {
      triggerToast(`No se pudo eliminar la fotografía: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    triggerToast('Fotografía eliminada de la galería.');
  }
};

// ==============================================================================
// 13.1 EDICIÓN DE TEXTOS DE GALERÍA FOTOGRÁFICA
// ==============================================================================
const showEditGalleryModal = ref(false);
const isSavingEditGallery = ref(false);
const editingGalleryForm = ref<{
  id: string;
  url: string;
  title: string;
  category: string;
  caption: string;
}>({
  id: '',
  url: '',
  title: '',
  category: 'Montaña',
  caption: ''
});

const openEditGalleryModal = (img: GalleryImage) => {
  editingGalleryForm.value = {
    id: img.id,
    url: img.url,
    title: img.title || '',
    category: img.category || 'Montaña',
    caption: img.caption || ''
  };
  showEditGalleryModal.value = true;
};

const saveEditGalleryForm = async () => {
  if (isSavingEditGallery.value) return;
  if (!editingGalleryForm.value.title.trim()) {
    triggerToast('Por favor ingresa un título para la fotografía.', 'warning');
    return;
  }
  isSavingEditGallery.value = true;
  try {
    const existing = contentStore.galleryImages.find(g => g.id === editingGalleryForm.value.id);
    const res = await contentStore.updateGalleryImage({
      id: editingGalleryForm.value.id,
      url: editingGalleryForm.value.url,
      title: editingGalleryForm.value.title.trim(),
      category: editingGalleryForm.value.category,
      caption: editingGalleryForm.value.caption.trim(),
      createdAt: existing?.createdAt || new Date().toISOString()
    });
    if (!res.ok) {
      triggerToast(`No se pudieron actualizar los textos: ${res.error || 'Error desconocido'}`, 'error');
      return;
    }
    showEditGalleryModal.value = false;
    triggerToast('¡Textos de la fotografía actualizados en la nube!');
  } finally {
    isSavingEditGallery.value = false;
  }
};
</script>

<template>
  <div class="admin-container admin-workspace-shell min-vh-100 py-5 font-sans">
    <!-- 1. LOGIN SUPABASE AUTH OVERLAY -->
    <div v-if="!isAuthenticated" class="login-overlay d-flex align-items-center justify-content-center px-3">
      <div class="card p-5 border-0 login-card text-center text-white" style="max-width: 440px; border-radius: 24px; background: linear-gradient(160deg, #0D4B47 0%, #083432 100%); border: 1px solid rgba(227, 240, 238, 0.18); box-shadow: 0 28px 64px -16px rgba(0, 0, 0, 0.55);">
        <img src="/Logo Wamani.png" alt="Wamani Logo" height="76" width="76" class="mb-4 mx-auto d-block" />
        <h2 class="h3 fw-semibold font-serif mb-2 text-white">Panel de control Wamani</h2>
        <p class="small mb-4" style="color: rgba(227, 240, 238, 0.82);">Inicia sesión con tu cuenta administrativa verificada.</p>
        
        <div v-if="isCheckingSession" class="py-4">
          <div class="spinner-border text-accent" role="status"></div>
          <p class="small text-white opacity-75 mt-2 mb-0">Verificando sesión segura...</p>
        </div>

        <form v-else @submit.prevent="handleLogin" class="w-100 text-start">
          <div class="mb-3">
            <label for="adminEmailInput" class="form-label small fw-bold text-white">Correo Administrador</label>
            <input 
              id="adminEmailInput"
              v-model="adminEmail" 
              type="email" 
              autocomplete="username"
              class="form-control py-2 admin-input text-white" 
              placeholder="admin@wamani.cl" 
              required
              autofocus
            />
          </div>
          <div class="mb-4">
            <label for="adminPassInput" class="form-label small fw-bold text-white">Contraseña</label>
            <input 
              id="adminPassInput"
              v-model="adminPassword" 
              type="password" 
              autocomplete="current-password"
              class="form-control py-2 admin-input text-white" 
              placeholder="••••••••" 
              required
            />
            <div v-if="loginError" class="alert alert-danger py-2 px-3 mt-3 mb-0 small fw-semibold">
              <i class="bi bi-exclamation-circle me-1"></i> {{ loginErrorMsg || 'Credenciales incorrectas.' }}
            </div>
          </div>
          <button type="submit" class="btn btn-accent w-100 py-3 fw-bold tracking-wide text-dark-mountain" :disabled="isLoggingIn">
            <span v-if="isLoggingIn" class="spinner-border spinner-border-sm me-2"></span>
            <i v-else class="bi bi-shield-lock-fill me-2"></i>
            {{ isLoggingIn ? 'Autenticando...' : 'Ingresar al Panel' }}
          </button>
        </form>
      </div>
    </div>

    <!-- 2. MAIN ADMIN CONSOLE PANEL -->
    <div v-else class="container py-3">
      <!-- HEADER CONSOLE (directo en H1, sin badge decorativo) -->
      <div class="d-flex flex-column flex-lg-row justify-content-between align-items-lg-center mb-4 gap-3 admin-header-card p-4 rounded-4">
        <div class="d-flex align-items-center gap-3">
          <img src="/Logo Wamani.png" alt="Wamani Experience" width="52" height="52" class="object-fit-contain flex-shrink-0" />
          <div>
            <h1 class="h2 fw-semibold text-white font-serif mb-1">Gestor de Wamani Experience</h1>
            <p class="mb-0 small" style="color: rgba(227, 240, 238, 0.82);">Administra reservas CRM, cotizador oficial, tours, contenido editorial y medios de pago en tiempo real.</p>
          </div>
        </div>
        <div class="d-flex flex-wrap gap-2 align-items-center">
          <span v-if="adminUserEmail" class="small text-white opacity-75 d-none d-xl-inline me-1">{{ adminUserEmail }}</span>
          <button
            type="button"
            class="btn btn-outline-light px-3 py-2 d-flex align-items-center"
            :disabled="isSyncingCloud"
            title="Traer los datos más recientes desde Supabase"
            @click="handleManualCloudSync"
          >
            <span v-if="isSyncingCloud" class="spinner-border spinner-border-sm me-2"></span>
            <i v-else class="bi bi-arrow-repeat me-1"></i>
            {{ isSyncingCloud ? 'Sincronizando...' : 'Sincronizar nube' }}
          </button>
          <a href="/" target="_blank" class="btn btn-outline-accent px-3 py-2 fw-semibold d-flex align-items-center" title="Abrir sitio web en vivo">
            <i class="bi bi-box-arrow-up-right me-2"></i>Ver sitio web
          </a>
          <button class="btn btn-outline-light px-3 py-2 d-flex align-items-center" @click="handleLogout" title="Cerrar sesión">
            <i class="bi bi-box-arrow-right me-1"></i> Salir
          </button>
        </div>
      </div>

      <!-- AVISO DE FOTOS HEREDADAS EMBEBIDAS EN BASE64 -->
      <div
        v-if="contentStore.hasLegacyEmbeddedImages"
        class="alert d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 rounded-4 mb-4 border-0 shadow-sm"
        style="background: rgba(245, 158, 11, 0.16); border: 1px solid rgba(251, 191, 36, 0.42) !important; color: #FEF3C7;"
      >
        <div class="small">
          <i class="bi bi-exclamation-triangle-fill me-2 text-warning"></i>
          <strong>Se detectaron imágenes heredadas incrustadas (Base64).</strong>
          Estas hacen que el catálogo pese casi 4 MB y ralentizan el guardado. Puedes optimizarlas y migrarlas a Supabase Storage con un clic.
        </div>
        <button
          type="button"
          class="btn btn-warning btn-sm fw-bold text-dark text-nowrap px-3 py-2"
          :disabled="isMigratingMedia"
          @click="handleMigrateLegacyMedia"
        >
          <span v-if="isMigratingMedia" class="spinner-border spinner-border-sm me-2"></span>
          <i v-else class="bi bi-cloud-arrow-up-fill me-1"></i>
          {{ isMigratingMedia ? 'Optimizando fotos...' : 'Optimizar fotos heredadas' }}
        </button>
      </div>

      <!-- TABS CONTROL: 2-GROUP WORKSPACE SWITCHER -->
      <div class="row mb-4">
        <div class="col-12">
          <div class="card border-0 shadow-sm p-3 rounded-4 admin-tabs-card">
            <!-- Nivel 1: Selector de Área -->
            <div class="admin-group-switcher d-flex flex-column flex-md-row gap-2 mb-3">
              <button
                type="button"
                class="admin-group-btn flex-fill text-start d-flex align-items-center justify-content-between px-3 py-3 rounded-3"
                :class="{ active: adminGroup === 'sales' }"
                @click="switchAdminGroup('sales')"
              >
                <div class="d-flex align-items-center gap-3">
                  <span class="admin-group-icon"><i class="bi bi-briefcase-fill"></i></span>
                  <div>
                    <div class="fw-bold d-flex align-items-center gap-2">
                      Ventas & Operaciones
                      <span v-if="pendingBookingsCount > 0" class="badge bg-warning text-dark rounded-pill">
                        {{ pendingBookingsCount }} pend.
                      </span>
                    </div>
                    <small class="admin-group-sub">CRM, cotizador oficial, tours, paquetes, cupones y pagos</small>
                  </div>
                </div>
                <i class="bi bi-chevron-right opacity-75"></i>
              </button>

              <button
                type="button"
                class="admin-group-btn flex-fill text-start d-flex align-items-center justify-content-between px-3 py-3 rounded-3"
                :class="{ active: adminGroup === 'website' }"
                @click="switchAdminGroup('website')"
              >
                <div class="d-flex align-items-center gap-3">
                  <span class="admin-group-icon"><i class="bi bi-layout-text-window-reverse"></i></span>
                  <div>
                    <div class="fw-bold">Edición del Sitio Web</div>
                    <small class="admin-group-sub">Textos, imágenes, destinos, catálogo, transporte, nosotros y footer</small>
                  </div>
                </div>
                <i class="bi bi-chevron-right opacity-75"></i>
              </button>
            </div>

            <!-- Nivel 2: Sub-navegación del grupo activo (sin scroll horizontal) -->
            <ul v-if="adminGroup === 'sales'" class="nav nav-pills admin-subtabs-wrap d-flex flex-wrap gap-2">
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'crm' }"
                  @click="activeTab = 'crm'"
                >
                  <i class="bi bi-graph-up-arrow"></i>CRM Reservas
                  <span v-if="pendingBookingsCount > 0" class="badge bg-warning text-dark rounded-pill tabular-nums">{{ pendingBookingsCount }}</span>
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'quote-generator' }"
                  @click="activeTab = 'quote-generator'"
                >
                  <i class="bi bi-file-earmark-spreadsheet-fill"></i>Cotizador oficial
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2 tabular-nums"
                  :class="{ active: activeTab === 'services' }"
                  @click="activeTab = 'services'"
                >
                  <i class="bi bi-compass-fill"></i>Catálogo tours ({{ contentStore.experiences.length }})
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2 tabular-nums"
                  :class="{ active: activeTab === 'packages' }"
                  @click="activeTab = 'packages'"
                >
                  <i class="bi bi-box-seam"></i>Paquetes ({{ contentStore.tourPackages.length }})
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'promotions' }"
                  @click="activeTab = 'promotions'"
                >
                  <i class="bi bi-ticket-perforated"></i>Códigos descuento
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'gateway' }"
                  @click="activeTab = 'gateway'"
                >
                  <i class="bi bi-credit-card-2-front-fill"></i>Pasarela y ajustes
                </button>
              </li>
            </ul>

            <ul v-else class="nav nav-pills admin-subtabs-wrap d-flex flex-wrap gap-2">
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'content-home' }"
                  @click="activeTab = 'content-home'"
                >
                  <i class="bi bi-house-door-fill"></i>Inicio y portada
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'cards-home' }"
                  @click="activeTab = 'cards-home'"
                >
                  <i class="bi bi-grid-3x3-gap-fill"></i>Tarjetas servicio
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2 tabular-nums"
                  :class="{ active: activeTab === 'destinations-mgmt' }"
                  @click="activeTab = 'destinations-mgmt'"
                >
                  <i class="bi bi-geo-alt-fill"></i>Destinos web ({{ (contentStore.content.destinations || []).length }})
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'listing-page' }"
                  @click="activeTab = 'listing-page'"
                >
                  <i class="bi bi-window-desktop"></i>Catálogo y banners
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'transport-mgmt' }"
                  @click="activeTab = 'transport-mgmt'"
                >
                  <i class="bi bi-car-front-fill"></i>Transporte y cotizador
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2 tabular-nums"
                  :class="{ active: activeTab === 'gallery-mgmt' }"
                  @click="activeTab = 'gallery-mgmt'"
                >
                  <i class="bi bi-images"></i>Galería ({{ contentStore.galleryImages.length }})
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'content-about' }"
                  @click="activeTab = 'content-about'"
                >
                  <i class="bi bi-building"></i>Nosotros y calidad
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'advisors' }"
                  @click="activeTab = 'advisors'"
                >
                  <i class="bi bi-people-fill"></i>Equipo y asesores
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'contact' }"
                  @click="activeTab = 'contact'"
                >
                  <i class="bi bi-telephone-fill"></i>Contacto y footer
                </button>
              </li>
              <li class="nav-item">
                <button
                  type="button"
                  class="nav-link py-2 px-3 fw-semibold rounded-3 d-inline-flex align-items-center gap-2"
                  :class="{ active: activeTab === 'legal' }"
                  @click="activeTab = 'legal'"
                >
                  <i class="bi bi-shield-check"></i>Legal y SERNATUR
                </button>
              </li>
            </ul>
          </div>
        </div>
      </div>

      <!-- TAB PANEL 1: CATALOGO GENERAL DE TOURS (SERVICES) -->
      <div v-if="activeTab === 'services'" class="tab-pane-content">
        <div class="admin-module-card p-4 rounded-4 shadow-sm">
          <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
            <div>
              <h3 class="h5 fw-bold mb-1 text-white">Catálogo General de Tours & Experiencias</h3>
              <p class="small text-white opacity-85 mb-0">Crea, edita, duplica o elimina experiencias con itinerarios, precios y fotografías.</p>
            </div>
            <div class="d-flex flex-wrap align-items-center gap-2">
              <div class="btn-group btn-group-sm" role="group" aria-label="Filtrar tours por estado">
                <button
                  type="button"
                  class="btn fw-semibold"
                  :class="expStatusFilter === 'all' ? 'btn-accent text-dark-mountain' : 'btn-outline-light'"
                  @click="expStatusFilter = 'all'"
                >
                  Todos ({{ contentStore.experiences.length }})
                </button>
                <button
                  type="button"
                  class="btn fw-semibold"
                  :class="expStatusFilter === 'active' ? 'btn-success text-white' : 'btn-outline-light'"
                  @click="expStatusFilter = 'active'"
                >
                  Activos
                </button>
                <button
                  type="button"
                  class="btn fw-semibold"
                  :class="expStatusFilter === 'paused' ? 'btn-warning text-dark' : 'btn-outline-light'"
                  @click="expStatusFilter = 'paused'"
                >
                  Pausados ({{ pausedExperiencesCount }})
                </button>
              </div>
              <input 
                v-model="expSearchQuery" 
                type="text" 
                class="form-control form-control-sm admin-input text-white" 
                placeholder="Buscar tour por título o lugar..."
                style="min-width: 210px; width: auto;"
              />
              <button class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain text-nowrap" @click="openAddModal">
                <i class="bi bi-plus-lg me-2"></i>Nuevo Tour
              </button>
            </div>
          </div>

          <div class="table-responsive">
            <table class="table table-hover align-middle admin-table mb-0">
              <thead>
                <tr>
                  <th scope="col" style="width: 80px;">Imagen</th>
                  <th scope="col">Título y Resumen</th>
                  <th scope="col" style="width: 150px;">Ubicación</th>
                  <th scope="col" style="width: 130px;">Dificultad</th>
                  <th scope="col" style="width: 140px;">Precio Base</th>
                  <th scope="col" class="text-end" style="width: 260px;">Acciones</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="exp in filteredExperiences"
                  :key="exp.id"
                  :class="{ 'tour-row-paused': exp.status === 'paused' }"
                >
                  <td>
                    <img :src="exp.coverImage.url" alt="Preview" class="rounded-3 object-fit-cover shadow-sm" style="width: 60px; height: 60px;">
                  </td>
                  <td>
                    <div class="d-flex align-items-center flex-wrap gap-2">
                      <span class="fw-bold text-white fs-6">{{ exp.title }}</span>
                      <span
                        v-if="exp.status === 'paused'"
                        class="badge bg-warning text-dark text-uppercase fw-bold"
                        style="font-size: 0.68rem;"
                      >
                        <i class="bi bi-pause-circle-fill me-1"></i>Pausado · Fuera de temporada
                      </span>
                    </div>
                    <div class="small text-white opacity-75 text-truncate" style="max-width: 320px;">{{ exp.summary }}</div>
                    <div class="mt-1 d-flex align-items-center flex-wrap gap-1">
                      <span class="badge bg-dark bg-opacity-75 border border-secondary border-opacity-40 text-accent font-monospace" style="font-size: 0.7rem;">
                        <i class="bi bi-translate me-1"></i>{{ formatLanguages(exp.languages) }}
                      </span>
                      <span
                        v-if="hasCustomAvailabilityRules(exp.availability)"
                        class="badge bg-info bg-opacity-25 border border-info border-opacity-50 text-white"
                        style="font-size: 0.7rem;"
                      >
                        <i class="bi bi-calendar2-week me-1"></i>{{ summarizeTourAvailability(exp) }}
                      </span>
                    </div>
                  </td>
                  <td>
                    <span class="badge admin-pill-badge px-2 py-1">
                      <i class="bi bi-geo-alt-fill me-1 text-accent"></i>{{ exp.destinationId }}
                    </span>
                  </td>
                  <td>
                    <span class="badge text-uppercase px-2 py-1 fw-bold" :class="{
                      'bg-emerald': exp.difficulty === 'easy',
                      'bg-amber': exp.difficulty === 'moderate',
                      'bg-rose': exp.difficulty === 'hard' || exp.difficulty === 'expert'
                    }">
                      {{ exp.difficulty === 'easy' ? 'Fácil' : (exp.difficulty === 'moderate' ? 'Moderada' : 'Exigente') }}
                    </span>
                  </td>
                  <td class="fw-bold text-accent font-monospace fs-6">
                    <div>{{ formatPrice(exp.pricing.basePrice) }}</div>
                    <div
                      v-if="exp.pricing.childPrice !== null && exp.pricing.childPrice !== undefined"
                      class="small fw-semibold mt-1"
                      style="font-size: 0.72rem; color: #7EE8CF;"
                    >
                      Niño ≤{{ Math.min(13, exp.pricing.childMaxAge || 13) }}a: {{ formatPrice(exp.pricing.childPrice) }}
                    </div>
                  </td>
                  <td class="text-end text-nowrap">
                    <button
                      class="btn btn-sm btn-outline-info me-1 px-2 py-1"
                      @click="openAvailabilityModal(exp)"
                      title="Calendario operativo y cupos diarios"
                    >
                      <i class="bi bi-calendar-range"></i>
                    </button>
                    <button
                      class="btn btn-sm me-1 px-2 py-1"
                      :class="exp.status === 'paused' ? 'btn-success' : 'btn-outline-warning'"
                      @click="handleToggleExpStatus(exp)"
                      :title="exp.status === 'paused' ? 'Reactivar tour en el sitio público' : 'Pausar tour (ocultar fuera de temporada)'"
                    >
                      <i class="bi" :class="exp.status === 'paused' ? 'bi-play-circle-fill' : 'bi-pause-circle'"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-info me-1 px-2 py-1" @click="copyTourLink(exp)" title="Copiar enlace directo del tour para clientes o redes sociales">
                      <i class="bi bi-link-45deg"></i>
                    </button>
                    <a :href="'/experiencias/' + exp.slug" target="_blank" class="btn btn-sm btn-outline-success me-1 px-2 py-1" title="Ver página individual del tour en vivo">
                      <i class="bi bi-box-arrow-up-right"></i>
                    </a>
                    <button class="btn btn-sm btn-outline-warning me-1 px-2 py-1" @click="shareTourWhatsApp(exp)" title="Compartir enlace por WhatsApp">
                      <i class="bi bi-whatsapp"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-light me-1 px-2 py-1" @click="duplicateExperience(exp)" title="Duplicar / Clonar este Tour">
                      <i class="bi bi-copy"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-accent me-1 px-2 py-1" @click="openEditModal(exp)" title="Editar Tour">
                      <i class="bi bi-pencil-square"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger px-2 py-1" @click="deleteExp(exp.id)" title="Eliminar Tour">
                      <i class="bi bi-trash"></i>
                    </button>
                  </td>
                </tr>
                <tr v-if="filteredExperiences.length === 0">
                  <td colspan="6" class="text-center py-5 text-white opacity-75">
                    <i class="bi bi-search fs-2 d-block mb-2 text-accent"></i>
                    No se encontraron tours coincidentes con tu búsqueda.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB PANEL 2: HOME CARDS (GESTOR DE TARJETAS DE SERVICIOS DEL HOME) -->
      <div v-if="activeTab === 'cards-home'" class="tab-pane-content">
        <div class="admin-module-card p-4 rounded-4 shadow-sm">
          <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
            <div>
              <h3 class="h5 fw-bold mb-1 text-white">Tarjetas de Servicios de la Página de Inicio</h3>
              <p class="small text-white opacity-85 mb-0">Edita las fotos de portada, características y modales de las tarjetas de servicios del Inicio.</p>
            </div>
            <button class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain" @click="openAddServiceItemModal">
              <i class="bi bi-plus-lg me-2"></i>Nueva Tarjeta
            </button>
          </div>

          <div class="row g-4">
            <div v-for="item in contentStore.content.home.services.items" :key="item.id" class="col-12 col-md-6 col-lg-6 col-xl-3">
              <div class="card admin-sub-card rounded-4 shadow-sm overflow-hidden h-100">
                <div class="position-relative" style="height: 180px;">
                  <img :src="item.coverImage" :alt="item.title" class="w-100 h-100 object-fit-cover">
                  <span class="badge bg-accent text-dark-mountain position-absolute top-0 start-0 m-3 px-3 py-1 text-uppercase tracking-wide fw-bold" style="font-size: 0.7rem;">
                    {{ item.subtitle }}
                  </span>
                </div>
                <div class="card-body p-4 d-flex flex-column justify-content-between">
                  <div>
                    <h4 class="h5 fw-bold text-white mb-2">{{ item.title }}</h4>
                    <p class="small text-white opacity-85 lh-sm text-truncate-2 mb-3">
                      {{ item.description ? item.description[0] : '' }}
                    </p>
                  </div>
                  <div class="d-flex gap-2 pt-3 border-top border-secondary border-opacity-25">
                    <button class="btn btn-sm btn-outline-accent w-100 fw-bold py-2" @click="openEditServiceItemModal(item)">
                      <i class="bi bi-pencil-square me-1"></i> Editar
                    </button>
                    <button class="btn btn-sm btn-outline-danger px-3 py-2" @click="deleteServiceItem(item.id)" title="Eliminar Tarjeta">
                      <i class="bi bi-trash"></i>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB PANEL 3: TEXTOS E IMAGENES DEL INICIO -->
      <div v-if="activeTab === 'content-home'" class="tab-pane-content">
        <form @submit.prevent="saveHomeContent" class="row g-4">
          <!-- 1. Hero Principal -->
          <div class="col-lg-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-camera-video-fill me-2"></i>Hero Principal (Pantalla de Entrada)
              </h4>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Título Principal Gigante</label>
                <input v-model="homeForm.hero.title" type="text" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Subtítulo / Lema</label>
                <input v-model="homeForm.hero.subtitle" type="text" class="form-control admin-input text-white">
              </div>
              <div class="row g-2 mb-3">
                <div class="col-sm-6">
                  <label class="form-label small fw-bold text-white">Texto Botón Principal (CTA)</label>
                  <input v-model="homeForm.hero.ctaText" type="text" class="form-control admin-input text-white" placeholder="Explorar Experiencias">
                </div>
                <div class="col-sm-6">
                  <label class="form-label small fw-bold text-white">Enlace Botón (CTA Link)</label>
                  <input v-model="homeForm.hero.ctaLink" type="text" class="form-control admin-input text-white" placeholder="/experiencias">
                </div>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">URL del Video de Fondo (.mp4)</label>
                <input v-model="homeForm.hero.videoUrl" type="text" class="form-control admin-input text-white" placeholder="Opcional: https://... (.mp4)">
              </div>
              <div v-if="homeForm.hero.videoUrl && homeForm.hero.videoUrl !== '/hero-video.mp4'" class="mb-3 p-2 rounded-3 border border-secondary border-opacity-25" style="background-color: #0D5B57;">
                <span class="small text-accent d-block mb-1 fw-bold">Vista previa del video:</span>
                <video :src="homeForm.hero.videoUrl" autoplay muted loop playsinline class="w-100 rounded object-fit-cover" style="max-height: 140px;"></video>
              </div>
              <div class="p-3 rounded-3 admin-sub-card">
                <label class="form-label small fw-bold text-white mb-2">Imagen de Portada / Respaldo Hero</label>
                <div class="d-flex gap-3 align-items-center">
                  <img v-if="homeForm.hero.posterImage" :src="homeForm.hero.posterImage" class="rounded-3 object-fit-cover shadow flex-shrink-0" style="width: 96px; height: 64px;" alt="Hero Poster Preview">
                  <div class="flex-grow-1">
                    <input type="file" class="form-control form-control-sm mb-2 admin-input text-white" accept="image/*" @change="handleHomeHeroPosterUpload">
                    <input v-model="homeForm.hero.posterImage" type="text" class="form-control form-control-sm admin-input text-white" placeholder="URL o ruta de portada...">
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 2. Experiencias Destacadas (Vitrina Principal) & Sección Servicios -->
          <div class="col-lg-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-stars me-2"></i>Vitrina Principal de Experiencias (Portada)
              </h4>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Título Vitrina Destacada</label>
                <input v-model="homeForm.featured.title" type="text" class="form-control admin-input text-white">
              </div>
              <div class="mb-4">
                <label class="form-label small fw-bold text-white">Subtítulo Vitrina Destacada</label>
                <input v-model="homeForm.featured.subtitle" type="text" class="form-control admin-input text-white">
              </div>

              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3 pt-2 border-top border-secondary border-opacity-25">
                <i class="bi bi-card-text me-2"></i>Encabezado de Servicios
              </h4>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Título de la Sección Servicios</label>
                <input v-model="homeForm.services.title" type="text" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Descripción de la Sección Servicios</label>
                <textarea v-model="homeForm.services.description" class="form-control admin-input text-white" rows="3"></textarea>
              </div>
              <div>
                <label class="form-label small fw-bold text-white">Texto Botón de Tarjetas de Servicio</label>
                <input v-model="homeForm.services.ctaText" type="text" class="form-control admin-input text-white" placeholder="Explorar Experiencia">
              </div>
            </div>
          </div>

          <!-- 3. Sección Destinos & Banner CTA -->
          <div class="col-lg-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-geo-alt-fill me-2"></i>Sección Destinos & Banner CTA
              </h4>
              <div class="row g-2 mb-3">
                <div class="col-sm-4">
                  <label class="form-label small fw-bold text-white">Badge Superior</label>
                  <input v-model="homeForm.destinations.badge" type="text" class="form-control admin-input text-white" placeholder="ZONAS ICÓNICAS">
                </div>
                <div class="col-sm-8">
                  <label class="form-label small fw-bold text-white">Título Destinos</label>
                  <input v-model="homeForm.destinations.title" type="text" class="form-control admin-input text-white">
                </div>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Descripción Destinos</label>
                <textarea v-model="homeForm.destinations.description" class="form-control admin-input text-white" rows="2"></textarea>
              </div>
              <div class="p-3 rounded-3 admin-sub-card">
                <span class="small text-accent fw-bold d-block mb-2">Banner "Explora el Catálogo Completo"</span>
                <div class="row g-2">
                  <div class="col-sm-4">
                    <label class="form-label small fw-bold text-white">Badge Banner</label>
                    <input v-model="homeForm.destinations.ctaBadge" type="text" class="form-control form-control-sm admin-input text-white">
                  </div>
                  <div class="col-sm-8">
                    <label class="form-label small fw-bold text-white">Título Banner CTA</label>
                    <input v-model="homeForm.destinations.ctaTitle" type="text" class="form-control form-control-sm admin-input text-white">
                  </div>
                  <div class="col-12">
                    <label class="form-label small fw-bold text-white">Descripción Banner CTA</label>
                    <input v-model="homeForm.destinations.ctaDescription" type="text" class="form-control form-control-sm admin-input text-white">
                  </div>
                  <div class="col-12">
                    <label class="form-label small fw-bold text-white">Texto Botón CTA</label>
                    <input v-model="homeForm.destinations.ctaButtonText" type="text" class="form-control form-control-sm admin-input text-white">
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 4. Paquetes, Galería & Reseñas TripAdvisor -->
          <div class="col-lg-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-box-seam me-2"></i>Encabezados de Paquetes, Galería & Reseñas
              </h4>
              <div class="p-3 rounded-3 admin-sub-card mb-3">
                <span class="small text-accent fw-bold d-block mb-2">Sección Paquetes & Expediciones</span>
                <div class="row g-2">
                  <div class="col-sm-4">
                    <input v-model="homeForm.packagesSection.badge" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Badge">
                  </div>
                  <div class="col-sm-8">
                    <input v-model="homeForm.packagesSection.title" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Título">
                  </div>
                  <div class="col-12">
                    <input v-model="homeForm.packagesSection.description" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Descripción">
                  </div>
                </div>
              </div>

              <div class="p-3 rounded-3 admin-sub-card mb-3">
                <span class="small text-accent fw-bold d-block mb-2">Sección Galería Fotográfica</span>
                <div class="row g-2">
                  <div class="col-sm-4">
                    <input v-model="homeForm.gallerySection.badge" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Badge">
                  </div>
                  <div class="col-sm-8">
                    <input v-model="homeForm.gallerySection.title" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Título">
                  </div>
                  <div class="col-12">
                    <input v-model="homeForm.gallerySection.description" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Descripción">
                  </div>
                </div>
              </div>

              <div class="p-3 rounded-3 admin-sub-card">
                <span class="small text-accent fw-bold d-block mb-2">Sección Reseñas & TripAdvisor</span>
                <div class="mb-2">
                  <label class="form-label small fw-bold text-white mb-1">Título Sección Reseñas</label>
                  <input v-model="homeForm.reviews.title" type="text" class="form-control form-control-sm admin-input text-white">
                </div>
                <div class="mb-2">
                  <label class="form-label small fw-bold text-white mb-1">Descripción Sección Reseñas</label>
                  <textarea v-model="homeForm.reviews.description" class="form-control form-control-sm admin-input text-white" rows="2"></textarea>
                </div>
                <div>
                  <label class="form-label small fw-bold text-white mb-1">ID Widget Elfsight TripAdvisor</label>
                  <input v-model="homeForm.reviews.elfsightWidgetId" type="text" class="form-control form-control-sm admin-input text-white">
                </div>
              </div>
            </div>
          </div>

          <div class="col-12 text-end">
            <button type="submit" class="btn btn-accent px-5 py-3 fw-bold text-dark-mountain shadow-sm">
              <i class="bi bi-save me-2"></i>Guardar Contenidos del Inicio
            </button>
          </div>
        </form>
      </div>

      <!-- TAB PANEL: GESTIÓN DE DESTINOS WEB -->
      <div v-if="activeTab === 'destinations-mgmt'" class="tab-pane-content">
        <div class="admin-module-card p-4 rounded-4 shadow-sm">
          <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3 border-bottom border-secondary border-opacity-25 pb-3">
            <div>
              <div class="d-flex align-items-center gap-2 mb-1">
                <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-1">{{ (contentStore.content.destinations || []).length }} DESTINOS</span>
                <h3 class="h5 fw-bold mb-0 text-white">Gestor de Destinos Web</h3>
              </div>
              <p class="small text-white opacity-85 mb-0">Edita imágenes, nombres y descripciones mostrados en la grilla del Inicio y en las cabeceras del Catálogo.</p>
            </div>
            <button type="button" class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain shadow" @click="openAddDestinationModal">
              <i class="bi bi-plus-lg me-2"></i>Nuevo Destino
            </button>
          </div>

          <div class="row g-4">
            <div v-for="dest in (contentStore.content.destinations || [])" :key="dest.id" class="col-12 col-md-6 col-xl-4">
              <div class="card admin-sub-card rounded-4 shadow-sm overflow-hidden h-100 d-flex flex-column">
                <div class="position-relative" style="height: 190px;">
                  <img :src="dest.image" :alt="dest.name" class="w-100 h-100 object-fit-cover">
                  <span v-if="dest.badge || dest.tag" class="badge bg-accent text-dark-mountain position-absolute top-0 start-0 m-3 px-3 py-1 text-uppercase fw-bold" style="font-size: 0.7rem;">
                    {{ dest.badge || dest.tag }}
                  </span>
                  <span
                    class="badge position-absolute top-0 end-0 m-3 px-2 py-1 fw-semibold"
                    :class="dest.showInHome !== false ? 'bg-emerald text-white' : 'bg-dark text-white opacity-85'"
                    style="font-size: 0.7rem;"
                  >
                    {{ dest.showInHome !== false ? 'Visible en Inicio' : 'Solo Catálogo' }}
                  </span>
                </div>
                <div class="card-body p-4 d-flex flex-column justify-content-between flex-grow-1">
                  <div>
                    <h4 class="h5 fw-bold text-white mb-1">{{ dest.name }}</h4>
                    <p class="small text-accent fw-semibold mb-2">{{ dest.subtitle }}</p>
                    <p class="small text-white opacity-85 lh-sm text-truncate-2 mb-3">{{ dest.description }}</p>
                  </div>
                  <div class="d-flex gap-2 pt-3 border-top border-secondary border-opacity-25">
                    <button type="button" class="btn btn-sm btn-outline-accent w-100 fw-bold py-2" @click="openEditDestinationModal(dest)">
                      <i class="bi bi-pencil-square me-1"></i> Editar
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-danger px-3 py-2" @click="deleteDestination(dest.id)" title="Eliminar Destino">
                      <i class="bi bi-trash"></i>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB PANEL: CATÁLOGO & BANNERS (/experiencias) -->
      <div v-if="activeTab === 'listing-page'" class="tab-pane-content">
        <form @submit.prevent="saveListingContent" class="row g-4">
          <div class="col-lg-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-image-fill me-2"></i>Cabecera del Catálogo (/experiencias)
              </h4>
              <div class="mb-3 p-3 rounded-3 admin-sub-card">
                <label class="form-label small fw-bold text-white mb-2">Imagen de Fondo Cabecera (Hero Catálogo)</label>
                <div class="d-flex gap-3 align-items-center">
                  <img v-if="listingForm.heroImage" :src="listingForm.heroImage" class="rounded-3 object-fit-cover shadow flex-shrink-0" style="width: 96px; height: 64px;" alt="Listing Hero Preview">
                  <div class="flex-grow-1">
                    <input type="file" class="form-control form-control-sm mb-2 admin-input text-white" accept="image/*" @change="handleListingHeroUpload">
                    <input v-model="listingForm.heroImage" type="text" class="form-control form-control-sm admin-input text-white" placeholder="O pega URL de imagen...">
                  </div>
                </div>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Etiqueta Superior (Badge Hero)</label>
                <input v-model="listingForm.heroBadge" type="text" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Título Hero del Catálogo</label>
                <input v-model="listingForm.heroTitle" type="text" class="form-control admin-input text-white">
              </div>
              <div>
                <label class="form-label small fw-bold text-white">Subtítulo Hero del Catálogo</label>
                <textarea v-model="listingForm.heroSubtitle" class="form-control admin-input text-white" rows="2"></textarea>
              </div>
            </div>
          </div>

          <div class="col-lg-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-layout-text-sidebar-reverse me-2"></i>Encabezados & Banner Corporativo
              </h4>
              <div class="row g-2 mb-3">
                <div class="col-sm-6">
                  <label class="form-label small fw-bold text-white">Título Sección Destinos</label>
                  <input v-model="listingForm.destinationsTitle" type="text" class="form-control admin-input text-white">
                </div>
                <div class="col-sm-6">
                  <label class="form-label small fw-bold text-white">Subtítulo Sección Destinos</label>
                  <input v-model="listingForm.destinationsSubtitle" type="text" class="form-control admin-input text-white">
                </div>
                <div class="col-sm-6">
                  <label class="form-label small fw-bold text-white">Título Catálogo Tours</label>
                  <input v-model="listingForm.catalogTitle" type="text" class="form-control admin-input text-white">
                </div>
                <div class="col-sm-6">
                  <label class="form-label small fw-bold text-white">Subtítulo Catálogo Tours</label>
                  <input v-model="listingForm.catalogSubtitle" type="text" class="form-control admin-input text-white">
                </div>
              </div>

              <div class="p-3 rounded-3 admin-sub-card">
                <span class="small text-accent fw-bold d-block mb-2">Banner "Viajes a Medida & Grupos Corporativos"</span>
                <div class="row g-2">
                  <div class="col-sm-5">
                    <label class="form-label small fw-bold text-white">Badge</label>
                    <input v-model="listingForm.corporateBanner.badge" type="text" class="form-control form-control-sm admin-input text-white">
                  </div>
                  <div class="col-sm-7">
                    <label class="form-label small fw-bold text-white">Título Banner</label>
                    <input v-model="listingForm.corporateBanner.title" type="text" class="form-control form-control-sm admin-input text-white">
                  </div>
                  <div class="col-12">
                    <label class="form-label small fw-bold text-white">Descripción Banner</label>
                    <textarea v-model="listingForm.corporateBanner.description" class="form-control form-control-sm admin-input text-white" rows="2"></textarea>
                  </div>
                  <div class="col-sm-6">
                    <label class="form-label small fw-bold text-white">Texto Botón</label>
                    <input v-model="listingForm.corporateBanner.buttonText" type="text" class="form-control form-control-sm admin-input text-white">
                  </div>
                  <div class="col-sm-6">
                    <label class="form-label small fw-bold text-white">Enlace Botón (Ruta)</label>
                    <input v-model="listingForm.corporateBanner.ctaLink" type="text" class="form-control form-control-sm admin-input text-white" placeholder="/servicios/experiencias-a-medida">
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="col-12 text-end">
            <button type="submit" class="btn btn-accent px-5 py-3 fw-bold text-dark-mountain shadow-sm">
              <i class="bi bi-save me-2"></i>Guardar Contenidos de Catálogo & Destinos
            </button>
          </div>
        </form>
      </div>

      <!-- TAB PANEL: TRANSPORTE & TRASLADOS -->
      <div v-if="activeTab === 'transport-mgmt'" class="tab-pane-content">
        <div class="admin-module-card p-4 rounded-4 shadow-sm mb-4">
          <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
            <div>
              <div class="d-flex align-items-center gap-2 mb-1">
                <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-1">SECCIÓN PORTADA</span>
                <h3 class="h4 fw-bold mb-0 text-white font-serif">Transporte Exclusivo & Traslados Cordilleranos</h3>
              </div>
              <p class="small text-white opacity-85 mb-0">Gestiona los textos de cabecera, tarjetas de servicios, fotografías, características y botones de consulta por WhatsApp.</p>
            </div>
            <button class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain shadow" @click="openAddTransportModal">
              <i class="bi bi-plus-lg me-2"></i>Nuevo Servicio de Transporte
            </button>
          </div>

          <!-- 1. ENCABEZADO EDITORIAL DE LA SECCIÓN -->
          <div class="admin-sub-card p-4 rounded-4 mb-4 border border-secondary border-opacity-25">
            <h4 class="h6 fw-bold text-accent mb-3 d-flex align-items-center gap-2">
              <i class="bi bi-type-h1"></i> Encabezado Editorial de la Sección
            </h4>
            <div class="row g-3">
              <div class="col-12 col-md-4">
                <label class="form-label small fw-bold text-white mb-1">Subtítulo / Badge Superior</label>
                <input v-model="transportHeaderForm.badge" type="text" class="form-control admin-input text-white" placeholder="Ej: MOVILIDAD PRIVADA & CONFORT">
              </div>
              <div class="col-12 col-md-8">
                <label class="form-label small fw-bold text-white mb-1">Título Principal de la Sección</label>
                <input v-model="transportHeaderForm.title" type="text" class="form-control admin-input text-white" placeholder="Ej: Transporte Exclusivo & Traslados Cordilleranos">
              </div>
              <div class="col-12">
                <label class="form-label small fw-bold text-white mb-1">Descripción / Bajada</label>
                <textarea v-model="transportHeaderForm.description" rows="2" class="form-control admin-input text-white" placeholder="Describe el servicio de transporte y conectividad en Chile Central y Cordillera..."></textarea>
              </div>

              <div class="col-12 pt-3 mt-2 border-top border-secondary border-opacity-25">
                <h5 class="h6 fw-bold text-accent mb-3 d-flex align-items-center gap-2">
                  <i class="bi bi-chat-square-dots-fill"></i> Barra Cotizador Rápido ("Cotiza tu Traslado al Instante")
                </h5>
                <div class="row g-3">
                  <div class="col-12 col-md-4">
                    <label class="form-label small fw-bold text-white mb-1">Etiqueta Superior (Eyebrow)</label>
                    <input v-model="transportHeaderForm.quickQuote.eyebrow" type="text" class="form-control admin-input text-white" placeholder="RESERVA DIRECTA">
                  </div>
                  <div class="col-12 col-md-4">
                    <label class="form-label small fw-bold text-white mb-1">Título del Cotizador</label>
                    <input v-model="transportHeaderForm.quickQuote.title" type="text" class="form-control admin-input text-white" placeholder="Cotiza tu Traslado al Instante">
                  </div>
                  <div class="col-12 col-md-4">
                    <label class="form-label small fw-bold text-white mb-1">Texto del Botón</label>
                    <input v-model="transportHeaderForm.quickQuote.buttonText" type="text" class="form-control admin-input text-white" placeholder="Cotizar">
                  </div>
                  <div class="col-12">
                    <label class="form-label small fw-bold text-white mb-1">Descripción del Cotizador</label>
                    <input v-model="transportHeaderForm.quickQuote.description" type="text" class="form-control admin-input text-white">
                  </div>
                </div>
              </div>

              <div class="col-12 d-flex justify-content-end">
                <button type="button" class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain shadow" @click="saveTransportHeader">
                  <i class="bi bi-check2-circle me-1"></i> Guardar Encabezado y Cotizador
                </button>
              </div>
            </div>
          </div>

          <!-- 2. TARJETAS DE SERVICIOS -->
          <div>
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h4 class="h6 fw-bold text-accent mb-0 d-flex align-items-center gap-2">
                <i class="bi bi-grid-3x3-gap-fill"></i> Tarjetas de Servicios de Transporte ({{ (contentStore.content.home?.transport?.services || []).length }})
              </h4>
            </div>

            <div class="row g-4">
              <div 
                v-for="srv in (contentStore.content.home?.transport?.services || [])" 
                :key="srv.id" 
                class="col-12 col-md-6 col-lg-4"
              >
                <div class="card admin-sub-card rounded-4 shadow-sm overflow-hidden h-100 d-flex flex-column border border-secondary border-opacity-25">
                  <!-- Header de la tarjeta: Imagen si tiene o Icono -->
                  <div v-if="srv.imageUrl" class="position-relative overflow-hidden ratio ratio-16x9">
                    <img :src="srv.imageUrl" :alt="srv.title" class="w-100 h-100 object-fit-cover">
                    <span v-if="srv.featuredBadge" class="badge bg-accent text-dark-mountain position-absolute top-0 end-0 m-2 px-2 py-1 small fw-bold">
                      {{ srv.featuredBadge }}
                    </span>
                    <span class="badge bg-dark bg-opacity-75 text-accent position-absolute bottom-0 start-0 m-2 px-2 py-1 small fw-bold text-uppercase">
                      {{ srv.badge }}
                    </span>
                  </div>
                  <div v-else class="p-4 pb-2 d-flex justify-content-between align-items-start">
                    <div class="d-inline-flex align-items-center justify-content-center rounded-3 p-3" style="background: rgba(231, 220, 195, 0.12); border: 1px solid rgba(231, 220, 195, 0.25);">
                      <i :class="[srv.icon || 'bi-car-front-fill', 'fs-3', 'text-accent']"></i>
                    </div>
                    <div class="d-flex flex-column align-items-end gap-1">
                      <span v-if="srv.featuredBadge" class="badge bg-accent text-dark-mountain small fw-bold">
                        {{ srv.featuredBadge }}
                      </span>
                      <span class="badge bg-dark bg-opacity-75 text-accent text-uppercase small fw-bold">
                        {{ srv.badge }}
                      </span>
                    </div>
                  </div>

                  <div class="card-body p-4 d-flex flex-column justify-content-between flex-grow-1">
                    <div>
                      <h4 class="h5 fw-bold text-white mb-2">{{ srv.title }}</h4>
                      <p class="small text-white opacity-85 lh-sm mb-3">
                        {{ srv.description }}
                      </p>

                      <!-- Lista de características -->
                      <ul v-if="srv.features && srv.features.length" class="list-unstyled small text-white opacity-85 mb-3">
                        <li v-for="(feat, fIdx) in srv.features.slice(0, 3)" :key="fIdx" class="d-flex align-items-center gap-2 mb-1">
                          <i class="bi bi-check-circle-fill text-accent" style="font-size: 0.8rem;"></i>
                          <span class="text-truncate">{{ feat }}</span>
                        </li>
                        <li v-if="srv.features.length > 3" class="text-white-50" style="font-size: 0.75rem;">
                          +{{ srv.features.length - 3 }} características más
                        </li>
                      </ul>
                    </div>

                    <div class="pt-3 border-top border-secondary border-opacity-25 mt-auto">
                      <div class="d-flex justify-content-between align-items-center mb-2 small text-white-50">
                        <span>Botón: <strong class="text-accent">{{ srv.buttonText }}</strong></span>
                        <span class="badge" :class="srv.buttonStyle === 'solid' ? 'bg-accent text-dark-mountain' : 'border border-accent text-accent'">
                          {{ srv.buttonStyle === 'solid' ? 'Sólido' : 'Outline' }}
                        </span>
                      </div>
                      <div class="d-flex gap-2">
                        <button class="btn btn-sm btn-outline-accent w-100 fw-bold py-2" @click="openEditTransportModal(srv)">
                          <i class="bi bi-pencil-square me-1"></i> Editar
                        </button>
                        <button class="btn btn-sm btn-outline-danger px-3 py-2" @click="deleteTransportService(srv.id)" title="Eliminar Servicio">
                          <i class="bi bi-trash"></i>
                        </button>
                      </div>
                    </div>

                  </div>
                </div>
              </div>

              <!-- Estado vacío -->
              <div v-if="!(contentStore.content.home?.transport?.services || []).length" class="col-12">
                <div class="text-center p-5 rounded-4 admin-sub-card text-white-50">
                  <i class="bi bi-car-front fs-1 d-block mb-3 text-accent opacity-50"></i>
                  <p class="mb-3">No hay servicios de transporte configurados.</p>
                  <button class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain" @click="openAddTransportModal">
                    <i class="bi bi-plus-lg me-2"></i>Añadir Primer Servicio
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>

      <!-- TAB PANEL 4: NOSOTROS -->
      <div v-if="activeTab === 'content-about'" class="tab-pane-content">
        <form @submit.prevent="saveAboutContent" class="row g-4">
          <div class="col-md-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-image me-2"></i>Cabecera (Hero) & Historia
              </h4>
              
              <!-- Imagen de Cabecera (Hero) -->
              <div class="mb-4 p-3 rounded-3 admin-sub-card">
                <label class="form-label small fw-bold text-white mb-2">Imagen de Fondo Cabecera (Hero Nosotros)</label>
                <div class="d-flex gap-3 align-items-center mb-2">
                  <img v-if="aboutForm.heroImage" :src="aboutForm.heroImage" class="rounded-3 object-fit-cover shadow flex-shrink-0" style="width: 90px; height: 60px;" alt="Preview Hero">
                  <div class="flex-grow-1">
                    <input type="file" class="form-control form-control-sm mb-2 admin-input text-white" accept="image/*" @change="handleAboutHeroUpload">
                    <input v-model="aboutForm.heroImage" type="text" class="form-control form-control-sm admin-input text-white" placeholder="O pega URL de imagen...">
                  </div>
                </div>
              </div>

              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Título Hero Principal</label>
                <input v-model="aboutForm.heroTitle" type="text" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Subtítulo Hero</label>
                <input v-model="aboutForm.heroSubtitle" type="text" class="form-control admin-input text-white">
              </div>

              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Título Historia</label>
                <input v-model="aboutForm.historyTitle" type="text" class="form-control admin-input text-white" placeholder="Ej: Nacidos">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Subtítulo Historia</label>
                <input v-model="aboutForm.historySubtitle" type="text" class="form-control admin-input text-white" placeholder="Ej: en la Cordillera de los Andes">
              </div>

              <!-- Imagen de Historia -->
              <div class="mb-3 p-3 rounded-3 admin-sub-card">
                <label class="form-label small fw-bold text-white mb-2">Fotografía Sección Historia</label>
                <div class="d-flex gap-3 align-items-center mb-2">
                  <img v-if="aboutForm.historyImage" :src="aboutForm.historyImage" class="rounded-3 object-fit-cover shadow flex-shrink-0" style="width: 90px; height: 60px;" alt="Preview Historia">
                  <div class="flex-grow-1">
                    <input type="file" class="form-control form-control-sm mb-2 admin-input text-white" accept="image/*" @change="handleAboutHistoryUpload">
                    <input v-model="aboutForm.historyImage" type="text" class="form-control form-control-sm admin-input text-white" placeholder="O pega URL de imagen...">
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="col-md-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-feather me-2"></i>Párrafos, Misión y Visión
              </h4>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Párrafo 1 Historia</label>
                <textarea v-model="aboutForm.historyText1" class="form-control admin-input text-white" rows="3"></textarea>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Párrafo 2 Historia</label>
                <textarea v-model="aboutForm.historyText2" class="form-control admin-input text-white" rows="3"></textarea>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Nuestra Misión</label>
                <textarea v-model="aboutForm.mission" class="form-control admin-input text-white" rows="3"></textarea>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Nuestra Visión</label>
                <textarea v-model="aboutForm.vision" class="form-control admin-input text-white" rows="3"></textarea>
              </div>
            </div>
          </div>

          <!-- Sección Calidad & Estándares -->
          <div class="col-12">
            <div class="admin-module-card p-4 rounded-4 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-shield-fill-check me-2"></i>Calidad & Estándares
              </h4>
              <div class="row g-3">
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Título Calidad</label>
                  <input v-model="aboutForm.qualityTitle" type="text" class="form-control admin-input text-white">
                </div>
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Subtítulo Calidad</label>
                  <input v-model="aboutForm.qualitySubtitle" type="text" class="form-control admin-input text-white">
                </div>
                <div class="col-12">
                  <label class="form-label small fw-bold text-white">Descripción de Estándares & Seguridad</label>
                  <textarea v-model="aboutForm.qualityText" class="form-control admin-input text-white" rows="2"></textarea>
                </div>
              </div>
            </div>
          </div>

          <!-- Acreditaciones SERNATUR & Marca Chile -->
          <div class="col-12">
            <div class="admin-module-card p-4 rounded-4 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-award-fill me-2"></i>Acreditaciones & Sellos Oficiales
              </h4>
              <div class="row g-4">
                <div class="col-md-6">
                  <div class="p-4 rounded-4 admin-sub-card">
                    <h5 class="fw-bold h6 text-accent mb-3"><i class="bi bi-patch-check-fill me-2"></i>SERNATUR</h5>
                    <div class="mb-3">
                      <label class="form-label small fw-bold text-white">Texto Título</label>
                      <input v-model="aboutForm.accreditations.sernatur.text" type="text" class="form-control admin-input text-white">
                    </div>
                    <div class="mb-3">
                      <label class="form-label small fw-bold text-white">Subtexto</label>
                      <input v-model="aboutForm.accreditations.sernatur.subtext" type="text" class="form-control admin-input text-white">
                    </div>
                    <div>
                      <label class="form-label small fw-bold text-white">Imagen URL / Path</label>
                      <input v-model="aboutForm.accreditations.sernatur.imageUrl" type="text" class="form-control admin-input text-white">
                    </div>
                  </div>
                </div>

                <div class="col-md-6">
                  <div class="p-4 rounded-4 admin-sub-card">
                    <h5 class="fw-bold h6 text-accent mb-3"><i class="bi bi-flag-fill me-2"></i>MARCA CHILE</h5>
                    <div class="mb-3">
                      <label class="form-label small fw-bold text-white">Texto Título</label>
                      <input v-model="aboutForm.accreditations.marcaChile.text" type="text" class="form-control admin-input text-white">
                    </div>
                    <div class="mb-3">
                      <label class="form-label small fw-bold text-white">Subtexto</label>
                      <input v-model="aboutForm.accreditations.marcaChile.subtext" type="text" class="form-control admin-input text-white">
                    </div>
                    <div>
                      <label class="form-label small fw-bold text-white">Imagen URL / Path</label>
                      <input v-model="aboutForm.accreditations.marcaChile.imageUrl" type="text" class="form-control admin-input text-white">
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="col-12 text-end">
            <button type="submit" class="btn btn-accent px-5 py-3 fw-bold text-dark-mountain shadow-sm">
              <i class="bi bi-save me-2"></i>Guardar Cambios de Nosotros
            </button>
          </div>
        </form>
      </div>

      <!-- TAB PANEL 5: ADVISORS / EQUIPO -->
      <div v-if="activeTab === 'advisors'" class="tab-pane-content">
        <div class="admin-module-card p-4 rounded-4 shadow-sm">
          <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
            <div>
              <h3 class="h5 fw-bold mb-1 text-white">Gestor de Equipo & Asesores ({{ contentStore.content.about.advisors.length }})</h3>
              <p class="small text-white opacity-85 mb-0">Administra los profesionales que componen el equipo y consejo asesor de Wamani.</p>
            </div>
            <button class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain" @click="openAddAdvisorModal">
              <i class="bi bi-plus-lg me-2"></i>Añadir Integrante
            </button>
          </div>

          <!-- Título y subtítulo de la sección Advisors -->
          <div class="row g-3 mb-4 p-4 admin-sub-card rounded-4 align-items-end">
            <div class="col-md-5">
              <label class="form-label small fw-bold text-white">Título de la Sección Advisors</label>
              <input v-model="aboutForm.advisorsTitle" type="text" class="form-control admin-input text-white" placeholder="Nuestro Equipo & Asesores">
            </div>
            <div class="col-md-5">
              <label class="form-label small fw-bold text-white">Subtítulo de la Sección Advisors</label>
              <input v-model="aboutForm.advisorsSubtitle" type="text" class="form-control admin-input text-white" placeholder="Profesionales apasionados...">
            </div>
            <div class="col-md-2 d-grid">
              <button type="button" class="btn btn-outline-accent fw-bold py-2" @click="saveAboutContent">
                <i class="bi bi-save me-1"></i> Guardar
              </button>
            </div>
          </div>

          <div class="row g-4">
            <div v-for="adv in contentStore.content.about.advisors" :key="adv.id" class="col-12 col-md-6 col-lg-4">
              <div class="card admin-sub-card rounded-4 shadow-sm p-4 h-100 d-flex flex-column justify-content-between">
                <div>
                  <div class="d-flex gap-3 align-items-center mb-3">
                    <img :src="adv.image" :alt="adv.name" class="rounded-circle object-fit-cover flex-shrink-0 shadow" style="width: 75px; height: 75px; border: 2px solid #E7DCC3; object-position: center 20%;">
                    <div>
                      <h4 class="h5 fw-bold text-white mb-1">{{ adv.name }}</h4>
                      <span class="badge bg-accent text-dark-mountain fw-bold px-2 py-1" style="font-size: 0.72rem;">{{ adv.role }}</span>
                    </div>
                  </div>
                  <p class="small text-white opacity-90 mb-3 lh-base">{{ adv.bio }}</p>
                </div>
                <div class="d-flex gap-2 pt-3 border-top border-secondary border-opacity-25">
                  <button class="btn btn-sm btn-outline-accent w-100 fw-bold" @click="openEditAdvisorModal(adv)">
                    <i class="bi bi-pencil-square me-1"></i> Editar
                  </button>
                  <button class="btn btn-sm btn-outline-danger px-3" @click="deleteAdvisor(adv.id)" title="Eliminar Integrante">
                    <i class="bi bi-trash"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB PANEL 6: CONTACTO & REDES -->
      <div v-if="activeTab === 'contact'" class="tab-pane-content">
        <form @submit.prevent="saveContactContent" class="row g-4">
          <div class="col-md-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-telephone-inbound-fill me-2"></i>Información de Contacto Directo
              </h4>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Teléfono Visible</label>
                <input v-model="contactForm.phone" type="text" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Número WhatsApp (sin espacios ni +)</label>
                <input v-model="contactForm.whatsappNumber" type="text" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Mensaje Predeterminado WhatsApp</label>
                <input v-model="contactForm.whatsappMessage" type="text" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Correo Electrónico</label>
                <input v-model="contactForm.email" type="email" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Dirección Física de Oficina</label>
                <input v-model="contactForm.address" type="text" class="form-control admin-input text-white">
              </div>
            </div>
          </div>

          <div class="col-md-6">
            <div class="admin-module-card p-4 rounded-4 h-100 shadow-sm">
              <h4 class="h6 text-accent fw-bold text-uppercase tracking-wider mb-3">
                <i class="bi bi-share-fill me-2"></i>Redes Sociales, Footer & Barra Móvil
              </h4>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">URL Instagram</label>
                <input v-model="contactForm.instagramUrl" type="url" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">URL TripAdvisor</label>
                <input v-model="contactForm.tripadvisorUrl" type="url" class="form-control admin-input text-white">
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Descripción de Marca en el Footer</label>
                <textarea v-model="footerForm.brandDescription" class="form-control admin-input text-white" rows="2"></textarea>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-white">Línea de Operación / Cobertura (Footer)</label>
                <input v-model="footerForm.operationTagline" type="text" class="form-control admin-input text-white">
              </div>
              <div>
                <label class="form-label small fw-bold text-white">Texto Barra Móvil Inferior</label>
                <input v-model="footerForm.mobileTagline" type="text" class="form-control admin-input text-white">
              </div>
            </div>
          </div>

          <div class="col-12 text-end">
            <button type="submit" class="btn btn-accent px-5 py-3 fw-bold text-dark-mountain shadow-sm">
              <i class="bi bi-save me-2"></i>Guardar Contacto, Redes y Footer
            </button>
          </div>
        </form>
      </div>

      <!-- TAB PANEL 7: CRM -->
      <div v-if="activeTab === 'crm'" class="tab-pane-content">
        <!-- METRICAS KPI -->
        <div class="row g-4 mb-4">
          <div class="col-md-4">
            <div class="card admin-kpi-card rounded-4 p-4 text-center h-100 d-flex flex-column justify-content-center shadow-sm">
              <h5 class="text-white opacity-85 small fw-bold text-uppercase mb-2"><i class="bi bi-cash-stack me-2 text-accent"></i>Ingresos Confirmados</h5>
              <h3 class="fw-bold text-accent mb-0 display-6">{{ formatPrice(totalRevenue) }}</h3>
            </div>
          </div>
          <div class="col-md-4">
            <div class="card admin-kpi-card rounded-4 p-4 text-center h-100 d-flex flex-column justify-content-center shadow-sm">
              <h5 class="text-white opacity-85 small fw-bold text-uppercase mb-2"><i class="bi bi-hourglass-split me-2 text-amber"></i>Reservas Pendientes</h5>
              <h3 class="fw-bold text-amber mb-0 display-6">{{ pendingBookingsCount }}</h3>
            </div>
          </div>
          <div class="col-md-4">
            <div class="card admin-kpi-card rounded-4 p-4 text-center h-100 d-flex flex-column justify-content-center shadow-sm">
              <h5 class="text-white opacity-85 small fw-bold text-uppercase mb-2"><i class="bi bi-people-fill me-2 text-info"></i>Total Pasajeros</h5>
              <h3 class="fw-bold text-info mb-0 display-6">{{ totalPax }}</h3>
            </div>
          </div>
        </div>

        <div class="admin-module-card p-4 rounded-4 shadow-sm">
          <div class="d-flex flex-column flex-lg-row justify-content-between align-items-lg-center mb-4 gap-3">
            <div>
              <h3 class="h5 fw-bold mb-1 text-white">CRM / Control de Reservas ({{ allCrmBookings.length }})</h3>
              <p class="small text-white opacity-85 mb-0">Gestión de prospectos WhatsApp, ventas Webpay y nómina oficial de pasajeros.</p>
            </div>
            
            <div class="d-flex flex-wrap gap-2 align-items-center">
              <input v-model="crmSearchQuery" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Buscar cliente, RUT u orden..." style="min-width: 200px;">
              <select v-model="crmStatusFilter" class="form-select form-select-sm admin-input text-white" style="min-width: 160px;">
                <option value="all">Todos los estados</option>
                <option value="pending">Pendientes</option>
                <option value="confirmed">Confirmados</option>
                <option value="cancelled">Cancelados</option>
              </select>
              <button class="btn btn-outline-accent btn-sm px-3 fw-bold text-nowrap d-flex align-items-center" @click="exportCrmToCsv" title="Descargar todas las reservas con nómina de pasajeros en CSV">
                <i class="bi bi-file-earmark-excel me-1"></i> Exportar CSV
              </button>
              <button class="btn btn-accent btn-sm px-3 fw-bold text-dark-mountain text-nowrap d-flex align-items-center" @click="openAddCrmModal">
                <i class="bi bi-plus-circle-fill me-1"></i> Venta Manual
              </button>
            </div>
          </div>

          <div class="table-responsive">
            <table class="table table-hover align-middle admin-table mb-0">
              <thead>
                <tr>
                  <th scope="col">Orden / Cliente</th>
                  <th scope="col">Experiencia / Tour</th>
                  <th scope="col" style="width: 120px;">Fecha</th>
                  <th scope="col" style="width: 70px;" class="text-center">Pax</th>
                  <th scope="col" style="width: 130px;">Total</th>
                  <th scope="col" style="width: 150px;">Canal / Pago</th>
                  <th scope="col" style="width: 140px;">Estado</th>
                  <th scope="col" class="text-end" style="width: 110px;">Acciones</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="b in filteredBookings" :key="b.id">
                  <td>
                    <div class="d-flex align-items-center gap-2 mb-1">
                      <span class="badge bg-dark text-accent border border-secondary border-opacity-25 font-monospace" style="font-size: 0.72rem;">{{ b.buyOrder }}</span>
                      <span v-if="b.customerRut && b.customerRut !== 'N/A'" class="badge bg-dark bg-opacity-50 text-white border border-secondary border-opacity-25" style="font-size: 0.7rem;">{{ b.customerRut }}</span>
                    </div>
                    <div class="fw-bold text-white fs-6">{{ b.customerName }}</div>
                    <div class="small text-white opacity-75" style="font-size: 0.78rem;">
                      <i class="bi bi-envelope me-1 text-accent"></i>{{ b.customerEmail }} | 
                      <i class="bi bi-telephone ms-1 me-1 text-accent"></i>{{ b.customerPhone }}
                    </div>
                    <div v-if="b.notes" class="small text-warning mt-1" style="font-size: 0.72rem;">
                      <i class="bi bi-chat-text-fill me-1"></i>{{ b.notes }}
                    </div>
                  </td>
                  <td>
                    <div class="fw-semibold text-white mb-1">{{ b.experienceTitle }}</div>
                    <div v-if="b.passengers && b.passengers.length > 0" class="badge bg-info bg-opacity-25 text-info border border-info border-opacity-25" style="font-size: 0.68rem;">
                      <i class="bi bi-people-fill me-1"></i>{{ b.passengers.length }} en nómina
                    </div>
                  </td>
                  <td class="text-white opacity-90 font-monospace">{{ b.bookingDate }}</td>
                  <td class="text-center font-monospace fw-bold text-white fs-6">{{ b.pax }}</td>
                  <td class="fw-bold text-accent font-monospace fs-6">{{ formatPrice(b.totalPrice) }}</td>
                  <td>
                    <div v-if="b.paymentMethod === 'webpay'" class="d-flex flex-column">
                      <span class="badge bg-primary text-white p-1 fw-bold text-uppercase" style="font-size: 0.7rem;"><i class="bi bi-credit-card-2-front-fill me-1"></i>Webpay Plus</span>
                      <span v-if="b.authorizationCode" class="small text-accent font-monospace mt-1" style="font-size: 0.68rem;">Auth: {{ b.authorizationCode }}</span>
                    </div>
                    <div v-else-if="b.paymentMethod === 'whatsapp'" class="d-flex flex-column">
                      <span class="badge text-white p-1 fw-bold text-uppercase" style="font-size: 0.7rem; background-color: #25D366;"><i class="bi bi-whatsapp me-1"></i>WhatsApp Lead</span>
                    </div>
                    <div v-else-if="b.paymentMethod === 'transfer'" class="d-flex flex-column">
                      <span class="badge bg-teal text-white p-1 fw-bold text-uppercase" style="font-size: 0.7rem; background-color: #0d9488;"><i class="bi bi-bank me-1"></i>Transferencia</span>
                    </div>
                    <div v-else class="d-flex flex-column">
                      <span class="badge bg-secondary text-white p-1 fw-bold text-uppercase" style="font-size: 0.7rem;"><i class="bi bi-person-fill me-1"></i>Venta Manual</span>
                    </div>
                  </td>
                  <td>
                    <select 
                      v-model="b.status" 
                      @change="updateBookingStatus(b.id, b.status)"
                      class="form-select form-select-sm fw-bold border-0 text-center" 
                      :class="{
                        'bg-amber text-white': b.status === 'pending',
                        'bg-emerald text-white': b.status === 'confirmed',
                        'bg-rose text-white': b.status === 'cancelled'
                      }"
                    >
                      <option value="pending">Pendiente</option>
                      <option value="confirmed">Confirmado</option>
                      <option value="cancelled">Cancelado</option>
                    </select>
                  </td>
                  <td class="text-end">
                    <button class="btn btn-sm btn-outline-accent px-2 py-1 me-1" @click="openBookingDetailsModal(b)" title="Ver Ficha y Nómina de Pasajeros">
                      <i class="bi bi-card-checklist"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger px-2 py-1" @click="deleteBooking(b.id)" title="Eliminar Registro">
                      <i class="bi bi-trash"></i>
                    </button>
                  </td>
                </tr>
                <tr v-if="filteredBookings.length === 0">
                  <td colspan="8" class="text-center py-5 text-white opacity-75">
                    <i class="bi bi-inbox fs-2 d-block mb-2 text-accent"></i>
                    No hay reservas registradas coincidentes en el CRM.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB PANEL: PROMOCIONES Y DESCUENTOS -->
      <div v-if="activeTab === 'promotions'" class="tab-pane-content">
        <div class="admin-module-card p-4 rounded-4 shadow-sm">
          <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
            <div>
              <h3 class="h5 fw-bold mb-1 text-white">Códigos de Descuento ({{ contentStore.discountCodes.length }})</h3>
              <p class="small text-white opacity-85 mb-0">Crea códigos promocionales para aplicar rebajas en el carrito de compras.</p>
            </div>
            <button class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain" @click="openAddDiscountModal">
              <i class="bi bi-plus-lg me-2"></i>Nuevo Código
            </button>
          </div>

          <div class="table-responsive">
            <table class="table table-hover align-middle admin-table mb-0">
              <thead>
                <tr>
                  <th scope="col">Código</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Valor</th>
                  <th scope="col" style="width: 120px;" class="text-center">Estado</th>
                  <th scope="col" class="text-end" style="width: 150px;">Acciones</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="discount in contentStore.discountCodes" :key="discount.id">
                  <td>
                    <span class="badge bg-dark text-accent border border-secondary border-opacity-25 font-monospace fs-6 px-3 py-2">
                      {{ discount.code }}
                    </span>
                  </td>
                  <td>
                    <span class="text-white">
                      <i class="bi me-2 text-accent" :class="discount.type === 'percentage' ? 'bi-percent' : 'bi-currency-dollar'"></i>
                      {{ discount.type === 'percentage' ? 'Porcentaje' : 'Monto Fijo' }}
                    </span>
                  </td>
                  <td class="fw-bold text-accent fs-6">
                    {{ discount.type === 'percentage' ? discount.value + '%' : formatPrice(discount.value) }}
                  </td>
                  <td class="text-center">
                    <button 
                      class="btn btn-sm w-100 fw-bold border-0" 
                      :class="discount.isActive ? 'btn-outline-success text-success bg-success bg-opacity-10' : 'btn-outline-secondary text-secondary bg-secondary bg-opacity-10'"
                      @click="toggleDiscountStatus(discount.id, discount.isActive)"
                      :title="discount.isActive ? 'Desactivar' : 'Activar'"
                    >
                      <i class="bi me-1" :class="discount.isActive ? 'bi-check-circle-fill' : 'bi-dash-circle-fill'"></i>
                      {{ discount.isActive ? 'Activo' : 'Inactivo' }}
                    </button>
                  </td>
                  <td class="text-end">
                    <button class="btn btn-sm btn-outline-accent me-1 px-2 py-1" @click="openEditDiscountModal(discount)" title="Editar Código">
                      <i class="bi bi-pencil-square"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger px-2 py-1" @click="deleteDiscount(discount.id)" title="Eliminar Código">
                      <i class="bi bi-trash"></i>
                    </button>
                  </td>
                </tr>
                <tr v-if="contentStore.discountCodes.length === 0">
                  <td colspan="5" class="text-center py-5 text-white opacity-75">
                    <i class="bi bi-tags fs-2 d-block mb-2 text-accent"></i>
                    No hay códigos de descuento creados.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB PANEL: GESTIÓN DE PAQUETES Y COMBOS DE TOURS -->
      <div v-if="activeTab === 'packages'" class="tab-pane-content">
        <div class="admin-module-card p-4 rounded-4 shadow-sm">
          <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
            <div>
              <h3 class="h5 fw-bold mb-1 text-white">
                <i class="bi bi-box-seam me-2 text-accent"></i>
                Paquetes de Tours & Combos Multitour ({{ contentStore.tourPackages.length }})
              </h3>
              <p class="small text-white opacity-85 mb-0">
                Arma combos de 2 o más experiencias y asígnales descuentos porcentuales o montos fijos para el inicio.
              </p>
            </div>
            <button class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain d-flex align-items-center gap-2" @click="openAddPackageModal">
              <i class="bi bi-plus-lg"></i> Nuevo Paquete
            </button>
          </div>

          <div class="table-responsive">
            <table class="table table-hover align-middle admin-table mb-0">
              <thead>
                <tr>
                  <th scope="col" style="width: 80px;">Portada</th>
                  <th scope="col">Título del Paquete</th>
                  <th scope="col">Tours Incluidos</th>
                  <th scope="col">Valor Normal</th>
                  <th scope="col">Precio Combo</th>
                  <th scope="col" style="width: 120px;" class="text-center">Estado</th>
                  <th scope="col" class="text-end" style="width: 140px;">Acciones</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="pkg in contentStore.tourPackages" :key="pkg.id">
                  <td>
                    <img 
                      :src="pkg.imageUrl" 
                      alt="Cover" 
                      class="rounded-3 object-fit-cover shadow-sm border border-secondary border-opacity-25" 
                      style="width: 65px; height: 50px;"
                    >
                  </td>
                  <td>
                    <div class="fw-bold text-white fs-6 mb-1">{{ pkg.title }}</div>
                    <div class="d-flex align-items-center gap-2">
                      <span v-if="pkg.badgeText" class="badge bg-accent text-dark-mountain fw-bold" style="font-size: 0.68rem;">
                        {{ pkg.badgeText }}
                      </span>
                      <span class="small text-white opacity-75 text-truncate" style="max-width: 280px; font-size: 0.78rem;">
                        {{ pkg.description }}
                      </span>
                    </div>
                  </td>
                  <td>
                    <div class="d-flex flex-column gap-1">
                      <span class="badge bg-dark text-accent border border-secondary border-opacity-25 align-self-start" style="font-size: 0.72rem;">
                        {{ pkg.includedTourIds.length }} experiencias
                      </span>
                      <div class="small text-white opacity-75" style="font-size: 0.75rem;">
                        {{ pkg.includedTourIds.map(id => contentStore.experiences.find(e => e.id === id)?.title || id).join(' + ') }}
                      </div>
                    </div>
                  </td>
                  <td>
                    <span class="text-white opacity-50 text-decoration-line-through small">
                      {{ formatPrice(pkg.originalPrice) }}
                    </span>
                  </td>
                  <td>
                    <div class="fw-bold text-accent fs-6">{{ formatPrice(pkg.bundlePrice) }}</div>
                    <span v-if="pkg.originalPrice > pkg.bundlePrice" class="badge bg-success bg-opacity-25 text-success small" style="font-size: 0.68rem;">
                      -{{ formatPrice(pkg.originalPrice - pkg.bundlePrice) }}
                    </span>
                  </td>
                  <td class="text-center">
                    <button 
                      class="btn btn-sm w-100 fw-bold border-0" 
                      :class="pkg.isActive ? 'btn-outline-success text-success bg-success bg-opacity-10' : 'btn-outline-secondary text-secondary bg-secondary bg-opacity-10'"
                      @click="togglePackageStatus(pkg.id, pkg.isActive)"
                      :title="pkg.isActive ? 'Desactivar de la portada' : 'Publicar en la portada'"
                    >
                      <i class="bi me-1" :class="pkg.isActive ? 'bi-check-circle-fill' : 'bi-dash-circle-fill'"></i>
                      {{ pkg.isActive ? 'Publicado' : 'Oculto' }}
                    </button>
                  </td>
                  <td class="text-end">
                    <button class="btn btn-sm btn-outline-accent me-1 px-2 py-1" @click="openEditPackageModal(pkg)" title="Editar Paquete">
                      <i class="bi bi-pencil-square"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger px-2 py-1" @click="deletePackage(pkg.id)" title="Eliminar Paquete">
                      <i class="bi bi-trash"></i>
                    </button>
                  </td>
                </tr>
                <tr v-if="contentStore.tourPackages.length === 0">
                  <td colspan="7" class="text-center py-5 text-white opacity-75">
                    <i class="bi bi-box-seam fs-2 d-block mb-2 text-accent"></i>
                    No has creado ningún paquete promocional aún. Haz clic en "Nuevo Paquete" para armar el primero.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB PANEL 8: PASARELA DE PAGO, TRANSFERENCIAS & CIBERSEGURIDAD -->
      <div v-if="activeTab === 'gateway'" class="tab-pane-content">
        <form @submit.prevent="saveGatewayContent" class="row g-4">
          
          <!-- 1. TRANSBANK WEBPAY PLUS -->
          <div class="col-12 col-lg-6">
            <div class="admin-module-card p-4 rounded-4 shadow-sm h-100">
              <div class="d-flex justify-content-between align-items-center mb-3">
                <div class="d-flex align-items-center gap-2">
                  <span class="p-2 rounded-circle bg-primary bg-opacity-25 text-accent d-flex align-items-center justify-content-center" style="width: 40px; height: 40px;">
                    <i class="bi bi-credit-card-2-front-fill fs-5"></i>
                  </span>
                  <div>
                    <h3 class="h5 fw-bold mb-0 text-white">Transbank Webpay Plus</h3>
                    <span class="small text-white opacity-75">Pasarela de pago automática con tarjetas de crédito/débito</span>
                  </div>
                </div>
                <div class="form-check form-switch">
                  <input v-model="gatewayForm.transbank.isEnabled" class="form-check-input" type="checkbox" role="switch" id="tbkSwitch">
                </div>
              </div>

              <div class="p-3 rounded-3 mb-3" style="background-color: #0D5B57; border: 1px solid rgba(231, 220, 195, 0.25);">
                <div class="mb-3">
                  <label class="form-label small fw-bold text-white mb-1">Ambiente de Operación</label>
                  <select v-model="gatewayForm.transbank.environment" class="form-select admin-input text-white fw-bold">
                    <option value="INTEGRATION">🧪 Integración (Sandbox de Pruebas Oficial Transbank)</option>
                    <option value="PRODUCTION">🔒 Producción (Ventas Reales con Contrato Transbank)</option>
                  </select>
                  <span class="small text-white opacity-75 d-block mt-1" style="font-size: 0.75rem;">
                    {{ gatewayForm.transbank.environment === 'INTEGRATION' ? 'En modo Integración se aceptan tarjetas de prueba de Transbank sin cargos reales.' : 'En modo Producción se procesan cargos bancarios reales a los clientes.' }}
                  </span>
                </div>

                <div class="p-3 rounded-3" style="background-color: #083D39; border: 1px solid rgba(231, 220, 195, 0.25);">
                  <div class="d-flex align-items-center gap-2 text-accent small fw-bold mb-1">
                    <i class="bi bi-shield-lock-fill"></i>
                    <span>Credenciales aisladas exclusivamente en el servidor</span>
                  </div>
                  <p class="small text-white opacity-85 mb-0" style="font-size: 0.78rem;">
                    Por seguridad PCI y protección de llaves privadas, <code>TRANSBANK_COMMERCE_CODE</code> y <code>TRANSBANK_API_KEY</code> se gestionan únicamente mediante variables de entorno en Vercel/servidor y nunca se almacenan ni exponen en el navegador.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <!-- 2. TRANSFERENCIA BANCARIA DIRECTA -->
          <div class="col-12 col-lg-6">
            <div class="admin-module-card p-4 rounded-4 shadow-sm h-100">
              <div class="d-flex justify-content-between align-items-center mb-3">
                <div class="d-flex align-items-center gap-2">
                  <span class="p-2 rounded-circle bg-teal bg-opacity-25 text-accent d-flex align-items-center justify-content-center" style="width: 40px; height: 40px; background-color: rgba(20, 126, 121, 0.25);">
                    <i class="bi bi-bank fs-5"></i>
                  </span>
                  <div>
                    <h3 class="h5 fw-bold mb-0 text-white">Transferencia Bancaria</h3>
                    <span class="small text-white opacity-75">Datos bancarios visibles en el Checkout para pago manual</span>
                  </div>
                </div>
                <div class="form-check form-switch">
                  <input v-model="gatewayForm.bankTransfer.isEnabled" class="form-check-input" type="checkbox" role="switch" id="transferSwitch">
                </div>
              </div>

              <div class="p-3 rounded-3" style="background-color: #0D5B57; border: 1px solid rgba(231, 220, 195, 0.25);">
                <div class="row g-2 mb-2">
                  <div class="col-sm-6">
                    <label class="form-label small fw-bold text-white mb-1">Banco</label>
                    <input v-model="gatewayForm.bankTransfer.bankName" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Banco Santander Chile">
                  </div>
                  <div class="col-sm-6">
                    <label class="form-label small fw-bold text-white mb-1">Tipo de Cuenta</label>
                    <input v-model="gatewayForm.bankTransfer.accountType" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Cuenta Corriente">
                  </div>
                  <div class="col-sm-6">
                    <label class="form-label small fw-bold text-white mb-1">N° de Cuenta</label>
                    <input v-model="gatewayForm.bankTransfer.accountNumber" type="text" class="form-control form-control-sm admin-input text-white font-monospace" placeholder="89-01234-5">
                  </div>
                  <div class="col-sm-6">
                    <label class="form-label small fw-bold text-white mb-1">RUT Empresa</label>
                    <input v-model="gatewayForm.bankTransfer.accountRut" type="text" class="form-control form-control-sm admin-input text-white font-monospace" placeholder="77.890.123-4">
                  </div>
                  <div class="col-12">
                    <label class="form-label small fw-bold text-white mb-1">Titular / Razón Social</label>
                    <input v-model="gatewayForm.bankTransfer.accountHolder" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Wamani SpA">
                  </div>
                  <div class="col-12">
                    <label class="form-label small fw-bold text-white mb-1">Email para Comprobantes</label>
                    <input v-model="gatewayForm.bankTransfer.notificationEmail" type="email" class="form-control form-control-sm admin-input text-white" placeholder="pagos@wamani.cl">
                  </div>
                  <div class="col-12">
                    <label class="form-label small fw-bold text-white mb-1">Instrucciones Adicionales</label>
                    <textarea v-model="gatewayForm.bankTransfer.instructions" class="form-control form-control-sm admin-input text-white" rows="2"></textarea>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 3. CORREOS TRANSACCIONALES Y CIBERSEGURIDAD EN VIVO -->
          <div class="col-12">
            <div class="admin-module-card p-4 rounded-4 shadow-sm">
              <div class="row g-4">
                
                <!-- Notificaciones por Email -->
                <div class="col-md-6">
                  <h4 class="h6 fw-bold text-white mb-3 d-flex align-items-center gap-2">
                    <i class="bi bi-envelope-check-fill text-accent fs-5"></i>
                    Notificaciones Automáticas por Correo
                  </h4>
                  <div class="p-3 rounded-3" style="background-color: #0D5B57; border: 1px solid rgba(231, 220, 195, 0.25);">
                    <div class="mb-3">
                      <label class="form-label small fw-bold text-white mb-1">Email Administrador (Recibe copia de cada reserva)</label>
                      <input v-model="gatewayForm.emailNotifications.adminEmail" type="email" class="form-control admin-input text-white" placeholder="reservas@wamani.cl">
                    </div>
                    <div class="form-check form-switch mb-2">
                      <input v-model="gatewayForm.emailNotifications.sendVoucherToCustomer" class="form-check-input" type="checkbox" id="emailCustSwitch">
                      <label class="form-check-label small text-white fw-semibold" for="emailCustSwitch">
                        Enviar Voucher oficial en PDF/HTML al cliente automáticamente tras el pago
                      </label>
                    </div>
                    <span class="small text-white opacity-75" style="font-size: 0.75rem;">
                      <i class="bi bi-info-circle text-accent me-1"></i>
                      Configura las credenciales SMTP en el archivo <code>server/.env</code> para habilitar el servidor de correo en producción.
                    </span>
                  </div>
                </div>

                <!-- Checklist de Ciberseguridad -->
                <div class="col-md-6">
                  <h4 class="h6 fw-bold text-white mb-3 d-flex align-items-center gap-2">
                    <i class="bi bi-shield-lock-fill text-accent fs-5"></i>
                    Estado de Ciberseguridad del Sistema
                  </h4>
                  <div class="p-3 rounded-3" style="background-color: #0D5B57; border: 1px solid rgba(231, 220, 195, 0.25);">
                    <ul class="list-unstyled mb-0 d-flex flex-column gap-2 small">
                      <li class="d-flex align-items-center justify-content-between text-white pb-2 border-bottom border-secondary border-opacity-25">
                        <span><i class="bi bi-check-circle-fill text-success me-2"></i>Cumplimiento PCI-DSS</span>
                        <span class="badge bg-success">Activo (Sin retención de CVV)</span>
                      </li>
                      <li class="d-flex align-items-center justify-content-between text-white pb-2 border-bottom border-secondary border-opacity-25">
                        <span><i class="bi bi-check-circle-fill text-success me-2"></i>Autenticación y RLS</span>
                        <span class="badge bg-success">Supabase Auth JWT + RLS</span>
                      </li>
                      <li class="d-flex align-items-center justify-content-between text-white pb-2 border-bottom border-secondary border-opacity-25">
                        <span><i class="bi bi-check-circle-fill text-success me-2"></i>Cabeceras HTTP HSTS / CSP</span>
                        <span class="badge bg-accent text-dark-mountain fw-bold">Configuradas (Nginx/Vercel)</span>
                      </li>
                      <li class="d-flex align-items-center justify-content-between text-white">
                        <span><i class="bi bi-check-circle-fill text-success me-2"></i>Cálculo de Precios e Idempotencia</span>
                        <span class="badge bg-success">Server-Side Verificado</span>
                      </li>
                    </ul>
                  </div>
                </div>

              </div>

              <div class="text-end border-top border-secondary border-opacity-25 pt-3 mt-4">
                <button type="submit" class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain">
                  <i class="bi bi-save2-fill me-2"></i>Guardar Ajustes de Pasarela
                </button>
              </div>
            </div>
          </div>

        </form>
      </div>

    <!-- TAB PANEL 9: INFORMACIÓN LEGAL, RAZÓN SOCIAL & SERNATUR -->
    <div v-if="activeTab === 'legal'" class="tab-pane-content">
      <div class="admin-module-card p-4 rounded-4 shadow-sm">
        <form @submit.prevent="saveLegalContent" class="row g-4">
          <!-- Bloque Identificación Corporativa -->
          <div class="col-12">
            <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 pb-3 border-bottom border-secondary border-opacity-25 gap-3">
              <div>
                <span class="badge bg-accent text-dark-mountain px-3 py-1 mb-2 fw-bold text-uppercase" style="font-size: 0.72rem; letter-spacing: 0.1em;">
                  Decreto 6/2021 & Ley 19.496
                </span>
                <h3 class="h5 fw-bold text-white mb-1">
                  <i class="bi bi-building-check me-2 text-accent"></i>Información Corporativa & Prestador Oficial
                </h3>
                <p class="small text-white opacity-85 mb-0">Datos legales y tributarios mostrados en el footer, comprobantes oficiales de compra y contratos de adhesión.</p>
              </div>
              <button type="submit" class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain shadow-sm flex-shrink-0">
                <i class="bi bi-save2-fill me-2"></i>Guardar Ajustes Legales
              </button>
            </div>

            <div class="p-3 rounded-4 admin-sub-card mb-4">
              <div class="row g-3">
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Razón Social Legal de la Empresa *</label>
                  <input v-model="legalForm.businessName" type="text" class="form-control admin-input text-white" required placeholder="Wamani Turismo y Expediciones SpA">
                </div>
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">RUT Comercial de la Empresa *</label>
                  <input v-model="legalForm.rut" type="text" class="form-control admin-input text-white" required placeholder="77.890.123-4">
                </div>
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Representante Legal *</label>
                  <input v-model="legalForm.legalRepresentative" type="text" class="form-control admin-input text-white" required placeholder="Nombre del Representante">
                </div>
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Correo Oficial de Soporte y Reclamos *</label>
                  <input v-model="legalForm.supportEmail" type="email" class="form-control admin-input text-white" required placeholder="contacto@wamani.cl">
                </div>
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Domicilio Legal y Comercial *</label>
                  <input v-model="legalForm.addressLegal" type="text" class="form-control admin-input text-white" required placeholder="Av. Providencia 1234">
                </div>
                <div class="col-md-3">
                  <label class="form-label small fw-bold text-white">Ciudad / Comuna *</label>
                  <input v-model="legalForm.city" type="text" class="form-control admin-input text-white" required placeholder="Santiago / Providencia">
                </div>
                <div class="col-md-3">
                  <label class="form-label small fw-bold text-white">Región y País *</label>
                  <input v-model="legalForm.region" type="text" class="form-control admin-input text-white" required placeholder="Región Metropolitana, Chile">
                </div>
              </div>
            </div>
          </div>

          <!-- Bloque SERNATUR & Turismo Aventura -->
          <div class="col-12">
            <h4 class="h6 fw-bold text-white mb-3 d-flex align-items-center gap-2">
              <i class="bi bi-patch-check-fill text-accent fs-5"></i>
              Acreditación y Registro Oficial SERNATUR (Ley N° 20.423)
            </h4>
            <div class="p-3 rounded-4 admin-sub-card">
              <div class="row g-3">
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Número de Registro Oficial SERNATUR *</label>
                  <input v-model="legalForm.sernaturRegistry" type="text" class="form-control admin-input text-white" required placeholder="84219">
                  <span class="small text-white opacity-75 mt-1 d-block" style="font-size: 0.75rem;">
                    Identificador oficial visible en el footer, página nosotros y comprobantes de reserva.
                  </span>
                </div>
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">URL Oficial de Verificación Ciudadana SERNATUR</label>
                  <input v-model="legalForm.sernaturUrl" type="url" class="form-control admin-input text-white" required placeholder="https://serviciosturisticos.sernatur.cl/">
                </div>
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Teléfono de Asistencia y Emergencias 24/7 *</label>
                  <input v-model="legalForm.emergencyPhone" type="text" class="form-control admin-input text-white" required placeholder="+56 9 8567 3376">
                </div>
                <div class="col-md-6">
                  <label class="form-label small fw-bold text-white">Póliza de Seguro / Cobertura Turismo Aventura</label>
                  <input v-model="legalForm.insurancePolicy" type="text" class="form-control admin-input text-white" placeholder="Póliza RC & Accidentes Turísticos Vigente">
                </div>
              </div>
            </div>
          </div>

          <div class="col-12 text-end border-top border-secondary border-opacity-25 pt-3">
            <button type="submit" class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain shadow-sm">
              <i class="bi bi-save2-fill me-2"></i>Guardar Información Legal & SERNATUR
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- TAB PANEL 12: COTIZADOR OFICIAL DE SERVICIOS -->
    <div v-if="activeTab === 'quote-generator'" id="quote-generator-top" class="tab-pane-content">
      <div class="admin-module-card p-4 rounded-4 shadow-sm mb-4">
        <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3 mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <div>
            <div class="d-flex align-items-center gap-2 mb-1">
              <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-1">OFICIAL</span>
              <h3 class="h4 fw-bold mb-0 text-white font-serif">Cotizador de Servicios Wamani Experience</h3>
            </div>
            <p class="small text-white opacity-85 mb-0">Genera propuestas y presupuestos formales para clientes, empresas o grupos con descarga en PDF y envío directo.</p>
          </div>
          <div class="d-flex flex-wrap gap-2">
            <button
              type="button"
              class="btn btn-primary fw-bold d-flex align-items-center gap-2 shadow-sm"
              :disabled="isPublishingQuote"
              @click="publishInteractiveQuoteLink"
            >
              <span v-if="isPublishingQuote" class="spinner-border spinner-border-sm"></span>
              <i v-else class="bi bi-link-45deg fs-5"></i>
              <span>{{ isPublishingQuote ? 'Creando Link...' : (editingQuoteSource ? 'Guardar y Generar Nuevo Link' : 'Generar Link de Pago (Meta)') }}</span>
            </button>
            <button 
              class="btn btn-accent fw-bold text-dark-mountain d-flex align-items-center gap-2 shadow-sm" 
              :disabled="isGeneratingPdf"
              @click="downloadQuotePdf"
            >
              <span v-if="isGeneratingPdf" class="spinner-border spinner-border-sm"></span>
              <i v-else class="bi bi-file-earmark-pdf-fill fs-5"></i>
              <span>{{ isGeneratingPdf ? 'Generando PDF...' : 'Descargar PDF (1 Página)' }}</span>
            </button>
            <button 
              class="btn btn-whatsapp-custom fw-bold d-flex align-items-center gap-2 shadow-sm" 
              :disabled="isGeneratingPdf"
              @click="sendQuoteWhatsApp"
            >
              <i class="bi bi-whatsapp fs-5"></i>
              <span>Enviar por WhatsApp (con PDF)</span>
            </button>
            <button class="btn btn-outline-light fw-semibold d-flex align-items-center gap-2" @click="printQuote" title="Vista de impresión directa">
              <i class="bi bi-printer-fill"></i> Imprimir
            </button>
            <button class="btn btn-outline-light fw-semibold d-flex align-items-center gap-2" @click="sendQuoteEmail">
              <i class="bi bi-envelope-fill"></i> Por Correo
            </button>
          </div>
        </div>

        <!-- BANNER MODO EDICIÓN DE COTIZACIÓN -->
        <div
          v-if="editingQuoteSource"
          class="p-3 rounded-4 mb-4 d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2"
          style="background: rgba(245, 196, 81, 0.14); border: 1px solid rgba(245, 196, 81, 0.55);"
        >
          <div class="small text-white">
            <span class="badge fw-bold font-monospace me-2" style="background-color: #F5C451; color: #082826;">
              EDITANDO {{ editingQuoteSource.code }}
            </span>
            <span>
              Al presionar <strong>"Guardar y Generar Nuevo Link"</strong> se creará un enlace actualizado{{ editingQuoteSource.status === 'pending' ? ' y el link anterior quedará anulado' : '' }}.
            </span>
          </div>
          <button type="button" class="btn btn-sm btn-outline-light flex-shrink-0" @click="cancelEditingQuote">
            <i class="bi bi-x-lg me-1"></i>Cancelar edición
          </button>
        </div>

        <!-- BANNER LINK GENERADO PARA META / WHATSAPP -->
        <div v-if="quoteLinkError" class="alert alert-danger rounded-4 d-flex align-items-center gap-2 mb-4">
          <i class="bi bi-exclamation-triangle-fill fs-5"></i>
          <span>{{ quoteLinkError }}</span>
        </div>

        <div
          v-if="generatedQuoteLink"
          class="p-3 p-md-4 rounded-4 mb-4 d-flex flex-column flex-lg-row justify-content-between align-items-lg-center gap-3"
          style="background: rgba(231, 220, 195, 0.14); border: 1px solid rgba(231, 220, 195, 0.45);"
        >
          <div>
            <div class="d-flex align-items-center gap-2 mb-1">
              <span class="badge bg-accent text-dark-mountain fw-bold font-monospace">{{ generatedQuoteCode }}</span>
              <strong class="text-white">¡Link directo de cotización y pago Webpay listo para enviar por Meta!</strong>
            </div>
            <div class="font-monospace small text-accent text-break">{{ generatedQuoteLink }}</div>
          </div>
          <div class="d-flex flex-wrap gap-2 flex-shrink-0">
            <button type="button" class="btn btn-sm btn-accent fw-bold text-dark-mountain" @click="copyQuoteLink(generatedQuoteLink)">
              <i class="bi bi-clipboard-check me-1"></i>Copiar Link
            </button>
            <a :href="generatedQuoteLink" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-light fw-semibold">
              <i class="bi bi-box-arrow-up-right me-1"></i>Abrir Vista Cliente
            </a>
            <button type="button" class="btn btn-sm btn-whatsapp-custom fw-bold" @click="sendGeneratedLinkWhatsApp">
              <i class="bi bi-whatsapp me-1"></i>Enviar Link
            </button>
          </div>
        </div>

        <div class="row g-4">
          <!-- Columna Izquierda: Parámetros y Formulario -->
          <div class="col-12 col-xl-5">
            <div class="p-3 rounded-4 admin-sub-card mb-3">
              <h4 class="h6 fw-bold text-accent mb-3"><i class="bi bi-person-badge-fill me-2"></i>1. Datos del Cliente / Empresa</h4>
              <div class="row g-2">
                <div class="col-12">
                  <label class="form-label small fw-semibold text-white mb-1">Nombre Completo / Razón Social *</label>
                  <input v-model="quoteForm.clientName" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Ej: Marcela Gómez / Inversiones Austral SpA">
                </div>
                <div class="col-6">
                  <label class="form-label small fw-semibold text-white mb-1">RUT / DNI / Pasaporte</label>
                  <input v-model="quoteForm.clientRut" type="text" class="form-control form-control-sm admin-input text-white" placeholder="12.345.678-9">
                </div>
                <div class="col-6">
                  <label class="form-label small fw-semibold text-white mb-1">Teléfono / WhatsApp *</label>
                  <input v-model="quoteForm.clientPhone" type="text" class="form-control form-control-sm admin-input text-white" placeholder="+56 9 1234 5678">
                </div>
                <div class="col-6">
                  <label class="form-label small fw-semibold text-white mb-1">Correo Electrónico</label>
                  <input v-model="quoteForm.clientEmail" type="email" class="form-control form-control-sm admin-input text-white" placeholder="cliente@correo.com">
                </div>
                <div class="col-6">
                  <label class="form-label small fw-semibold text-white mb-1">Ciudad / País</label>
                  <input v-model="quoteForm.clientCity" type="text" class="form-control form-control-sm admin-input text-white" placeholder="Santiago, Chile">
                </div>
              </div>
            </div>

            <div class="p-3 rounded-4 admin-sub-card mb-3">
              <h4 class="h6 fw-bold text-accent mb-3"><i class="bi bi-calendar2-week-fill me-2"></i>2. Parámetros de la Actividad</h4>
              <div class="row g-2">
                <div class="col-6">
                  <label class="form-label small fw-semibold text-white mb-1">Folio Cotización</label>
                  <input v-model="quoteForm.quoteNumber" type="text" class="form-control form-control-sm admin-input text-white font-monospace">
                </div>
                <div class="col-6">
                  <label class="form-label small fw-semibold text-white mb-1">Fecha Emisión</label>
                  <input v-model="quoteForm.date" type="date" class="form-control form-control-sm admin-input text-white">
                </div>
                <div class="col-6">
                  <label class="form-label small fw-semibold text-white mb-1">Fecha de la Actividad</label>
                  <input v-model="quoteForm.activityDate" type="date" class="form-control form-control-sm admin-input text-white">
                </div>
                <div class="col-6">
                  <label class="form-label small fw-semibold text-white mb-1">Válido Hasta</label>
                  <input v-model="quoteForm.validUntil" type="date" class="form-control form-control-sm admin-input text-white">
                </div>
                <div class="col-8">
                  <label class="form-label small fw-semibold text-white mb-1">Destino Principal</label>
                  <input v-model="quoteForm.destination" type="text" class="form-control form-control-sm admin-input text-white">
                </div>
                <div class="col-4">
                  <label class="form-label small fw-semibold text-white mb-1">Total Pax</label>
                  <input v-model="quoteForm.paxTotal" type="number" min="1" class="form-control form-control-sm admin-input text-white">
                </div>

                <!-- Moneda de Cotización & Tipo de Cambio Automático Chileno -->
                <div class="col-6 mt-2">
                  <label class="form-label small fw-semibold text-accent mb-1">
                    <i class="bi bi-currency-exchange me-1"></i>Moneda de Cotización
                  </label>
                  <select
                    v-model="quoteForm.currency"
                    class="form-select form-select-sm admin-input text-white fw-semibold"
                    @change="handleQuoteCurrencyChange"
                  >
                    <option v-for="cur in quoteCurrencyOptions" :key="cur" :value="cur">
                      {{ CURRENCY_META[cur].label }}
                    </option>
                  </select>
                </div>
                <div class="col-6 mt-2">
                  <div class="d-flex justify-content-between align-items-center mb-1">
                    <label class="form-label small fw-semibold text-accent mb-0">
                      Tipo de Cambio del Día
                    </label>
                    <button
                      type="button"
                      class="btn btn-sm btn-link text-accent p-0 text-decoration-none"
                      style="font-size: 0.7rem;"
                      :disabled="isLoadingRates"
                      title="Consultar fuente chilena en tiempo real"
                      @click="fetchLiveExchangeRates(true)"
                    >
                      <span v-if="isLoadingRates" class="spinner-border spinner-border-sm me-1" style="width: 0.68rem; height: 0.68rem;"></span>
                      <i v-else class="bi bi-arrow-clockwise me-1"></i>Actualizar
                    </button>
                  </div>
                  <div
                    class="form-control form-control-sm admin-input text-white font-monospace fw-bold d-flex align-items-center justify-content-between"
                    style="background-color: rgba(8, 40, 38, 0.75); cursor: default;"
                  >
                    <span v-if="quoteForm.currency === 'CLP'">Moneda base (1:1)</span>
                    <span v-else>1 {{ quoteForm.currency }} = {{ formatPrice(effectiveExchangeRate) }} CLP</span>
                    <span
                      class="badge rounded-pill"
                      :style="activeCurrencyRateMeta.isLive ? 'background: rgba(46, 204, 113, 0.22); color: #7EE8CF; font-size: 0.62rem;' : 'background: rgba(231, 220, 195, 0.2); color: #E7DCC3; font-size: 0.62rem;'"
                    >
                      {{ activeCurrencyRateMeta.isLive ? 'AUTO' : 'REF' }}
                    </span>
                  </div>
                </div>
                <div v-if="quoteForm.currency !== 'CLP' || ratesError" class="col-12">
                  <div class="px-2 py-1 rounded-2 small text-white-50 d-flex justify-content-between align-items-center flex-wrap gap-1" style="background: rgba(13, 91, 87, 0.35); border: 1px solid rgba(231, 220, 195, 0.2); font-size: 0.71rem;">
                    <span>
                      <i class="bi bi-bank2 me-1 text-accent"></i>
                      Fuente: <strong class="text-white">{{ activeCurrencyRateMeta.source }}</strong>
                      <span v-if="ratesError" class="text-warning ms-1">({{ ratesError }})</span>
                    </span>
                    <span v-if="quoteForm.currency !== 'CLP'" class="font-monospace text-accent fw-bold">
                      $100.000 CLP = {{ formatQuoteMoney(100000) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div class="p-3 rounded-4 admin-sub-card mb-3">
              <div class="d-flex justify-content-between align-items-center mb-3">
                <h4 class="h6 fw-bold text-accent mb-0"><i class="bi bi-cart-check-fill me-2"></i>3. Añadir Servicios & Paquetes</h4>
                <button class="btn btn-sm btn-outline-accent py-1" type="button" @click="addCustomItemToQuote">
                  <i class="bi bi-plus-lg me-1"></i>Ítem Libre
                </button>
              </div>

              <!-- Selector rápido desde Catálogo de Tours -->
              <label class="form-label small text-white-50 mb-1" style="font-size: 0.72rem;">Añadir Tour Individual (Adulto / Niño):</label>
              <div class="input-group input-group-sm mb-3">
                <select v-model="selectedTourToQuote" class="form-select admin-input text-white">
                  <option value="">-- Seleccionar Tour del Catálogo --</option>
                  <option v-for="t in contentStore.experiences" :key="t.id" :value="t.id">
                    {{ formatTourCatalogPricingOption(t) }}
                  </option>
                </select>
                <button class="btn btn-accent fw-bold text-dark-mountain" type="button" @click="addTourToQuote">
                  Añadir Tour
                </button>
              </div>

              <!-- Selector rápido desde Paquetes de Tours -->
              <label class="form-label small text-white-50 mb-1" style="font-size: 0.72rem;">Añadir Paquete de Tours / Combo:</label>
              <div class="input-group input-group-sm mb-3">
                <select v-model="selectedPackageToQuote" class="form-select admin-input text-white">
                  <option value="">-- Seleccionar Paquete de Tours --</option>
                  <option v-for="pkg in contentStore.tourPackages" :key="pkg.id" :value="pkg.id">
                    📦 {{ pkg.title }} ({{ formatPrice(pkg.bundlePrice) }})
                  </option>
                </select>
                <button class="btn btn-accent fw-bold text-dark-mountain" type="button" @click="addPackageToQuote">
                  Añadir Paquete
                </button>
              </div>

              <!-- Lista editable de ítems -->
              <div class="d-flex flex-column gap-2">
                <div v-for="(it, idx) in quoteForm.items" :key="it.id" class="p-2 rounded-3 bg-dark bg-opacity-40 border border-secondary border-opacity-25">
                  <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                    <input v-model="it.title" type="text" class="form-control form-control-sm admin-input text-white fw-bold py-1" placeholder="Nombre del servicio">
                    <button class="btn btn-sm btn-outline-danger py-0 px-2 flex-shrink-0" @click="removeQuoteItem(idx)" title="Quitar ítem">
                      <i class="bi bi-trash"></i>
                    </button>
                  </div>
                  <input v-model="it.description" type="text" class="form-control form-control-sm admin-input text-white mb-2 py-0" style="font-size: 0.78rem;" placeholder="Detalle / Inclusiones...">
                  <div class="row g-2">
                    <div class="col-4">
                      <div class="input-group input-group-sm">
                        <span class="input-group-text bg-dark text-white-50 border-secondary border-opacity-25" style="font-size: 0.7rem;">Adultos</span>
                        <input v-model.number="it.adultsCount" type="number" min="0" class="form-control admin-input text-white text-center" @input="syncItemPax(it)">
                      </div>
                    </div>
                    <div class="col-8">
                      <div class="input-group input-group-sm">
                        <span class="input-group-text bg-dark text-white-50 border-secondary border-opacity-25" style="font-size: 0.7rem;">$ Adulto CLP</span>
                        <input v-model.number="it.unitPrice" type="number" step="500" class="form-control admin-input text-white text-end font-monospace">
                      </div>
                    </div>

                    <div class="col-4">
                      <div class="input-group input-group-sm">
                        <span class="input-group-text bg-dark text-white-50 border-secondary border-opacity-25" style="font-size: 0.7rem;">Niños</span>
                        <input v-model.number="it.childrenCount" type="number" min="0" class="form-control admin-input text-white text-center" @input="syncItemPax(it)">
                      </div>
                    </div>
                    <div class="col-5">
                      <div class="input-group input-group-sm">
                        <span class="input-group-text bg-dark text-white-50 border-secondary border-opacity-25" style="font-size: 0.7rem;">$ Niño</span>
                        <input v-model.number="it.childUnitPrice" type="number" min="0" step="500" class="form-control admin-input text-white text-end font-monospace" placeholder="Igual adulto">
                      </div>
                    </div>
                    <div class="col-3">
                      <div class="input-group input-group-sm">
                        <span class="input-group-text bg-dark text-white-50 border-secondary border-opacity-25" style="font-size: 0.68rem;">Edad≤</span>
                        <input
                          v-model.number="it.childMaxAge"
                          type="number"
                          min="1"
                          max="13"
                          class="form-control admin-input text-white text-center"
                          placeholder="13"
                          @change="it.childMaxAge = it.childMaxAge ? Math.max(1, Math.min(13, Math.floor(Number(it.childMaxAge)))) : 13"
                        >
                      </div>
                    </div>

                    <!-- Edades y Validación Infantil por ítem -->
                    <div v-if="getItemChildren(it) > 0" class="col-12">
                      <div class="p-2 rounded-2" style="background: rgba(8, 40, 38, 0.75); border: 1px solid rgba(231, 220, 195, 0.2);">
                        <div class="d-flex justify-content-between align-items-center flex-wrap gap-1 mb-1">
                          <span class="small text-white-50" style="font-size: 0.7rem;">
                            Edades niños (máx. {{ Math.min(13, it.childMaxAge || 13) }} años para tarifa infantil):
                          </span>
                          <span
                            v-if="getItemChildSavingsCLP(it) > 0"
                            class="badge rounded-pill"
                            style="background-color: rgba(46, 204, 113, 0.18); color: #7EE8CF; font-size: 0.66rem;"
                          >
                            Ahorro familia: -{{ formatQuoteMoney(getItemChildSavingsCLP(it)) }}
                          </span>
                        </div>
                        <div class="d-flex flex-wrap gap-1 align-items-center">
                          <div v-for="cIdx in getItemChildren(it)" :key="cIdx" style="width: 72px;">
                            <input
                              v-if="it.childAges"
                              v-model.number="it.childAges[cIdx - 1]"
                              type="number"
                              min="0"
                              max="17"
                              class="form-control form-control-sm admin-input text-white text-center font-monospace py-0"
                              :class="{ 'is-invalid border-danger': Number(it.childAges[cIdx - 1]) > Math.min(13, it.childMaxAge || 13) }"
                              :placeholder="`N${cIdx}`"
                            >
                          </div>
                        </div>
                        <div v-for="inv in getItemInvalidChildAges(it)" :key="inv.index" class="mt-1 d-flex justify-content-between align-items-center gap-2 text-warning" style="font-size: 0.7rem;">
                          <span>
                            <i class="bi bi-exclamation-triangle-fill me-1"></i>
                            Niño #{{ inv.index + 1 }} ({{ inv.age }} años) supera el máximo ({{ inv.maxAge }}a).
                          </span>
                          <button type="button" class="btn btn-xs btn-outline-warning py-0 px-2" style="font-size: 0.68rem;" @click="promoteChildToAdult(it, inv.index)">
                            Pasar a adulto
                          </button>
                        </div>
                      </div>
                    </div>

                    <div class="col-6">
                      <div class="input-group input-group-sm">
                        <span class="input-group-text bg-dark text-white-50 border-secondary border-opacity-25" style="font-size: 0.7rem;">Fecha</span>
                        <input v-model="it.defaultDate" type="date" class="form-control admin-input text-white">
                      </div>
                    </div>
                    <div class="col-6">
                      <div class="input-group input-group-sm">
                        <span class="input-group-text bg-dark text-white-50 border-secondary border-opacity-25" style="font-size: 0.7rem;">Horario</span>
                        <select v-model="it.defaultTimeSlot" class="form-select admin-input text-white">
                          <option value="AM">AM (Mañana)</option>
                          <option value="PM">PM (Tarde)</option>
                          <option value="Full Day">Full Day</option>
                          <option value="Sunset">Sunset</option>
                          <option value="A coordinar">A coordinar</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Descuentos y Condiciones -->
            <div class="p-3 rounded-4 admin-sub-card">
              <h4 class="h6 fw-bold text-accent mb-3"><i class="bi bi-percent me-2"></i>4. Descuentos & Régimen Tributario</h4>
              <div class="row g-2 mb-3">
                <div class="col-12 col-md-5">
                  <label class="form-label small fw-semibold text-white mb-1">Descuento Global ($CLP)</label>
                  <input v-model="quoteForm.discountAmount" type="number" step="1000" class="form-control form-control-sm admin-input text-white font-monospace">
                </div>
                <div class="col-12 col-md-7">
                  <label class="form-label small fw-semibold text-white mb-1">Régimen de IVA & Facturación</label>
                  <select v-model="quoteForm.taxMode" class="form-select form-select-sm admin-input text-white">
                    <option value="iva_incluido">Precios Publicados (IVA 19% Incluido)</option>
                    <option value="factura">Factura Comercial (Desglose Neto + IVA)</option>
                    <option value="exento">Exento IVA (Turismo Receptivo Extranjero)</option>
                    <option value="neto_mas_iva">Precios son Netos (+19% IVA adicional)</option>
                  </select>
                </div>
                <div class="col-12">
                  <span class="small text-white-50" style="font-size: 0.73rem;">
                    <i class="bi bi-info-circle me-1"></i>En el modo estándar, los precios del catálogo ya contienen el IVA 19% y el Total a pagar no se infla.
                  </span>
                </div>
                <div class="col-12 mt-2">
                  <div class="d-flex justify-content-between align-items-center mb-1 gap-2">
                    <label class="form-label small fw-semibold text-white mb-0">Términos, Medios de Pago & Notas</label>
                    <button
                      type="button"
                      class="btn btn-sm btn-outline-light py-0 px-2"
                      style="font-size: 0.72rem;"
                      @click="activeTab = 'gateway'"
                    >
                      <i class="bi bi-bank me-1"></i>Editar datos bancarios
                    </button>
                  </div>
                  <textarea v-model="quoteForm.notes" rows="3" class="form-control form-control-sm admin-input text-white"></textarea>
                </div>
              </div>
            </div>
          </div>

          <!-- Columna Derecha: Vista Previa Oficial Descargable en 1 Página -->
          <div class="col-12 col-xl-7">
            <div 
              id="quote-preview-paper" 
              class="quote-preview-paper rounded-2 shadow-lg position-relative mx-auto" 
              style="max-width: 820px; background: #FFFFFF; border: 1px solid #D2DFDC; color: #111E1D; padding: 28px 32px 24px; font-family: 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;"
            >
              <!-- Filete superior sobrio de marca -->
              <div 
                class="position-absolute top-0 start-0 w-100 rounded-top-2" 
                style="height: 4px; background: #082826;"
              ></div>

              <!-- 1. CABECERA CORPORATIVA FORMAL -->
              <div class="d-flex justify-content-between align-items-start pb-3 mb-3" style="border-bottom: 1.5px solid #082826;">
                <div class="d-flex gap-3 align-items-center">
                  <img
                    src="/Logo Wamani.png"
                    alt="Wamani Experience"
                    height="52"
                    width="52"
                    class="object-fit-contain flex-shrink-0"
                  >
                  <div>
                    <h2
                      class="mb-0"
                      style="font-family: 'Cormorant Garamond', Georgia, serif; font-size: 1.55rem; font-weight: 700; color: #082826; letter-spacing: 0.04em; line-height: 1.05;"
                    >
                      WAMANI EXPERIENCE
                    </h2>
                    <div style="font-size: 0.67rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.14em; color: #0E5A54; margin-top: 2px;">
                      Operador de Turismo &amp; Expediciones · Chile
                    </div>
                    <div style="font-size: 0.72rem; color: #2D3F3D; line-height: 1.48; margin-top: 6px;">
                      <div>
                        <strong style="color: #082826;">R.U.T.:</strong> {{ contentStore.content.legal.rut }}
                        <span style="color: #9FB2AE; margin: 0 6px;">|</span>
                        <strong style="color: #082826;">SERNATUR:</strong> N° {{ contentStore.content.legal.sernaturRegistry }}
                      </div>
                      <div>
                        <span>{{ contentStore.content.contact.email }}</span>
                        <span style="color: #9FB2AE; margin: 0 6px;">|</span>
                        <span>{{ contentStore.content.contact.phone }}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Bloque Formal de Folio y Fechas -->
                <div class="text-end flex-shrink-0 ps-3" style="border-left: 1px solid #D2DFDC; min-width: 195px;">
                  <div style="font-size: 0.64rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: #0E5A54;">
                    Cotización Oficial
                  </div>
                  <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 1.06rem; font-weight: 700; color: #082826; margin-top: 2px; letter-spacing: 0.02em; white-space: nowrap;">
                    N° {{ quoteForm.quoteNumber }}
                  </div>
                  <div style="font-size: 0.72rem; color: #2D3F3D; margin-top: 6px; line-height: 1.5;">
                    <div>Emisión: <strong style="color: #082826;">{{ quoteForm.date }}</strong></div>
                    <div>Válida hasta: <strong style="color: #0E5A54;">{{ quoteForm.validUntil }}</strong></div>
                  </div>
                </div>
              </div>

              <!-- 2. ANTECEDENTES DEL CLIENTE Y DEL PROGRAMA (GRILLA FORMAL) -->
              <div
                class="row g-0 mb-3 rounded-1"
                style="background: #F6F9F8; border: 1px solid #D2DFDC;"
              >
                <!-- Antecedentes del Cliente -->
                <div class="col-sm-6 p-3" style="border-right: 1px solid #D2DFDC;">
                  <div style="font-size: 0.63rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #0E5A54; margin-bottom: 6px;">
                    Antecedentes del Cliente
                  </div>
                  <div style="font-size: 0.92rem; font-weight: 700; color: #082826; margin-bottom: 4px;">
                    {{ quoteForm.clientName || 'Cliente Particular' }}
                  </div>
                  <div style="font-size: 0.73rem; color: #2D3F3D; line-height: 1.55;">
                    <div v-if="quoteForm.clientRut || quoteForm.clientCity">
                      <span v-if="quoteForm.clientRut"><strong style="color: #082826;">RUT / Doc.:</strong> {{ quoteForm.clientRut }}</span>
                      <span v-if="quoteForm.clientRut && quoteForm.clientCity" style="color: #9FB2AE; margin: 0 6px;">|</span>
                      <span v-if="quoteForm.clientCity">{{ quoteForm.clientCity }}</span>
                    </div>
                    <div v-if="quoteForm.clientEmail || quoteForm.clientPhone">
                      <span v-if="quoteForm.clientEmail"><strong style="color: #082826;">Correo:</strong> {{ quoteForm.clientEmail }}</span>
                      <span v-if="quoteForm.clientEmail && quoteForm.clientPhone" style="color: #9FB2AE; margin: 0 6px;">|</span>
                      <span v-if="quoteForm.clientPhone"><strong style="color: #082826;">Tel.:</strong> {{ quoteForm.clientPhone }}</span>
                    </div>
                  </div>
                </div>

                <!-- Detalles del Programa -->
                <div class="col-sm-6 p-3">
                  <div style="font-size: 0.63rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #0E5A54; margin-bottom: 6px;">
                    Detalles del Programa
                  </div>
                  <div style="font-size: 0.92rem; font-weight: 700; color: #082826; margin-bottom: 4px;">
                    {{ quoteForm.destination || 'Santiago / Chile Central' }}
                  </div>
                  <div style="font-size: 0.73rem; color: #2D3F3D; line-height: 1.55;">
                    <div>
                      <strong style="color: #082826;">Fecha servicio:</strong> {{ quoteForm.activityDate }}
                      <span style="color: #9FB2AE; margin: 0 6px;">|</span>
                      <strong style="color: #082826;">Pasajeros:</strong> {{ quoteForm.paxTotal }}
                    </div>
                    <div>
                      <strong style="color: #082826;">Moneda:</strong> {{ quoteForm.currency }}
                      <span style="color: #9FB2AE; margin: 0 6px;">|</span>
                      <strong style="color: #082826;">Régimen:</strong>
                      {{
                        quoteForm.taxMode === 'exento'
                          ? 'Exento de IVA'
                          : quoteForm.taxMode === 'neto_mas_iva'
                            ? 'Neto + IVA 19%'
                            : quoteForm.taxMode === 'factura'
                              ? 'Factura (IVA 19%)'
                              : 'IVA 19% incluido'
                      }}
                    </div>
                  </div>
                </div>
              </div>

              <!-- 3. DETALLE DE SERVICIOS COTIZADOS (TABLA FORMAL DE ALTO CONTRASTE) -->
              <div class="mb-3">
                <div style="font-size: 0.63rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #0E5A54; margin-bottom: 6px;">
                  Detalle de Servicios Cotizados
                </div>
                <div class="rounded-1 overflow-hidden" style="border: 1px solid #D2DFDC; background: #FFFFFF;">
                  <table class="quote-formal-table">
                    <thead>
                      <tr>
                        <th style="width: 36px; text-align: center;">N°</th>
                        <th style="text-align: left;">Servicio y Descripción</th>
                        <th style="width: 72px; text-align: center;">Pax</th>
                        <th style="width: 112px; text-align: right;">Tarifa Unit.</th>
                        <th style="width: 118px; text-align: right;">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr 
                        v-for="(it, idx) in quoteForm.items" 
                        :key="it.id" 
                        :style="{ backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#F6F9F8' }"
                      >
                        <td style="text-align: center; font-size: 0.75rem; color: #0E5A54; font-weight: 700;">{{ idx + 1 }}</td>
                        <td style="text-align: left;">
                          <div style="color: #082826; font-size: 0.84rem; font-weight: 700; line-height: 1.28;">{{ it.title }}</div>
                          <div v-if="it.description" style="color: #2D3F3D; font-size: 0.72rem; line-height: 1.45; margin-top: 2px;">{{ it.description }}</div>
                          <div
                            v-if="getItemChildren(it) > 0"
                            style="font-size: 0.7rem; color: #1B302E; margin-top: 5px; padding-top: 4px; border-top: 1px dashed #D2DFDC;"
                          >
                            <span><strong style="color: #082826;">{{ getItemAdults(it) }}</strong> Adulto(s) &times; {{ formatQuoteMoney(it.unitPrice) }}</span>
                            <span style="color: #8CA19D; margin: 0 5px;">&bull;</span>
                            <span><strong style="color: #082826;">{{ getItemChildren(it) }}</strong> Niño(s) (hasta {{ Math.min(13, it.childMaxAge || 13) }} años) &times; {{ formatQuoteMoney(getItemEffectiveChildPrice(it)) }}</span>
                            <span v-if="getItemChildSavingsCLP(it) > 0" style="color: #0E5A54; font-weight: 700;">
                              &nbsp;&mdash; Ahorro infantil: -{{ formatQuoteMoney(getItemChildSavingsCLP(it)) }}
                            </span>
                          </div>
                        </td>
                        <td style="text-align: center; color: #082826; font-size: 0.79rem; font-weight: 700;">
                          <div>{{ getItemTotalPax(it) }}</div>
                          <div v-if="getItemChildren(it) > 0" style="font-size: 0.65rem; color: #0E5A54; font-weight: 600;">
                            {{ getItemAdults(it) }}A · {{ getItemChildren(it) }}N
                          </div>
                        </td>
                        <td style="text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; color: #111E1D; font-size: 0.76rem; white-space: nowrap;">
                          <div>{{ formatQuoteMoney(it.unitPrice) }}</div>
                          <div v-if="getItemChildren(it) > 0" style="font-size: 0.66rem; color: #0E5A54; font-weight: 600;">
                            Niño: {{ formatQuoteMoney(getItemEffectiveChildPrice(it)) }}
                          </div>
                        </td>
                        <td style="text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; color: #082826; font-size: 0.83rem; font-weight: 700; white-space: nowrap;">
                          {{ formatQuoteMoney(getItemLineTotalCLP(it)) }}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <!-- 4. CONDICIONES, MEDIOS DE PAGO Y RESUMEN ECONÓMICO (50 / 50 EQUILIBRADO) -->
              <div class="row g-3 mb-3 align-items-stretch">
                <!-- Columna Izquierda: Condiciones & Transferencia -->
                <div class="col-sm-6">
                  <div class="h-100 d-flex flex-column justify-content-between rounded-1 p-3" style="background: #F6F9F8; border: 1px solid #D2DFDC;">
                    <div>
                      <div style="font-size: 0.63rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #0E5A54; margin-bottom: 6px;">
                        Condiciones Generales &amp; Medios de Pago
                      </div>

                      <div style="font-size: 0.72rem; color: #2D3F3D; line-height: 1.5; margin-bottom: 10px;">
                        {{ quoteForm.notes }}
                      </div>

                      <!-- Datos de Transferencia Bancaria -->
                      <div
                        v-if="contentStore.content.gateway.bankTransfer.isEnabled !== false"
                        class="rounded-1 mb-2"
                        style="background: #FFFFFF; border: 1px solid #D2DFDC; padding: 9px 11px; font-size: 0.71rem; color: #111E1D; line-height: 1.5;"
                      >
                        <div style="font-size: 0.62rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #0E5A54; margin-bottom: 4px;">
                          Transferencia Bancaria
                        </div>
                        <div>
                          <strong style="color: #082826;">{{ contentStore.content.gateway.bankTransfer.bankName }}</strong>
                          <span style="color: #9FB2AE; margin: 0 5px;">|</span>
                          {{ contentStore.content.gateway.bankTransfer.accountType }} N° {{ contentStore.content.gateway.bankTransfer.accountNumber }}
                        </div>
                        <div>
                          <strong style="color: #082826;">Titular:</strong> {{ contentStore.content.gateway.bankTransfer.accountHolder || contentStore.content.legal.businessName }}
                          <span style="color: #9FB2AE; margin: 0 5px;">|</span>
                          <strong style="color: #082826;">RUT:</strong> {{ contentStore.content.gateway.bankTransfer.accountRut || contentStore.content.legal.rut }}
                        </div>
                        <div>
                          <strong style="color: #082826;">Comprobante:</strong> {{ contentStore.content.gateway.bankTransfer.notificationEmail || contentStore.content.contact.email }}
                        </div>
                      </div>
                    </div>

                    <!-- Medios de pago habilitados: Transferencia + Webpay -->
                    <div class="pt-2 d-flex flex-column gap-1" style="border-top: 1px solid #D2DFDC; font-size: 0.69rem; color: #2D3F3D;">
                      <div class="d-flex flex-wrap align-items-center gap-1">
                        <span>Pago mediante <strong style="color: #082826;">transferencia bancaria</strong> o en línea vía</span>
                        <img src="/webpay-logo-transparent.png" alt="Webpay.cl" style="height: 13px; width: auto; object-fit: contain; margin-left: 2px;" />
                      </div>
                      <div v-if="quoteForm.currency !== 'CLP'" style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.67rem; color: #082826; font-weight: 600;">
                        TC del día: 1 {{ quoteForm.currency }} = {{ formatPrice(effectiveExchangeRate) }} CLP
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Columna Derecha: Resumen Económico y Total -->
                <div class="col-sm-6">
                  <div class="h-100 d-flex flex-column justify-content-between rounded-1 p-3" style="background: #F6F9F8; border: 1px solid #D2DFDC;">
                    <div>
                      <div class="d-flex align-items-center justify-content-between pb-2 mb-2" style="border-bottom: 1px solid #D2DFDC;">
                        <span style="font-size: 0.63rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #0E5A54;">
                          Resumen Económico
                        </span>
                        <span style="font-size: 0.69rem; color: #2D3F3D; font-weight: 600;">{{ quoteForm.items.length }} servicio(s)</span>
                      </div>

                      <div class="d-flex justify-content-between py-1" style="font-size: 0.75rem; border-bottom: 1px solid #E3ECE9;">
                        <span style="color: #2D3F3D;">Subtotal Servicios</span>
                        <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; font-weight: 700; color: #082826; white-space: nowrap;">
                          {{ formatQuoteMoney(quoteSubtotal) }}
                        </span>
                      </div>

                      <div v-if="quoteTotalChildSavings > 0" class="d-flex justify-content-between py-1" style="font-size: 0.75rem; border-bottom: 1px solid #E3ECE9; color: #0E5A54;">
                        <span style="font-weight: 600;">Ahorro Tarifa Infantil</span>
                        <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; font-weight: 700; white-space: nowrap;">
                          -{{ formatQuoteMoney(quoteTotalChildSavings) }}
                        </span>
                      </div>

                      <div v-if="quoteDiscount > 0" class="d-flex justify-content-between py-1" style="font-size: 0.75rem; border-bottom: 1px solid #E3ECE9; color: #0E5A54;">
                        <span style="font-weight: 600;">Descuento Especial</span>
                        <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; font-weight: 700; white-space: nowrap;">
                          -{{ formatQuoteMoney(quoteDiscount) }}
                        </span>
                      </div>

                      <!-- Desglose tributario -->
                      <div v-if="quoteForm.taxMode === 'iva_incluido'" class="d-flex justify-content-between py-1" style="font-size: 0.73rem; border-bottom: 1px solid #E3ECE9;">
                        <span style="color: #2D3F3D;">I.V.A. (19% incluido)</span>
                        <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; color: #2D3F3D; font-weight: 600; white-space: nowrap;">
                          {{ formatQuoteMoney(quoteIva) }}
                        </span>
                      </div>
                      <template v-else-if="quoteForm.taxMode === 'factura'">
                        <div class="d-flex justify-content-between py-1" style="font-size: 0.73rem; border-bottom: 1px solid #E3ECE9;">
                          <span style="color: #2D3F3D;">Monto Neto</span>
                          <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; color: #2D3F3D; font-weight: 600; white-space: nowrap;">
                            {{ formatQuoteMoney(quoteNeto) }}
                          </span>
                        </div>
                        <div class="d-flex justify-content-between py-1" style="font-size: 0.73rem; border-bottom: 1px solid #E3ECE9;">
                          <span style="color: #2D3F3D;">I.V.A. (19%)</span>
                          <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; color: #2D3F3D; font-weight: 600; white-space: nowrap;">
                            +{{ formatQuoteMoney(quoteIva) }}
                          </span>
                        </div>
                      </template>
                      <div v-else-if="quoteForm.taxMode === 'exento'" class="d-flex justify-content-between py-1" style="font-size: 0.73rem; border-bottom: 1px solid #E3ECE9;">
                        <span style="color: #2D3F3D;">Condición Tributaria</span>
                        <span style="color: #0E5A54; font-weight: 700;">Exento IVA</span>
                      </div>
                      <div v-else-if="quoteForm.taxMode === 'neto_mas_iva'" class="d-flex justify-content-between py-1" style="font-size: 0.73rem; border-bottom: 1px solid #E3ECE9;">
                        <span style="color: #2D3F3D;">I.V.A. (19% adicional)</span>
                        <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; color: #2D3F3D; font-weight: 600; white-space: nowrap;">
                          +{{ formatQuoteMoney(quoteIva) }}
                        </span>
                      </div>
                    </div>

                    <!-- Bloque Total Formal (Alineado en 1 línea sin desbordes) -->
                    <div
                      class="rounded-1 mt-3"
                      style="background: #082826; color: #FFFFFF; padding: 12px 14px;"
                    >
                      <div class="d-flex justify-content-between align-items-center gap-2">
                        <span style="font-size: 0.68rem; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: rgba(255, 255, 255, 0.88); white-space: nowrap;">
                          Total a Pagar
                        </span>
                        <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; font-size: 1.18rem; font-weight: 700; color: #FFFFFF; line-height: 1.15; white-space: nowrap;">
                          {{ formatQuoteMoney(quoteTotal) }} {{ quoteForm.currency }}
                        </span>
                      </div>
                      <div style="font-size: 0.64rem; color: rgba(255, 255, 255, 0.78); margin-top: 5px; text-align: right; line-height: 1.3;">
                        {{ quoteForm.currency === 'CLP' ? 'Valores finales en pesos chilenos (CLP)' : `Equivalente cobro Webpay: ${formatPrice(quoteTotal)} CLP` }}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 5. PIE DE PÁGINA INSTITUCIONAL -->
              <div class="d-flex justify-content-between align-items-center pt-2" style="border-top: 1px solid #D2DFDC; font-size: 0.66rem; color: #2D3F3D;">
                <span style="color: #082826; font-weight: 700;">Prestador Oficial de Turismo SERNATUR N° {{ contentStore.content.legal.sernaturRegistry }}</span>
                <span class="text-end">{{ contentStore.content.legal.businessName }} · {{ contentStore.content.legal.addressLegal }}, {{ contentStore.content.legal.city }}, Chile</span>
              </div>

            </div>
          </div>
        </div>

        <!-- HISTORIAL DE LINKS DE COTIZACIÓN PERSONALIZADOS -->
        <div class="mt-4 pt-4 border-top border-secondary border-opacity-25">
          <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <div>
              <h4 class="h5 fw-bold text-accent mb-1 d-flex align-items-center gap-2">
                <i class="bi bi-link-45deg fs-4"></i>
                <span>Links de Cotización y Pago Generados (Meta / WhatsApp)</span>
              </h4>
              <p class="small text-white opacity-75 mb-0">
                Cada enlace muestra al cliente su propuesta cerrada en solo lectura para que complete sus datos personales y pague directo con Transbank Webpay Plus.
              </p>
            </div>
            <button type="button" class="btn btn-sm btn-outline-light" :disabled="isLoadingQuotes" @click="fetchSavedQuotes">
              <i class="bi bi-arrow-clockwise me-1"></i>{{ isLoadingQuotes ? 'Actualizando...' : 'Actualizar Lista' }}
            </button>
          </div>

          <div v-if="savedQuotes.length === 0" class="p-4 rounded-4 text-center text-white opacity-75" style="background: rgba(8, 40, 38, 0.4); border: 1px dashed rgba(231, 220, 195, 0.25);">
            Aún no hay links generados. Arma una cotización arriba y presiona <strong>"Generar Link de Pago (Meta)"</strong>.
          </div>

          <div v-else class="table-responsive rounded-4" style="background: rgba(8, 40, 38, 0.45); border: 1px solid rgba(231, 220, 195, 0.2);">
            <table class="table table-dark table-hover align-middle mb-0 small">
              <thead>
                <tr class="text-accent">
                  <th>Código</th>
                  <th>Cliente</th>
                  <th>Experiencias</th>
                  <th>Pax Base</th>
                  <th>Estado</th>
                  <th class="text-end">Acciones</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="sq in savedQuotes" :key="sq.id">
                  <td>
                    <span class="badge bg-accent text-dark-mountain font-monospace fw-bold">{{ sq.code }}</span>
                  </td>
                  <td>
                    <div class="fw-semibold text-white">{{ sq.clientName || 'Sin nombre asignado' }}</div>
                    <div class="text-white-50" style="font-size: 0.72rem;">{{ sq.clientPhone || sq.clientEmail || sq.destination }}</div>
                  </td>
                  <td>
                    <div v-for="it in sq.items" :key="it.id" class="text-white">
                      • {{ it.title }} <span class="text-accent">({{ formatPrice(it.unitPrice) }}<template v-if="it.childUnitPrice != null && it.childrenCount"> · Niño {{ formatPrice(it.childUnitPrice) }}</template>)</span>
                    </div>
                    <div v-if="sq.currency && sq.currency !== 'CLP'" class="text-white-50 font-monospace" style="font-size: 0.7rem;">
                      Divisa: {{ sq.currency }} (1 {{ sq.currency }} = {{ formatPrice(sq.exchangeRate || 1) }} CLP)
                    </div>
                  </td>
                  <td class="font-monospace">{{ sq.defaultPax }} pax</td>
                  <td>
                    <span class="badge fw-semibold" :style="formatQuoteStatus(sq.status).style">
                      {{ formatQuoteStatus(sq.status).label }}
                    </span>
                    <div v-if="sq.buyOrder" class="font-monospace text-accent mt-1" style="font-size: 0.7rem;">{{ sq.buyOrder }}</div>
                  </td>
                  <td class="text-end">
                    <div class="d-inline-flex gap-1">
                      <button
                        type="button"
                        class="btn btn-sm btn-outline-light"
                        title="Editar cotización y generar nuevo link"
                        @click="editSavedQuote(sq)"
                      >
                        <i class="bi bi-pencil-square"></i>
                      </button>
                      <button
                        type="button"
                        class="btn btn-sm btn-outline-accent"
                        title="Copiar link"
                        @click="copyQuoteLink(`https://www.wamani.cl/cotizar/${sq.code}`)"
                      >
                        <i class="bi bi-clipboard"></i>
                      </button>
                      <a
                        :href="`/cotizar/${sq.code}`"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="btn btn-sm btn-outline-light"
                        title="Abrir vista cliente"
                      >
                        <i class="bi bi-box-arrow-up-right"></i>
                      </a>
                      <button
                        type="button"
                        class="btn btn-sm btn-outline-danger"
                        title="Eliminar link"
                        @click="deleteSavedQuote(sq.id)"
                      >
                        <i class="bi bi-trash"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB PANEL 13: GESTOR DE GALERÍA FOTOGRÁFICA -->
    <div v-if="activeTab === 'gallery-mgmt'" class="tab-pane-content">
      <div class="admin-module-card p-4 rounded-4 shadow-sm mb-4">
        <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3 mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <div>
            <div class="d-flex align-items-center gap-2 mb-1">
              <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-1">{{ contentStore.galleryImages.length }} FOTOS</span>
              <h3 class="h4 fw-bold mb-0 text-white font-serif">Galería Fotográfica Oficial</h3>
            </div>
            <p class="small text-white opacity-85 mb-0">Sube fotografías de expediciones sin límite de peso (se comprimen automáticamente). Se exhiben en la portada web.</p>
          </div>
        </div>

        <!-- Formulario para subir nuevas fotos a la galería -->
        <div class="p-4 rounded-4 admin-sub-card mb-4">
          <h4 class="h6 fw-bold text-accent mb-3"><i class="bi bi-cloud-arrow-up-fill me-2"></i>Subir Nuevas Fotografías a la Galería</h4>
          
          <div class="row g-3">
            <div class="col-12 col-md-4">
              <label class="form-label small fw-bold text-white mb-1">Título de la Fotografía</label>
              <input v-model="newGalleryForm.title" type="text" class="form-control admin-input text-white" placeholder="Ej: Cordillera de los Andes al Atardecer">
            </div>

            <div class="col-12 col-md-4">
              <label class="form-label small fw-bold text-white mb-1">Categoría</label>
              <select v-model="newGalleryForm.category" class="form-select admin-input text-white">
                <option value="Montaña">Montaña</option>
                <option value="Bosques">Bosques</option>
                <option value="Termas">Termas</option>
                <option value="Lagos">Lagos</option>
                <option value="Aventura">Aventura</option>
                <option value="Flora & Fauna">Flora & Fauna</option>
              </select>
            </div>

            <div class="col-12 col-md-4">
              <label class="form-label small fw-bold text-white mb-1">Leyenda / Pie de Foto (Opcional)</label>
              <input v-model="newGalleryForm.caption" type="text" class="form-control admin-input text-white" placeholder="Ej: Expedición guiada en Farellones y Valle Nevado">
            </div>

            <div class="col-12 col-md-7">
              <label class="form-label small fw-bold text-white mb-1">Seleccionar Imágenes desde tu dispositivo</label>
              <input type="file" multiple accept="image/*" class="form-control admin-input text-white" :disabled="isUploadingGalleryMain" @change="handleGalleryFilesUpload">
            </div>

            <div class="col-12 col-md-5">
              <label class="form-label small fw-bold text-white mb-1">O pegar URL de imagen</label>
              <div class="input-group">
                <input v-model="galleryUrlInputMain" type="text" class="form-control admin-input text-white" placeholder="https://..." @keyup.enter.prevent="addGalleryUrlMain">
                <button type="button" class="btn btn-outline-accent fw-bold" @click="addGalleryUrlMain">
                  <i class="bi bi-plus-lg"></i> Añadir
                </button>
              </div>
            </div>

            <div v-if="isUploadingGalleryMain" class="col-12">
              <div class="alert alert-info py-2 px-3 small d-flex align-items-center gap-2 mb-0">
                <span class="spinner-border spinner-border-sm" role="status"></span>
                <span>Optimizando y subiendo fotografías a Supabase Storage...</span>
              </div>
            </div>

            <!-- Miniaturas en cola para subir -->
            <div v-if="newGalleryForm.images.length > 0" class="col-12">
              <label class="small text-white opacity-85 d-block mb-2">Imágenes listas para publicar ({{ newGalleryForm.images.length }}):</label>
              <div class="d-flex flex-wrap gap-2">
                <div v-for="(imgUrl, idx) in newGalleryForm.images" :key="idx" class="position-relative rounded-3 overflow-hidden border border-secondary shadow-sm" style="width: 90px; height: 90px;">
                  <img :src="imgUrl" class="w-100 h-100 object-fit-cover" alt="Preview">
                  <button type="button" class="btn btn-danger btn-sm p-0 position-absolute top-0 end-0 m-1 rounded-circle d-flex align-items-center justify-content-center" style="width: 22px; height: 22px;" @click="removeNewGalleryImg(idx)">
                    <i class="bi bi-x"></i>
                  </button>
                </div>
              </div>

              <div class="mt-3">
                <button
                  type="button"
                  class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain shadow d-inline-flex align-items-center gap-2"
                  :disabled="isSavingGalleryMain || isUploadingGalleryMain"
                  @click="saveGalleryImages"
                >
                  <span v-if="isSavingGalleryMain" class="spinner-border spinner-border-sm" role="status"></span>
                  <i v-else class="bi bi-check2-circle"></i>
                  <span>{{ isSavingGalleryMain ? 'Publicando en la nube...' : 'Publicar en la Galería Oficial' }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Grilla de fotos existentes en la galería -->
        <h4 class="h6 fw-bold text-white mb-3"><i class="bi bi-images me-2 text-accent"></i>Fotografías Activas en la Web ({{ contentStore.galleryImages.length }})</h4>
        
        <div class="row g-3">
          <div v-for="gImg in contentStore.galleryImages" :key="gImg.id" class="col-12 col-sm-6 col-md-4 col-xl-3">
            <div class="rounded-4 overflow-hidden position-relative border border-secondary border-opacity-25 shadow-sm h-100 d-flex flex-column justify-content-between" style="background: rgba(255, 255, 255, 0.05);">
              <div class="position-relative" style="height: 180px;">
                <img :src="gImg.url" :alt="gImg.title" class="w-100 h-100 object-fit-cover">
                <button type="button" class="btn btn-danger btn-sm position-absolute top-0 end-0 m-2 rounded-circle p-0 d-flex align-items-center justify-content-center shadow" style="width: 28px; height: 28px;" @click="deleteGalleryImg(gImg.id)" title="Eliminar foto">
                  <i class="bi bi-trash"></i>
                </button>
              </div>

              <div class="p-3 text-white d-flex flex-column justify-content-between flex-grow-1">
                <div class="mb-2">
                  <strong class="d-block small fw-bold mb-1 text-white">{{ gImg.title }}</strong>
                  <p v-if="gImg.caption" class="small text-white opacity-80 mb-0" style="font-size: 0.8rem; line-height: 1.4;">{{ gImg.caption }}</p>
                  <p v-else class="small text-white-50 fst-italic mb-0" style="font-size: 0.75rem;">Sin descripción asignada</p>
                </div>
                <button type="button" class="btn btn-sm btn-outline-accent w-100 d-flex align-items-center justify-content-center gap-1.5 py-1.5 mt-2" @click="openEditGalleryModal(gImg)">
                  <i class="bi bi-pencil-square"></i> Editar Textos
                </button>
              </div>
            </div>
          </div>

          <div v-if="contentStore.galleryImages.length === 0" class="col-12 text-center py-5 text-white opacity-75">
            <i class="bi bi-image fs-1 text-accent d-block mb-3"></i>
            Aún no hay fotografías en la galería. Sube tus primeras fotos arriba.
          </div>
        </div>

      </div>
    </div>

    <!-- MODAL EDITAR TEXTOS DE FOTOGRAFÍA DE GALERÍA -->
    <div v-if="showEditGalleryModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3">
      <div class="modal-card p-4 shadow-lg text-white" style="width: 100%; max-width: 580px; border-radius: 24px;">
        <div class="d-flex justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <h3 class="h5 fw-bold text-white mb-0 d-flex align-items-center gap-2">
            <i class="bi bi-pencil-square text-accent"></i>
            Editar Textos de la Fotografía
          </h3>
          <button class="btn-close btn-close-white" @click="showEditGalleryModal = false"></button>
        </div>

        <form @submit.prevent="saveEditGalleryForm" class="d-flex flex-column gap-3">
          <!-- Vista previa de la foto -->
          <div class="rounded-3 overflow-hidden ratio ratio-16x9 border border-secondary border-opacity-25 mb-1">
            <img :src="editingGalleryForm.url" class="w-100 h-100 object-fit-cover" alt="Preview">
          </div>

          <div>
            <label class="form-label small fw-bold text-white mb-1">Título de la Fotografía</label>
            <input v-model="editingGalleryForm.title" type="text" class="form-control admin-input text-white" placeholder="Ej: Cordillera de Santiago al Amanecer" required>
          </div>

          <div>
            <label class="form-label small fw-bold text-white mb-1">Categoría</label>
            <select v-model="editingGalleryForm.category" class="form-select admin-input text-white">
              <option value="Montaña">Montaña</option>
              <option value="Bosques">Bosques</option>
              <option value="Termas">Termas</option>
              <option value="Lagos">Lagos</option>
              <option value="Aventura">Aventura</option>
              <option value="Flora & Fauna">Flora & Fauna</option>
            </select>
          </div>

          <div>
            <label class="form-label small fw-bold text-white mb-1">Leyenda / Descripción Completa</label>
            <textarea v-model="editingGalleryForm.caption" rows="3" class="form-control admin-input text-white" placeholder="Describe la postal, ubicación o experiencia..."></textarea>
            <span class="small text-white-50 mt-1 d-block" style="font-size: 0.72rem;">Este texto se verá completo en la tarjeta de la galería sin cortes.</span>
          </div>

          <div class="d-flex justify-content-end gap-2 pt-2 border-top border-secondary border-opacity-25">
            <button type="button" class="btn btn-outline-light px-3 py-2 fw-semibold" :disabled="isSavingEditGallery" @click="showEditGalleryModal = false">
              Cancelar
            </button>
            <button type="submit" class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain shadow d-inline-flex align-items-center gap-2" :disabled="isSavingEditGallery">
              <span v-if="isSavingEditGallery" class="spinner-border spinner-border-sm" role="status"></span>
              <i v-else class="bi bi-check2-circle"></i>
              <span>{{ isSavingEditGallery ? 'Guardando...' : 'Guardar Cambios' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL EDITAR TARJETA DE INICIO (SERVICE ITEM) -->
    <div v-if="showServiceItemModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3">
      <div class="modal-card p-4 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 800px; max-height: 90vh; border-radius: 24px;">
        <div class="d-flex justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <h3 class="h5 fw-bold text-white mb-0">
            <i class="bi bi-grid-3x3-gap-fill me-2 text-accent"></i>
            {{ serviceItemMode === 'add' ? 'Añadir Nueva Tarjeta al Inicio' : 'Editar Tarjeta de Inicio' }}
          </h3>
          <button class="btn-close btn-close-white" @click="showServiceItemModal = false"></button>
        </div>

        <form @submit.prevent="saveServiceItemForm" class="row g-3">
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Título de la Tarjeta</label>
            <input v-model="serviceItemForm.title" type="text" class="form-control admin-input text-white" required placeholder="Ej: Experiencias Privadas">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Subtítulo Corto (Badge Superior)</label>
            <input v-model="serviceItemForm.subtitle" type="text" class="form-control admin-input text-white" required placeholder="Ej: Exclusividad Total">
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-2">Imagen de Portada (Sube una imagen o pega la URL)</label>
            <div class="d-flex flex-column flex-sm-row gap-3 align-items-sm-center">
              <div v-if="isUploadingServiceCover" class="rounded-3 border border-secondary border-opacity-25 d-flex align-items-center justify-content-center bg-dark bg-opacity-50 flex-shrink-0" style="width: 120px; height: 90px;">
                <div class="spinner-border spinner-border-sm text-accent" role="status"></div>
              </div>
              <div v-else-if="serviceItemForm.coverImage" class="rounded-3 border border-secondary border-opacity-25 overflow-hidden flex-shrink-0" style="width: 120px; height: 90px;">
                <img :src="serviceItemForm.coverImage" class="w-100 h-100 object-fit-cover" alt="Vista previa">
              </div>
              <div class="flex-grow-1">
                <input type="file" class="form-control mb-2 admin-input text-white" accept="image/*" :disabled="isUploadingServiceCover" @change="handleServiceCoverUpload">
                <input v-model="serviceItemForm.coverImage" type="text" class="form-control admin-input text-white" placeholder="O pega una URL externa de imagen...">
              </div>
            </div>
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Descripción (Un párrafo por cada doble salto de línea)</label>
            <textarea v-model="serviceItemForm.descriptionRaw" class="form-control admin-input text-white" rows="4" required placeholder="Ingresa los párrafos de explicación..."></textarea>
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Público Objetivo (A quién va dirigido)</label>
            <input v-model="serviceItemForm.targetAudience" type="text" class="form-control admin-input text-white" placeholder="Ej: Familias, parejas y grupos privados...">
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Características (Una característica por línea)</label>
            <textarea v-model="serviceItemForm.characteristicsRaw" class="form-control admin-input text-white" rows="4" placeholder="Ej:&#10;Servicio exclusivo&#10;Flexibilidad de horarios&#10;Guía certificado"></textarea>
          </div>

          <div class="col-12">
            <div class="p-3 rounded-4 admin-sub-card">
              <label class="form-label small fw-bold text-white mb-2 d-flex justify-content-between align-items-center">
                <span><i class="bi bi-images me-2 text-accent"></i>Galería de Imágenes del Servicio</span>
                <span class="badge bg-accent text-dark-mountain fw-bold">{{ serviceItemForm.galleryUrls.length }} fotos</span>
              </label>
              <div v-if="isUploadingServiceGallery" class="alert alert-info py-2 px-3 small d-flex align-items-center gap-2 mb-2">
                <span class="spinner-border spinner-border-sm" role="status"></span>
                <span>Subiendo fotografías del servicio a Supabase Storage...</span>
              </div>
              <div class="row g-2 mb-3">
                <div class="col-12 col-sm-6">
                  <input type="file" multiple accept="image/*" class="form-control form-control-sm admin-input text-white" :disabled="isUploadingServiceGallery" @change="handleServiceGalleryUpload">
                  <span class="small text-white opacity-75" style="font-size: 0.72rem;">Sube una o varias fotos desde tu equipo</span>
                </div>
                <div class="col-12 col-sm-6">
                  <div class="input-group input-group-sm">
                    <input v-model="serviceItemForm.galleryUrlInput" type="text" class="form-control admin-input text-white" placeholder="O pega una URL de imagen..." @keyup.enter.prevent="addServiceGalleryUrl">
                    <button type="button" class="btn btn-accent fw-bold text-dark-mountain" @click="addServiceGalleryUrl">
                      <i class="bi bi-plus-circle-fill me-1"></i>Añadir
                    </button>
                  </div>
                </div>
              </div>
              <div v-if="serviceItemForm.galleryUrls.length > 0" class="d-flex flex-wrap gap-2 pt-2 border-top border-secondary border-opacity-25">
                <div v-for="(imgUrl, idx) in serviceItemForm.galleryUrls" :key="idx" class="position-relative rounded-3 overflow-hidden border border-secondary border-opacity-25 shadow-sm" style="width: 82px; height: 82px;">
                  <img :src="imgUrl" class="w-100 h-100 object-fit-cover" :alt="'Foto servicio ' + (idx + 1)">
                  <button type="button" class="btn btn-danger btn-sm p-0 position-absolute top-0 end-0 m-1 rounded-circle d-flex align-items-center justify-content-center" style="width: 22px; height: 22px; font-size: 0.75rem;" @click="removeServiceGalleryImage(idx)" title="Eliminar foto">
                    <i class="bi bi-x"></i>
                  </button>
                </div>
              </div>
              <div v-else class="text-center py-2 text-white opacity-75 small">
                Sin fotos adicionales en la galería.
              </div>
            </div>
          </div>

          <div class="col-12 text-end border-top border-secondary border-opacity-25 pt-3 mt-4">
            <button type="button" class="btn btn-outline-light me-2 px-4" :disabled="isSavingServiceItem" @click="showServiceItemModal = false">Cancelar</button>
            <button type="submit" class="btn btn-accent px-4 fw-bold text-dark-mountain d-inline-flex align-items-center gap-2" :disabled="isSavingServiceItem || isUploadingServiceCover || isUploadingServiceGallery">
              <span v-if="isSavingServiceItem" class="spinner-border spinner-border-sm" role="status"></span>
              <span>{{ isSavingServiceItem ? 'Guardando...' : 'Guardar Tarjeta' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL EDITAR / AÑADIR SERVICIO DE TRANSPORTE -->
    <div v-if="showTransportModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3">
      <div class="modal-card p-4 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 780px; max-height: 90vh; border-radius: 24px;">
        <div class="d-flex justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <h3 class="h5 fw-bold text-white mb-0 d-flex align-items-center gap-2">
            <i class="bi bi-car-front-fill text-accent"></i>
            {{ transportModalMode === 'add' ? 'Añadir Servicio de Transporte' : 'Editar Servicio de Transporte' }}
          </h3>
          <button class="btn-close btn-close-white" @click="showTransportModal = false"></button>
        </div>

        <form @submit.prevent="saveTransportCardForm" class="row g-3">
          
          <div class="col-12 col-md-6">
            <label class="form-label small fw-bold text-white mb-1">Título del Servicio *</label>
            <input v-model="transportCardForm.title" type="text" class="form-control admin-input text-white" required placeholder="Ej: Traslados Aeropuerto VIP">
          </div>

          <div class="col-12 col-md-6">
            <label class="form-label small fw-bold text-white mb-1">Badge Categoría / Subtítulo *</label>
            <input v-model="transportCardForm.badge" type="text" class="form-control admin-input text-white" required placeholder="Ej: Aeropuertos ZCO / PMC">
          </div>

          <div class="col-12 col-md-6">
            <label class="form-label small fw-bold text-white mb-1">Badge Destacado (Opcional)</label>
            <input v-model="transportCardForm.featuredBadge" type="text" class="form-control admin-input text-white" placeholder="Ej: MÁS SOLICITADO (dejar vacío si no es destacado)">
          </div>

          <div class="col-12 col-md-6">
            <label class="form-label small fw-bold text-white mb-1">Ícono Bootstrap</label>
            <div class="input-group">
              <span class="input-group-text bg-dark border-secondary text-accent">
                <i :class="transportCardForm.icon || 'bi-car-front-fill'"></i>
              </span>
              <input v-model="transportCardForm.icon" type="text" class="form-control admin-input text-white" placeholder="bi-airplane-engines">
            </div>
            <!-- Botones de sugerencias de íconos -->
            <div class="d-flex gap-1 mt-2 flex-wrap">
              <span class="small text-white-50 me-1" style="font-size: 0.72rem;">Sugerencias:</span>
              <button 
                type="button" 
                v-for="ic in ['bi-airplane-engines', 'bi-car-front-fill', 'bi-people-fill', 'bi-bus-front', 'bi-compass', 'bi-shield-check', 'bi-luggage-fill', 'bi-geo-alt-fill']" 
                :key="ic"
                class="btn btn-sm btn-outline-secondary py-0 px-2 text-white"
                style="font-size: 0.72rem;"
                @click="transportCardForm.icon = ic"
              >
                <i :class="ic"></i>
              </button>
            </div>
          </div>

          <!-- IMAGEN DE LA TARJETA (SUBIR O URL) -->
          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-1">Fotografía / Imagen de Portada (Opcional)</label>
            <p class="small text-white-50 mb-2" style="font-size: 0.78rem;">
              Si subes una foto, se mostrará en la cabecera de la tarjeta con efecto visual al pasar el cursor. Si la dejas vacía, se mostrará el ícono.
            </p>

            <div class="d-flex flex-column flex-sm-row gap-3 align-items-sm-center">
              <div v-if="transportCardForm.imageUrl" class="rounded-3 border border-secondary border-opacity-25 overflow-hidden flex-shrink-0 position-relative" style="width: 140px; height: 90px;">
                <img :src="transportCardForm.imageUrl" class="w-100 h-100 object-fit-cover" alt="Vista previa">
                <button type="button" class="btn btn-sm btn-danger position-absolute top-0 end-0 m-1 p-0 px-1" @click="removeTransportImage" title="Quitar imagen">
                  <i class="bi bi-x"></i>
                </button>
              </div>
              <div class="flex-grow-1">
                <input type="file" class="form-control mb-2 admin-input text-white" accept="image/*" @change="handleTransportImageUpload">
                <input v-model="transportCardForm.imageUrl" type="text" class="form-control admin-input text-white" placeholder="O pega una URL externa de imagen (https://...)">
              </div>
            </div>
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-1">Descripción del Servicio *</label>
            <textarea v-model="transportCardForm.description" rows="3" class="form-control admin-input text-white" required placeholder="Describe qué incluye el servicio, destinos cubiertos, tipo de vehículos y comodidades..."></textarea>
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-1">Puntos Clave / Características (Un ítem por línea)</label>
            <textarea v-model="transportFeaturesText" rows="4" class="form-control admin-input text-white font-monospace" placeholder="Monitoreo de vuelo en tiempo real&#10;Recepción personalizada con letrero&#10;Asistencia completa con equipaje"></textarea>
            <span class="small text-white-50 mt-1 d-block" style="font-size: 0.72rem;">Cada línea se renderizará como un ítem con ícono de verificación.</span>
          </div>

          <div class="col-12 col-md-4">
            <label class="form-label small fw-bold text-white mb-1">Texto del Botón</label>
            <input v-model="transportCardForm.buttonText" type="text" class="form-control admin-input text-white" placeholder="Ej: Cotizar Traslado">
          </div>

          <div class="col-12 col-md-4">
            <label class="form-label small fw-bold text-white mb-1">Estilo Visual del Botón</label>
            <select v-model="transportCardForm.buttonStyle" class="form-select admin-input text-white">
              <option value="outline">Delineado (Outline)</option>
              <option value="solid">Sólido Beige (Destacado)</option>
            </select>
          </div>

          <div class="col-12 col-md-4">
            <label class="form-label small fw-bold text-white mb-1">Etiqueta de WhatsApp (Opcional)</label>
            <input v-model="transportCardForm.whatsAppTag" type="text" class="form-control admin-input text-white" placeholder="Ej: Traslado Aeropuerto">
          </div>

          <div class="col-12 d-flex justify-content-end gap-2 pt-3 border-top border-secondary border-opacity-25 mt-3">
            <button type="button" class="btn btn-outline-light px-4 py-2 fw-semibold" :disabled="isSavingTransport" @click="showTransportModal = false">
              Cancelar
            </button>
            <button type="submit" class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain shadow d-inline-flex align-items-center gap-2" :disabled="isSavingTransport || isUploadingTransportImg">
              <span v-if="isSavingTransport || isUploadingTransportImg" class="spinner-border spinner-border-sm" role="status"></span>
              <i v-else class="bi bi-check2-circle"></i>
              <span>{{ isUploadingTransportImg ? 'Subiendo foto...' : isSavingTransport ? 'Guardando...' : 'Guardar Servicio' }}</span>
            </button>
          </div>

        </form>
      </div>
    </div>

    <!-- MODAL EDITAR ADVISOR / EQUIPO -->
    <div v-if="showAdvisorModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3">
      <div class="modal-card p-4 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 600px; max-height: 85vh; border-radius: 24px;">
        <div class="d-flex justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <h3 class="h5 fw-bold text-white mb-0">
            <i class="bi bi-people-fill me-2 text-accent"></i>
            {{ advisorMode === 'add' ? 'Añadir Integrante / Asesor' : 'Editar Integrante / Asesor' }}
          </h3>
          <button class="btn-close btn-close-white" @click="showAdvisorModal = false"></button>
        </div>

        <form @submit.prevent="saveAdvisorForm" class="row g-3">
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Nombre Completo</label>
            <input v-model="advisorForm.name" type="text" class="form-control admin-input text-white" required placeholder="Ej: Camilo Tamayo">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Cargo / Rol</label>
            <input v-model="advisorForm.role" type="text" class="form-control admin-input text-white" required placeholder="Ej: Director de Operaciones">
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-2">Fotografía (Sube una foto o pega una URL)</label>
            <div class="d-flex gap-3 align-items-center">
              <img v-if="advisorForm.image" :src="advisorForm.image" class="rounded-circle object-fit-cover flex-shrink-0 shadow" style="width: 70px; height: 70px; border: 2px solid #E7DCC3;" alt="Vista previa">
              <div class="flex-grow-1">
                <input type="file" class="form-control mb-2 admin-input text-white" accept="image/*" @change="handleAdvisorImageUpload">
                <input v-model="advisorForm.image" type="text" class="form-control form-control-sm admin-input text-white" placeholder="O URL de imagen...">
              </div>
            </div>
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Resumen Biográfico / Bio</label>
            <textarea v-model="advisorForm.bio" class="form-control admin-input text-white" rows="3" required placeholder="Escribe una reseña corta del perfil profesional..."></textarea>
          </div>

          <div class="col-12 text-end border-top border-secondary border-opacity-25 pt-3 mt-4">
            <button type="button" class="btn btn-outline-light me-2 px-4" :disabled="isSavingAdvisor" @click="showAdvisorModal = false">Cancelar</button>
            <button type="submit" class="btn btn-accent px-4 fw-bold text-dark-mountain d-inline-flex align-items-center gap-2" :disabled="isSavingAdvisor || isUploadingAdvisorImg">
              <span v-if="isSavingAdvisor || isUploadingAdvisorImg" class="spinner-border spinner-border-sm" role="status"></span>
              <span>{{ isUploadingAdvisorImg ? 'Subiendo foto...' : isSavingAdvisor ? 'Guardando...' : 'Guardar Integrante' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL EDITAR TOUR (EXP) -->
    <div v-if="showExpModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3">
      <div class="modal-card p-4 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 800px; max-height: 90vh; border-radius: 24px;">
        <div class="d-flex justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <h3 class="h5 fw-bold text-white mb-0">
            <i class="bi bi-compass-fill me-2 text-accent"></i>
            {{ modalMode === 'add' ? 'Añadir Nuevo Tour al Catálogo' : 'Editar Tour del Catálogo' }}
          </h3>
          <button class="btn-close btn-close-white" @click="showExpModal = false"></button>
        </div>

        <form @submit.prevent="saveExperience" class="row g-3">
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Título de la Experiencia</label>
            <input v-model="expForm.title" type="text" class="form-control admin-input text-white" required placeholder="Ej: Portillo y Laguna del Inca">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Subtítulo Corto</label>
            <input v-model="expForm.subtitle" type="text" class="form-control admin-input text-white" placeholder="Ej: Alta montaña y paisajes andinos">
          </div>
          
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Ubicación / Destino</label>
            <select v-model="expForm.destinationId" class="form-select admin-input text-white" required>
              <option
                v-for="dest in (contentStore.content.destinations || [])"
                :key="dest.id"
                :value="dest.id"
              >
                {{ dest.name }}
              </option>
              <option
                v-if="expForm.destinationId && !(contentStore.content.destinations || []).some(d => d.id === expForm.destinationId)"
                :value="expForm.destinationId"
              >
                {{ expForm.destinationId }}
              </option>
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Dificultad</label>
            <select v-model="expForm.difficulty" class="form-select admin-input text-white">
              <option value="easy">Fácil</option>
              <option value="moderate">Moderada</option>
              <option value="hard">Difícil</option>
              <option value="expert">Experto</option>
            </select>
          </div>

          <div class="col-md-4">
            <label class="form-label small fw-bold text-white">Precio Adulto / Base (CLP) *</label>
            <input v-model.number="expForm.basePrice" type="number" min="1000" step="500" class="form-control admin-input text-white" required>
          </div>
          <div class="col-md-4">
            <label class="form-label small fw-bold text-white">Precio Niño (CLP, opcional)</label>
            <input v-model.number="expForm.childPrice" type="number" min="0" step="500" class="form-control admin-input text-white" placeholder="Sin tarifa infantil">
            <div
              v-if="expForm.childPrice !== null && expForm.childPrice >= 0 && expForm.basePrice > 0 && expForm.childPrice < expForm.basePrice"
              class="small mt-1"
              style="color: #7EE8CF; font-size: 0.72rem;"
            >
              Ahorro infantil: {{ Math.round(((expForm.basePrice - expForm.childPrice) / expForm.basePrice) * 100) }}% (-{{ formatPrice(expForm.basePrice - expForm.childPrice) }})
            </div>
          </div>
          <div class="col-md-4">
            <label class="form-label small fw-bold text-white">Edad Máx. Niño (hasta 13 años)</label>
            <input
              v-model.number="expForm.childMaxAge"
              type="number"
              min="1"
              max="13"
              class="form-control admin-input text-white"
              placeholder="Ej: 13"
              @change="expForm.childMaxAge = expForm.childMaxAge ? Math.max(1, Math.min(13, Math.floor(Number(expForm.childMaxAge)))) : 13"
            >
          </div>
          <div class="col-md-12">
            <label class="form-label small fw-bold text-white">Horario</label>
            <input v-model="expForm.schedule" type="text" class="form-control admin-input text-white" placeholder="08:00 - 15:00">
          </div>

          <div class="col-6 col-md-3">
            <label class="form-label small fw-bold text-white">Duración</label>
            <input v-model.number="expForm.durationValue" type="number" min="1" max="30" class="form-control admin-input text-white" required>
          </div>
          <div class="col-6 col-md-3">
            <label class="form-label small fw-bold text-white">Unidad</label>
            <select v-model="expForm.durationUnit" class="form-select admin-input text-white">
              <option value="hours">Horas</option>
              <option value="days">Días</option>
            </select>
          </div>
          <div class="col-6 col-md-3">
            <label class="form-label small fw-bold text-white">Cupo Mín. Pax</label>
            <input v-model.number="expForm.minPax" type="number" min="1" max="50" class="form-control admin-input text-white" required>
          </div>
          <div class="col-6 col-md-3">
            <label class="form-label small fw-bold text-white">Cupo Máx. Pax</label>
            <input v-model.number="expForm.maxPax" type="number" min="1" max="100" class="form-control admin-input text-white" required>
          </div>

          <!-- Idiomas en que se realiza el Tour -->
          <div class="col-12">
            <label class="form-label small fw-bold text-white d-flex align-items-center justify-content-between mb-2">
              <span class="d-flex align-items-center gap-1.5">
                <i class="bi bi-translate text-accent"></i>
                <span>Idiomas del Tour (en qué idioma se realiza el guiado)</span>
              </span>
              <span class="badge bg-dark border border-secondary border-opacity-50 text-accent font-monospace" style="font-size: 0.75rem;">
                {{ formatLanguages(expForm.languages) }}
              </span>
            </label>
            
            <div class="p-3 rounded-4 admin-sub-card">
              <span class="small text-white opacity-85 d-block mb-2 fw-semibold" style="font-size: 0.78rem;">
                Selecciona uno o más idiomas disponibles para este guiado:
              </span>
              <div class="d-flex flex-wrap gap-2 mb-3">
                <button 
                  v-for="lang in availableLanguageOptions" 
                  :key="lang.id"
                  type="button" 
                  class="btn btn-sm d-inline-flex align-items-center gap-1.5 rounded-pill px-3 py-1.5 transition-all"
                  :class="isLanguageSelected(lang.id) ? 'btn-accent text-dark-mountain fw-bold shadow-sm' : 'btn-outline-secondary text-white'"
                  @click="toggleLanguage(lang.id)"
                >
                  <span>{{ lang.flag }}</span>
                  <span>{{ lang.label }}</span>
                  <i v-if="isLanguageSelected(lang.id)" class="bi bi-check2 ms-1"></i>
                </button>
              </div>

              <!-- Agregar otro idioma personalizado -->
              <div class="row g-2 align-items-center">
                <div class="col-12 col-sm-8">
                  <div class="input-group input-group-sm">
                    <span class="input-group-text bg-dark border-secondary border-opacity-25 text-white">
                      <i class="bi bi-globe"></i>
                    </span>
                    <input 
                      v-model="expForm.customLanguageInput" 
                      type="text" 
                      class="form-control admin-input text-white" 
                      placeholder="Escribe otro idioma (ej: Italiano, Chino) y pulsa Añadir..."
                      @keyup.enter.prevent="addCustomLanguage"
                    >
                    <button 
                      type="button" 
                      class="btn btn-sm btn-accent fw-bold text-dark-mountain px-3"
                      @click="addCustomLanguage"
                    >
                      <i class="bi bi-plus-lg me-1"></i>Añadir Idioma
                    </button>
                  </div>
                </div>
                <div class="col-12 col-sm-4">
                  <span class="small text-white opacity-75" style="font-size: 0.75rem;">
                    Se reflejará en la ficha del tour y reserva.
                  </span>
                </div>
              </div>

              <!-- Idiomas seleccionados actualmente -->
              <div v-if="expForm.languages && expForm.languages.length > 0" class="d-flex flex-wrap gap-1.5 mt-2 pt-2 border-top border-secondary border-opacity-25 align-items-center">
                <span class="small text-white opacity-75 me-2" style="font-size: 0.75rem;">Idiomas activos:</span>
                <span 
                  v-for="(l, idx) in expForm.languages" 
                  :key="idx"
                  class="badge bg-secondary bg-opacity-50 text-white border border-secondary border-opacity-50 d-inline-flex align-items-center gap-1.5 px-2.5 py-1"
                  style="font-size: 0.75rem;"
                >
                  {{ l }}
                  <button 
                    type="button" 
                    class="btn-close btn-close-white p-0" 
                    style="width: 10px; height: 10px; font-size: 0.55rem;"
                    @click="removeLanguage(idx)"
                    title="Quitar idioma"
                  ></button>
                </span>
              </div>
            </div>
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-2">Imagen de Portada (Archivo local o URL)</label>
            <div class="d-flex flex-column flex-sm-row gap-3 align-items-sm-center">
              <div v-if="isUploadingCover" class="rounded-3 border border-secondary border-opacity-25 d-flex align-items-center justify-content-center bg-dark bg-opacity-50 flex-shrink-0" style="width: 100px; height: 100px;">
                <div class="spinner-border spinner-border-sm text-accent" role="status"></div>
              </div>
              <div v-else-if="expForm.coverImageUrl" class="rounded-3 border border-secondary border-opacity-25 overflow-hidden flex-shrink-0" style="width: 100px; height: 100px;">
                <img :src="expForm.coverImageUrl" class="w-100 h-100 object-fit-cover" alt="Vista previa">
              </div>
              <div class="flex-grow-1">
                <input type="file" class="form-control mb-2 admin-input text-white" accept="image/*" @change="handleImageUpload">
                <input v-model="expForm.coverImageUrl" type="text" class="form-control admin-input text-white" placeholder="URL de la imagen...">
              </div>
            </div>
          </div>

          <!-- Imagen de Fondo de Cabecera (Banner del Tour) -->
          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-2 d-flex justify-content-between align-items-center">
              <span><i class="bi bi-aspect-ratio me-1 text-accent"></i>Imagen de Fondo de Cabecera (Banner del Título) - Opcional</span>
              <span class="badge bg-secondary text-white" style="font-size: 0.72rem;">Panorámica HD</span>
            </label>
            <div class="d-flex flex-column flex-sm-row gap-3 align-items-sm-center">
              <div v-if="isUploadingHero" class="rounded-3 border border-secondary border-opacity-25 d-flex align-items-center justify-content-center bg-dark bg-opacity-50 flex-shrink-0" style="width: 140px; height: 75px;">
                <div class="spinner-border spinner-border-sm text-accent" role="status"></div>
              </div>
              <div v-else-if="expForm.heroBannerUrl" class="rounded-3 border border-secondary border-opacity-25 overflow-hidden flex-shrink-0" style="width: 140px; height: 75px;">
                <img :src="expForm.heroBannerUrl" class="w-100 h-100 object-fit-cover" alt="Vista previa Banner">
              </div>
              <div class="flex-grow-1">
                <input type="file" class="form-control mb-2 admin-input text-white" accept="image/*" @change="handleHeroBannerUpload">
                <input v-model="expForm.heroBannerUrl" type="text" class="form-control admin-input text-white" placeholder="O pega una URL directa del banner panorámico...">
                <span class="small text-white opacity-75 d-block mt-1" style="font-size: 0.75rem;">
                  Esta imagen se mostrará en alta resolución detrás del título y subtítulo centrado. Si se deja vacía, se usará la imagen de portada.
                </span>
              </div>
            </div>
          </div>

          <!-- Galería de Fotos Adicionales -->
          <div class="col-12">
            <div class="p-3 rounded-4 admin-sub-card">
              <label class="form-label small fw-bold text-white mb-2 d-flex justify-content-between align-items-center">
                <span><i class="bi bi-images me-2 text-accent"></i>Galería de Fotos Adicionales (Imágenes secundarias del tour)</span>
                <span class="badge bg-accent text-dark-mountain fw-bold">{{ expForm.galleryUrls.length }} fotos</span>
              </label>

              <!-- Subir múltiples fotos locales o agregar URL -->
              <div v-if="isUploadingGallery" class="alert alert-info py-2 px-3 small d-flex align-items-center gap-2 mb-2">
                <span class="spinner-border spinner-border-sm" role="status"></span>
                <span>Subiendo y optimizando fotografías para la galería...</span>
              </div>
              <div class="row g-2 mb-3">
                <div class="col-12 col-sm-6">
                  <input type="file" multiple class="form-control form-control-sm admin-input text-white" accept="image/*" @change="handleMultipleGalleryUpload">
                  <span class="small text-white opacity-75" style="font-size: 0.75rem;">Selecciona una o varias imágenes locales (máx 2MB c/u)</span>
                </div>
                <div class="col-12 col-sm-6">
                  <div class="input-group input-group-sm">
                    <input v-model="expForm.galleryUrlInput" type="text" class="form-control admin-input text-white" placeholder="O pega una URL de foto..." @keyup.enter.prevent="addGalleryUrl">
                    <button class="btn btn-accent fw-bold text-dark-mountain" type="button" @click="addGalleryUrl">
                      <i class="bi bi-plus-circle-fill me-1"></i>Añadir
                    </button>
                  </div>
                </div>
              </div>

              <!-- Thumbnails Grid de la Galería -->
              <div v-if="expForm.galleryUrls.length > 0" class="d-flex flex-wrap gap-2 pt-2 border-top border-secondary border-opacity-25">
                <div v-for="(imgUrl, idx) in expForm.galleryUrls" :key="idx" class="position-relative rounded-3 overflow-hidden border border-secondary border-opacity-25 shadow-sm" style="width: 85px; height: 85px;">
                  <img :src="imgUrl" class="w-100 h-100 object-fit-cover" :alt="'Foto ' + (idx + 1)">
                  <button 
                    type="button"
                    class="btn btn-danger btn-sm p-0 position-absolute top-0 end-0 m-1 rounded-circle d-flex align-items-center justify-content-center"
                    style="width: 22px; height: 22px; font-size: 0.75rem; opacity: 0.95;"
                    @click="removeGalleryImage(idx)"
                    title="Eliminar foto de la galería"
                  >
                    <i class="bi bi-x"></i>
                  </button>
                </div>
              </div>
              <div v-else class="text-center py-3 text-white opacity-75 small">
                <i class="bi bi-image fs-4 d-block mb-1 text-accent"></i>
                Aún no hay fotos adicionales. Sube varias imágenes o agrega URLs para enriquecer la galería del tour.
              </div>
            </div>
          </div>

          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Etiquetas (separadas por coma)</label>
            <input v-model="expForm.tags" type="text" class="form-control admin-input text-white" placeholder="Montaña, Nieve, Volcán">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Categorías (separadas por coma)</label>
            <input v-model="expForm.categories" type="text" class="form-control admin-input text-white" placeholder="Aventura, Ecoturismo">
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Punto de Encuentro</label>
            <input v-model="expForm.meetingPoint" type="text" class="form-control admin-input text-white">
          </div>
          <div class="col-12">
            <label class="form-label small fw-bold text-white">Políticas de Cancelación</label>
            <input v-model="expForm.cancellationPolicy" type="text" class="form-control admin-input text-white">
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Resumen Corto</label>
            <input v-model="expForm.summary" type="text" class="form-control admin-input text-white" required max="140">
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Descripción Completa</label>
            <textarea v-model="expForm.description" class="form-control admin-input text-white" rows="4" required></textarea>
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Itinerario (`HH:MM - Título - Descripción`)</label>
            <textarea v-model="expForm.itineraryRaw" class="form-control admin-input text-white text-monospace" rows="5"></textarea>
          </div>

          <!-- Qué Incluye y Qué No Incluye -->
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white d-flex align-items-center gap-1">
              <i class="bi bi-check-circle-fill text-success"></i>
              <span>Qué Incluye el Tour (un ítem por línea)</span>
            </label>
            <textarea 
              v-model="expForm.includedRaw" 
              class="form-control admin-input text-white" 
              rows="4" 
              placeholder="Guía certificado&#10;Seguro de accidentes&#10;Equipo técnico completo&#10;Transporte ida y vuelta"
            ></textarea>
            <span class="small text-white opacity-75 d-block mt-1" style="font-size: 0.75rem;">Aparecerá en la sección 'Qué incluye' con check verde.</span>
          </div>

          <div class="col-md-6">
            <label class="form-label small fw-bold text-white d-flex align-items-center gap-1">
              <i class="bi bi-x-circle-fill text-danger"></i>
              <span>Qué NO Incluye el Tour (un ítem por línea)</span>
            </label>
            <textarea 
              v-model="expForm.notIncludedRaw" 
              class="form-control admin-input text-white" 
              rows="4" 
              placeholder="Propinas voluntarias&#10;Gastos personales&#10;Alimentación no descrita"
            ></textarea>
            <span class="small text-white opacity-75 d-block mt-1" style="font-size: 0.75rem;">Aparecerá en la sección 'Qué no incluye' con cruz roja.</span>
          </div>

          <!-- Garantías Oficiales del Tour (Personalizables) -->
          <div class="col-12">
            <label class="form-label small fw-bold text-white d-flex align-items-center justify-content-between">
              <span class="d-flex align-items-center gap-1">
                <i class="bi bi-shield-check text-accent"></i>
                <span>Garantías Oficiales del Tour (un ítem por línea)</span>
              </span>
              <span class="badge bg-accent text-dark-mountain fw-bold" style="font-size: 0.72rem;">Sellos Oficiales</span>
            </label>
            <textarea 
              v-model="expForm.guaranteesRaw" 
              class="form-control admin-input text-white" 
              rows="4" 
              placeholder="Prestador SERNATUR: Registro Oficial de Turismo N° 84219&#10;Seguro Incluido: Cobertura de rescate y asistencia en montaña&#10;Garantía Climática: Reprogramación 100% garantizada por clima&#10;Pago Cifrado: Transbank Webpay Plus estándar internacional PCI-DSS"
            ></textarea>
            <span class="small text-white opacity-75 d-block mt-1" style="font-size: 0.75rem;">
              Aparecerán en el bloque oficial de garantías en la página de reserva del tour. Formato recomendado: <code>Título: Detalle</code>.
            </span>
          </div>

          <div class="col-12" v-if="modalMode === 'edit' && editingExpId">
            <div class="p-2 px-3 rounded-3 admin-sub-card d-flex align-items-center justify-content-between">
              <span class="small text-white opacity-85">
                <i class="bi bi-link-45deg text-accent me-1"></i>Enlace oficial del tour:
                <code class="text-accent ms-1">/experiencias/{{ contentStore.experiences.find(e => e.id === editingExpId)?.slug }}</code>
              </span>
              <a :href="'/experiencias/' + contentStore.experiences.find(e => e.id === editingExpId)?.slug" target="_blank" class="btn btn-sm btn-outline-accent py-1 px-3 fw-semibold" style="font-size: 0.75rem;">
                <i class="bi bi-box-arrow-up-right me-1"></i>Ver en vivo
              </a>
            </div>
          </div>

          <div class="col-12 text-end border-top border-secondary border-opacity-25 pt-3 mt-4">
            <button type="button" class="btn btn-outline-light me-2 px-4" :disabled="isSavingExp" @click="showExpModal = false">Cancelar</button>
            <button type="submit" class="btn btn-accent px-4 fw-bold text-dark-mountain d-inline-flex align-items-center gap-2" :disabled="isSavingExp || isUploadingCover || isUploadingHero || isUploadingGallery">
              <span v-if="isSavingExp" class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
              <i v-else class="bi bi-check2-circle"></i>
              <span>{{ isSavingExp ? 'Guardando en la nube...' : 'Guardar Tour' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL CRM VENTA MANUAL -->
    <div v-if="showCrmModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3">
      <div class="modal-card p-4 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 600px; max-height: 85vh; border-radius: 24px;">
        <div class="d-flex justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <h3 class="h5 fw-bold text-white mb-0">
            <i class="bi bi-cart-plus-fill me-2 text-accent"></i>Registrar Venta / Reserva Manual
          </h3>
          <button class="btn-close btn-close-white" @click="showCrmModal = false"></button>
        </div>

        <form @submit.prevent="saveBooking" class="row g-3">
          <div class="col-md-7">
            <label class="form-label small fw-bold text-white">Nombre Completo del Cliente *</label>
            <input v-model="crmForm.customerName" type="text" class="form-control admin-input text-white" required placeholder="Nombre y Apellido">
          </div>
          <div class="col-md-5">
            <label class="form-label small fw-bold text-white">RUT / Pasaporte *</label>
            <input v-model="crmForm.customerRut" type="text" class="form-control admin-input text-white" required placeholder="12.345.678-9 o Pasaporte">
          </div>

          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Correo Electrónico *</label>
            <input v-model="crmForm.customerEmail" type="email" class="form-control admin-input text-white" required placeholder="correo@ejemplo.com">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Teléfono de Contacto *</label>
            <input v-model="crmForm.customerPhone" type="text" class="form-control admin-input text-white" required placeholder="+56 9 1234 5678">
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Experiencia / Tour Reservado</label>
            <select v-model="crmForm.experienceTitle" class="form-select admin-input text-white" required>
              <option v-for="exp in contentStore.experiences" :key="exp.id" :value="exp.title">
                {{ exp.title }} (${{ exp.pricing.basePrice.toLocaleString('es-CL') }})
              </option>
              <option value="Tour Personalizado / A Medida">Tour Personalizado / A Medida</option>
            </select>
          </div>

          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Fecha del Servicio</label>
            <input v-model="crmForm.bookingDate" type="date" class="form-control admin-input text-white" required>
          </div>
          <div class="col-md-3">
            <label class="form-label small fw-bold text-white">N° Pasajeros</label>
            <input v-model="crmForm.pax" type="number" class="form-control admin-input text-white" required min="1">
          </div>
          <div class="col-md-3">
            <label class="form-label small fw-bold text-white">Monto Total (CLP)</label>
            <input v-model="crmForm.totalPrice" type="number" class="form-control admin-input text-white" required>
          </div>

          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Método de Pago</label>
            <select v-model="crmForm.paymentMethod" class="form-select admin-input text-white">
              <option value="manual">Manual / Presencial en Oficina</option>
              <option value="transfer">Transferencia Bancaria Directa</option>
              <option value="cash">Efectivo en Destino</option>
              <option value="webpay">Webpay Plus (POS / Enlace)</option>
            </select>
          </div>

          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Estado Inicial</label>
            <select v-model="crmForm.status" class="form-select admin-input text-white">
              <option value="confirmed">Confirmado (Pagado)</option>
              <option value="pending">Pendiente de Pago</option>
              <option value="cancelled">Cancelado</option>
            </select>
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white">Notas u Observaciones del Cliente</label>
            <textarea v-model="crmForm.notes" class="form-control admin-input text-white" rows="2" placeholder="Requerimientos, restricciones médicas, abono 50%, etc."></textarea>
          </div>

          <div class="col-12 text-end border-top border-secondary border-opacity-25 pt-3 mt-4">
            <button type="button" class="btn btn-outline-light me-2 px-4" @click="showCrmModal = false">Cancelar</button>
            <button type="submit" class="btn btn-accent px-4 fw-bold text-dark-mountain">Registrar Reserva</button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL EDITAR DESCUENTO (PROMOCIÓN) -->
    <div v-if="showDiscountModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3">
      <div class="modal-card p-4 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 500px; max-height: 85vh; border-radius: 24px;">
        <div class="d-flex justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <h3 class="h5 fw-bold text-white mb-0">
            <i class="bi bi-ticket-perforated me-2 text-accent"></i>{{ discountMode === 'add' ? 'Nuevo Código de Descuento' : 'Editar Código' }}
          </h3>
          <button class="btn-close btn-close-white" @click="showDiscountModal = false"></button>
        </div>

        <form @submit.prevent="saveDiscount" class="row g-3">
          <div class="col-12">
            <label class="form-label small fw-bold text-white">Código (ej: VERANO20)</label>
            <input v-model="discountForm.code" type="text" class="form-control admin-input text-white text-uppercase" required>
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Tipo de Descuento</label>
            <select v-model="discountForm.type" class="form-select admin-input text-white" required>
              <option value="percentage">Porcentaje (%)</option>
              <option value="fixed_amount">Monto Fijo ($)</option>
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Valor</label>
            <input v-model="discountForm.value" type="number" class="form-control admin-input text-white" required min="1">
          </div>
          <div class="col-12 mt-3">
            <div class="form-check form-switch">
              <input v-model="discountForm.isActive" class="form-check-input" type="checkbox" id="discountStatusSwitch">
              <label class="form-check-label text-white ms-2" for="discountStatusSwitch">
                Código Activo (puede usarse en el carrito)
              </label>
            </div>
          </div>
          <div class="col-12 text-end border-top border-secondary border-opacity-25 pt-3 mt-4">
            <button type="button" class="btn btn-outline-light me-2 px-4" @click="showDiscountModal = false">Cancelar</button>
            <button type="submit" class="btn btn-accent px-4 fw-bold text-dark-mountain">Guardar Código</button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL GESTIONAR PAQUETE DE TOURS -->
    <div v-if="showPackageModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3" @click.self="showPackageModal = false">
      <div class="modal-card p-4 p-md-5 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 860px; max-height: 90vh; border-radius: 24px;">
        <div class="d-flex justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <div>
            <h3 class="h5 fw-bold text-white mb-1">
              <i class="bi bi-box-seam me-2 text-accent"></i>
              {{ packageMode === 'add' ? 'Crear Nuevo Paquete de Tours' : 'Editar Paquete' }}
            </h3>
            <p class="small text-white opacity-75 mb-0">Combina experiencias del catálogo con descuentos atractivos para tus clientes.</p>
          </div>
          <button class="btn-close btn-close-white" @click="showPackageModal = false" aria-label="Cerrar"></button>
        </div>

        <form @submit.prevent="savePackage" class="row g-4">
          
          <!-- DATOS GENERALES -->
          <div class="col-md-8">
            <label class="form-label small fw-bold text-white mb-1">Título del Paquete *</label>
            <input v-model="packageForm.title" type="text" class="form-control admin-input text-white fw-bold" required placeholder="Ej: Pack Volcanes & Aguas Termales">
          </div>

          <div class="col-md-4">
            <label class="form-label small fw-bold text-white mb-1">Badge / Etiqueta Promocional</label>
            <input v-model="packageForm.badgeText" type="text" class="form-control admin-input text-white" placeholder="Ej: Ahorra 15%, Más Vendido">
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-1">Descripción Atractiva *</label>
            <textarea v-model="packageForm.description" class="form-control admin-input text-white" rows="2" required placeholder="Describe las ventajas de reservar este combo multitour..."></textarea>
          </div>

          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-2">Imagen de Portada (Archivo local o URL)</label>
            <div class="d-flex flex-column flex-sm-row gap-3 align-items-sm-center">
              <div v-if="isUploadingPackageImg" class="rounded-3 border border-secondary border-opacity-25 d-flex align-items-center justify-content-center bg-dark bg-opacity-50 flex-shrink-0" style="width: 96px; height: 68px;">
                <div class="spinner-border spinner-border-sm text-accent" role="status"></div>
              </div>
              <div v-else-if="packageForm.imageUrl" class="flex-shrink-0 rounded-3 overflow-hidden border border-secondary border-opacity-50" style="width: 96px; height: 68px;">
                <img :src="packageForm.imageUrl" alt="Preview" class="w-100 h-100 object-fit-cover">
              </div>
              <div class="flex-grow-1">
                <input type="file" class="form-control form-control-sm mb-2 admin-input text-white" accept="image/*" :disabled="isUploadingPackageImg" @change="handlePackageImageUpload">
                <input v-model="packageForm.imageUrl" type="text" class="form-control admin-input text-white" required placeholder="O pega una URL / ruta de imagen...">
              </div>
            </div>
          </div>

          <!-- SELECTOR VISUAL DE TOURS DEL CATÁLOGO -->
          <div class="col-12 border-top border-secondary border-opacity-25 pt-3">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <label class="form-label small fw-bold text-white mb-0">
                <i class="bi bi-compass me-1 text-accent"></i>
                Selecciona los Tours que Incluye este Paquete ({{ packageForm.includedTourIds.length }} seleccionados):
              </label>
              <span class="badge bg-accent text-dark-mountain fw-bold">
                Mínimo 1 tour
              </span>
            </div>
            <p class="small text-white opacity-75 mb-3" style="font-size: 0.8rem;">
              Haz clic en cualquier tour para agregarlo o quitarlo del combo. El precio total se recalculará automáticamente.
            </p>

            <!-- Grid de selección de tours -->
            <div class="row g-2 overflow-y-auto custom-scrollbar p-1" style="max-height: 280px; border-radius: 12px; background: rgba(2, 44, 42, 0.4); border: 1px solid rgba(45, 212, 191, 0.2);">
              <div 
                v-for="exp in contentStore.experiences" 
                :key="exp.id" 
                class="col-md-6"
              >
                <div 
                  class="p-2 rounded-3 border d-flex align-items-center gap-2 cursor-pointer transition-all"
                  :style="packageForm.includedTourIds.includes(exp.id) ? 'background: rgba(231, 220, 195, 0.2); border-color: #E7DCC3;' : 'background: rgba(0, 0, 0, 0.2); border-color: rgba(255, 255, 255, 0.1);'"
                  @click="toggleTourSelection(exp.id)"
                >
                  <!-- Checkbox interactivo -->
                  <div class="form-check m-0 ms-1">
                    <input 
                      class="form-check-input" 
                      type="checkbox" 
                      :checked="packageForm.includedTourIds.includes(exp.id)"
                      @click.stop="toggleTourSelection(exp.id)"
                    >
                  </div>
                  
                  <!-- Thumbnail -->
                  <img :src="exp.coverImage.url" alt="Thumb" class="rounded-2 object-fit-cover flex-shrink-0" style="width: 45px; height: 45px;">

                  <!-- Datos -->
                  <div class="flex-grow-1 overflow-hidden">
                    <div class="fw-bold text-white small text-truncate">{{ exp.title }}</div>
                    <div class="d-flex justify-content-between align-items-center mt-1">
                      <span class="small text-white opacity-75" style="font-size: 0.72rem;">{{ exp.destinationId }}</span>
                      <span class="small fw-bold text-accent" style="font-size: 0.75rem;">{{ formatPrice(exp.pricing.basePrice) }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            
            <div v-if="packageForm.includedTourIds.length === 0" class="text-warning small mt-2">
              <i class="bi bi-exclamation-circle me-1"></i> Debes marcar al menos un tour para calcular el precio del paquete.
            </div>
          </div>

          <!-- ESTRATEGIA DE PRECIOS & DESCUENTOS -->
          <div class="col-12 p-3 rounded-4" style="background: rgba(3, 62, 59, 0.9); border: 1px solid rgba(45, 212, 191, 0.35);">
            <div class="d-flex flex-wrap justify-content-between align-items-center mb-3">
              <h5 class="h6 fw-bold text-white mb-0">
                <i class="bi bi-calculator me-1 text-accent"></i> Estrategia de Precio & Descuento
              </h5>
              
              <!-- Selector de Modo de Descuento -->
              <div class="btn-group btn-group-sm mt-2 mt-sm-0" role="group">
                <button 
                  type="button" 
                  class="btn"
                  :class="packageForm.pricingType === 'percentage' ? 'btn-accent fw-bold text-dark-mountain' : 'btn-outline-light'"
                  @click="packageForm.pricingType = 'percentage'"
                >
                  % Porcentaje
                </button>
                <button 
                  type="button" 
                  class="btn"
                  :class="packageForm.pricingType === 'fixed_discount' ? 'btn-accent fw-bold text-dark-mountain' : 'btn-outline-light'"
                  @click="packageForm.pricingType = 'fixed_discount'"
                >
                  $ Monto Descuento
                </button>
                <button 
                  type="button" 
                  class="btn"
                  :class="packageForm.pricingType === 'manual' ? 'btn-accent fw-bold text-dark-mountain' : 'btn-outline-light'"
                  @click="packageForm.pricingType = 'manual'"
                >
                  Precio Manual
                </button>
              </div>
            </div>

            <!-- Inputs según el modo -->
            <div class="row g-3 align-items-center mb-3">
              <div v-if="packageForm.pricingType === 'percentage'" class="col-md-6">
                <label class="form-label small text-white fw-bold mb-1">Porcentaje de Descuento al Combo (%)</label>
                <div class="input-group">
                  <input v-model.number="packageForm.discountPercentage" type="number" min="1" max="95" class="form-control admin-input text-white fw-bold" required>
                  <span class="input-group-text admin-input text-white border-start-0">% OFF</span>
                </div>
              </div>

              <div v-else-if="packageForm.pricingType === 'fixed_discount'" class="col-md-6">
                <label class="form-label small text-white fw-bold mb-1">Monto de Descuento ($)</label>
                <div class="input-group">
                  <span class="input-group-text admin-input text-white border-end-0">$</span>
                  <input v-model.number="packageForm.fixedDiscountAmount" type="number" min="1000" step="1000" class="form-control admin-input text-white fw-bold ps-0" required>
                </div>
              </div>

              <div v-else class="col-md-6">
                <label class="form-label small text-white fw-bold mb-1">Precio Final del Combo ($)</label>
                <div class="input-group">
                  <span class="input-group-text admin-input text-white border-end-0">$</span>
                  <input v-model.number="packageForm.manualBundlePrice" type="number" min="1000" step="1000" class="form-control admin-input text-white fw-bold ps-0" required>
                </div>
              </div>

              <!-- RESUMEN FINANCIERO EN VIVO -->
              <div class="col-md-6">
                <div class="p-3 rounded-3" style="background: rgba(2, 44, 42, 0.8); border: 1px solid rgba(45, 212, 191, 0.2);">
                  <div class="d-flex justify-content-between text-white small opacity-75 mb-1">
                    <span>Suma original ({{ packageForm.includedTourIds.length }} tours):</span>
                    <span class="text-decoration-line-through">{{ formatPrice(calculatedOriginalPrice) }}</span>
                  </div>
                  <div class="d-flex justify-content-between text-success small mb-1">
                    <span>Descuento aplicado:</span>
                    <span class="fw-bold">-{{ formatPrice(calculatedSavings) }} ({{ calculatedEffectivePercentage }}%)</span>
                  </div>
                  <div class="d-flex justify-content-between align-items-baseline pt-2 border-top border-secondary border-opacity-25">
                    <span class="fw-bold text-white small">Precio Oferta:</span>
                    <span class="fs-4 fw-bold text-accent">{{ formatPrice(calculatedBundlePrice) }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- SWITCH ESTADO -->
          <div class="col-12">
            <div class="form-check form-switch">
              <input v-model="packageForm.isActive" class="form-check-input" type="checkbox" id="packageStatusSwitch">
              <label class="form-check-label text-white ms-2" for="packageStatusSwitch">
                <strong>Publicar Paquete:</strong> Mostrarlo inmediatamente en el carrusel de la página de inicio
              </label>
            </div>
          </div>

          <!-- BOTONES DE ACCIÓN -->
          <div class="col-12 text-end border-top border-secondary border-opacity-25 pt-3 mt-4">
            <button type="button" class="btn btn-outline-light me-2 px-4" :disabled="isSavingPackage" @click="showPackageModal = false">
              Cancelar
            </button>
            <button 
              type="submit" 
              class="btn btn-accent px-5 fw-bold text-dark-mountain shadow-sm d-inline-flex align-items-center gap-2"
              :disabled="packageForm.includedTourIds.length === 0 || isSavingPackage || isUploadingPackageImg"
            >
              <span v-if="isSavingPackage || isUploadingPackageImg" class="spinner-border spinner-border-sm" role="status"></span>
              <i v-else class="bi bi-check-lg"></i>
              <span>{{ isUploadingPackageImg ? 'Subiendo foto...' : isSavingPackage ? 'Guardando...' : (packageMode === 'add' ? 'Crear Paquete' : 'Guardar Cambios') }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL: CALENDARIO DE OPERACIÓN Y CUPOS DIARIOS -->
    <div v-if="showAvailabilityModal && availabilityTargetExp" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3" @click.self="showAvailabilityModal = false">
      <div class="modal-card p-4 p-md-5 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 820px; max-height: 92vh; border-radius: 24px;">
        <div class="d-flex flex-wrap justify-content-between align-items-start mb-4 border-bottom border-secondary border-opacity-25 pb-3 gap-2">
          <div>
            <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-1 mb-2 text-uppercase" style="font-size: 0.7rem; letter-spacing: 0.08em;">
              Operación y Cupos Diarios
            </span>
            <h3 class="h4 fw-bold text-white mb-1 d-flex align-items-center flex-wrap gap-2">
              <span>{{ availabilityTargetExp.title }}</span>
              <span
                class="badge"
                :class="availabilityTargetExp.status === 'paused' ? 'bg-warning text-dark' : 'bg-success text-white'"
                style="font-size: 0.72rem;"
              >
                {{ availabilityTargetExp.status === 'paused' ? 'Pausado' : 'Activo' }}
              </span>
            </h3>
            <p class="small text-white opacity-75 mb-0">
              Define qué días opera este tour y cuántos cupos máximos de pasajeros se pueden vender por día.
            </p>
          </div>
          <button class="btn-close btn-close-white" @click="showAvailabilityModal = false" aria-label="Cerrar calendario"></button>
        </div>

        <!-- Modo de operación -->
        <div class="row g-3 mb-4">
          <div class="col-12 col-md-6">
            <button
              type="button"
              class="w-100 text-start p-3 rounded-4 border transition-all avail-mode-card"
              :class="availDraft.mode === 'open' ? 'avail-mode-card--active' : ''"
              @click="availDraft.mode = 'open'"
            >
              <div class="d-flex align-items-center gap-2 fw-bold text-white mb-1">
                <i class="bi bi-calendar-check text-accent"></i>
                <span>Abierto con bloqueos</span>
              </div>
              <div class="small text-white opacity-75">
                Opera todos los días habilitados de la semana salvo fechas específicas que marques como ocupadas/bloqueadas.
              </div>
            </button>
          </div>
          <div class="col-12 col-md-6">
            <button
              type="button"
              class="w-100 text-start p-3 rounded-4 border transition-all avail-mode-card"
              :class="availDraft.mode === 'allowlist' ? 'avail-mode-card--active' : ''"
              @click="availDraft.mode = 'allowlist'"
            >
              <div class="d-flex align-items-center gap-2 fw-bold text-white mb-1">
                <i class="bi bi-calendar2-check text-accent"></i>
                <span>Solo fechas habilitadas manualmente</span>
              </div>
              <div class="small text-white opacity-75">
                Ideal para temporadas o salidas fijas: los clientes solo podrán reservar en los días marcados en verde.
              </div>
            </button>
          </div>
        </div>

        <!-- Días de semana y cupo por defecto -->
        <div class="row g-3 mb-4 align-items-end">
          <div v-if="availDraft.mode === 'open'" class="col-12 col-lg-7">
            <label class="form-label small fw-bold text-accent mb-2">Días de la semana operativos</label>
            <div class="d-flex flex-wrap gap-1">
              <button
                v-for="wd in WEEKDAY_OPTIONS"
                :key="wd.value"
                type="button"
                class="btn btn-sm fw-bold rounded-pill px-3 py-1"
                :class="availDraft.weekdays.includes(wd.value) ? 'btn-accent text-dark-mountain' : 'btn-outline-light opacity-75'"
                @click="toggleAdminWeekday(wd.value)"
              >
                {{ wd.label }}
              </button>
            </div>
          </div>
          <div :class="availDraft.mode === 'open' ? 'col-12 col-lg-5' : 'col-12 col-md-6'">
            <label for="admin-default-daily-quota" class="form-label small fw-bold text-accent mb-2">
              Cupo máximo diario por defecto (pax)
            </label>
            <input
              id="admin-default-daily-quota"
              :value="availDraft.defaultDailyQuota ?? ''"
              type="number"
              min="1"
              max="200"
              placeholder="Sin límite diario"
              class="form-control form-control-sm admin-input text-white"
              @input="(e) => {
                const v = (e.target as HTMLInputElement).value.trim();
                availDraft.defaultDailyQuota = v === '' ? null : Math.max(1, Math.floor(Number(v) || 1));
              }"
            />
          </div>
        </div>

        <!-- Calendario mensual interactivo -->
        <div class="p-3 p-md-4 rounded-4 border border-light border-opacity-25 mb-3" style="background: rgba(5, 38, 36, 0.72);">
          <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
            <div class="d-flex align-items-center gap-2">
              <button
                type="button"
                class="btn btn-sm btn-outline-light rounded-circle"
                style="width: 34px; height: 34px;"
                :disabled="!canGoPrevAvailMonth"
                @click="prevAvailMonth"
                aria-label="Mes anterior"
              >
                <i class="bi bi-chevron-left"></i>
              </button>
              <h4 class="h6 fw-bold text-white mb-0 text-capitalize px-2">{{ availMonthTitle }}</h4>
              <button
                type="button"
                class="btn btn-sm btn-outline-light rounded-circle"
                style="width: 34px; height: 34px;"
                @click="nextAvailMonth"
                aria-label="Mes siguiente"
              >
                <i class="bi bi-chevron-right"></i>
              </button>
            </div>

            <div class="d-flex flex-wrap gap-2 small">
              <span class="d-inline-flex align-items-center gap-1"><span class="avail-legend-dot avail-legend-dot--open"></span>Operativo</span>
              <span class="d-inline-flex align-items-center gap-1"><span class="avail-legend-dot avail-legend-dot--closed"></span>Bloqueado / Cerrado</span>
              <span class="d-inline-flex align-items-center gap-1"><span class="avail-legend-dot avail-legend-dot--custom"></span>Cupo específico</span>
            </div>
          </div>

          <!-- Cabecera días -->
          <div class="admin-cal-grid admin-cal-header mb-2">
            <div>Lun</div><div>Mar</div><div>Mié</div><div>Jue</div><div>Vie</div><div>Sáb</div><div>Dom</div>
          </div>

          <!-- Celdas -->
          <div class="admin-cal-grid">
            <template v-for="cell in availCalendarCells" :key="cell.key">
              <div v-if="cell.empty" class="admin-cal-empty"></div>
              <button
                v-else
                type="button"
                class="admin-cal-day"
                :class="{
                  'admin-cal-day--past': cell.isPast,
                  'admin-cal-day--open': !cell.isPast && cell.enabled,
                  'admin-cal-day--closed': !cell.isPast && !cell.enabled,
                  'admin-cal-day--selected': cell.isSelected,
                  'admin-cal-day--custom': cell.hasCustomQuota
                }"
                :disabled="cell.isPast"
                @click="selectAdminCalendarDate(cell.dateStr!)"
              >
                <span class="admin-cal-day__num">{{ cell.dayNum }}</span>
                <span v-if="!cell.isPast && cell.enabled && cell.quota !== null && cell.quota !== undefined" class="admin-cal-day__quota">
                  {{ cell.bookedPax ? `${cell.bookedPax}/${cell.quota}` : `${cell.quota}p` }}
                </span>
                <span v-else-if="!cell.isPast && !cell.enabled" class="admin-cal-day__closed-tag">
                  Cerr.
                </span>
              </button>
            </template>
          </div>

          <!-- Inspector del día seleccionado -->
          <div v-if="selectedCalendarDate" class="mt-3 pt-3 border-top border-light border-opacity-25">
            <div class="row g-3 align-items-center">
              <div class="col-12 col-md-5">
                <div class="small text-accent fw-bold text-uppercase" style="font-size: 0.7rem;">Día seleccionado</div>
                <div class="fw-bold text-white text-capitalize">{{ formatSelectedCalendarLabel(selectedCalendarDate) }}</div>
                <div class="small text-white opacity-75">
                  Reservas confirmadas hoy: <strong class="text-white">{{ availConfirmedBookedMap[selectedCalendarDate] || 0 }} pax</strong>
                </div>
              </div>
              <div class="col-12 col-md-3">
                <div class="d-flex gap-2">
                  <button
                    type="button"
                    class="btn btn-sm flex-grow-1 fw-bold"
                    :class="selectedDayStatus?.reason !== 'blocked' && selectedDayStatus?.reason !== 'not_enabled' && selectedDayStatus?.reason !== 'weekday_closed' ? 'btn-success' : 'btn-outline-success'"
                    @click="setAdminDateEnabled(selectedCalendarDate, true)"
                  >
                    Habilitar
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm flex-grow-1 fw-bold"
                    :class="selectedDayStatus?.reason === 'blocked' || selectedDayStatus?.reason === 'not_enabled' || selectedDayStatus?.reason === 'weekday_closed' ? 'btn-danger' : 'btn-outline-danger'"
                    @click="setAdminDateEnabled(selectedCalendarDate, false)"
                  >
                    Bloquear
                  </button>
                </div>
              </div>
              <div class="col-12 col-md-4">
                <label for="admin-day-quota-input" class="form-label small fw-bold text-accent mb-1">Cupo para este día</label>
                <div class="input-group input-group-sm">
                  <input
                    id="admin-day-quota-input"
                    v-model="selectedDayQuotaInput"
                    type="number"
                    min="0"
                    max="200"
                    :placeholder="availDraft.defaultDailyQuota ? `Por defecto (${availDraft.defaultDailyQuota})` : 'Sin límite'"
                    class="form-control admin-input text-white"
                    @input="applySelectedDayQuota"
                  />
                  <button
                    v-if="selectedDayQuotaInput !== ''"
                    type="button"
                    class="btn btn-outline-light"
                    title="Volver al cupo por defecto"
                    @click="clearSelectedDayQuota"
                  >
                    <i class="bi bi-arrow-counterclockwise"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Acciones rápidas del mes -->
        <div class="d-flex flex-wrap gap-2 mb-4">
          <button type="button" class="btn btn-sm btn-outline-light" @click="applyAvailMonthQuickAction('enable-all')">
            <i class="bi bi-check2-all me-1"></i>Habilitar todo el mes
          </button>
          <button type="button" class="btn btn-sm btn-outline-light" @click="applyAvailMonthQuickAction('enable-weekends')">
            <i class="bi bi-sun me-1"></i>Habilitar fines de semana del mes
          </button>
          <button type="button" class="btn btn-sm btn-outline-warning" @click="applyAvailMonthQuickAction('block-all')">
            <i class="bi bi-slash-circle me-1"></i>Bloquear todo el mes
          </button>
          <button type="button" class="btn btn-sm btn-outline-danger ms-auto" @click="applyAvailMonthQuickAction('reset')">
            <i class="bi bi-arrow-counterclockwise me-1"></i>Restablecer reglas
          </button>
        </div>

        <div class="d-flex justify-content-end gap-2 pt-3 border-top border-secondary border-opacity-25">
          <button type="button" class="btn btn-outline-light px-4" @click="showAvailabilityModal = false">
            Cancelar
          </button>
          <button
            type="button"
            class="btn btn-accent px-5 fw-bold text-dark-mountain shadow-sm"
            :disabled="isSavingAvailability"
            @click="saveExperienceAvailability"
          >
            <span v-if="isSavingAvailability" class="spinner-border spinner-border-sm me-2"></span>
            <i v-else class="bi bi-check-lg me-1"></i>
            Guardar Calendario y Cupos
          </button>
        </div>
      </div>
    </div>

    <!-- MODAL: FICHA DE RESERVA & NÓMINA DE PASAJEROS -->
    <div v-if="showBookingDetailsModal && selectedBookingForDetails" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3" @click.self="showBookingDetailsModal = false">
      <div class="modal-card p-4 p-md-5 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 900px; max-height: 90vh; border-radius: 24px;">
        <!-- Header -->
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3 gap-2">
          <div>
            <div class="d-flex align-items-center gap-2 mb-1">
              <span class="badge bg-accent text-dark-mountain fw-bold px-3 py-1 font-monospace">
                {{ selectedBookingForDetails.buyOrder || selectedBookingForDetails.id }}
              </span>
              <span 
                class="badge px-3 py-1 text-uppercase fw-bold"
                :class="{
                  'bg-warning text-dark': selectedBookingForDetails.status === 'pending',
                  'bg-success text-white': selectedBookingForDetails.status === 'confirmed',
                  'bg-danger text-white': selectedBookingForDetails.status === 'cancelled'
                }"
              >
                {{ selectedBookingForDetails.status === 'confirmed' ? 'Confirmada / Pagada' : selectedBookingForDetails.status === 'pending' ? 'Pendiente' : 'Cancelada' }}
              </span>
            </div>
            <h3 class="h4 fw-bold text-white mb-0 font-serif">
              {{ selectedBookingForDetails.experienceTitle }}
            </h3>
          </div>
          <div class="d-flex align-items-center gap-2">
            <button class="btn btn-sm btn-outline-accent" @click="copyManifestToClipboard" title="Copiar nómina al portapapeles">
              <i class="bi bi-clipboard-check me-1"></i> Copiar Nómina
            </button>
            <button class="btn-close btn-close-white" @click="showBookingDetailsModal = false" aria-label="Cerrar"></button>
          </div>
        </div>

        <div class="row g-4 mb-4">
          <!-- Tarjeta Titular / Contacto -->
          <div class="col-md-6">
            <div class="p-3 rounded-4 h-100" style="background: rgba(2, 44, 42, 0.6); border: 1px solid rgba(45, 212, 191, 0.25);">
              <h5 class="small fw-bold text-accent text-uppercase mb-3 tracking-wider">
                <i class="bi bi-person-badge me-1"></i> Datos del Titular / Comprador
              </h5>
              <div class="mb-2">
                <span class="text-white opacity-75 small d-block">Nombre Completo:</span>
                <span class="fw-bold text-white">{{ selectedBookingForDetails.customerName }}</span>
              </div>
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <span class="text-white opacity-75 small d-block">RUT / Documento:</span>
                  <span class="fw-semibold text-white">{{ selectedBookingForDetails.customerRut || 'N/A' }}</span>
                </div>
                <div class="col-6">
                  <span class="text-white opacity-75 small d-block">Teléfono / WhatsApp:</span>
                  <a 
                    v-if="selectedBookingForDetails.customerPhone" 
                    :href="'https://wa.me/' + selectedBookingForDetails.customerPhone.replace(/[^0-9]/g, '')" 
                    target="_blank" 
                    class="text-accent text-decoration-none fw-semibold"
                  >
                    <i class="bi bi-whatsapp me-1 text-success"></i>{{ selectedBookingForDetails.customerPhone }}
                  </a>
                  <span v-else class="text-white">N/A</span>
                </div>
              </div>
              <div>
                <span class="text-white opacity-75 small d-block">Correo Electrónico:</span>
                <a :href="'mailto:' + selectedBookingForDetails.customerEmail" class="text-white-50 text-decoration-none">
                  {{ selectedBookingForDetails.customerEmail || 'N/A' }}
                </a>
              </div>
            </div>
          </div>

          <!-- Tarjeta Detalles de Expedición & Pago -->
          <div class="col-md-6">
            <div class="p-3 rounded-4 h-100" style="background: rgba(2, 44, 42, 0.6); border: 1px solid rgba(45, 212, 191, 0.25);">
              <h5 class="small fw-bold text-accent text-uppercase mb-3 tracking-wider">
                <i class="bi bi-credit-card-2-front me-1"></i> Detalles de la Reserva & Pago
              </h5>
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <span class="text-white opacity-75 small d-block">Fecha Salida:</span>
                  <span class="fw-bold text-white">{{ selectedBookingForDetails.bookingDate }}</span>
                </div>
                <div class="col-6">
                  <span class="text-white opacity-75 small d-block">Pasajeros:</span>
                  <span class="badge bg-dark text-accent border border-accent border-opacity-25 px-2 py-1">
                    <i class="bi bi-people-fill me-1"></i>{{ selectedBookingForDetails.pax }} PAX
                  </span>
                </div>
              </div>
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <span class="text-white opacity-75 small d-block">Método de Pago:</span>
                  <span v-if="selectedBookingForDetails.paymentMethod === 'webpay'" class="badge bg-danger text-white">
                    <i class="bi bi-credit-card me-1"></i>Transbank Webpay
                  </span>
                  <span v-else-if="selectedBookingForDetails.paymentMethod === 'whatsapp' || selectedBookingForDetails.source === 'whatsapp'" class="badge bg-success text-white">
                    <i class="bi bi-whatsapp me-1"></i>Venta WhatsApp
                  </span>
                  <span v-else-if="selectedBookingForDetails.paymentMethod === 'transfer'" class="badge bg-info text-dark">
                    <i class="bi bi-bank me-1"></i>Transferencia
                  </span>
                  <span v-else class="badge bg-secondary text-white">
                    <i class="bi bi-wallet2 me-1"></i>Manual
                  </span>
                </div>
                <div class="col-6">
                  <span class="text-white opacity-75 small d-block">Monto Total:</span>
                  <span class="fs-5 fw-bold text-accent">{{ formatPrice(selectedBookingForDetails.totalPrice || 0) }}</span>
                </div>
              </div>
              <div v-if="selectedBookingForDetails.authorizationCode" class="small text-white-50">
                <i class="bi bi-shield-check text-accent me-1"></i>Cod. Autorización: <strong class="text-white">{{ selectedBookingForDetails.authorizationCode }}</strong>
                <span v-if="selectedBookingForDetails.cardLast4"> (Tarjeta: **** {{ selectedBookingForDetails.cardLast4 }})</span>
              </div>
              <div v-if="selectedBookingForDetails.notes" class="mt-2 pt-2 border-top border-secondary border-opacity-25 small">
                <span class="text-white opacity-75 d-block">Notas:</span>
                <span class="text-white fst-italic">{{ selectedBookingForDetails.notes }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Nómina Completa de Pasajeros -->
        <div class="mb-4">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h5 class="h6 fw-bold text-white mb-0 text-uppercase tracking-wider">
              <i class="bi bi-person-lines-fill text-accent me-2"></i>
              Nómina Completa de Pasajeros ({{ (selectedBookingForDetails.passengers && selectedBookingForDetails.passengers.length > 0) ? selectedBookingForDetails.passengers.length : selectedBookingForDetails.pax }} viajeros)
            </h5>
            <span class="badge bg-emerald text-white px-2 py-1 small">
              Registro Obligatorio SERNATUR / Guía
            </span>
          </div>

          <!-- Si existen pasajeros registrados detallados -->
          <div v-if="selectedBookingForDetails.passengers && selectedBookingForDetails.passengers.length > 0" class="table-responsive rounded-3 border border-secondary border-opacity-25">
            <table class="table table-dark table-hover mb-0 align-middle small">
              <thead style="background: rgba(4, 93, 86, 0.9);">
                <tr>
                  <th scope="col" style="width: 40px;" class="text-center">#</th>
                  <th scope="col">Nombre Pasajero</th>
                  <th scope="col">RUT / Pasaporte</th>
                  <th scope="col">Edad</th>
                  <th scope="col">Teléfono</th>
                  <th scope="col">Contacto de Emergencia</th>
                  <th scope="col">Ficha Médica / Alergias</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(pax, idx) in selectedBookingForDetails.passengers" :key="idx">
                  <td class="text-center fw-bold text-accent">{{ Number(idx) + 1 }}</td>
                  <td class="fw-bold text-white">
                    {{ pax.fullName || 'No especificado' }}
                    <span v-if="idx === 0" class="badge bg-primary text-white ms-1" style="font-size: 0.65rem;">Titular</span>
                  </td>
                  <td>
                    <span class="badge bg-dark text-white border border-secondary border-opacity-50 font-monospace">
                      {{ pax.documentNumber || pax.documentId || selectedBookingForDetails.customerRut || 'N/A' }}
                    </span>
                  </td>
                  <td>{{ pax.age ? `${pax.age} años` : '-' }}</td>
                  <td>
                    <span v-if="pax.phone">{{ pax.phone }}</span>
                    <span v-else-if="idx === 0">{{ selectedBookingForDetails.customerPhone }}</span>
                    <span v-else class="text-white-50">-</span>
                  </td>
                  <td>
                    <div v-if="pax.emergencyContactName || pax.emergencyContactPhone">
                      <span class="d-block fw-semibold text-white">{{ pax.emergencyContactName || 'Contacto' }}</span>
                      <small class="text-accent">{{ pax.emergencyContactPhone }}</small>
                    </div>
                    <span v-else class="text-white-50">-</span>
                  </td>
                  <td>
                    <span v-if="pax.medicalConditions" class="badge bg-warning text-dark text-wrap text-start">
                      <i class="bi bi-heart-pulse-fill me-1"></i>{{ pax.medicalConditions }}
                    </span>
                    <span v-else class="text-success small"><i class="bi bi-check-circle me-1"></i>Ninguna</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Si es una venta rápida donde solo se tiene al titular -->
          <div v-else class="p-4 rounded-3 text-center" style="background: rgba(2, 44, 42, 0.4); border: 1px dashed rgba(45, 212, 191, 0.3);">
            <i class="bi bi-info-circle fs-3 text-accent mb-2 d-block"></i>
            <p class="mb-2 text-white fw-semibold">
              Esta reserva fue generada inicialmente con los datos del Titular principal:
            </p>
            <p class="mb-3 text-accent font-monospace">
              {{ selectedBookingForDetails.customerName }} ({{ selectedBookingForDetails.customerRut || 'Sin RUT' }}) - {{ selectedBookingForDetails.customerPhone }}
            </p>
            <p class="small text-white opacity-75 mb-0">
              Total de cupos reservados: <strong>{{ selectedBookingForDetails.pax }} PAX</strong>. Si necesitas completar la nómina de acompañantes para el seguro de turismo aventura, puedes solicitarla por WhatsApp al titular.
            </p>
          </div>
        </div>

        <!-- Acciones en el Modal -->
        <div class="d-flex flex-wrap justify-content-between align-items-center pt-3 border-top border-secondary border-opacity-25 gap-3">
          <div class="d-flex align-items-center gap-2">
            <span class="small text-white opacity-75">Cambiar estado rápido:</span>
            <button 
              class="btn btn-sm btn-outline-warning" 
              :class="{ 'active fw-bold': selectedBookingForDetails.status === 'pending' }"
              @click="updateBookingStatus(selectedBookingForDetails.id, 'pending'); selectedBookingForDetails.status = 'pending'"
            >
              Pendiente
            </button>
            <button 
              class="btn btn-sm btn-outline-success" 
              :class="{ 'active fw-bold': selectedBookingForDetails.status === 'confirmed' }"
              @click="updateBookingStatus(selectedBookingForDetails.id, 'confirmed'); selectedBookingForDetails.status = 'confirmed'"
            >
              Confirmado
            </button>
            <button 
              class="btn btn-sm btn-outline-danger" 
              :class="{ 'active fw-bold': selectedBookingForDetails.status === 'cancelled' }"
              @click="updateBookingStatus(selectedBookingForDetails.id, 'cancelled'); selectedBookingForDetails.status = 'cancelled'"
            >
              Cancelado
            </button>
          </div>
          <div>
            <button type="button" class="btn btn-accent px-4 fw-bold text-dark-mountain" @click="showBookingDetailsModal = false">
              Cerrar Ficha
            </button>
          </div>
        </div>
      </div>
    </div>
    </div>

    <!-- MODAL GESTIÓN DE DESTINO WEB -->
    <div v-if="showDestinationModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3">
      <div class="modal-card p-4 shadow-lg overflow-y-auto text-white" style="width: 100%; max-width: 720px; max-height: 90vh; border-radius: 24px;">
        <div class="d-flex justify-content-between align-items-center mb-4 border-bottom border-secondary border-opacity-25 pb-3">
          <h3 class="h5 fw-bold text-white mb-0">
            <i class="bi bi-geo-alt-fill me-2 text-accent"></i>
            {{ destinationMode === 'add' ? 'Nuevo Destino Web' : 'Editar Destino Web' }}
          </h3>
          <button type="button" class="btn-close btn-close-white" @click="showDestinationModal = false"></button>
        </div>

        <form @submit.prevent="saveDestinationForm" class="row g-3">
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Nombre del Destino *</label>
            <input v-model="destinationForm.name" type="text" class="form-control admin-input text-white" required placeholder="Ej: Cordillera de Santiago">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Badge / Etiqueta</label>
            <input v-model="destinationForm.badge" type="text" class="form-control admin-input text-white" placeholder="Ej: Alta Montaña">
          </div>
          <div class="col-md-8">
            <label class="form-label small fw-bold text-white">Subtítulo Corto</label>
            <input v-model="destinationForm.subtitle" type="text" class="form-control admin-input text-white" placeholder="Ej: Farellones, Valle Nevado y Parques">
          </div>
          <div class="col-md-4">
            <label class="form-label small fw-bold text-white">Slug (URL)</label>
            <input v-model="destinationForm.slug" type="text" class="form-control admin-input text-white" placeholder="Auto si se deja vacío">
          </div>
          <div class="col-12">
            <label class="form-label small fw-bold text-white">Descripción del Destino</label>
            <textarea v-model="destinationForm.description" class="form-control admin-input text-white" rows="3" placeholder="Breve descripción visible en tarjetas y cabecera de destino..."></textarea>
          </div>
          <div class="col-12">
            <label class="form-label small fw-bold text-white mb-2">Fotografía de Portada del Destino</label>
            <div class="d-flex flex-column flex-sm-row gap-3 align-items-sm-center">
              <div v-if="destinationForm.image" class="rounded-3 border border-secondary border-opacity-25 overflow-hidden flex-shrink-0" style="width: 130px; height: 90px;">
                <img :src="destinationForm.image" class="w-100 h-100 object-fit-cover" alt="Preview destino">
              </div>
              <div class="flex-grow-1">
                <input type="file" class="form-control mb-2 admin-input text-white" accept="image/*" @change="handleDestinationImageUpload">
                <input v-model="destinationForm.image" type="text" class="form-control admin-input text-white" placeholder="O pega una URL externa de imagen...">
              </div>
            </div>
          </div>
          <div class="col-12">
            <div class="form-check form-switch mt-1">
              <input id="destShowInHome" v-model="destinationForm.showInHome" class="form-check-input" type="checkbox">
              <label class="form-check-label small fw-semibold text-white" for="destShowInHome">
                Mostrar este destino en el mosaico de la Página de Inicio
              </label>
            </div>
          </div>
          <div class="col-12 d-flex justify-content-end gap-2 pt-3 border-top border-secondary border-opacity-25">
            <button type="button" class="btn btn-outline-light px-3 py-2 fw-semibold" :disabled="isSavingDestination" @click="showDestinationModal = false">
              Cancelar
            </button>
            <button type="submit" class="btn btn-accent px-4 py-2 fw-bold text-dark-mountain shadow d-inline-flex align-items-center gap-2" :disabled="isSavingDestination || isUploadingDestImg">
              <span v-if="isSavingDestination || isUploadingDestImg" class="spinner-border spinner-border-sm" role="status"></span>
              <i v-else class="bi bi-check2-circle"></i>
              <span>{{ isUploadingDestImg ? 'Subiendo foto...' : isSavingDestination ? 'Guardando...' : 'Guardar Destino' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL AVISO WHATSAPP PDF DESCARGADO -->
    <div v-if="showWhatsAppPdfModal" class="modal-backdrop-custom d-flex align-items-center justify-content-center p-3">
      <div class="modal-card p-4 shadow-lg text-white text-center" style="max-width: 480px; border-radius: 24px;">
        <div class="mb-3">
          <div class="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-2" style="background: rgba(37, 211, 102, 0.15); border: 2px solid #25D366;">
            <i class="bi bi-file-earmark-pdf-fill text-accent fs-1"></i>
          </div>
          <h4 class="h5 fw-bold text-white mb-1">¡PDF Oficial Listo para WhatsApp!</h4>
          <p class="small text-white opacity-85 mb-0">
            El archivo <strong class="text-accent">{{ `Cotizacion-${quoteForm.quoteNumber}.pdf` }}</strong> se ha descargado automáticamente en tu equipo y se abrió el chat de WhatsApp.
          </p>
        </div>

        <div class="p-3 rounded-3 text-start mb-3" style="background: rgba(255,255,255,0.06); border: 1px dashed rgba(231,220,195,0.4); font-size: 0.8rem;">
          <div class="fw-bold text-accent mb-1"><i class="bi bi-info-circle me-1"></i>Paso final:</div>
          <div class="text-white opacity-85">
            Solo arrastra o adjunta el archivo PDF descargado desde tu carpeta de <em>Descargas</em> al chat de WhatsApp para que el cliente reciba la cotización formal en 1 página.
          </div>
        </div>

        <div class="d-flex justify-content-center gap-2">
          <button type="button" class="btn btn-sm btn-outline-light px-3 py-2" @click="downloadQuotePdf">
            <i class="bi bi-arrow-clockwise me-1"></i> Re-descargar PDF
          </button>
          <button type="button" class="btn btn-sm btn-accent px-4 py-2 fw-bold text-dark-mountain shadow" @click="showWhatsAppPdfModal = false">
            <i class="bi bi-check-lg me-1"></i> ¡Entendido!
          </button>
        </div>
      </div>
    </div>

    <!-- FLOATING TOAST NOTIFICATION -->
    <Transition name="slide-fade">
      <div
        v-if="showToast"
        class="admin-toast p-3 shadow-lg rounded-4 fw-bold d-flex align-items-center text-white"
        :class="{
          'admin-toast--error': toastType === 'error',
          'admin-toast--warning': toastType === 'warning'
        }"
        role="alert"
      >
        <i
          class="bi me-2 fs-5"
          :class="{
            'bi-check-circle-fill text-accent': toastType === 'success',
            'bi-x-circle-fill text-white': toastType === 'error',
            'bi-exclamation-triangle-fill text-warning': toastType === 'warning'
          }"
        ></i>
        <span>{{ toastMessage }}</span>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
@import '@/assets/styles/variables';

.admin-container,
.admin-workspace-shell {
  padding-top: 28px;
  background:
    radial-gradient(ellipse 80% 45% at 20% 0%, rgba(20, 126, 121, 0.24) 0%, rgba(8, 52, 50, 0) 70%),
    linear-gradient(180deg, #093533 0%, #072624 52%, #051B1A 100%);
  color: #F4FAF9;
  min-height: 100vh;
}

/* Colores y Tokens Sincronizados con Paleta Oficial Wamani */
$dark-mountain: #147E79;
$dark-inner: #0D5B57;
$accent-turquoise: #E3F0EE;

.text-dark-mountain {
  color: #083432 !important;
}

.text-accent {
  color: $accent-turquoise !important;
}

.text-amber {
  color: #FBBF24 !important;
}

.bg-accent {
  background-color: $accent-turquoise !important;
  color: #083432 !important;
}

.btn-accent {
  background-color: $accent-turquoise !important;
  color: #083432 !important;
  border: none;
  font-weight: 700;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease, box-shadow 0.2s ease;

  &:hover {
    background-color: #FFFFFF !important;
    color: #083432 !important;
    transform: translateY(-2px);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.26);
  }

  &:active {
    transform: scale(0.97);
  }
}

.btn-outline-accent {
  border: 1px solid rgba(227, 240, 238, 0.42);
  color: $accent-turquoise;
  background: transparent;
  transition: background-color 0.2s ease, color 0.2s ease, border-color 0.2s ease;

  &:hover {
    background-color: $accent-turquoise;
    border-color: $accent-turquoise;
    color: #083432;
  }
}

/* Cards y Superficies Wamani Profundo + Bruma #E3F0EE */
.admin-header-card {
  background: linear-gradient(145deg, rgba(20, 126, 121, 0.22) 0%, rgba(8, 52, 50, 0.68) 100%);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(227, 240, 238, 0.16);
  box-shadow: 0 16px 38px -16px rgba(0, 0, 0, 0.42);
}

.admin-tabs-card {
  background-color: rgba(8, 48, 46, 0.82);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(227, 240, 238, 0.14);
  box-shadow: 0 12px 28px -12px rgba(0, 0, 0, 0.34);
}

.admin-module-card {
  background: linear-gradient(160deg, rgba(13, 74, 71, 0.68) 0%, rgba(8, 42, 40, 0.88) 100%);
  border: 1px solid rgba(227, 240, 238, 0.14);
  box-shadow: 0 14px 34px -14px rgba(0, 0, 0, 0.36);
  transition: border-color 0.22s ease;

  &:hover {
    border-color: rgba(227, 240, 238, 0.24);
  }
}

.admin-sub-card {
  background-color: rgba(6, 33, 31, 0.78);
  border: 1px solid rgba(227, 240, 238, 0.14);
}

.admin-kpi-card {
  background: linear-gradient(145deg, rgba(20, 126, 121, 0.28) 0%, rgba(8, 44, 42, 0.88) 100%);
  border: 1px solid rgba(227, 240, 238, 0.18);
  font-variant-numeric: tabular-nums;
}

/* Inputs & Form Controls */
.admin-input {
  background-color: rgba(6, 32, 30, 0.92) !important;
  border: 1px solid rgba(227, 240, 238, 0.2) !important;
  border-radius: 10px !important;
  color: #F4FAF9 !important;
  transition: border-color 0.2s ease, box-shadow 0.2s ease, background-color 0.2s ease;

  &::placeholder {
    color: rgba(227, 240, 238, 0.48) !important;
  }

  &:focus {
    background-color: #052220 !important;
    border-color: #62C2BC !important;
    box-shadow: 0 0 0 3px rgba(20, 126, 121, 0.28) !important;
    color: #FFFFFF !important;
  }
}

/* Tablas en Sentence Case y Tabular Nums */
.admin-table {
  color: #F4FAF9;
  font-variant-numeric: tabular-nums;
  --bs-table-bg: transparent;
  --bs-table-color: #F4FAF9;
  --bs-table-border-color: rgba(227, 240, 238, 0.13);

  thead {
    background-color: rgba(13, 91, 87, 0.75);
    border-bottom: 1.5px solid rgba(227, 240, 238, 0.24);

    th {
      color: #E3F0EE;
      font-size: 0.82rem;
      font-weight: 600;
      letter-spacing: 0.01em;
      padding: 0.9rem 0.75rem;
    }
  }

  tbody tr {
    transition: background-color 0.18s ease;

    &:hover {
      background-color: rgba(227, 240, 238, 0.07) !important;
    }

    td {
      padding: 0.95rem 0.75rem;
      border-bottom: 1px solid rgba(227, 240, 238, 0.12);
    }
  }
}

/* Badges */
.admin-pill-badge {
  background-color: #0D5B57;
  color: #FFFFFF;
  border: 1px solid rgba(227, 240, 238, 0.26);
}

.bg-emerald {
  background-color: #10B981 !important;
}

.bg-amber {
  background-color: #F59E0B !important;
}

.bg-rose {
  background-color: #EF4444 !important;
}

/* Tabs & 2-Group Workspace Switcher */
.admin-group-switcher {
  border-bottom: 1px solid rgba(227, 240, 238, 0.14);
  padding-bottom: 12px;
}

.admin-group-btn {
  background-color: rgba(13, 91, 87, 0.45);
  border: 1px solid rgba(227, 240, 238, 0.16);
  color: #F4FAF9;
  cursor: pointer;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease;

  &:hover {
    background-color: rgba(227, 240, 238, 0.12);
    border-color: rgba(227, 240, 238, 0.36);
  }

  &:active {
    transform: scale(0.985);
  }

  &.active {
    background-color: #E3F0EE;
    border-color: #E3F0EE;
    color: #083432;
    box-shadow: 0 8px 22px -6px rgba(0, 0, 0, 0.26);

    .admin-group-icon {
      background-color: #0D5B57;
      color: #E3F0EE;
    }

    .admin-group-sub {
      color: rgba(8, 52, 50, 0.8);
    }
  }
}

.admin-group-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.12rem;
  background-color: rgba(227, 240, 238, 0.12);
  color: #E3F0EE;
  flex-shrink: 0;
  transition: background-color 0.2s ease, color 0.2s ease;
}

.admin-group-sub {
  display: block;
  color: rgba(227, 240, 238, 0.76);
  font-size: 0.8rem;
  line-height: 1.35;
}

.admin-subtabs-wrap {
  margin: 0;
  padding: 4px 0 0;
  overflow-x: visible;
}

.nav-pills .nav-link {
  color: #E3F0EE;
  background-color: rgba(13, 91, 87, 0.38);
  border: 1px solid rgba(227, 240, 238, 0.12);
  font-size: 0.85rem;
  letter-spacing: 0.01em;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  
  &:hover {
    background-color: rgba(227, 240, 238, 0.14);
    border-color: rgba(227, 240, 238, 0.34);
    color: #FFFFFF;
  }

  &:active {
    transform: scale(0.97);
  }
  
  &.active {
    color: #083432 !important;
    background-color: #E3F0EE !important;
    border-color: #E3F0EE !important;
    font-weight: 700 !important;
    box-shadow: 0 4px 16px -4px rgba(0, 0, 0, 0.28);
  }
}

/* Modales */
.modal-backdrop-custom {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(5, 25, 24, 0.74);
  backdrop-filter: blur(8px);
  z-index: 1100;
}

.modal-card {
  background: linear-gradient(150deg, #0E5450 0%, #083432 100%);
  border: 1px solid rgba(227, 240, 238, 0.26);
  box-shadow: 0 28px 64px -16px rgba(0, 0, 0, 0.62);
}

/* Toast */
.admin-toast {
  position: fixed;
  bottom: 2rem;
  right: 2rem;
  z-index: 1200;
  min-width: 280px;
  max-width: 480px;
  background: #0D5B57;
  border: 1px solid rgba(227, 240, 238, 0.4);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);

  &--error {
    background: #7F1D1D;
    border-color: rgba(254, 202, 202, 0.55);
  }

  &--warning {
    background: #78350F;
    border-color: rgba(253, 230, 138, 0.5);
  }
}

.text-monospace {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.transition-all {
  transition: background-color 0.22s ease, border-color 0.22s ease, color 0.22s ease, transform 0.22s ease;
}

.text-truncate-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.tour-row-paused {
  opacity: 0.72;
  border-left: 4px solid #FBBF24 !important;
  background-color: rgba(251, 191, 36, 0.06);
}

.avail-mode-card {
  background: rgba(5, 38, 36, 0.55);
  border-color: rgba(231, 220, 195, 0.22) !important;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s ease, background-color 0.2s ease;

  &:hover {
    border-color: rgba(231, 220, 195, 0.5) !important;
  }

  &:active {
    transform: scale(0.985);
  }

  &--active {
    background: rgba(231, 220, 195, 0.14);
    border-color: #E7DCC3 !important;
    box-shadow: 0 0 0 1px rgba(231, 220, 195, 0.35);
  }
}

.avail-legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  display: inline-block;

  &--open { background: #10B981; }
  &--closed { background: #EF4444; }
  &--custom { background: #FBBF24; }
}

.admin-cal-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.admin-cal-header > div {
  text-align: center;
  font-size: 0.74rem;
  font-weight: 700;
  color: #E7DCC3;
  text-transform: uppercase;
}

.admin-cal-empty {
  min-height: 48px;
}

.admin-cal-day {
  min-height: 48px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  padding: 4px 2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: #FFFFFF;
  background: rgba(255, 255, 255, 0.04);
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.18s ease, background-color 0.18s ease;

  &:active:not(:disabled) {
    transform: scale(0.95);
  }

  &__num {
    font-size: 0.85rem;
    font-weight: 700;
    line-height: 1.1;
  }

  &__quota {
    font-size: 0.65rem;
    font-weight: 700;
    color: #E7DCC3;
    line-height: 1;
  }

  &__closed-tag {
    font-size: 0.62rem;
    color: rgba(255, 255, 255, 0.65);
    line-height: 1;
  }

  &--past {
    opacity: 0.3;
    cursor: not-allowed;
  }

  &--open {
    background: rgba(16, 185, 129, 0.22);
    border-color: rgba(16, 185, 129, 0.48);

    &:hover {
      background: rgba(16, 185, 129, 0.35);
    }
  }

  &--closed {
    background: rgba(239, 68, 68, 0.18);
    border-color: rgba(239, 68, 68, 0.42);

    .admin-cal-day__num {
      text-decoration: line-through;
      opacity: 0.78;
    }

    &:hover {
      background: rgba(239, 68, 68, 0.3);
    }
  }

  &--custom {
    box-shadow: inset 0 0 0 1px #FBBF24;
  }

  &--selected {
    outline: 2px solid #E7DCC3;
    outline-offset: 1px;
  }
}

.tracking-widest {
  letter-spacing: 0.2em;
}

.tracking-wide {
  letter-spacing: 0.08em;
}

/* Animations */
.slide-fade-enter-active,
.slide-fade-leave-active {
  transition: all 0.3s ease-out;
}

.slide-fade-enter-from,
.slide-fade-leave-to {
  transform: translateY(20px);
  opacity: 0;
}

.quote-formal-table {
  width: 100%;
  border-collapse: collapse;
  background-color: #FFFFFF;
  color: #111E1D;

  thead tr {
    background-color: #082826;
  }

  thead th {
    background-color: #082826 !important;
    color: #FFFFFF !important;
    font-size: 0.67rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding: 9px 10px;
    border: none !important;
  }

  tbody tr {
    border-bottom: 1px solid #E3ECE9;

    &:last-child {
      border-bottom: none;
    }
  }

  tbody td {
    background-color: transparent !important;
    color: #111E1D;
    padding: 10px;
    vertical-align: middle;
    border: none !important;
  }
}

@media print {
  @page {
    size: letter portrait;
    margin: 8mm;
  }
  html, body {
    background: #FFFFFF !important;
    height: 100% !important;
    overflow: hidden !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  body * {
    visibility: hidden !important;
  }
  #quote-preview-paper,
  #quote-preview-paper * {
    visibility: visible !important;
  }
  #quote-preview-paper {
    position: fixed !important;
    left: 0 !important;
    top: 0 !important;
    width: 100% !important;
    max-width: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
    border: none !important;
    box-shadow: none !important;
    background: #FFFFFF !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    page-break-after: avoid !important;
    page-break-inside: avoid !important;
  }
}
</style>

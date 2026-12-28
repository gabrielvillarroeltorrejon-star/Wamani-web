import type { Experience } from '@/entities/experience/model/schemas';

export const OBSOLETE_TOUR_NAMES = [
  'villarrica',
  'pucón',
  'pucon',
  'geysers del tatio',
  'siete lagos',
  'ruta de los lagos',
  'torres del paine',
  'glaciar el morado'
];

export const isObsoleteTour = (tour: { title?: string | null } | null | undefined): boolean => {
  if (!tour || !tour.title) return false;
  const title = String(tour.title).toLowerCase();
  return OBSOLETE_TOUR_NAMES.some((obs) => title.includes(obs));
};

export const normalizeCapacity = (cap?: { min?: number; max?: number } | null): { min: number; max: number } => {
  const max = Math.max(1, Number(cap?.max) || 12);
  const rawMin = Number(cap?.min);
  const min = !Number.isFinite(rawMin) || rawMin <= 2 ? 1 : Math.min(rawMin, max);
  return { min, max };
};

export const normalizeSlugText = (value: string): string => {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
};

export const generateUniqueExperienceSlug = (title: string, existingSlugs: Iterable<string>): string => {
  const base = normalizeSlugText(title) || `experiencia-${Date.now()}`;
  const taken = new Set<string>();
  for (const s of existingSlugs) {
    if (s) taken.add(String(s).trim().toLowerCase());
  }
  if (!taken.has(base)) return base;
  let counter = 2;
  while (taken.has(`${base}-${counter}`)) {
    counter++;
  }
  return `${base}-${counter}`;
};

const toTimestamp = (value?: string | null): number => {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
};

const normalizeDestKey = (val: string): string => {
  return normalizeSlugText(String(val || '').replace(/^dest-/, ''));
};

const DESTINATION_CLUSTERS: Record<string, string[]> = {
  'dest-vinas': ['dest-concha-y-toro', 'dest-casablanca', 'dest-santa-rita', 'dest-undurraga', 'dest-alyan'],
  'dest-cordillera-santiago': ['dest-cordillera-santiago', 'dest-portillo'],
  'dest-valparaiso-vina': ['dest-valparaiso-vina', 'dest-isla-negra']
};

export const matchesDestinationFilter = (
  expDestinationId: string | undefined | null,
  targetDestId: string | undefined | null,
  destinationsList?: Array<{ id: string; name: string }>
): boolean => {
  if (!targetDestId) return true;
  if (!expDestinationId) return false;

  const expRaw = String(expDestinationId).trim();
  const targetRaw = String(targetDestId).trim();
  if (expRaw === targetRaw) return true;

  const cluster = DESTINATION_CLUSTERS[targetRaw];
  if (cluster && cluster.includes(expRaw)) return true;

  const expNorm = normalizeDestKey(expRaw);
  const targetNorm = normalizeDestKey(targetRaw);
  if (expNorm && targetNorm && expNorm === targetNorm) return true;

  if (cluster && cluster.some((id) => normalizeDestKey(id) === expNorm)) return true;

  if (Array.isArray(destinationsList) && destinationsList.length > 0) {
    const targetObj = destinationsList.find(
      (d) => d.id === targetRaw || normalizeDestKey(d.id) === targetNorm || normalizeDestKey(d.name) === targetNorm
    );
    if (targetObj) {
      const targetNameNorm = normalizeDestKey(targetObj.name);
      if (expNorm === normalizeDestKey(targetObj.id)) return true;
      if (expNorm === targetNameNorm) return true;
      // Match partial human-readable names like "Cordillera de Santiago" vs "Cordillera de Santiago & Farellones"
      const primaryPart = targetObj.name.split('&')[0]?.trim() || '';
      if (primaryPart && expNorm === normalizeDestKey(primaryPart)) return true;
    }
  }

  return false;
};

export interface CloudExperienceRow {
  id: string;
  slug: string;
  title?: string | null;
  subtitle?: string | null;
  summary?: string | null;
  description?: string | null;
  destination_id?: string | null;
  macro_zone?: string | null;
  difficulty?: string | null;
  base_price?: number | string | null;
  child_price?: number | string | null;
  child_max_age?: number | string | null;
  duration?: { value: number; unit: 'hours' | 'days' } | null;
  languages?: string[] | null;
  capacity?: { min?: number; max?: number } | null;
  cover_image?: { url?: string; alt?: string; width?: number; height?: number } | null;
  gallery?: Array<{ url: string; alt: string; width?: number; height?: number }> | null;
  tags?: string[] | null;
  categories?: string[] | null;
  schedule?: string | null;
  meeting_point?: string | null;
  cancellation_policy?: string | null;
  itinerary?: Array<{ dayOrTime: string; title: string; description: string }> | null;
  included?: string[] | null;
  not_included?: string[] | null;
  hero_banner_url?: string | null;
  guarantees?: string[] | null;
  status?: string | null;
  availability?: Experience['availability'] | null;
  created_at?: string | null;
  updated_at?: string | null;
}

const VALID_DIFFICULTIES = new Set(['easy', 'moderate', 'hard', 'expert']);
const VALID_STATUSES = new Set(['active', 'paused', 'draft', 'archived']);

export function mergeCloudExperiences(
  expRows: CloudExperienceRow[] | null | undefined,
  catalogBackup: Experience[] | null | undefined,
  curatedMocks: Experience[] = []
): Experience[] {
  const backupList = Array.isArray(catalogBackup) ? catalogBackup.filter((e) => e && e.id && !isObsoleteTour(e)) : [];
  const backupMap = new Map<string, Experience>();
  const backupOrder = new Map<string, number>();
  backupList.forEach((exp, idx) => {
    backupMap.set(exp.id, exp);
    backupOrder.set(exp.id, idx);
  });

  if (!Array.isArray(expRows) || expRows.length === 0) {
    return backupList.map((exp) => ({ ...exp, capacity: normalizeCapacity(exp.capacity) }));
  }

  const merged = expRows
    .filter((e) => e && e.id && !isObsoleteTour(e))
    .map((e) => {
      const backupExp = backupMap.get(e.id);
      const rowUpdatedAt = toTimestamp(e.updated_at);
      const backupUpdatedAt = toTimestamp(backupExp?.updatedAt);
      const backupIsNewer = Boolean(backupExp && backupUpdatedAt > 0 && rowUpdatedAt > 0 && backupUpdatedAt > rowUpdatedAt);

      const rowCoverUrl = typeof e.cover_image?.url === 'string' ? e.cover_image.url.trim() : '';
      const backupCoverUrl = typeof backupExp?.coverImage?.url === 'string' ? backupExp.coverImage.url.trim() : '';

      const resolvedCover = backupIsNewer && backupCoverUrl
        ? { url: backupCoverUrl, alt: backupExp?.coverImage?.alt || e.title || '' }
        : rowCoverUrl
          ? {
              url: rowCoverUrl,
              alt: e.cover_image?.alt || e.title || backupExp?.coverImage?.alt || '',
              ...(e.cover_image?.width ? { width: e.cover_image.width } : {}),
              ...(e.cover_image?.height ? { height: e.cover_image.height } : {})
            }
          : backupCoverUrl
            ? { url: backupCoverUrl, alt: backupExp?.coverImage?.alt || e.title || '' }
            : { url: '', alt: e.title || '' };

      const rowGallery = Array.isArray(e.gallery) ? e.gallery : null;
      const backupGallery = Array.isArray(backupExp?.gallery) ? backupExp.gallery : [];
      let resolvedGallery: Experience['gallery'];
      if (backupIsNewer && backupGallery.length > 0) {
        resolvedGallery = backupGallery;
      } else if (rowGallery && rowGallery.length > 0) {
        resolvedGallery = rowGallery;
      } else if (rowGallery === null && backupGallery.length > 0) {
        resolvedGallery = backupGallery;
      } else if (rowUpdatedAt === 0 && backupGallery.length > 0) {
        resolvedGallery = backupGallery;
      } else {
        resolvedGallery = [];
      }

      const rowHero = typeof e.hero_banner_url === 'string' ? e.hero_banner_url.trim() : '';
      const backupHero = typeof backupExp?.heroBannerUrl === 'string' ? backupExp.heroBannerUrl.trim() : '';
      const resolvedHeroBanner = backupIsNewer && backupHero
        ? backupHero
        : rowHero || (backupHero && backupHero !== rowCoverUrl ? backupHero : resolvedCover.url) || '';

      const rowLangs = Array.isArray(e.languages) ? e.languages.filter(Boolean) : [];
      const backupLangs = Array.isArray(backupExp?.languages) ? backupExp.languages.filter(Boolean) : [];
      const resolvedLanguages = backupIsNewer && backupLangs.length > 0
        ? backupLangs
        : rowLangs.length > 0
          ? rowLangs
          : backupLangs.length > 0
            ? backupLangs
            : ['Español', 'Inglés'];

      const rowItinerary = Array.isArray(e.itinerary) ? e.itinerary : [];
      const backupItinerary = Array.isArray(backupExp?.itinerary) ? backupExp.itinerary : [];
      const resolvedItinerary = backupIsNewer && backupItinerary.length > 0
        ? backupItinerary
        : rowItinerary.length > 0
          ? rowItinerary
          : backupItinerary;

      const rowIncluded = Array.isArray(e.included) ? e.included : [];
      const backupIncluded = Array.isArray(backupExp?.included) ? backupExp.included : [];
      const resolvedIncluded = backupIsNewer && backupIncluded.length > 0
        ? backupIncluded
        : rowIncluded.length > 0
          ? rowIncluded
          : backupIncluded;

      const rowNotIncluded = Array.isArray(e.not_included) ? e.not_included : [];
      const backupNotIncluded = Array.isArray(backupExp?.notIncluded) ? backupExp.notIncluded : [];
      const resolvedNotIncluded = backupIsNewer && backupNotIncluded.length > 0
        ? backupNotIncluded
        : rowNotIncluded.length > 0
          ? rowNotIncluded
          : backupNotIncluded;

      const rowGuarantees = Array.isArray(e.guarantees) ? e.guarantees : [];
      const backupGuarantees = Array.isArray(backupExp?.guarantees) ? backupExp.guarantees : [];
      const resolvedGuarantees = backupIsNewer && backupGuarantees.length > 0
        ? backupGuarantees
        : rowGuarantees.length > 0
          ? rowGuarantees
          : backupGuarantees;

      const rowTags = Array.isArray(e.tags) ? e.tags : [];
      const backupTags = Array.isArray(backupExp?.tags) ? backupExp.tags : [];
      const resolvedTags = rowTags.length > 0 ? rowTags : backupTags;

      const rowCategories = Array.isArray(e.categories) ? e.categories : [];
      const backupCategories = Array.isArray(backupExp?.categories) ? backupExp.categories : [];
      const resolvedCategories = rowCategories.length > 0 ? rowCategories : backupCategories;

      const rawDiff = e.difficulty || backupExp?.difficulty || 'moderate';
      const curatedMatch = curatedMocks.find((m) => m.slug === e.slug || m.id === e.id);
      const resolvedDifficulty = (
        rawDiff === 'moderate' && curatedMatch && curatedMatch.difficulty !== 'moderate'
          ? curatedMatch.difficulty
          : VALID_DIFFICULTIES.has(rawDiff)
            ? rawDiff
            : 'moderate'
      ) as Experience['difficulty'];

      const rawStatus = e.status || backupExp?.status || 'active';
      const resolvedStatus = (VALID_STATUSES.has(rawStatus) ? rawStatus : 'active') as Experience['status'];

      const rowChildPrice =
        e.child_price !== null && e.child_price !== undefined && String(e.child_price) !== '' && Number.isFinite(Number(e.child_price))
          ? Number(e.child_price)
          : undefined;
      const backupChildPrice =
        backupExp?.pricing?.childPrice !== null && backupExp?.pricing?.childPrice !== undefined
          ? Number(backupExp.pricing.childPrice)
          : undefined;

      const rowChildMaxAge =
        e.child_max_age !== null && e.child_max_age !== undefined && String(e.child_max_age) !== '' && Number.isFinite(Number(e.child_max_age))
          ? Math.max(1, Math.min(13, Math.floor(Number(e.child_max_age))))
          : undefined;
      const backupChildMaxAge =
        backupExp?.pricing?.childMaxAge !== null && backupExp?.pricing?.childMaxAge !== undefined
          ? Math.max(1, Math.min(13, Math.floor(Number(backupExp.pricing.childMaxAge))))
          : undefined;

      const resolvedDuration =
        e.duration && typeof e.duration.value === 'number' && e.duration.unit
          ? e.duration
          : backupExp?.duration || { value: 8, unit: 'hours' as const };

      const resolvedCapacity = normalizeCapacity(
        e.capacity && (e.capacity.min !== undefined || e.capacity.max !== undefined)
          ? e.capacity
          : backupExp?.capacity
      );

      const exp: Experience = {
        id: e.id,
        slug: e.slug,
        title: e.title || backupExp?.title || '',
        subtitle: e.subtitle ?? backupExp?.subtitle ?? '',
        summary: e.summary ?? backupExp?.summary ?? '',
        description: e.description ?? backupExp?.description ?? '',
        destinationId: e.destination_id || backupExp?.destinationId || 'dest-cordillera-santiago',
        macroZone: e.macro_zone || backupExp?.macroZone || 'centro',
        difficulty: resolvedDifficulty,
        pricing: {
          basePrice: Number(e.base_price) || backupExp?.pricing?.basePrice || 50000,
          currency: 'CLP',
          childPrice: backupIsNewer ? (backupChildPrice ?? rowChildPrice ?? null) : (rowChildPrice ?? backupChildPrice ?? null),
          childMaxAge: backupIsNewer ? (backupChildMaxAge ?? rowChildMaxAge ?? null) : (rowChildMaxAge ?? backupChildMaxAge ?? null)
        },
        duration: resolvedDuration,
        languages: resolvedLanguages,
        capacity: resolvedCapacity,
        coverImage: resolvedCover,
        gallery: resolvedGallery,
        tags: resolvedTags,
        categories: resolvedCategories,
        schedule: e.schedule ?? backupExp?.schedule ?? '',
        meetingPoint: e.meeting_point ?? backupExp?.meetingPoint ?? '',
        cancellationPolicy: e.cancellation_policy ?? backupExp?.cancellationPolicy ?? '',
        itinerary: resolvedItinerary,
        included: resolvedIncluded,
        notIncluded: resolvedNotIncluded,
        heroBannerUrl: resolvedHeroBanner,
        guarantees: resolvedGuarantees,
        status: resolvedStatus,
        availability: e.availability ?? backupExp?.availability ?? undefined,
        updatedAt: e.updated_at || backupExp?.updatedAt || undefined
      };

      return {
        exp,
        order: backupOrder.get(e.id),
        createdAt: toTimestamp(e.created_at) || toTimestamp(e.updated_at)
      };
    });

  // Tours not present in catalog backup appear first (newest first), then catalog backup order.
  merged.sort((a, b) => {
    const aHasOrder = a.order !== undefined;
    const bHasOrder = b.order !== undefined;
    if (!aHasOrder && !bHasOrder) {
      return b.createdAt - a.createdAt;
    }
    if (!aHasOrder) return -1;
    if (!bHasOrder) return 1;
    return (a.order as number) - (b.order as number);
  });

  return merged.map((entry) => entry.exp);
}

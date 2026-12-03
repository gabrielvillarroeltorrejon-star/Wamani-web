import type { ExperienceAvailability } from '@/entities/experience/model/schemas';

export type AvailabilityReason = 'past' | 'blocked' | 'not_enabled' | 'weekday_closed' | 'sold_out' | null;

export interface DateAvailabilityStatus {
  available: boolean;
  reason: AvailabilityReason;
  quota: number | null;
  booked: number;
  remaining: number | null;
}

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

export function isValidDateStr(str: unknown): str is string {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getChileTodayDateStr(): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
    if (isValidDateStr(formatted)) return formatted;
  } catch {
    // fallback ISO
  }
  return new Date().toISOString().split('T')[0];
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + (Number(days) || 0)));
  return dt.toISOString().split('T')[0];
}

export function getDayOfWeek(dateStr: string): number {
  if (!isValidDateStr(dateStr)) return -1;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function normalizeAvailability(raw?: Partial<ExperienceAvailability> | null): Required<ExperienceAvailability> & { defaultDailyQuota: number | null } {
  const mode = raw?.mode === 'allowlist' ? 'allowlist' : 'open';
  const weekdays = Array.isArray(raw?.weekdays)
    ? [...new Set(raw.weekdays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    : [...ALL_WEEKDAYS];

  const enabledDates = Array.isArray(raw?.enabledDates)
    ? [...new Set(raw.enabledDates.filter(isValidDateStr))].sort()
    : [];

  const blockedDates = Array.isArray(raw?.blockedDates)
    ? [...new Set(raw.blockedDates.filter(isValidDateStr))].sort()
    : [];

  const rawDefault = raw?.defaultDailyQuota;
  const parsedDefault = rawDefault !== null && rawDefault !== undefined && String(rawDefault) !== ''
    ? Math.floor(Number(rawDefault))
    : null;
  const defaultDailyQuota = parsedDefault !== null && Number.isFinite(parsedDefault) && parsedDefault >= 1
    ? parsedDefault
    : null;

  const dailyQuotas: Record<string, number> = {};
  if (raw?.dailyQuotas && typeof raw.dailyQuotas === 'object' && !Array.isArray(raw.dailyQuotas)) {
    for (const [dateKey, val] of Object.entries(raw.dailyQuotas)) {
      if (!isValidDateStr(dateKey)) continue;
      if (val === null || val === undefined || String(val) === '') continue;
      const num = Math.floor(Number(val));
      if (Number.isFinite(num) && num >= 0) {
        dailyQuotas[dateKey] = num;
      }
    }
  }

  return {
    mode,
    weekdays,
    enabledDates,
    blockedDates,
    defaultDailyQuota,
    dailyQuotas
  };
}

export function getEffectiveQuotaForDate(availability: ExperienceAvailability | null | undefined, dateStr: string): number | null {
  if (!availability || !isValidDateStr(dateStr)) return null;
  const norm = normalizeAvailability(availability);
  if (Object.prototype.hasOwnProperty.call(norm.dailyQuotas, dateStr)) {
    return norm.dailyQuotas[dateStr];
  }
  return norm.defaultDailyQuota;
}

export function isDateEnabledBySchedule(
  availability: ExperienceAvailability | null | undefined,
  dateStr: string,
  todayStr: string = getChileTodayDateStr()
): { enabled: boolean; reason: AvailabilityReason } {
  if (!isValidDateStr(dateStr) || dateStr < todayStr) {
    return { enabled: false, reason: 'past' };
  }
  if (!availability) {
    return { enabled: true, reason: null };
  }

  const norm = normalizeAvailability(availability);
  if (norm.blockedDates.includes(dateStr)) {
    return { enabled: false, reason: 'blocked' };
  }

  if (norm.mode === 'allowlist') {
    return norm.enabledDates.includes(dateStr)
      ? { enabled: true, reason: null }
      : { enabled: false, reason: 'not_enabled' };
  }

  const dow = getDayOfWeek(dateStr);
  if (!norm.weekdays.includes(dow) && !norm.enabledDates.includes(dateStr)) {
    return { enabled: false, reason: 'weekday_closed' };
  }

  return { enabled: true, reason: null };
}

export function getDateAvailability(
  availability: ExperienceAvailability | null | undefined,
  dateStr: string,
  bookedPax = 0,
  todayStr: string = getChileTodayDateStr()
): DateAvailabilityStatus {
  const schedule = isDateEnabledBySchedule(availability, dateStr, todayStr);
  const quota = getEffectiveQuotaForDate(availability, dateStr);
  const booked = Math.max(0, Math.floor(Number(bookedPax) || 0));

  if (!schedule.enabled) {
    return {
      available: false,
      reason: schedule.reason,
      quota,
      booked,
      remaining: 0
    };
  }

  if (quota !== null) {
    const remaining = Math.max(0, quota - booked);
    if (remaining <= 0) {
      return {
        available: false,
        reason: 'sold_out',
        quota,
        booked,
        remaining: 0
      };
    }
    return {
      available: true,
      reason: null,
      quota,
      booked,
      remaining
    };
  }

  return {
    available: true,
    reason: null,
    quota: null,
    booked,
    remaining: null
  };
}

export function getNextAvailableDate(
  availability: ExperienceAvailability | null | undefined,
  bookedByDate: Record<string, number> = {},
  fromDateStr?: string,
  maxLookaheadDays = 180
): string | null {
  const todayStr = getChileTodayDateStr();
  const startStr = fromDateStr && isValidDateStr(fromDateStr) && fromDateStr >= todayStr
    ? fromDateStr
    : addDaysToDateStr(todayStr, 1);

  for (let i = 0; i <= maxLookaheadDays; i++) {
    const candidate = addDaysToDateStr(startStr, i);
    const booked = Number(bookedByDate?.[candidate]) || 0;
    const status = getDateAvailability(availability, candidate, booked, todayStr);
    if (status.available) {
      return candidate;
    }
  }
  return null;
}

export function hasCustomAvailabilityRules(availability?: ExperienceAvailability | null): boolean {
  if (!availability) return false;
  const norm = normalizeAvailability(availability);
  return (
    norm.mode === 'allowlist' ||
    norm.weekdays.length < 7 ||
    norm.blockedDates.length > 0 ||
    norm.enabledDates.length > 0 ||
    norm.defaultDailyQuota !== null ||
    Object.keys(norm.dailyQuotas).length > 0
  );
}

/**
 * Motor compartido de disponibilidad operativa y cupos diarios por fecha.
 * Usado por los endpoints serverless (Vercel) y la suite de pruebas Node.
 */

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

export function isValidDateStr(str) {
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

export function getChileTodayDateStr() {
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

export function addDaysToDateStr(dateStr, days) {
  if (!isValidDateStr(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + (Number(days) || 0)));
  return dt.toISOString().split('T')[0];
}

export function getDayOfWeek(dateStr) {
  if (!isValidDateStr(dateStr)) return -1;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function normalizeAvailability(raw) {
  const mode = raw?.mode === 'allowlist' ? 'allowlist' : 'open';
  const weekdays = Array.isArray(raw?.weekdays)
    ? [...new Set(raw.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    : [...ALL_WEEKDAYS];

  const enabledDates = Array.isArray(raw?.enabledDates)
    ? [...new Set(raw.enabledDates.filter(isValidDateStr))].sort()
    : [];

  const blockedDates = Array.isArray(raw?.blockedDates)
    ? [...new Set(raw.blockedDates.filter(isValidDateStr))].sort()
    : [];

  const rawDefault = raw?.defaultDailyQuota;
  const parsedDefault = rawDefault !== null && rawDefault !== undefined && rawDefault !== ''
    ? Math.floor(Number(rawDefault))
    : null;
  const defaultDailyQuota = parsedDefault !== null && Number.isFinite(parsedDefault) && parsedDefault >= 1
    ? parsedDefault
    : null;

  const dailyQuotas = {};
  if (raw?.dailyQuotas && typeof raw.dailyQuotas === 'object' && !Array.isArray(raw.dailyQuotas)) {
    for (const [dateKey, val] of Object.entries(raw.dailyQuotas)) {
      if (!isValidDateStr(dateKey)) continue;
      if (val === null || val === undefined || val === '') continue;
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

export function getEffectiveQuotaForDate(availability, dateStr) {
  if (!availability || !isValidDateStr(dateStr)) return null;
  const norm = normalizeAvailability(availability);
  if (Object.prototype.hasOwnProperty.call(norm.dailyQuotas, dateStr)) {
    return norm.dailyQuotas[dateStr];
  }
  return norm.defaultDailyQuota;
}

export function isDateEnabledBySchedule(availability, dateStr, todayStr = getChileTodayDateStr()) {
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

  // Modo 'open': verificar días de semana, permitiendo excepciones puntuales en enabledDates
  const dow = getDayOfWeek(dateStr);
  if (!norm.weekdays.includes(dow) && !norm.enabledDates.includes(dateStr)) {
    return { enabled: false, reason: 'weekday_closed' };
  }

  return { enabled: true, reason: null };
}

export function getDateAvailability(availability, dateStr, bookedPax = 0, todayStr = getChileTodayDateStr()) {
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

export function getNextAvailableDate(availability, bookedByDate = {}, fromDateStr, maxLookaheadDays = 180) {
  const todayStr = getChileTodayDateStr();
  const startStr = isValidDateStr(fromDateStr) && fromDateStr >= todayStr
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

export function hasCustomAvailabilityRules(availability) {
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

/**
 * Suma los pasajeros confirmados por fecha para una experiencia dada,
 * contemplando tanto reservas directas como reservas multitour vía carrito.
 */
export function aggregateBookedPaxByDate(bookingRows, targetExp) {
  const bookedByDate = {};
  if (!Array.isArray(bookingRows) || !targetExp) return bookedByDate;

  const targetSlug = String(targetExp.slug || '').trim().toLowerCase();
  const targetId = String(targetExp.id || '').trim().toLowerCase();
  const targetTitle = String(targetExp.title || '').trim().toLowerCase();

  const addPax = (dateStr, paxNum) => {
    if (!isValidDateStr(dateStr)) return;
    const cleanPax = Math.max(0, Math.floor(Number(paxNum) || 0));
    if (cleanPax <= 0) return;
    bookedByDate[dateStr] = (bookedByDate[dateStr] || 0) + cleanPax;
  };

  for (const row of bookingRows) {
    if (!row || row.status !== 'confirmed') continue;
    const rowSlug = String(row.experience_slug || row.experienceSlug || '').trim().toLowerCase();
    const rowTitle = String(row.experience_title || row.experienceTitle || '').trim().toLowerCase();

    if (rowSlug && rowSlug !== 'cart' && !rowSlug.startsWith('quote:')) {
      if ((targetSlug && rowSlug === targetSlug) || (targetId && rowSlug === targetId)) {
        addPax(row.booking_date || row.bookingDate, row.pax);
      }
      continue;
    }

    if (!rowSlug && targetTitle && rowTitle === targetTitle) {
      addPax(row.booking_date || row.bookingDate, row.pax);
      continue;
    }

    // Soporte para reservas de carrito guardadas con detalle de ítems en notes
    if (rowSlug === 'cart' && typeof row.notes === 'string' && row.notes.trim()) {
      const lines = row.notes.split(/\r?\n/);
      let matchedCartLines = false;
      for (const line of lines) {
        // Formato estructurado: [tour:<slugOrId>|<YYYY-MM-DD>|<pax>]
        const structured = line.match(/\[tour:([^|\]]+)\|(\d{4}-\d{2}-\d{2})\|(\d+)\]/i);
        if (structured) {
          const itemKey = structured[1].trim().toLowerCase();
          if (itemKey === targetSlug || itemKey === targetId) {
            addPax(structured[2], Number(structured[3]));
            matchedCartLines = true;
          }
          continue;
        }
        // Formato legible: • <Título> — <YYYY-MM-DD> (...) × <N> pax
        const bullet = line.match(/^\s*•\s*(.+?)\s*—\s*(\d{4}-\d{2}-\d{2})\b.*?×\s*(\d+)\s*pax/i);
        if (bullet) {
          const itemTitle = bullet[1].trim().toLowerCase();
          if (targetTitle && itemTitle === targetTitle) {
            addPax(bullet[2], Number(bullet[3]));
            matchedCartLines = true;
          }
        }
      }
      // Si era un carrito de un solo ítem sin líneas estructuradas y coincide el título
      if (!matchedCartLines && targetTitle && rowTitle === targetTitle) {
        addPax(row.booking_date || row.bookingDate, row.pax);
      }
    }
  }

  return bookedByDate;
}

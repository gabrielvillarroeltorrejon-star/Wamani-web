export const DEFAULT_CHILE_RATES = {
  CLP: 1,
  USD: 950,
  BRL: 175,
  EUR: 1030
};

const CACHE_TTL_MS = 15 * 60 * 1000;

let cachedPayload = null;
let cachedAtMs = 0;

function roundRate(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

export function parseMindicadorPayload(data) {
  const result = {};
  if (!data || typeof data !== 'object') return result;

  const usdVal = roundRate(data?.dolar?.valor);
  if (usdVal) {
    result.USD = {
      rate: usdVal,
      source: 'Banco Central de Chile (mindicador.cl)',
      updatedAt: String(data?.dolar?.fecha || data?.fecha || ''),
      isLive: true
    };
  }

  const eurVal = roundRate(data?.euro?.valor);
  if (eurVal) {
    result.EUR = {
      rate: eurVal,
      source: 'Banco Central de Chile (mindicador.cl)',
      updatedAt: String(data?.euro?.fecha || data?.fecha || ''),
      isLive: true
    };
  }

  return result;
}

export function parseDolarApiChilePayload(list) {
  const result = {};
  if (!Array.isArray(list)) return result;

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const code = String(item.moneda || '').trim().toUpperCase();
    if (!['USD', 'EUR', 'BRL'].includes(code)) continue;

    const value =
      roundRate(item.venta) ??
      roundRate(item.ultimoCierre) ??
      roundRate(item.compra);

    if (value) {
      result[code] = {
        rate: value,
        source: 'DolarApi Chile (cl.dolarapi.com)',
        updatedAt: String(item.fechaActualizacion || ''),
        isLive: true
      };
    }
  }

  return result;
}

export function mergeChileanRates(mindicadorRates = {}, dolarApiRates = {}, nowIso = new Date().toISOString()) {
  const rates = {
    CLP: {
      rate: 1,
      source: 'Base CLP',
      updatedAt: nowIso,
      isLive: true
    },
    USD: mindicadorRates.USD || dolarApiRates.USD || {
      rate: DEFAULT_CHILE_RATES.USD,
      source: 'Referencia local',
      updatedAt: nowIso,
      isLive: false
    },
    EUR: mindicadorRates.EUR || dolarApiRates.EUR || {
      rate: DEFAULT_CHILE_RATES.EUR,
      source: 'Referencia local',
      updatedAt: nowIso,
      isLive: false
    },
    BRL: dolarApiRates.BRL || {
      rate: DEFAULT_CHILE_RATES.BRL,
      source: 'Referencia local',
      updatedAt: nowIso,
      isLive: false
    }
  };

  const isLive = Boolean(rates.USD.isLive || rates.EUR.isLive || rates.BRL.isLive);

  return {
    ok: true,
    isLive,
    fetchedAt: nowIso,
    rates
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchChileanExchangeRates({ forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && cachedPayload && now - cachedAtMs < CACHE_TTL_MS) {
    return cachedPayload;
  }

  const [mindicadorRes, dolarApiRes] = await Promise.allSettled([
    fetchJsonWithTimeout('https://mindicador.cl/api', 5000),
    fetchJsonWithTimeout('https://cl.dolarapi.com/v1/cotizaciones', 5000)
  ]);

  const mindicadorRates =
    mindicadorRes.status === 'fulfilled'
      ? parseMindicadorPayload(mindicadorRes.value)
      : {};
  const dolarApiRates =
    dolarApiRes.status === 'fulfilled'
      ? parseDolarApiChilePayload(dolarApiRes.value)
      : {};

  const merged = mergeChileanRates(mindicadorRates, dolarApiRates, new Date().toISOString());

  if (merged.isLive) {
    cachedPayload = merged;
    cachedAtMs = now;
  }

  return merged;
}

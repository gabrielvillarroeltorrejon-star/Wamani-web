export const EXCHANGE_RATES = {
  CLP: 1,
  USD: 0.0011,
  BRL: 0.0055,
  EUR: 0.00097
} as const;

export type SupportedCurrency = keyof typeof EXCHANGE_RATES;

export const DEFAULT_CLP_PER_UNIT: Record<SupportedCurrency, number> = {
  CLP: 1,
  USD: 950,
  BRL: 175,
  EUR: 1030
};

export const CURRENCY_META: Record<
  SupportedCurrency,
  { code: SupportedCurrency; label: string; symbol: string }
> = {
  CLP: { code: 'CLP', label: 'Peso Chileno (CLP)', symbol: '$' },
  USD: { code: 'USD', label: 'Dólar Estadounidense (USD)', symbol: 'US$' },
  BRL: { code: 'BRL', label: 'Real Brasileño (BRL)', symbol: 'R$' },
  EUR: { code: 'EUR', label: 'Euro (EUR)', symbol: '€' }
};

export function convertFromCLP(amountCLP: number, target: SupportedCurrency): number {
  const safe = Number(amountCLP) || 0;
  return safe * EXCHANGE_RATES[target];
}

export function convertCLPByRate(
  amountCLP: number,
  currency: SupportedCurrency,
  clpPerUnit: number
): number {
  const safe = Number(amountCLP) || 0;
  const rate = Number(clpPerUnit) || 0;
  if (currency === 'CLP' || rate <= 0) {
    return Math.round(safe);
  }
  return Math.round((safe / rate) * 100) / 100;
}

export function formatMoney(
  amount: number,
  currency: SupportedCurrency = 'CLP',
  options?: { decimals?: number }
): string {
  const safe = Number(amount) || 0;
  const maxFrac = options?.decimals !== undefined ? options.decimals : 0;
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: maxFrac
    }).format(safe);
  }
  if (currency === 'BRL') {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 0,
      maximumFractionDigits: maxFrac
    }).format(safe);
  }
  if (currency === 'EUR') {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 0,
      maximumFractionDigits: maxFrac
    }).format(safe);
  }
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0
  }).format(safe);
}

export function formatConvertedFromCLP(amountCLP: number, target: SupportedCurrency): string {
  return formatMoney(convertFromCLP(amountCLP, target), target);
}

export const EXCHANGE_RATES = {
  CLP: 1,
  USD: 0.0011,
  BRL: 0.0055
} as const;

export type SupportedCurrency = keyof typeof EXCHANGE_RATES;

export function convertFromCLP(amountCLP: number, target: SupportedCurrency): number {
  const safe = Number(amountCLP) || 0;
  return safe * EXCHANGE_RATES[target];
}

export function formatMoney(amount: number, currency: SupportedCurrency = 'CLP'): string {
  const safe = Number(amount) || 0;
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0
    }).format(safe);
  }
  if (currency === 'BRL') {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      maximumFractionDigits: 0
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

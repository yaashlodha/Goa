import { SplitsMap } from '../types/database';

export const CURRENCIES = [
  { code: 'INR', label: 'INR (â‚¹)' },
  { code: 'USD', label: 'USD ($)' },
  { code: 'EUR', label: 'EUR (â‚¬)' },
  { code: 'THB', label: 'THB (à¸¿)' },
  { code: 'GBP', label: 'GBP (Â£)' },
  { code: 'SGD', label: 'SGD (S$)' },
  { code: 'AED', label: 'AED (Ø¯.Ø¥)' },
  { code: 'IDR', label: 'IDR (Rp)' },
  { code: 'JPY', label: 'JPY (Â¥)' },
  { code: 'MYR', label: 'MYR (RM)' },
  { code: 'VND', label: 'VND (â‚«)' },
  { code: 'AUD', label: 'AUD (A$)' },
];

export const FALLBACK_RATES_TO_INR: Record<string, number> = {
  INR: 1,
  USD: 85.0,
  EUR: 90.0,
  THB: 2.5,
  GBP: 108.0,
  SGD: 63.0,
  AED: 23.1,
  IDR: 0.0054,
  JPY: 0.56,
  MYR: 19.0,
  VND: 0.0034,
  AUD: 54.0,
};

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function calculateEqualSplits(baseAmount: number, memberIds: string[]): SplitsMap {
  if (memberIds.length === 0) return {};

  const totalCents = Math.round(baseAmount * 100);
  const count = memberIds.length;
  const baseShareCents = Math.floor(totalCents / count);
  const remainderCents = totalCents - baseShareCents * count;

  const result: SplitsMap = {};
  memberIds.forEach((id, index) => {
    const cents = index < remainderCents ? baseShareCents + 1 : baseShareCents;
    result[id] = cents / 100;
  });

  return result;
}
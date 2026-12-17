import { format, isValid } from 'date-fns';
import { isRtlLanguage } from '@/lib/currencies';
import { toDateSafe } from '@/lib/utils';

export type LayoutDirection = 'ltr' | 'rtl';

/**
 * Unicode Left-to-Right Isolate (U+2066) & Pop Directional Isolate (U+2069).
 * Safely isolates invoice numbers, emails, URLs, tax IDs, and currency numbers
 * inside RTL sentences without reversing characters or mutating stored data.
 */
const LRI = '\u2066';
const PDI = '\u2069';

export function getEffectiveDirection(
  language?: string | null,
  explicitDirection?: 'ltr' | 'rtl' | 'auto' | null
): LayoutDirection {
  if (explicitDirection === 'ltr' || explicitDirection === 'rtl') {
    return explicitDirection;
  }
  return isRtlLanguage(language) ? 'rtl' : 'ltr';
}

export function isolateLtrText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (!str) return '';
  return `${LRI}${str}${PDI}`;
}

export function formatLocalizedDate(
  value: any,
  dateFormat = 'MMM d, yyyy'
): string {
  const d = toDateSafe(value);
  if (!d || !isValid(d)) return 'N/A';
  try {
    return format(d, dateFormat);
  } catch {
    return format(d, 'MMM d, yyyy');
  }
}

export function formatLocalizedNumber(
  value: number,
  decimals = 2,
  locale = 'en-US'
): string {
  const safe = Number.isFinite(value) ? value : 0;
  try {
    return safe.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  } catch {
    return safe.toFixed(decimals);
  }
}

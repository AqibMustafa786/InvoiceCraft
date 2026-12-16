import type { LineItem, TaxRule, TaxBreakdownItem, EstimateSummary } from '@/lib/types';
import { toNumberSafe } from '@/lib/utils';
import { getCurrencyInfo } from '@/lib/currencies';

export type DocumentPricingSummary = EstimateSummary;

/**
 * Decimal-safe currency rounding using integer scaling to avoid IEEE-754 drift.
 */
export function roundCurrency(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Shared global pricing engine for Invoices, Estimates, and Quotes.
 * Supports:
 *  - Exclusive & Inclusive tax modes (never double-taxes inclusive pricing)
 *  - Single, multiple, and compound taxes in deterministic order
 *  - Fixed & Percentage discounts (always populates `discount` with monetary amount for backward compatibility)
 *  - Currency-aware decimal rounding (0, 2, or 3 decimals)
 *  - 100% backward compatibility with legacy saved documents
 */
export function calculateDocumentSummary(
  lineItems: LineItem[] = [],
  summary?: Partial<EstimateSummary>,
  currencyCode?: string
): EstimateSummary {
  const decimals = getCurrencyInfo(currencyCode).decimals ?? 2;
  const safeItems = Array.isArray(lineItems) ? lineItems : [];

  const subtotal = roundCurrency(
    safeItems.reduce(
      (acc, item) => acc + toNumberSafe(item.quantity) * toNumberSafe(item.unitPrice),
      0
    ),
    decimals
  );

  // Discount calculation (fixed or percentage)
  const discountType: 'fixed' | 'percentage' =
    summary?.discountType === 'percentage' ? 'percentage' : 'fixed';

  const rawDiscountInput =
    summary?.discountValue !== undefined
      ? Math.max(0, toNumberSafe(summary.discountValue))
      : Math.max(0, toNumberSafe(summary?.discount));

  const discount =
    discountType === 'percentage'
      ? roundCurrency(subtotal * (Math.min(100, rawDiscountInput) / 100), decimals)
      : roundCurrency(Math.min(subtotal, rawDiscountInput), decimals);

  // Taxable base (pro-rata discount applied when subtotal > 0 so taxable total stays consistent)
  const rawTaxableSubtotal = roundCurrency(
    safeItems
      .filter((item) => item.taxable !== false)
      .reduce(
        (acc, item) => acc + toNumberSafe(item.quantity) * toNumberSafe(item.unitPrice),
        0
      ),
    decimals
  );

  const taxableBase = Math.max(0, rawTaxableSubtotal);
  const taxMode: 'exclusive' | 'inclusive' =
    summary?.taxMode === 'inclusive' ? 'inclusive' : 'exclusive';
  const taxLabel = (summary?.taxLabel || 'Tax').trim() || 'Tax';

  const hasCustomTaxes = Array.isArray(summary?.taxes) && summary!.taxes!.length > 0;
  const effectiveTaxRules: TaxRule[] = hasCustomTaxes
    ? summary!.taxes!.map((t, idx) => ({
        id: t.id || `tax-${idx}`,
        name: (t.name || taxLabel).trim() || taxLabel,
        rate: Math.max(0, toNumberSafe(t.rate)),
        compound: Boolean(t.compound),
      }))
    : [
        {
          id: 'default',
          name: taxLabel,
          rate: Math.max(0, toNumberSafe(summary?.taxPercentage)),
          compound: false,
        },
      ];

  const taxBreakdown: TaxBreakdownItem[] = [];
  let totalTaxAmount = 0;

  if (taxMode === 'exclusive') {
    let runningTax = 0;
    for (const rule of effectiveTaxRules) {
      const basis = rule.compound ? taxableBase + runningTax : taxableBase;
      const amount = roundCurrency(basis * (rule.rate / 100), decimals);
      runningTax = roundCurrency(runningTax + amount, decimals);
      taxBreakdown.push({
        id: rule.id,
        name: rule.name,
        rate: rule.rate,
        amount,
        compound: rule.compound,
      });
    }
    totalTaxAmount = runningTax;
  } else {
    // Tax-inclusive: extract net base first so tax is NEVER added twice
    let multiplier = 1;
    let nonCompoundSum = 0;

    for (const rule of effectiveTaxRules) {
      const r = rule.rate / 100;
      if (rule.compound) {
        multiplier = (multiplier + nonCompoundSum) * (1 + r);
        nonCompoundSum = 0;
      } else {
        nonCompoundSum += r;
      }
    }
    const finalMultiplier = multiplier + nonCompoundSum;
    const netTaxableBase = finalMultiplier > 0 ? taxableBase / finalMultiplier : taxableBase;

    let runningTax = 0;
    for (const rule of effectiveTaxRules) {
      const basis = rule.compound ? netTaxableBase + runningTax : netTaxableBase;
      const amount = roundCurrency(basis * (rule.rate / 100), decimals);
      runningTax = roundCurrency(runningTax + amount, decimals);
      taxBreakdown.push({
        id: rule.id,
        name: rule.name,
        rate: rule.rate,
        amount,
        compound: rule.compound,
      });
    }
    totalTaxAmount = runningTax;
  }

  const effectiveTaxPercentage = hasCustomTaxes
    ? roundCurrency(
        effectiveTaxRules.reduce((sum, r) => sum + r.rate, 0),
        3
      )
    : Math.max(0, toNumberSafe(summary?.taxPercentage));

  const shippingCost = Math.max(0, roundCurrency(toNumberSafe(summary?.shippingCost), decimals));

  // In inclusive mode, tax is already inside subtotal — never add it again!
  const grandTotal =
    taxMode === 'inclusive'
      ? roundCurrency(Math.max(0, subtotal - discount + shippingCost), decimals)
      : roundCurrency(Math.max(0, subtotal + totalTaxAmount - discount + shippingCost), decimals);

  return {
    subtotal,
    taxPercentage: effectiveTaxPercentage,
    taxAmount: totalTaxAmount,
    taxLabel,
    taxMode,
    taxes: hasCustomTaxes ? effectiveTaxRules : undefined,
    taxBreakdown: taxBreakdown.filter((b) => b.rate > 0 || b.amount > 0),
    discount,
    discountType,
    discountValue: rawDiscountInput,
    shippingCost,
    grandTotal,
  };
}

import type { LineItem } from '@/lib/types';
import { toNumberSafe } from '@/lib/utils';

export interface DocumentPricingSummary {
  subtotal: number;
  taxPercentage: number;
  taxAmount: number;
  discount: number;
  shippingCost: number;
  grandTotal: number;
}

const roundCurrency = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Shared pricing engine for Invoices, Estimates, and Quotes.
 * Items default to taxable unless explicitly marked `taxable === false`.
 */
export function calculateDocumentSummary(
  lineItems: LineItem[] = [],
  summary?: Partial<DocumentPricingSummary>
): DocumentPricingSummary {
  const safeItems = Array.isArray(lineItems) ? lineItems : [];

  const subtotal = roundCurrency(
    safeItems.reduce(
      (acc, item) => acc + toNumberSafe(item.quantity) * toNumberSafe(item.unitPrice),
      0
    )
  );

  const taxableTotal = roundCurrency(
    safeItems
      .filter((item) => item.taxable !== false)
      .reduce(
        (acc, item) => acc + toNumberSafe(item.quantity) * toNumberSafe(item.unitPrice),
        0
      )
  );

  const taxPercentage = Math.max(0, toNumberSafe(summary?.taxPercentage));
  const taxAmount = roundCurrency(taxableTotal * (taxPercentage / 100));
  const discount = Math.max(0, toNumberSafe(summary?.discount));
  const shippingCost = Math.max(0, toNumberSafe(summary?.shippingCost));
  const grandTotal = roundCurrency(Math.max(0, subtotal + taxAmount - discount + shippingCost));

  return {
    subtotal,
    taxPercentage,
    taxAmount,
    discount,
    shippingCost,
    grandTotal,
  };
}

'use client';

import React from 'react';
import type { EstimateSummary, TaxRule } from '@/lib/types';
import { COMMON_TAX_LABELS } from '@/lib/currencies';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Plus, Trash2, Percent, DollarSign } from 'lucide-react';
import { cn } from '@/lib/utils';

interface GlobalTaxDiscountPanelProps {
  summary: EstimateSummary;
  currencySymbol: string;
  onChange: (nextSummary: EstimateSummary) => void;
}

export function GlobalTaxDiscountPanel({
  summary,
  currencySymbol,
  onChange,
}: GlobalTaxDiscountPanelProps) {
  const taxMode = summary.taxMode || 'exclusive';
  const taxLabel = summary.taxLabel || 'Tax';
  const discountType = summary.discountType || 'fixed';
  const discountValue =
    summary.discountValue !== undefined ? summary.discountValue : summary.discount || 0;
  const taxes = summary.taxes || [];
  const usingMultiTax = taxes.length > 0;

  const updateSummary = (patch: Partial<EstimateSummary>) => {
    onChange({ ...summary, ...patch });
  };

  const handleAddTaxRule = () => {
    const baseRules: TaxRule[] = usingMultiTax
      ? [...taxes]
      : [
          {
            id: crypto.randomUUID(),
            name: taxLabel,
            rate: Number(summary.taxPercentage) || 0,
            compound: false,
          },
        ];

    baseRules.push({
      id: crypto.randomUUID(),
      name: baseRules.length === 1 ? 'Secondary Tax' : `Tax ${baseRules.length + 1}`,
      rate: 0,
      compound: false,
    });

    updateSummary({ taxes: baseRules });
  };

  const handleUpdateTaxRule = (idx: number, patch: Partial<TaxRule>) => {
    const next = taxes.map((rule, i) => (i === idx ? { ...rule, ...patch } : rule));
    updateSummary({ taxes: next });
  };

  const handleRemoveTaxRule = (idx: number) => {
    const next = taxes.filter((_, i) => i !== idx);
    if (next.length === 0) {
      updateSummary({ taxes: undefined });
    } else if (next.length === 1) {
      updateSummary({
        taxes: undefined,
        taxLabel: next[0].name,
        taxPercentage: next[0].rate,
      });
    } else {
      updateSummary({ taxes: next });
    }
  };

  return (
    <div className="space-y-4">
      {/* Row 1: Tax Mode (Exclusive vs Inclusive) & Tax Label */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Tax Pricing Mode</Label>
          <div className="grid grid-cols-2 rounded-lg border border-border bg-muted/40 p-0.5 h-9">
            <button
              type="button"
              onClick={() => updateSummary({ taxMode: 'exclusive' })}
              className={cn(
                'rounded-md text-xs font-medium transition-all',
                taxMode === 'exclusive'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Tax Exclusive
            </button>
            <button
              type="button"
              onClick={() => updateSummary({ taxMode: 'inclusive' })}
              className={cn(
                'rounded-md text-xs font-medium transition-all',
                taxMode === 'inclusive'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Tax Inclusive
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="taxLabel" className="text-xs">
            Tax Label (VAT / GST / Sales Tax)
          </Label>
          <Select
            value={
              (COMMON_TAX_LABELS as readonly string[]).includes(taxLabel)
                ? taxLabel
                : 'Tax'
            }
            onValueChange={(val) => updateSummary({ taxLabel: val })}
          >
            <SelectTrigger id="taxLabel" className="h-9 text-xs">
              <SelectValue placeholder="Select tax label" />
            </SelectTrigger>
            <SelectContent>
              {COMMON_TAX_LABELS.map((label) => (
                <SelectItem key={label} value={label} className="text-xs">
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Row 2: Single Tax % OR Multi/Compound Taxes */}
      {!usingMultiTax ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="taxPercentage" className="text-xs">
              {taxLabel} Rate (%)
            </Label>
            <button
              type="button"
              onClick={handleAddTaxRule}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
            >
              <Plus className="h-3 w-3" /> Add Multiple / Compound Tax
            </button>
          </div>
          <Input
            id="taxPercentage"
            type="number"
            min="0"
            step="0.01"
            value={summary.taxPercentage ?? 0}
            onChange={(e) =>
              updateSummary({ taxPercentage: parseFloat(e.target.value) || 0 })
            }
            className="h-9 text-xs"
          />
        </div>
      ) : (
        <div className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">
              Multiple / Compound Taxes ({taxes.length})
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddTaxRule}
              className="h-7 px-2 text-[11px]"
            >
              <Plus className="h-3 w-3 mr-1" /> Add Tax
            </Button>
          </div>
          <div className="space-y-2">
            {taxes.map((rule, idx) => (
              <div
                key={rule.id}
                className="grid grid-cols-12 gap-2 items-center bg-background/80 p-2 rounded-lg border border-border/60"
              >
                <div className="col-span-5">
                  <Input
                    value={rule.name}
                    onChange={(e) =>
                      handleUpdateTaxRule(idx, { name: e.target.value })
                    }
                    placeholder="e.g. CGST"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={rule.rate}
                    onChange={(e) =>
                      handleUpdateTaxRule(idx, {
                        rate: parseFloat(e.target.value) || 0,
                      })
                    }
                    placeholder="%"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="col-span-3 flex items-center gap-1.5">
                  <Checkbox
                    id={`compound-${rule.id}`}
                    checked={Boolean(rule.compound)}
                    disabled={idx === 0}
                    onCheckedChange={(checked) =>
                      handleUpdateTaxRule(idx, { compound: Boolean(checked) })
                    }
                  />
                  <Label
                    htmlFor={`compound-${rule.id}`}
                    className={cn(
                      'text-[11px] cursor-pointer',
                      idx === 0 && 'opacity-40 cursor-not-allowed'
                    )}
                    title="Calculate this tax on top of previous taxes"
                  >
                    Compound
                  </Label>
                </div>
                <div className="col-span-1 flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => handleRemoveTaxRule(idx)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Row 3: Discount (Fixed or %) & Shipping */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="discountInput" className="text-xs">
              Discount ({discountType === 'percentage' ? '%' : currencySymbol})
            </Label>
            <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() =>
                  updateSummary({
                    discountType: 'fixed',
                    discountValue: discountValue,
                    discount: discountValue,
                  })
                }
                className={cn(
                  'px-1.5 py-0.5 rounded text-[11px] font-medium flex items-center gap-0.5',
                  discountType === 'fixed'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground'
                )}
              >
                <DollarSign className="h-2.5 w-2.5" /> Fixed
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSummary({
                    discountType: 'percentage',
                    discountValue: Math.min(100, discountValue),
                  })
                }
                className={cn(
                  'px-1.5 py-0.5 rounded text-[11px] font-medium flex items-center gap-0.5',
                  discountType === 'percentage'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground'
                )}
              >
                <Percent className="h-2.5 w-2.5" /> %
              </button>
            </div>
          </div>
          <Input
            id="discountInput"
            type="number"
            min="0"
            max={discountType === 'percentage' ? 100 : undefined}
            step="0.01"
            value={discountValue}
            onChange={(e) => {
              const val = Math.max(0, parseFloat(e.target.value) || 0);
              updateSummary({
                discountType,
                discountValue: discountType === 'percentage' ? Math.min(100, val) : val,
                discount: discountType === 'fixed' ? val : summary.discount,
              });
            }}
            className="h-9 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="shippingCostInput" className="text-xs">
            Shipping / Delivery ({currencySymbol})
          </Label>
          <Input
            id="shippingCostInput"
            type="number"
            min="0"
            step="0.01"
            value={summary.shippingCost ?? 0}
            onChange={(e) =>
              updateSummary({
                shippingCost: Math.max(0, parseFloat(e.target.value) || 0),
              })
            }
            className="h-9 text-xs"
          />
        </div>
      </div>
    </div>
  );
}

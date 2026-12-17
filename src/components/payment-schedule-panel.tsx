'use client';

import React, { useMemo, useState } from 'react';
import { addDays, format } from 'date-fns';
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from '@/components/ui/collapsible';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  ChevronDown,
  Plus,
  Trash2,
  CalendarClock,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCurrencyAmount } from '@/lib/currencies';
import {
  buildDepositMilestones,
  buildEqualInstallmentMilestones,
  reconcilePaymentSchedule,
} from '@/lib/payment-schedule-service';
import type {
  PaymentSchedule,
  PaymentScheduleType,
  PaymentMilestone,
} from '@/lib/types';

interface PaymentSchedulePanelProps {
  documentType: 'invoice' | 'estimate' | 'quote';
  documentId?: string;
  currency: string;
  documentTotal: number;
  schedule: PaymentSchedule | null | undefined;
  onChange: (nextSchedule: PaymentSchedule | null) => void;
}

export function PaymentSchedulePanel({
  documentType,
  documentId,
  currency,
  documentTotal,
  schedule,
  onChange,
}: PaymentSchedulePanelProps) {
  const isEnabled = Boolean(schedule && schedule.milestones?.length);
  const [depositPct, setDepositPct] = useState(30);
  const [installmentCount, setInstallmentCount] = useState(3);

  const reconciled = useMemo(() => {
    if (!schedule) return null;
    return reconcilePaymentSchedule({
      schedule,
      documentTotal,
      currency,
      documentType,
      documentId,
    });
  }, [schedule, documentTotal, currency, documentType, documentId]);

  const fmt = (val: number) => formatCurrencyAmount(val, currency);

  const handleToggle = (enabled: boolean) => {
    if (!enabled) {
      onChange(null);
      return;
    }
    const milestones = buildDepositMilestones({
      documentTotal,
      currency,
      depositType: 'percentage',
      depositValue: depositPct,
    });
    const out = reconcilePaymentSchedule({
      schedule: {
        scheduleId: `sched-${documentId || Date.now()}`,
        documentType,
        documentId,
        currency,
        scheduleType: 'deposit',
        milestones,
        scheduleVersion: 1,
      },
      documentTotal,
      currency,
      documentType,
      documentId,
    });
    onChange(out.schedule);
  };

  const applyScheduleType = (nextType: PaymentScheduleType) => {
    let milestones: PaymentMilestone[];
    if (nextType === 'deposit') {
      milestones = buildDepositMilestones({
        documentTotal,
        currency,
        depositType: 'percentage',
        depositValue: depositPct,
      });
    } else if (nextType === 'installments') {
      milestones = buildEqualInstallmentMilestones({
        documentTotal,
        currency,
        count: installmentCount,
      });
    } else {
      const now = new Date();
      milestones = [
        {
          milestoneId: 'ms-1',
          title: 'Phase 1 — Kickoff',
          description: 'Initial start milestone',
          paymentType: 'percentage',
          percentage: 30,
          amount: 0,
          dueDate: format(now, 'yyyy-MM-dd'),
          paidAmount: 0,
          status: 'pending',
          paymentReferences: [],
        },
        {
          milestoneId: 'ms-2',
          title: 'Phase 2 — Midway Delivery',
          description: 'Mid-project deliverable',
          paymentType: 'percentage',
          percentage: 40,
          amount: 0,
          dueDate: format(addDays(now, 15), 'yyyy-MM-dd'),
          paidAmount: 0,
          status: 'pending',
          paymentReferences: [],
        },
        {
          milestoneId: 'ms-3',
          title: 'Phase 3 — Final Sign-off',
          description: 'Final completion',
          paymentType: 'percentage',
          percentage: 30,
          amount: 0,
          dueDate: format(addDays(now, 30), 'yyyy-MM-dd'),
          paidAmount: 0,
          status: 'pending',
          paymentReferences: [],
        },
      ];
    }

    const out = reconcilePaymentSchedule({
      schedule: {
        ...schedule,
        scheduleType: nextType,
        milestones,
        scheduleVersion: (schedule?.scheduleVersion || 0) + 1,
      },
      documentTotal,
      currency,
      documentType,
      documentId,
    });
    onChange(out.schedule);
  };

  const updateMilestones = (nextMilestones: PaymentMilestone[]) => {
    if (!schedule) return;
    const out = reconcilePaymentSchedule({
      schedule: {
        ...schedule,
        milestones: nextMilestones,
        scheduleVersion: (schedule.scheduleVersion || 1) + 1,
      },
      documentTotal,
      currency,
      documentType,
      documentId,
    });
    onChange(out.schedule);
  };

  const handleAddMilestone = () => {
    if (!schedule) return;
    const next: PaymentMilestone[] = [
      ...schedule.milestones,
      {
        milestoneId: `ms-${Date.now()}`,
        title: `Milestone ${schedule.milestones.length + 1}`,
        description: '',
        paymentType: 'fixed',
        amount: Math.max(0, reconciled?.validation.unallocatedAmount || 0),
        dueDate: format(addDays(new Date(), 30), 'yyyy-MM-dd'),
        paidAmount: 0,
        status: 'pending',
        paymentReferences: [],
      },
    ];
    updateMilestones(next);
  };

  const handleRemoveMilestone = (idx: number) => {
    if (!schedule || schedule.milestones.length <= 1) return;
    updateMilestones(schedule.milestones.filter((_, i) => i !== idx));
  };

  const handleMilestoneField = (idx: number, patch: Partial<PaymentMilestone>) => {
    if (!schedule) return;
    updateMilestones(
      schedule.milestones.map((m, i) => (i === idx ? { ...m, ...patch } : m))
    );
  };

  return (
    <Collapsible defaultOpen={isEnabled}>
      <Card className="bg-card/50 backdrop-blur-sm shadow-lg hover:shadow-primary/20 transition-shadow duration-300">
        <CollapsibleTrigger asChild>
          <CardHeader className="flex flex-row items-center justify-between cursor-pointer">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">Deposits &amp; Milestones</CardTitle>
              {isEnabled && (
                <Badge variant="secondary" className="text-[10px] h-5">
                  {schedule?.milestones.length} steps
                </Badge>
              )}
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" />
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="space-y-4">
            {/* Enable Toggle */}
            <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3.5 py-2.5">
              <div>
                <Label htmlFor={`enable-schedule-${documentType}`} className="text-xs font-semibold">
                  Enable Payment Schedule
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Split total into advance deposit, project milestones, or fixed installments.
                </p>
              </div>
              <Switch
                id={`enable-schedule-${documentType}`}
                checked={isEnabled}
                onCheckedChange={handleToggle}
              />
            </div>

            {isEnabled && reconciled && (
              <div className="space-y-4">
                {/* Schedule Type Selector */}
                <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-muted/30 p-1">
                  {(
                    [
                      { id: 'deposit', label: 'Advance Deposit' },
                      { id: 'milestones', label: 'Milestones' },
                      { id: 'installments', label: 'Installments' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => applyScheduleType(opt.id)}
                      className={cn(
                        'py-1.5 px-2 rounded-lg text-xs font-semibold transition-all',
                        reconciled.schedule.scheduleType === opt.id
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Quick Controls for Deposit % or Installment Count */}
                {reconciled.schedule.scheduleType === 'deposit' && (
                  <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/60 p-3">
                    <Label className="text-xs shrink-0">Quick Deposit %</Label>
                    <Input
                      type="number"
                      min={1}
                      max={99}
                      value={depositPct}
                      onChange={(e) => {
                        const pct = Math.max(1, Math.min(99, Number(e.target.value) || 30));
                        setDepositPct(pct);
                        const ms = buildDepositMilestones({
                          documentTotal,
                          currency,
                          depositType: 'percentage',
                          depositValue: pct,
                        });
                        updateMilestones(ms);
                      }}
                      className="w-24 h-8 text-xs"
                    />
                    <span className="text-[11px] text-muted-foreground">
                      ({100 - depositPct}% final balance)
                    </span>
                  </div>
                )}

                {reconciled.schedule.scheduleType === 'installments' && (
                  <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/60 p-3">
                    <Label className="text-xs shrink-0">Number of Installments</Label>
                    <Input
                      type="number"
                      min={2}
                      max={24}
                      value={installmentCount}
                      onChange={(e) => {
                        const cnt = Math.max(2, Math.min(24, Number(e.target.value) || 2));
                        setInstallmentCount(cnt);
                        const ms = buildEqualInstallmentMilestones({
                          documentTotal,
                          currency,
                          count: cnt,
                        });
                        updateMilestones(ms);
                      }}
                      className="w-24 h-8 text-xs"
                    />
                    <span className="text-[11px] text-muted-foreground">
                      Equal split · final absorbs rounding
                    </span>
                  </div>
                )}

                {/* Milestone Rows */}
                <div className="space-y-2.5">
                  {reconciled.schedule.milestones.map((ms, idx) => (
                    <div
                      key={ms.milestoneId}
                      className="rounded-xl border border-border/80 bg-background/70 p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Input
                          value={ms.title}
                          onChange={(e) =>
                            handleMilestoneField(idx, { title: e.target.value })
                          }
                          placeholder="Milestone title"
                          className="h-8 text-xs font-semibold flex-1"
                        />
                        {reconciled.schedule.milestones.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveMilestone(idx)}
                            className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                        <div className="space-y-1">
                          <Label className="text-[10px] text-muted-foreground">Type</Label>
                          <div className="grid grid-cols-2 rounded-lg border border-border bg-muted/40 p-0.5 h-8">
                            <button
                              type="button"
                              onClick={() =>
                                handleMilestoneField(idx, {
                                  paymentType: 'percentage',
                                  percentage: ms.percentage ?? 0,
                                })
                              }
                              className={cn(
                                'rounded text-[11px] font-medium',
                                ms.paymentType === 'percentage'
                                  ? 'bg-background shadow-sm'
                                  : 'text-muted-foreground'
                              )}
                            >
                              %
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleMilestoneField(idx, {
                                  paymentType: 'fixed',
                                  amount: ms.amount,
                                })
                              }
                              className={cn(
                                'rounded text-[11px] font-medium',
                                ms.paymentType === 'fixed'
                                  ? 'bg-background shadow-sm'
                                  : 'text-muted-foreground'
                              )}
                            >
                              Fixed
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] text-muted-foreground">
                            {ms.paymentType === 'percentage' ? 'Percent (%)' : `Amount (${currency})`}
                          </Label>
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            value={ms.paymentType === 'percentage' ? (ms.percentage ?? 0) : ms.amount}
                            onChange={(e) => {
                              const val = Math.max(0, parseFloat(e.target.value) || 0);
                              if (ms.paymentType === 'percentage') {
                                handleMilestoneField(idx, { percentage: val });
                              } else {
                                handleMilestoneField(idx, { amount: val });
                              }
                            }}
                            className="h-8 text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] text-muted-foreground">Due Date</Label>
                          <Input
                            type="date"
                            value={ms.dueDate || ''}
                            onChange={(e) =>
                              handleMilestoneField(idx, { dueDate: e.target.value || null })
                            }
                            className="h-8 text-xs"
                          />
                        </div>

                        <div className="flex flex-col items-end justify-center h-8">
                          <span className="text-[10px] text-muted-foreground">Computed</span>
                          <span className="text-xs font-bold tabular-nums">{fmt(ms.amount)}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddMilestone}
                  className="rounded-full text-xs h-8"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Milestone
                </Button>

                {/* Live Reconciliation Summary */}
                <div
                  className={cn(
                    'rounded-xl border p-3 text-xs space-y-1.5',
                    reconciled.validation.isReconciled
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : 'border-amber-500/40 bg-amber-500/10'
                  )}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="flex items-center gap-1.5">
                      {reconciled.validation.isReconciled ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      )}
                      Schedule Reconciliation
                    </span>
                    <span className="tabular-nums">
                      {fmt(reconciled.schedule.scheduledAmount)} / {fmt(documentTotal)}
                    </span>
                  </div>
                  {reconciled.validation.errors.length > 0 && (
                    <ul className="text-[11px] text-amber-700 dark:text-amber-300 space-y-0.5">
                      {reconciled.validation.errors.map((err, i) => (
                        <li key={i}>• {err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

import { addDays, format } from 'date-fns';
import type {
  PaymentSchedule,
  PaymentMilestone,
  PaymentScheduleType,
  MilestoneStatus,
} from '@/lib/types';
import { roundCurrency } from '@/lib/document-pricing';
import { getCurrencyInfo } from '@/lib/currencies';
import { toNumberSafe } from '@/lib/utils';

export interface ScheduleValidationResult {
  valid: boolean;
  isReconciled: boolean;
  overAllocated: boolean;
  unallocatedAmount: number;
  errors: string[];
}

export interface ReconciledScheduleOutput {
  schedule: PaymentSchedule;
  validation: ScheduleValidationResult;
}

/**
 * Computes exact minor-unit rounding decimals for any ISO 4217 currency (0, 2, or 3).
 */
export function getCurrencyDecimals(currencyCode?: string): number {
  return getCurrencyInfo(currencyCode).decimals ?? 2;
}

/**
 * Generates equal fixed installments where the final installment deterministically
 * absorbs any rounding residual so `sum(amounts) === documentTotal` ALWAYS.
 */
export function buildEqualInstallmentMilestones(params: {
  documentTotal: number;
  currency: string;
  count: number;
  startDate?: Date;
  intervalDays?: number;
}): PaymentMilestone[] {
  const decimals = getCurrencyDecimals(params.currency);
  const count = Math.max(2, Math.min(24, Math.floor(params.count || 2)));
  const total = roundCurrency(Math.max(0, toNumberSafe(params.documentTotal)), decimals);
  const baseDate = params.startDate || new Date();
  const interval = params.intervalDays ?? 30;

  const baseEach = roundCurrency(total / count, decimals);
  const milestones: PaymentMilestone[] = [];
  let runningSum = 0;

  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const amount = isLast
      ? roundCurrency(Math.max(0, total - runningSum), decimals)
      : baseEach;
    runningSum = roundCurrency(runningSum + amount, decimals);

    milestones.push({
      milestoneId: `ms-inst-${i + 1}`,
      title: `Installment ${i + 1}`,
      description: `Scheduled payment ${i + 1} of ${count}`,
      paymentType: 'fixed',
      amount,
      dueDate: format(addDays(baseDate, i * interval), 'yyyy-MM-dd'),
      paidAmount: 0,
      status: 'pending',
      paymentReferences: [],
    });
  }

  return milestones;
}

/**
 * Builds a standard Advance Deposit + Remaining Balance schedule (percentage or fixed).
 */
export function buildDepositMilestones(params: {
  documentTotal: number;
  currency: string;
  depositType: 'percentage' | 'fixed';
  depositValue: number;
  depositDueDate?: string | null;
  balanceDueDate?: string | null;
}): PaymentMilestone[] {
  const decimals = getCurrencyDecimals(params.currency);
  const total = roundCurrency(Math.max(0, toNumberSafe(params.documentTotal)), decimals);
  const now = new Date();
  const depDue = params.depositDueDate || format(now, 'yyyy-MM-dd');
  const balDue = params.balanceDueDate || format(addDays(now, 30), 'yyyy-MM-dd');

  let depositAmount = 0;
  let depositPct: number | undefined;
  let balancePct: number | undefined;

  if (params.depositType === 'percentage') {
    depositPct = Math.max(0, Math.min(100, toNumberSafe(params.depositValue)));
    balancePct = roundCurrency(100 - depositPct, 2);
    depositAmount = roundCurrency(total * (depositPct / 100), decimals);
  } else {
    depositAmount = roundCurrency(Math.max(0, Math.min(total, toNumberSafe(params.depositValue))), decimals);
  }

  const remainingAmount = roundCurrency(Math.max(0, total - depositAmount), decimals);

  const milestones: PaymentMilestone[] = [
    {
      milestoneId: 'ms-deposit',
      title: 'Advance Deposit',
      description: 'Due prior to starting work',
      paymentType: params.depositType,
      percentage: depositPct,
      amount: depositAmount,
      dueDate: depDue,
      paidAmount: 0,
      status: 'pending',
      paymentReferences: [],
    },
  ];

  if (remainingAmount > 0 || (balancePct !== undefined && balancePct > 0)) {
    milestones.push({
      milestoneId: 'ms-balance',
      title: 'Final Balance',
      description: 'Remaining balance due upon completion',
      paymentType: params.depositType,
      percentage: balancePct,
      amount: remainingAmount,
      dueDate: balDue,
      paidAmount: 0,
      status: 'pending',
      paymentReferences: [],
    });
  }

  return milestones;
}

/**
 * Derives deterministic milestone status strictly from actual recorded `paidAmount`.
 */
export function deriveMilestoneStatus(
  milestone: Pick<PaymentMilestone, 'amount' | 'paidAmount' | 'dueDate' | 'status'>,
  decimals: number,
  now: Date = new Date()
): MilestoneStatus {
  if (milestone.status === 'cancelled') return 'cancelled';
  const amount = roundCurrency(Math.max(0, toNumberSafe(milestone.amount)), decimals);
  const paid = roundCurrency(Math.max(0, toNumberSafe(milestone.paidAmount)), decimals);

  if (amount > 0 && paid >= amount) return 'paid';
  if (paid > 0 && paid < amount) return 'partially_paid';

  if (milestone.dueDate) {
    const due = new Date(`${milestone.dueDate}T23:59:59Z`);
    if (!Number.isNaN(due.getTime()) && now.getTime() > due.getTime()) {
      return 'overdue';
    }
  }
  return 'pending';
}

/**
 * Authoritative financial reconciliation engine for Payment Schedules.
 * - Uses shared `documentTotal` from `document-pricing.ts` as single source of truth.
 * - Handles 0, 2, and 3 decimal currencies with deterministic residual absorption when
 *   all percentage milestones sum to exactly 100%.
 * - Rejects negative amounts/percentages and flags over-allocation or unallocated balance.
 * - Never treats unpaid scheduled amounts as paid revenue.
 */
export function reconcilePaymentSchedule(params: {
  schedule: Partial<PaymentSchedule>;
  documentTotal: number;
  currency: string;
  documentType: 'invoice' | 'estimate' | 'quote';
  documentId?: string;
  companyId?: string;
  now?: Date;
}): ReconciledScheduleOutput {
  const decimals = getCurrencyDecimals(params.currency);
  const total = roundCurrency(Math.max(0, toNumberSafe(params.documentTotal)), decimals);
  const now = params.now || new Date();
  const errors: string[] = [];

  const rawMilestones = Array.isArray(params.schedule?.milestones)
    ? params.schedule.milestones
    : [];

  // Check if all active milestones are percentage-based summing to 100% for exact residual absorption
  const activeMilestones = rawMilestones.filter((m) => m.status !== 'cancelled');
  const allPercentage =
    activeMilestones.length > 0 &&
    activeMilestones.every((m) => m.paymentType === 'percentage');
  const pctSum = allPercentage
    ? roundCurrency(
        activeMilestones.reduce((acc, m) => acc + toNumberSafe(m.percentage), 0),
        4
      )
    : 0;
  const shouldAbsorbResidual = allPercentage && Math.abs(pctSum - 100) < 0.0001;

  let runningScheduled = 0;
  let lastActiveIdx = -1;
  rawMilestones.forEach((m, idx) => {
    if (m.status !== 'cancelled') lastActiveIdx = idx;
  });

  const computedMilestones: PaymentMilestone[] = rawMilestones.map((m, idx) => {
    const rawPct = m.paymentType === 'percentage' ? toNumberSafe(m.percentage) : undefined;
    const rawFixed = m.paymentType === 'fixed' ? toNumberSafe(m.amount) : undefined;

    if (rawPct !== undefined && rawPct < 0) {
      errors.push(`Milestone "${m.title || idx + 1}" cannot have a negative percentage.`);
    }
    if (rawFixed !== undefined && rawFixed < 0) {
      errors.push(`Milestone "${m.title || idx + 1}" cannot have a negative amount.`);
    }

    let amount = 0;
    if (m.status === 'cancelled') {
      amount = 0;
    } else if (m.paymentType === 'percentage') {
      const safePct = Math.max(0, rawPct || 0);
      if (shouldAbsorbResidual && idx === lastActiveIdx) {
        amount = roundCurrency(Math.max(0, total - runningScheduled), decimals);
      } else {
        amount = roundCurrency(total * (safePct / 100), decimals);
      }
    } else {
      amount = roundCurrency(Math.max(0, rawFixed || 0), decimals);
    }

    if (m.status !== 'cancelled') {
      runningScheduled = roundCurrency(runningScheduled + amount, decimals);
    }

    const paidAmount = roundCurrency(Math.max(0, toNumberSafe(m.paidAmount)), decimals);
    const status = deriveMilestoneStatus(
      { amount, paidAmount, dueDate: m.dueDate, status: m.status },
      decimals,
      now
    );

    return {
      milestoneId: m.milestoneId || `ms-${idx + 1}`,
      title: m.title || `Milestone ${idx + 1}`,
      description: m.description || '',
      paymentType: m.paymentType === 'percentage' ? 'percentage' : 'fixed',
      percentage: m.paymentType === 'percentage' ? Math.max(0, rawPct || 0) : undefined,
      amount,
      dueDate: m.dueDate || null,
      paidAmount,
      status,
      paymentReferences: Array.isArray(m.paymentReferences) ? m.paymentReferences : [],
    };
  });

  const scheduledAmount = roundCurrency(runningScheduled, decimals);
  const paidAmount = roundCurrency(
    computedMilestones.reduce((acc, m) => acc + m.paidAmount, 0),
    decimals
  );
  const remainingAmount = roundCurrency(Math.max(0, total - paidAmount), decimals);
  const diff = roundCurrency(total - scheduledAmount, decimals);
  const overAllocated = scheduledAmount > total + Math.pow(10, -decimals - 1);

  if (overAllocated) {
    errors.push(
      `Scheduled total (${scheduledAmount}) exceeds document total (${total}).`
    );
  }
  if (rawMilestones.length > 0 && diff > 0) {
    errors.push(
      `${diff} remains unallocated across the payment schedule.`
    );
  }

  let scheduleStatus: PaymentSchedule['status'] = 'active';
  if (total > 0 && paidAmount >= total) {
    scheduleStatus = 'paid';
  } else if (paidAmount > 0) {
    scheduleStatus = 'partially_paid';
  } else if (params.schedule?.status === 'cancelled') {
    scheduleStatus = 'cancelled';
  }

  const schedule: PaymentSchedule = {
    scheduleId: params.schedule?.scheduleId || `sched-${params.documentId || 'draft'}`,
    documentType: params.documentType,
    documentId: params.documentId,
    companyId: params.companyId,
    currency: params.currency || 'USD',
    scheduleType: (params.schedule?.scheduleType || 'deposit') as PaymentScheduleType,
    documentTotalSnapshot: total,
    scheduledAmount,
    paidAmount,
    remainingAmount,
    milestones: computedMilestones,
    scheduleVersion: Math.max(1, Number(params.schedule?.scheduleVersion) || 1),
    status: scheduleStatus,
    createdAt: params.schedule?.createdAt,
    updatedAt: params.schedule?.updatedAt,
    createdBy: params.schedule?.createdBy,
  };

  return {
    schedule,
    validation: {
      valid: errors.length === 0,
      isReconciled: Math.abs(diff) < Math.pow(10, -decimals) && !overAllocated,
      overAllocated,
      unallocatedAmount: Math.max(0, diff),
      errors,
    },
  };
}

/**
 * Validates a manual payment transaction against the authoritative document & milestone balances.
 */
export function validateManualPayment(params: {
  amount: number;
  currency: string;
  documentCurrency: string;
  documentRemaining: number;
  milestoneRemaining?: number;
}): { valid: true } | { valid: false; code: string; error: string } {
  const decimals = getCurrencyDecimals(params.documentCurrency);
  const amt = roundCurrency(toNumberSafe(params.amount), decimals);

  if (amt <= 0) {
    return { valid: false, code: 'INVALID_AMOUNT', error: 'Payment amount must be greater than zero.' };
  }
  if ((params.currency || '').toUpperCase() !== (params.documentCurrency || '').toUpperCase()) {
    return {
      valid: false,
      code: 'CURRENCY_MISMATCH',
      error: `Payment currency (${params.currency}) does not match document currency (${params.documentCurrency}).`,
    };
  }
  if (amt > roundCurrency(params.documentRemaining, decimals) + 0.0001) {
    return {
      valid: false,
      code: 'OVERPAYMENT',
      error: `Payment amount (${amt}) exceeds remaining document balance (${params.documentRemaining}).`,
    };
  }
  if (
    params.milestoneRemaining !== undefined &&
    amt > roundCurrency(params.milestoneRemaining, decimals) + 0.0001
  ) {
    return {
      valid: false,
      code: 'MILESTONE_OVERPAYMENT',
      error: `Payment amount (${amt}) exceeds remaining milestone balance (${params.milestoneRemaining}).`,
    };
  }

  return { valid: true };
}

import type { DocumentStatus } from '@/lib/types';

export type LifecycleDocumentType = 'invoice' | 'estimate' | 'quote' | 'insurance';

export interface TransitionRule {
  from: DocumentStatus;
  to: DocumentStatus;
  reversible: boolean;
  requiresAudit: boolean;
  requiresReason?: boolean;
  description: string;
}

export interface DocumentLifecycleSnapshot {
  documentType: LifecycleDocumentType;
  status?: DocumentStatus | string | null;
  amountPaid?: number;
  grandTotal?: number;
  lifecycleVersion?: number;
  version?: number;
  preArchiveStatus?: DocumentStatus | string | null;
  hasClientSignature?: boolean;
  convertedToInvoiceId?: string | null;
}

export interface TransitionValidationResult {
  allowed: boolean;
  code:
    | 'OK'
    | 'NOOP_SAME_STATUS'
    | 'FORBIDDEN_TRANSITION'
    | 'PAID_PROTECTED'
    | 'PARTIAL_PAYMENT_PROTECTED'
    | 'TERMINAL_CONVERTED'
    | 'REJECTED_OR_EXPIRED_LOCKED'
    | 'REASON_REQUIRED'
    | 'INVALID_DOCUMENT_TYPE';
  reason: string;
  reversible: boolean;
  requiresAudit: boolean;
}

const INVOICE_TRANSITIONS: Record<string, DocumentStatus[]> = {
  draft: ['sent', 'viewed', 'unpaid', 'overdue', 'partially_paid', 'partially-paid', 'paid', 'cancelled', 'void', 'archived'],
  sent: ['viewed', 'unpaid', 'overdue', 'partially_paid', 'partially-paid', 'paid', 'cancelled', 'void', 'archived'],
  viewed: ['unpaid', 'overdue', 'partially_paid', 'partially-paid', 'paid', 'cancelled', 'void', 'archived'],
  unpaid: ['sent', 'viewed', 'overdue', 'partially_paid', 'partially-paid', 'paid', 'cancelled', 'void', 'archived'],
  overdue: ['sent', 'viewed', 'partially_paid', 'partially-paid', 'paid', 'cancelled', 'void', 'archived'],
  partially_paid: ['paid', 'overdue', 'archived'],
  'partially-paid': ['paid', 'overdue', 'archived'],
  paid: ['archived'],
  cancelled: ['archived'],
  void: ['archived'],
  archived: ['draft', 'sent', 'unpaid', 'paid'],
};

const PROPOSAL_TRANSITIONS: Record<string, DocumentStatus[]> = {
  draft: ['sent', 'pending_approval', 'viewed', 'accepted', 'approved', 'rejected', 'expired', 'cancelled', 'archived'],
  sent: ['pending_approval', 'viewed', 'accepted', 'approved', 'revision_requested', 'rejected', 'expired', 'cancelled', 'archived'],
  pending_approval: ['viewed', 'accepted', 'approved', 'revision_requested', 'rejected', 'expired', 'cancelled', 'archived'],
  viewed: ['pending_approval', 'accepted', 'approved', 'revision_requested', 'rejected', 'expired', 'cancelled', 'archived'],
  revision_requested: ['sent', 'pending_approval', 'viewed', 'accepted', 'approved', 'rejected', 'expired', 'cancelled', 'archived'],
  accepted: ['converted', 'cancelled', 'archived'],
  approved: ['converted', 'cancelled', 'archived'],
  rejected: ['archived'],
  expired: ['archived'],
  converted: ['archived'],
  cancelled: ['archived'],
  archived: ['draft', 'sent', 'pending_approval', 'accepted', 'approved'],
};

const INSURANCE_TRANSITIONS: Record<string, DocumentStatus[]> = {
  draft: ['active', 'sent', 'cancelled', 'archived'],
  sent: ['active', 'partially_paid', 'partially-paid', 'paid', 'overdue', 'expired', 'cancelled', 'archived'],
  active: ['partially_paid', 'partially-paid', 'paid', 'overdue', 'expired', 'cancelled', 'archived'],
  overdue: ['active', 'partially_paid', 'partially-paid', 'paid', 'expired', 'cancelled', 'archived'],
  partially_paid: ['paid', 'overdue', 'expired', 'archived'],
  'partially-paid': ['paid', 'overdue', 'expired', 'archived'],
  paid: ['expired', 'archived'],
  expired: ['archived'],
  cancelled: ['archived'],
  archived: ['draft', 'active'],
};

const TRANSITION_MATRICES: Record<LifecycleDocumentType, Record<string, DocumentStatus[]>> = {
  invoice: INVOICE_TRANSITIONS,
  estimate: PROPOSAL_TRANSITIONS,
  quote: PROPOSAL_TRANSITIONS,
  insurance: INSURANCE_TRANSITIONS,
};

const REASON_REQUIRED_TARGETS = new Set<DocumentStatus>(['cancelled', 'void', 'rejected']);
const REVERSIBLE_TARGETS = new Set<DocumentStatus>([
  'sent',
  'viewed',
  'pending_approval',
  'revision_requested',
  'overdue',
  'archived',
]);

export function getTransitionMatrix(
  documentType: LifecycleDocumentType
): Record<string, DocumentStatus[]> {
  return TRANSITION_MATRICES[documentType] || {};
}

export function getAllowedNextStatuses(
  documentType: LifecycleDocumentType,
  currentStatus: DocumentStatus | string | null | undefined
): DocumentStatus[] {
  const matrix = TRANSITION_MATRICES[documentType];
  if (!matrix) return [];
  const normalized = (currentStatus || 'draft') as string;
  return matrix[normalized] || [];
}

export function validateLifecycleTransition(
  snapshot: DocumentLifecycleSnapshot,
  targetStatus: DocumentStatus,
  reason?: string
): TransitionValidationResult {
  const matrix = TRANSITION_MATRICES[snapshot.documentType];
  if (!matrix) {
    return {
      allowed: false,
      code: 'INVALID_DOCUMENT_TYPE',
      reason: `Unsupported document type: ${snapshot.documentType}`,
      reversible: false,
      requiresAudit: false,
    };
  }

  const current = ((snapshot.status || 'draft') as DocumentStatus);
  if (current === targetStatus) {
    return {
      allowed: false,
      code: 'NOOP_SAME_STATUS',
      reason: `Document is already in '${targetStatus}' status.`,
      reversible: false,
      requiresAudit: false,
    };
  }

  // Safeguard 1 & 2: Paid or partially-paid documents cannot be cancelled or voided
  const amountPaid = Number(snapshot.amountPaid || 0);
  if (
    (targetStatus === 'cancelled' || targetStatus === 'void') &&
    (current === 'paid' || (snapshot.grandTotal !== undefined && snapshot.grandTotal > 0 && amountPaid >= snapshot.grandTotal))
  ) {
    return {
      allowed: false,
      code: 'PAID_PROTECTED',
      reason: 'Paid documents cannot be cancelled or voided.',
      reversible: false,
      requiresAudit: false,
    };
  }

  if ((targetStatus === 'cancelled' || targetStatus === 'void') && amountPaid > 0) {
    return {
      allowed: false,
      code: 'PARTIAL_PAYMENT_PROTECTED',
      reason: 'Documents with recorded payments cannot be silently cancelled or voided.',
      reversible: false,
      requiresAudit: false,
    };
  }

  // Safeguard 3: Converted documents cannot revert or transition except to archive
  if (current === 'converted' && targetStatus !== 'archived') {
    return {
      allowed: false,
      code: 'TERMINAL_CONVERTED',
      reason: 'Converted documents are immutable and cannot transition away from converted.',
      reversible: false,
      requiresAudit: false,
    };
  }

  // Safeguard 4: Rejected or expired documents cannot be approved/converted directly
  if (
    (current === 'rejected' || current === 'expired') &&
    (targetStatus === 'converted' || targetStatus === 'accepted' || targetStatus === 'approved')
  ) {
    return {
      allowed: false,
      code: 'REJECTED_OR_EXPIRED_LOCKED',
      reason: `Documents in '${current}' status cannot be directly approved or converted.`,
      reversible: false,
      requiresAudit: false,
    };
  }

  const allowedTargets = matrix[current] || [];
  if (!allowedTargets.includes(targetStatus)) {
    return {
      allowed: false,
      code: 'FORBIDDEN_TRANSITION',
      reason: `Transition from '${current}' to '${targetStatus}' is not allowed for ${snapshot.documentType}.`,
      reversible: false,
      requiresAudit: false,
    };
  }

  if (REASON_REQUIRED_TARGETS.has(targetStatus) && (!reason || !reason.trim())) {
    return {
      allowed: false,
      code: 'REASON_REQUIRED',
      reason: `A non-empty reason is required when transitioning to '${targetStatus}'.`,
      reversible: false,
      requiresAudit: false,
    };
  }

  return {
    allowed: true,
    code: 'OK',
    reason: 'Transition permitted.',
    reversible: REVERSIBLE_TARGETS.has(targetStatus) || current === 'archived',
    requiresAudit: true,
  };
}

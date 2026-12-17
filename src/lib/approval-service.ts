import crypto from 'crypto';
import type {
  Estimate,
  Quote,
  ApprovalRequestRecord,
  PublicApprovalDocument,
} from '@/lib/types';
import { calculateDocumentSummary } from '@/lib/document-pricing';
import { toDateSafe } from '@/lib/utils';

export type ApprovalValidationErrorCode =
  | 'INVALID_TOKEN'
  | 'REVOKED'
  | 'EXPIRED'
  | 'ALREADY_RESOLVED'
  | 'DOCUMENT_NOT_FOUND'
  | 'OWNERSHIP_MISMATCH'
  | 'DOCUMENT_CONVERTED'
  | 'DOCUMENT_MODIFIED';

export interface ApprovalValidationResult {
  valid: boolean;
  code?: ApprovalValidationErrorCode;
  message?: string;
}

/**
 * Generates a 256-bit cryptographically secure, URL-safe approval token.
 * Plaintext token is NEVER stored in Firestore — only its SHA-256 hash is persisted.
 */
export function generateSecureApprovalToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Computes deterministic SHA-256 hex hash of a plaintext approval token.
 */
export function hashApprovalToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

/**
 * Derives the current document version from its audit log (minimum version 1).
 */
export function getDocumentVersion(docData: Partial<Estimate | Quote>): number {
  const rawLog = docData?.auditLog;
  if (!rawLog) return 1;
  const entries = Array.isArray(rawLog) ? rawLog : Object.values(rawLog);
  let maxVersion = 1;
  for (const entry of entries) {
    const v = Number((entry as any)?.version);
    if (Number.isFinite(v) && v > maxVersion) {
      maxVersion = v;
    }
  }
  return maxVersion;
}

/**
 * Recursively sorts object keys so JSON serialization is canonical and deterministic.
 */
function canonicalize(value: any): any {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object' && typeof value.toDate === 'function') {
    const d = value.toDate();
    return d instanceof Date ? d.toISOString() : null;
  }
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value === 'object') {
    const sorted: Record<string, any> = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) {
        sorted[key] = canonicalize(value[key]);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Computes a deterministic SHA-256 hash of all commercial/financial fields of an Estimate or Quote.
 * If the document is modified after an approval request is issued, this hash changes and
 * automatically invalidates the outdated approval request.
 */
export function computeDocumentContentHash(docData: Partial<Estimate | Quote>): string {
  const lineItems = (docData.lineItems || []).map((item) => ({
    name: item.name || '',
    description: item.description || '',
    quantity: Number(item.quantity) || 0,
    unitPrice: Number(item.unitPrice) || 0,
    taxable: item.taxable !== false,
  }));

  const summary = calculateDocumentSummary(
    docData.lineItems || [],
    docData.summary,
    docData.currency
  );

  const commercialPayload = {
    documentType: docData.documentType === 'quote' ? 'quote' : 'estimate',
    estimateNumber: docData.estimateNumber || '',
    projectTitle: docData.projectTitle || '',
    referenceNumber: docData.referenceNumber || '',
    currency: docData.currency || 'USD',
    language: docData.language || 'en',
    termsAndConditions: docData.termsAndConditions || '',
    business: {
      name: docData.business?.name || '',
      address: docData.business?.address || '',
      email: docData.business?.email || '',
      phone: docData.business?.phone || '',
      taxId: docData.business?.taxId || '',
    },
    client: {
      name: docData.client?.name || '',
      companyName: docData.client?.companyName || '',
      address: docData.client?.address || '',
      email: docData.client?.email || '',
      phone: docData.client?.phone || '',
      taxId: docData.client?.taxId || '',
    },
    lineItems,
    summary: {
      subtotal: summary.subtotal,
      taxPercentage: summary.taxPercentage,
      taxAmount: summary.taxAmount,
      taxLabel: summary.taxLabel || 'Tax',
      taxMode: summary.taxMode || 'exclusive',
      taxes: summary.taxes || [],
      discount: summary.discount,
      discountType: summary.discountType || 'fixed',
      discountValue: summary.discountValue ?? summary.discount,
      shippingCost: summary.shippingCost,
      grandTotal: summary.grandTotal,
    },
    paymentSchedule: docData.paymentSchedule
      ? {
          scheduleType: docData.paymentSchedule.scheduleType,
          currency: docData.paymentSchedule.currency,
          scheduledAmount: docData.paymentSchedule.scheduledAmount,
          milestones: (docData.paymentSchedule.milestones || []).map((m) => ({
            title: m.title,
            paymentType: m.paymentType,
            percentage: m.percentage ?? null,
            amount: m.amount,
            dueDate: m.dueDate ?? null,
          })),
        }
      : null,
  };

  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalize(commercialPayload)))
    .digest('hex');
}

/**
 * Pure server-side validator enforcing all Phase 3.4 security & integrity checks.
 */
export function validateApprovalRequest(
  request: ApprovalRequestRecord | null | undefined,
  currentDoc: Partial<Estimate | Quote> | null | undefined,
  now: Date = new Date()
): ApprovalValidationResult {
  if (!request) {
    return {
      valid: false,
      code: 'INVALID_TOKEN',
      message: 'This approval link is invalid or does not exist.',
    };
  }

  if (request.revoked || request.status === 'revoked') {
    return {
      valid: false,
      code: 'REVOKED',
      message: 'This approval request has been revoked by the sender.',
    };
  }

  if (
    request.status === 'approved' ||
    request.status === 'rejected' ||
    request.status === 'revision_requested' ||
    request.status === 'superseded'
  ) {
    return {
      valid: false,
      code: 'ALREADY_RESOLVED',
      message:
        request.status === 'superseded'
          ? 'A newer approval request has superseded this link.'
          : `This document has already been marked as ${request.status.replace('_', ' ')}.`,
    };
  }

  const expiresAtDate = toDateSafe(request.expiresAt);
  if (request.status === 'expired' || (expiresAtDate && now.getTime() > expiresAtDate.getTime())) {
    return {
      valid: false,
      code: 'EXPIRED',
      message: 'This approval link has expired. Please request a fresh link from the sender.',
    };
  }

  if (!currentDoc) {
    return {
      valid: false,
      code: 'DOCUMENT_NOT_FOUND',
      message: 'The associated document could no longer be found.',
    };
  }

  if (currentDoc.companyId && currentDoc.companyId !== request.companyId) {
    return {
      valid: false,
      code: 'OWNERSHIP_MISMATCH',
      message: 'Document ownership verification failed.',
    };
  }

  if (currentDoc.status === 'converted' || currentDoc.convertedInvoiceId) {
    return {
      valid: false,
      code: 'DOCUMENT_CONVERTED',
      message: 'This document has already been converted into an invoice and can no longer be approved here.',
    };
  }

  const currentVersion = getDocumentVersion(currentDoc);
  if (currentVersion !== request.documentVersion) {
    return {
      valid: false,
      code: 'DOCUMENT_MODIFIED',
      message: 'This document was updated after this approval link was sent. Please request an updated link.',
    };
  }

  const currentContentHash = computeDocumentContentHash(currentDoc);
  if (currentContentHash !== request.contentHash) {
    return {
      valid: false,
      code: 'DOCUMENT_MODIFIED',
      message: 'The document contents changed after this approval link was issued. Please request an updated link.',
    };
  }

  return { valid: true };
}

/**
 * Strips all private workspace fields (auditLog, userId, companyId, clientId, internal metadata)
 * so only client-safe commercial information is returned to the public approval viewer.
 */
export function sanitizePublicApprovalDocument(
  docData: Estimate | Quote,
  signedSignatureImageUrl?: string
): PublicApprovalDocument {
  const computedSummary = calculateDocumentSummary(
    docData.lineItems || [],
    docData.summary,
    docData.currency
  );

  const issueDate = toDateSafe(docData.estimateDate);
  const validUntil = toDateSafe(docData.validUntilDate);

  const currentVersion = getDocumentVersion(docData);
  const rawSig = docData.clientSignature;
  const sigMatchesCurrentVersion =
    rawSig &&
    (!rawSig.documentVersion || Number(rawSig.documentVersion) === currentVersion);
  const sanitizedSignature = sigMatchesCurrentVersion
    ? {
        signatureId: rawSig.signatureId,
        method: rawSig.method || (rawSig.typedText ? ('typed' as const) : ('drawn' as const)),
        signerName: rawSig.signerName || '',
        typedText: rawSig.typedText,
        image: signedSignatureImageUrl || undefined,
        signedAt: rawSig.signedAtUtc || toDateSafe(rawSig.signedAt)?.toISOString() || null,
        signedAtUtc: rawSig.signedAtUtc || toDateSafe(rawSig.signedAt)?.toISOString() || undefined,
        documentVersion: rawSig.documentVersion,
        consentVersion: rawSig.consentVersion,
      }
    : null;

  const rawSched = docData.paymentSchedule;
  const sanitizedSchedule = rawSched
    ? {
        scheduleId: rawSched.scheduleId,
        documentType: rawSched.documentType,
        currency: rawSched.currency,
        scheduleType: rawSched.scheduleType,
        documentTotalSnapshot: rawSched.documentTotalSnapshot,
        scheduledAmount: rawSched.scheduledAmount,
        paidAmount: rawSched.paidAmount,
        remainingAmount: rawSched.remainingAmount,
        scheduleVersion: rawSched.scheduleVersion,
        status: rawSched.status,
        milestones: (rawSched.milestones || []).map((m) => ({
          milestoneId: m.milestoneId,
          title: m.title,
          description: m.description,
          paymentType: m.paymentType,
          percentage: m.percentage,
          amount: m.amount,
          dueDate: m.dueDate,
          paidAmount: m.paidAmount,
          status: m.status,
          paymentReferences: [], // Never expose internal payment reference IDs publicly
        })),
      }
    : null;

  return {
    id: docData.id,
    documentType: docData.documentType === 'quote' ? 'quote' : 'estimate',
    estimateNumber: docData.estimateNumber || '',
    estimateDate: issueDate ? issueDate.toISOString() : null,
    validUntilDate: validUntil ? validUntil.toISOString() : null,
    status: docData.status,
    projectTitle: docData.projectTitle || '',
    referenceNumber: docData.referenceNumber || '',
    termsAndConditions: docData.termsAndConditions || '',
    currency: docData.currency || 'USD',
    language: docData.language || 'en',
    template: docData.template || 'default',
    accentColor: docData.accentColor,
    backgroundColor: docData.backgroundColor,
    textColor: docData.textColor,
    business: {
      name: docData.business?.name || '',
      address: docData.business?.address || '',
      phone: docData.business?.phone || '',
      email: docData.business?.email || '',
      website: docData.business?.website || '',
      licenseNumber: docData.business?.licenseNumber || '',
      logoUrl: docData.business?.logoUrl || '',
      taxId: docData.business?.taxId || '',
    },
    client: {
      name: docData.client?.name || '',
      companyName: docData.client?.companyName || '',
      address: docData.client?.address || '',
      phone: docData.client?.phone || '',
      email: docData.client?.email || '',
      taxId: docData.client?.taxId || '',
    },
    lineItems: (docData.lineItems || []).map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      quantity: Number(item.quantity) || 0,
      unitPrice: Number(item.unitPrice) || 0,
      taxable: item.taxable !== false,
    })),
    summary: computedSummary,
    clientSignature: sanitizedSignature,
    paymentSchedule: sanitizedSchedule,
  };
}

// Lightweight sliding-window rate limiter for public approval endpoints
const rateLimitStore = new Map<string, number[]>();

export function checkApprovalRateLimit(
  key: string,
  maxRequests = 30,
  windowMs = 60_000
): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const timestamps = (rateLimitStore.get(key) || []).filter(
    (ts) => now - ts < windowMs
  );

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    return {
      allowed: false,
      retryAfterMs: Math.max(1000, windowMs - (now - oldest)),
    };
  }

  timestamps.push(now);
  rateLimitStore.set(key, timestamps);
  return { allowed: true, retryAfterMs: 0 };
}

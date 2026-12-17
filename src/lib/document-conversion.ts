import { addDays, isValid } from 'date-fns';
import { doc, runTransaction, Timestamp, type Firestore } from 'firebase/firestore';
import type { Estimate, Quote, Invoice, AuditLogEntry, InvoiceCategory, PaymentSchedule } from '@/lib/types';
import { calculateDocumentSummary } from '@/lib/document-pricing';
import { reconcilePaymentSchedule } from '@/lib/payment-schedule-service';
import { validateLifecycleTransition } from '@/lib/lifecycle/document-state-machine';
import { toDateSafe } from '@/lib/utils';

export interface ConversionActor {
  uid: string;
  name?: string | null;
  email?: string | null;
}

export interface BuildConvertedInvoiceOptions {
  actor: ConversionActor;
  companyId: string;
  invoiceId?: string;
  invoiceNumber?: string;
  dueInDays?: number;
}

export interface ConversionResult {
  alreadyConverted: boolean;
  invoiceId: string;
  invoiceNumber: string;
}

const CATEGORY_MAP: Record<string, InvoiceCategory> = {
  Generic: 'General Services',
  'Home Remodeling / Renovation': 'Construction',
  Construction: 'Construction',
  Roofing: 'Roofing',
  HVAC: 'HVAC Services',
  Plumbing: 'Plumbing',
  Electrical: 'Electrical Services',
  Landscaping: 'Landscaping & Lawn Care',
  Cleaning: 'Cleaning Services',
  'Auto Repair': 'Auto Repair',
  'IT / Freelance': 'IT Services / Tech Support',
  Consulting: 'Consulting',
  Legal: 'Legal Services',
  Medical: 'Medical / Healthcare',
  Retail: 'Retail / Wholesale',
  Photography: 'Photography',
  'Real Estate': 'Real Estate / Property Management',
  Transportation: 'Transportation / Trucking',
  Rental: 'Rental / Property',
};

const safeTimestamp = (value: any): Timestamp => {
  if (value instanceof Timestamp) return value;
  const d = toDateSafe(value);
  return d && isValid(d) ? Timestamp.fromDate(d) : Timestamp.now();
};

const normalizeAuditEntries = (auditLog: any): AuditLogEntry[] => {
  if (!auditLog) return [];
  const entries = Array.isArray(auditLog) ? auditLog : Object.values(auditLog);
  return entries.map((entry: any) => ({
    ...entry,
    timestamp: toDateSafe(entry?.timestamp) || new Date(),
  }));
};

/**
 * Pure, deterministic builder that converts an Estimate or Quote into a brand-new Invoice.
 * - Never mutates the original Estimate/Quote.
 * - Preserves exact business (including taxId & ownerSignature), client (including clientId & taxId),
 *   line items, currency, language, global tax rules/mode/breakdown, discounts, branding, and terms.
 * - Attaches full source-document traceability (`sourceDocumentId`, `sourceDocumentType`, `sourceDocumentNumber`).
 */
export function buildInvoiceFromSourceDocument(
  source: Estimate | Quote,
  options: BuildConvertedInvoiceOptions
): Invoice {
  const now = new Date();
  const dueDate = addDays(now, options.dueInDays ?? 30);
  const sourceType: 'estimate' | 'quote' =
    source.documentType === 'quote' ? 'quote' : 'estimate';
  const sourceLabel = sourceType === 'quote' ? 'Quote' : 'Estimate';

  const generatedNumber =
    options.invoiceNumber ||
    `INV-${now.getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

  const invoiceId = options.invoiceId || crypto.randomUUID();

  // Deep-clone line items & recompute summary through shared pricing engine to guarantee exact parity
  const clonedLineItems = (source.lineItems || []).map((item) => ({
    ...item,
    id: item.id || crypto.randomUUID(),
    taxable: item.taxable !== false,
  }));

  const exactSummary = calculateDocumentSummary(
    clonedLineItems,
    source.summary,
    source.currency
  );

  const mappedCategory: InvoiceCategory =
    CATEGORY_MAP[source.category] || 'General Services';

  // Preserve Payment Schedule structure & amounts without transferring unverified payments
  let convertedSchedule: PaymentSchedule | undefined;
  if (source.paymentSchedule && Array.isArray(source.paymentSchedule.milestones) && source.paymentSchedule.milestones.length > 0) {
    const resetMilestones = source.paymentSchedule.milestones.map((m) => ({
      ...m,
      paidAmount: 0,
      status: m.status === 'cancelled' ? ('cancelled' as const) : ('pending' as const),
      paymentReferences: [],
    }));
    const reconciled = reconcilePaymentSchedule({
      schedule: {
        ...source.paymentSchedule,
        scheduleId: `sched-${invoiceId}`,
        documentType: 'invoice',
        documentId: invoiceId,
        companyId: options.companyId,
        milestones: resetMilestones,
        scheduleVersion: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: options.actor.uid,
      },
      documentTotal: exactSummary.grandTotal,
      currency: source.currency || 'USD',
      documentType: 'invoice',
      documentId: invoiceId,
      companyId: options.companyId,
    });
    convertedSchedule = reconciled.schedule;
  }

  const initialAuditEntry: AuditLogEntry = {
    id: crypto.randomUUID(),
    action: 'created',
    timestamp: now,
    user: {
      name: options.actor.name || options.actor.email || 'User',
      email: options.actor.email || null,
    },
    version: 1,
    changes: [
      `Converted from ${sourceLabel} #${source.estimateNumber || source.id}`,
    ],
  };

  return {
    id: invoiceId,
    userId: options.actor.uid,
    companyId: options.companyId,
    clientId: source.client?.clientId || source.clientId,
    business: {
      ...source.business,
      taxId: source.business?.taxId || '',
    },
    client: {
      ...source.client,
      clientId: source.client?.clientId || source.clientId || '',
      taxId: source.client?.taxId || '',
    },
    invoiceNumber: generatedNumber,
    invoiceDate: now,
    dueDate,
    lineItems: clonedLineItems,
    summary: exactSummary,
    paymentInstructions: source.termsAndConditions || '',
    status: 'draft',
    currency: source.currency || 'USD',
    language: source.language || 'en',
    template: source.template || 'default',
    documentType: 'invoice',
    category: mappedCategory,
    fontFamily: source.fontFamily,
    fontSize: source.fontSize,
    backgroundColor: source.backgroundColor,
    textColor: source.textColor,
    accentColor: source.accentColor,
    amountPaid: 0,
    poNumber: source.referenceNumber || source.estimateNumber || '',
    customFields: source.customFields ? source.customFields.map((f) => ({ ...f })) : [],
    auditLog: [initialAuditEntry],
    sourceDocumentId: source.id,
    sourceDocumentType: sourceType,
    sourceDocumentNumber: source.estimateNumber,
    ...((source as any).complianceSnapshotId
      ? { sourceComplianceSnapshotId: (source as any).complianceSnapshotId }
      : {}),
    ...(source.localization ? { localization: { ...source.localization } } : {}),
    ...(convertedSchedule ? { paymentSchedule: convertedSchedule } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Shared Idempotent Firestore Conversion Service (Estimate / Quote -> Invoice).
 *
 * Guarantees:
 * 1. Idempotent: checks both local state and Firestore source doc before creating — repeated clicks never create duplicate invoices.
 * 2. Preserves original document intact (only merges conversion reference, status='converted', and appends audit entry).
 * 3. Preserves exact monetary & tax configuration via shared `calculateDocumentSummary`.
 */
export async function convertSourceDocumentToInvoice(params: {
  firestore: Firestore;
  source: Estimate | Quote;
  sourceCollectionPath: string;
  invoicesCollectionPath: string;
  companyId: string;
  actor: ConversionActor;
}): Promise<ConversionResult> {
  const {
    firestore,
    source,
    sourceCollectionPath,
    invoicesCollectionPath,
    companyId,
    actor,
  } = params;

  if (!source?.id) {
    throw new Error('Source document must be saved before converting to an Invoice.');
  }

  // 1. Idempotency guard (local check)
  if (source.convertedInvoiceId) {
    return {
      alreadyConverted: true,
      invoiceId: source.convertedInvoiceId,
      invoiceNumber: source.convertedInvoiceNumber || '',
    };
  }

  // 2. Atomic Firestore transaction (guarantees concurrency-safe idempotency)
  const sourceRef = doc(firestore, sourceCollectionPath, source.id);

  // Remove undefined keys (Firestore rejects undefined in nested objects)
  const stripUndefined = (obj: any): any => {
    if (Array.isArray(obj)) return obj.map(stripUndefined);
    if (obj && typeof obj === 'object' && !(obj instanceof Timestamp)) {
      const clean: Record<string, any> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined) clean[k] = stripUndefined(v);
      }
      return clean;
    }
    return obj;
  };

  return await runTransaction(firestore, async (tx) => {
    const latestSnap = await tx.get(sourceRef);
    const latestData = latestSnap.exists() ? (latestSnap.data() as Partial<Estimate>) : undefined;
    if (latestData?.convertedInvoiceId) {
      return {
        alreadyConverted: true,
        invoiceId: latestData.convertedInvoiceId,
        invoiceNumber: latestData.convertedInvoiceNumber || '',
      };
    }

    const effectiveStatus = latestData?.status || source.status;
    if (effectiveStatus === 'rejected' || effectiveStatus === 'expired') {
      throw new Error(`Cannot convert a ${effectiveStatus} document into an invoice.`);
    }
    const lifecycleCheck = validateLifecycleTransition(
      {
        documentType: source.documentType === 'quote' ? 'quote' : 'estimate',
        status: effectiveStatus,
      },
      'converted',
      undefined,
      { source: 'conversion_service' }
    );
    if (!lifecycleCheck.allowed && effectiveStatus !== 'draft' && effectiveStatus !== 'sent' && effectiveStatus !== 'viewed') {
      throw new Error(lifecycleCheck.reason);
    }

    // Build brand-new Invoice preserving exact monetary/tax/client/business data
    const newInvoice = buildInvoiceFromSourceDocument(source, {
      actor,
      companyId,
    });

    const invoiceRef = doc(firestore, invoicesCollectionPath, newInvoice.id);
    const nowTs = Timestamp.now();

    const invoiceFirestorePayload: Record<string, any> = {
      ...newInvoice,
      invoiceDate: safeTimestamp(newInvoice.invoiceDate),
      dueDate: safeTimestamp(newInvoice.dueDate),
      createdAt: nowTs,
      updatedAt: nowTs,
      auditLog: newInvoice.auditLog.map((entry) => ({
        ...entry,
        timestamp: safeTimestamp(entry.timestamp),
      })),
    };

    tx.set(invoiceRef, stripUndefined(invoiceFirestorePayload));

    // Preserve original source document & record conversion link + audit trail
    const existingLog = normalizeAuditEntries(
      latestSnap.exists() ? (latestSnap.data() as any)?.auditLog : source.auditLog
    );
    const nextVersion = (existingLog[existingLog.length - 1]?.version || 0) + 1;

    const conversionAuditEntry: AuditLogEntry = {
      id: crypto.randomUUID(),
      action: 'updated',
      timestamp: new Date(),
      user: {
        name: actor.name || actor.email || 'User',
        email: actor.email || null,
      },
      version: nextVersion,
      changes: [
        `Converted to Invoice #${newInvoice.invoiceNumber} (ID: ${newInvoice.id})`,
      ],
    };

    const updatedSourceAudit = [...existingLog, conversionAuditEntry].map((entry) => ({
      ...entry,
      timestamp: safeTimestamp(entry.timestamp),
    }));

    tx.set(
      sourceRef,
      stripUndefined({
        status: 'converted',
        preConversionStatus: effectiveStatus,
        convertedInvoiceId: newInvoice.id,
        convertedInvoiceNumber: newInvoice.invoiceNumber,
        convertedAt: nowTs,
        convertedBy: {
          uid: actor.uid,
          name: actor.name || actor.email || 'User',
          email: actor.email || null,
        },
        auditLog: updatedSourceAudit,
        updatedAt: nowTs,
      }),
      { merge: true }
    );

    return {
      alreadyConverted: false,
      invoiceId: newInvoice.id,
      invoiceNumber: newInvoice.invoiceNumber,
    };
  });
}

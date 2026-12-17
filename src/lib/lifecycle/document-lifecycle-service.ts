import crypto from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import type { VerifiedWorkspaceActor } from '@/lib/server-auth';
import type { DocumentStatus } from '@/lib/types';
import {
  validateLifecycleTransition,
  type LifecycleDocumentType,
} from '@/lib/lifecycle/document-state-machine';
import {
  prepareComplianceSnapshotInTx,
  commitComplianceSnapshotInTx,
} from '@/lib/compliance/compliance-service';
import type { ComplianceSnapshotTrigger } from '@/lib/compliance/compliance-types';

const TRIGGER_BY_TARGET_STATUS: Partial<Record<DocumentStatus, ComplianceSnapshotTrigger>> = {
  sent: 'sent',
  active: 'issued',
  accepted: 'approved',
  approved: 'approved',
  converted: 'converted',
};

const COLLECTION_BY_TYPE: Record<LifecycleDocumentType, string> = {
  invoice: 'invoices',
  estimate: 'estimates',
  quote: 'quotes',
  insurance: 'insurance',
};

export interface TransitionDocumentInput {
  documentType: LifecycleDocumentType;
  documentId: string;
  targetStatus: DocumentStatus;
  actor: VerifiedWorkspaceActor;
  expectedVersion?: number;
  idempotencyKey?: string;
  reason?: string;
}

export interface TransitionDocumentResult {
  ok: boolean;
  status: number;
  code: string;
  error?: string;
  replayed?: boolean;
  eventId?: string;
  fromStatus?: DocumentStatus;
  toStatus?: DocumentStatus;
  lifecycleVersion?: number;
}

function hashPayload(input: {
  documentType: string;
  documentId: string;
  companyId: string;
  targetStatus: string;
  reason?: string;
}): string {
  return crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
}

export async function transitionDocumentLifecycle(
  input: TransitionDocumentInput
): Promise<TransitionDocumentResult> {
  const { db } = initializeAdminApp();
  if (!db) {
    return {
      ok: false,
      status: 503,
      code: 'SERVER_UNAVAILABLE',
      error: 'Server database unavailable.',
    };
  }

  const collectionName = COLLECTION_BY_TYPE[input.documentType];
  if (!collectionName) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DOCUMENT_TYPE',
      error: 'Unsupported document type.',
    };
  }

  const companyId = input.actor.companyId;
  const docRef = db
    .collection('companies')
    .doc(companyId)
    .collection(collectionName)
    .doc(input.documentId);

  const cleanKey = input.idempotencyKey?.trim();
  const payloadHash = hashPayload({
    documentType: input.documentType,
    documentId: input.documentId,
    companyId,
    targetStatus: input.targetStatus,
    reason: input.reason?.trim() || '',
  });
  const lockRef = cleanKey
    ? db
        .collection('lifecycle_idempotency')
        .doc(
          crypto
            .createHash('sha256')
            .update(`${companyId}:${input.documentType}:${input.documentId}:${cleanKey}`)
            .digest('hex')
        )
    : null;

  try {
    return await db.runTransaction(async (tx) => {
      // 1. All reads before writes
      const existingLockSnap = lockRef ? await tx.get(lockRef) : null;
      if (existingLockSnap?.exists) {
        const lockData = existingLockSnap.data() as any;
        if (lockData.payloadHash !== payloadHash) {
          return {
            ok: false,
            status: 409,
            code: 'IDEMPOTENCY_CONFLICT',
            error: 'Idempotency key already used for a different lifecycle transition.',
          };
        }
        return {
          ok: true,
          status: 200,
          code: 'OK',
          replayed: true,
          eventId: lockData.eventId,
          fromStatus: lockData.fromStatus,
          toStatus: lockData.toStatus,
          lifecycleVersion: lockData.lifecycleVersion,
        };
      }

      const docSnap = await tx.get(docRef);
      if (!docSnap.exists) {
        return {
          ok: false,
          status: 404,
          code: 'NOT_FOUND',
          error: 'Document not found in workspace.',
        };
      }

      const data = docSnap.data() as Record<string, any>;
      const currentVersion = Number(data.lifecycleVersion ?? data.version ?? 1);
      if (
        input.expectedVersion !== undefined &&
        input.expectedVersion !== currentVersion
      ) {
        return {
          ok: false,
          status: 409,
          code: 'VERSION_CONFLICT',
          error: `Document version conflict. Expected ${input.expectedVersion}, found ${currentVersion}.`,
        };
      }

      const currentStatus = (data.status || 'draft') as DocumentStatus;
      const validation = validateLifecycleTransition(
        {
          documentType: input.documentType,
          status: currentStatus,
          amountPaid: Number(data.amountPaid || data.paymentSchedule?.paidAmount || 0),
          grandTotal: Number(data.summary?.grandTotal ?? data.totalAmount ?? 0),
          lifecycleVersion: currentVersion,
          preArchiveStatus: data.preArchiveStatus || null,
          hasClientSignature: Boolean(data.clientSignature),
          convertedToInvoiceId: data.convertedToInvoiceId || null,
        },
        input.targetStatus,
        input.reason,
        { source: 'lifecycle_api' }
      );

      if (!validation.allowed) {
        return {
          ok: false,
          status: validation.code === 'REASON_REQUIRED' ? 400 : 409,
          code: validation.code,
          error: validation.reason,
        };
      }

      const nextVersion = currentVersion + 1;
      const nowIso = new Date().toISOString();
      const nowTs = Timestamp.now();
      const eventId = crypto.randomUUID();
      const eventRef = db.collection('document_lifecycle_events').doc(eventId);

      // Prepare compliance snapshot BEFORE writes if transitioning into a compliance-sensitive state
      const triggerEvent = TRIGGER_BY_TARGET_STATUS[input.targetStatus];
      const preparedCompliance = triggerEvent
        ? await prepareComplianceSnapshotInTx(tx, db, {
            documentType: input.documentType,
            documentId: input.documentId,
            companyId,
            documentData: { ...data, status: input.targetStatus },
            actorUid: input.actor.uid,
            triggerEvent,
            documentVersion: nextVersion,
          })
        : null;

      // Preserve all historical payments, signatures, and localization; only update lifecycle fields
      const updatePatch: Record<string, any> = {
        status: input.targetStatus,
        lifecycleVersion: nextVersion,
        updatedAt: nowIso,
        ...(preparedCompliance ? { complianceSnapshotId: preparedCompliance.snapshot.snapshotId } : {}),
      };

      if (input.targetStatus === 'archived') {
        updatePatch.preArchiveStatus = currentStatus;
        updatePatch.archivedAt = nowIso;
      } else if (currentStatus === 'archived') {
        updatePatch.restoredAt = nowIso;
      }

      if (input.targetStatus === 'cancelled') {
        updatePatch.cancelledAt = nowIso;
        if (input.reason?.trim()) updatePatch.cancellationReason = input.reason.trim();
      }

      if (input.targetStatus === 'void') {
        updatePatch.voidedAt = nowIso;
        if (input.reason?.trim()) updatePatch.voidReason = input.reason.trim();
      }

      tx.update(docRef, updatePatch);

      if (preparedCompliance) {
        commitComplianceSnapshotInTx(tx, db, preparedCompliance);
      }

      tx.set(eventRef, {
        eventId,
        documentType: input.documentType,
        documentId: input.documentId,
        companyId,
        fromStatus: currentStatus,
        toStatus: input.targetStatus,
        fromVersion: currentVersion,
        toVersion: nextVersion,
        reversible: validation.reversible,
        reason: input.reason?.trim() || null,
        actorUid: input.actor.uid,
        actorEmail: input.actor.email || null,
        actorName: input.actor.name || null,
        createdAt: nowTs,
        createdAtIso: nowIso,
      });

      if (lockRef) {
        tx.set(lockRef, {
          payloadHash,
          eventId,
          companyId,
          documentType: input.documentType,
          documentId: input.documentId,
          fromStatus: currentStatus,
          toStatus: input.targetStatus,
          lifecycleVersion: nextVersion,
          createdAt: nowTs,
        });
      }

      return {
        ok: true,
        status: 200,
        code: 'OK',
        replayed: false,
        eventId,
        fromStatus: currentStatus,
        toStatus: input.targetStatus,
        lifecycleVersion: nextVersion,
      };
    });
  } catch (err: any) {
    console.error('[DocumentLifecycle] Transition failed:', err?.message || err);
    return {
      ok: false,
      status: 500,
      code: 'TRANSACTION_ERROR',
      error: 'Failed to execute lifecycle transition.',
    };
  }
}

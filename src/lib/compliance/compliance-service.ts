import crypto from 'node:crypto';
import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import type { VerifiedWorkspaceActor } from '@/lib/server-auth';
import {
  canonicalizeComplianceInput,
  evaluateDocumentCompliance,
  isRuleOverridable,
} from '@/lib/compliance/rule-engine';

export function computeComplianceContentHash(document: Record<string, any>): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalizeComplianceInput(document)))
    .digest('hex');
}
import { resolveComplianceProfile } from '@/lib/compliance/compliance-registry';
import type {
  ComplianceAuditEvent,
  ComplianceDocumentType,
  ComplianceOverride,
  ComplianceSnapshot,
  ComplianceSnapshotTrigger,
  ComplianceValidationResult,
} from '@/lib/compliance/compliance-types';

const COLLECTION_BY_TYPE: Record<ComplianceDocumentType, string> = {
  invoice: 'invoices',
  estimate: 'estimates',
  quote: 'quotes',
  insurance: 'insurance',
};

export interface PreparedComplianceSnapshot {
  replayed: boolean;
  validation: ComplianceValidationResult;
  snapshot: ComplianceSnapshot;
  auditEvent?: ComplianceAuditEvent & { createdAtTs: Timestamp };
}

export async function prepareComplianceSnapshotInTx(
  tx: Transaction,
  db: Firestore,
  params: {
    documentType: ComplianceDocumentType;
    documentId: string;
    companyId: string;
    documentData: Record<string, any>;
    actorUid: string;
    triggerEvent: ComplianceSnapshotTrigger;
    countryCode?: string | null;
    documentVersion?: number;
    fallbackNowIso?: string;
  }
): Promise<PreparedComplianceSnapshot> {
  const overridesSnap = await tx.get(
    db
      .collection('compliance_overrides')
      .where('companyId', '==', params.companyId)
      .where('documentType', '==', params.documentType)
      .where('documentId', '==', params.documentId)
  );
  const activeOverrides = overridesSnap.docs.map((d) => d.data() as ComplianceOverride);

  const validation = evaluateDocumentCompliance({
    documentType: params.documentType,
    document: params.documentData,
    countryCode: params.countryCode || params.documentData.localization?.countryCode,
    triggerEvent: params.triggerEvent,
    fallbackNowIso: params.fallbackNowIso,
    activeOverrides,
  });

  const docVersion =
    params.documentVersion ??
    Number(params.documentData.lifecycleVersion ?? params.documentData.version ?? 1);
  const contentHash = computeComplianceContentHash(params.documentData);

  const snapshotId = crypto
    .createHash('sha256')
    .update(
      `${params.companyId}:${params.documentType}:${params.documentId}:${params.triggerEvent}:${docVersion}:${contentHash}`
    )
    .digest('hex');

  const snapshotRef = db.collection('compliance_snapshots').doc(snapshotId);
  const existingSnap = await tx.get(snapshotRef);
  if (existingSnap.exists) {
    return {
      replayed: true,
      validation,
      snapshot: existingSnap.data() as ComplianceSnapshot,
    };
  }

  const nowIso = new Date().toISOString();
  const nowTs = Timestamp.now();
  const snapshot: ComplianceSnapshot = {
    snapshotId,
    documentType: params.documentType,
    documentId: params.documentId,
    companyId: params.companyId,
    profileId: validation.profileId,
    profileVersion: validation.profileVersion,
    effectiveDateUsed: validation.effectiveDateUsed,
    effectiveDateSource: validation.effectiveDateSource,
    countryCode: validation.countryCode,
    jurisdiction: validation.jurisdiction,
    documentVersion: docVersion,
    contentHash,
    triggerEvent: params.triggerEvent,
    evaluatedRuleIds: validation.evaluatedRuleIds,
    evaluatedRules: validation.evaluatedRules,
    issues: validation.issues,
    valid: validation.valid,
    legalCertificationClaimed: false,
    capturedAt: nowIso,
    capturedByUid: params.actorUid,
  };

  const auditId = crypto.randomUUID();
  return {
    replayed: false,
    validation,
    snapshot,
    auditEvent: {
      eventId: auditId,
      eventType: 'snapshot_captured',
      companyId: params.companyId,
      documentType: params.documentType,
      documentId: params.documentId,
      profileId: validation.profileId,
      profileVersion: validation.profileVersion,
      actorUid: params.actorUid,
      createdAt: nowIso,
      createdAtTs: nowTs,
    },
  };
}

export function commitComplianceSnapshotInTx(
  tx: Transaction,
  db: Firestore,
  prepared: PreparedComplianceSnapshot
): void {
  if (prepared.replayed) return;
  tx.set(db.collection('compliance_snapshots').doc(prepared.snapshot.snapshotId), {
    ...prepared.snapshot,
    capturedAtTs: Timestamp.now(),
  });
  if (prepared.auditEvent) {
    tx.set(
      db.collection('compliance_audit_events').doc(prepared.auditEvent.eventId),
      prepared.auditEvent
    );
  }
}

export async function validateAndMaybeCaptureSnapshot(params: {
  documentType: ComplianceDocumentType;
  documentId: string;
  actor: VerifiedWorkspaceActor;
  countryCode?: string | null;
  triggerEvent?: ComplianceSnapshotTrigger;
}): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  validation?: ComplianceValidationResult;
  snapshot?: ComplianceSnapshot;
  replayed?: boolean;
}> {
  const { db } = initializeAdminApp();
  if (!db) {
    return { ok: false, status: 503, error: 'Server database unavailable.' };
  }

  const col = COLLECTION_BY_TYPE[params.documentType];
  const companyId = params.actor.companyId;
  const docRef = db.collection('companies').doc(companyId).collection(col).doc(params.documentId);

  try {
    return await db.runTransaction(async (tx) => {
      const docSnap = await tx.get(docRef);
      if (!docSnap.exists) {
        return { ok: false, status: 404, error: 'Document not found in workspace.' };
      }

      const docData = docSnap.data() as Record<string, any>;
      const overridesSnap = await tx.get(
        db
          .collection('compliance_overrides')
          .where('companyId', '==', companyId)
          .where('documentType', '==', params.documentType)
          .where('documentId', '==', params.documentId)
      );
      const activeOverrides = overridesSnap.docs.map((d) => d.data() as ComplianceOverride);

      const validation = evaluateDocumentCompliance({
        documentType: params.documentType,
        document: docData,
        countryCode: params.countryCode || docData.localization?.countryCode,
        triggerEvent: params.triggerEvent,
        activeOverrides,
      });

      const docVersion = Number(docData.lifecycleVersion ?? docData.version ?? 1);
      const contentHash = computeComplianceContentHash(docData);
      const nowIso = new Date().toISOString();
      const nowTs = Timestamp.now();

      if (!params.triggerEvent) {
        const auditId = crypto.randomUUID();
        tx.set(db.collection('compliance_audit_events').doc(auditId), {
          eventId: auditId,
          eventType: 'validation_run',
          companyId,
          documentType: params.documentType,
          documentId: params.documentId,
          profileId: validation.profileId,
          profileVersion: validation.profileVersion,
          actorUid: params.actor.uid,
          createdAt: nowIso,
          createdAtTs: nowTs,
        } satisfies ComplianceAuditEvent & { createdAtTs: Timestamp });

        return { ok: true, status: 200, validation };
      }

      const snapshotId = crypto
        .createHash('sha256')
        .update(
          `${companyId}:${params.documentType}:${params.documentId}:${params.triggerEvent}:${docVersion}:${contentHash}`
        )
        .digest('hex');

      const snapshotRef = db.collection('compliance_snapshots').doc(snapshotId);
      const existingSnap = await tx.get(snapshotRef);
      if (existingSnap.exists) {
        return {
          ok: true,
          status: 200,
          validation,
          snapshot: existingSnap.data() as ComplianceSnapshot,
          replayed: true,
        };
      }

      const snapshot: ComplianceSnapshot = {
        snapshotId,
        documentType: params.documentType,
        documentId: params.documentId,
        companyId,
        profileId: validation.profileId,
        profileVersion: validation.profileVersion,
        effectiveDateUsed: validation.effectiveDateUsed,
        effectiveDateSource: validation.effectiveDateSource,
        countryCode: validation.countryCode,
        jurisdiction: validation.jurisdiction,
        documentVersion: docVersion,
        contentHash,
        triggerEvent: params.triggerEvent,
        evaluatedRuleIds: validation.evaluatedRuleIds,
        evaluatedRules: validation.evaluatedRules,
        issues: validation.issues,
        valid: validation.valid,
        legalCertificationClaimed: false,
        capturedAt: nowIso,
        capturedByUid: params.actor.uid,
      };

      tx.set(snapshotRef, { ...snapshot, capturedAtTs: nowTs });

      const auditId = crypto.randomUUID();
      tx.set(db.collection('compliance_audit_events').doc(auditId), {
        eventId: auditId,
        eventType: 'snapshot_captured',
        companyId,
        documentType: params.documentType,
        documentId: params.documentId,
        profileId: validation.profileId,
        profileVersion: validation.profileVersion,
        actorUid: params.actor.uid,
        createdAt: nowIso,
        createdAtTs: nowTs,
      } satisfies ComplianceAuditEvent & { createdAtTs: Timestamp });

      return { ok: true, status: 200, validation, snapshot, replayed: false };
    });
  } catch (err: any) {
    console.error('[Compliance] Validation/snapshot error:', err?.message || err);
    return { ok: false, status: 500, error: 'Compliance evaluation failed.' };
  }
}

export async function recordComplianceOverrideServer(params: {
  documentType: ComplianceDocumentType;
  documentId: string;
  ruleId: string;
  reason: string;
  actor: VerifiedWorkspaceActor;
  idempotencyKey?: string;
  snapshotId?: string;
}): Promise<{
  ok: boolean;
  status: number;
  code: string;
  error?: string;
  override?: ComplianceOverride;
  replayed?: boolean;
}> {
  const { db } = initializeAdminApp();
  if (!db) {
    return { ok: false, status: 503, code: 'SERVER_UNAVAILABLE', error: 'Server database unavailable.' };
  }

  const trimmedReason = params.reason?.trim();
  if (!trimmedReason) {
    return { ok: false, status: 400, code: 'REASON_REQUIRED', error: 'Override reason is required.' };
  }

  const col = COLLECTION_BY_TYPE[params.documentType];
  const companyId = params.actor.companyId;
  const docRef = db.collection('companies').doc(companyId).collection(col).doc(params.documentId);
  const payloadHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        companyId,
        documentType: params.documentType,
        documentId: params.documentId,
        ruleId: params.ruleId,
        reason: trimmedReason,
      })
    )
    .digest('hex');

  const cleanKey = params.idempotencyKey?.trim();
  const lockRef = cleanKey
    ? db
        .collection('compliance_override_idempotency')
        .doc(
          crypto
            .createHash('sha256')
            .update(`${companyId}:${params.documentType}:${params.documentId}:${params.ruleId}:${cleanKey}`)
            .digest('hex')
        )
    : null;

  try {
    return await db.runTransaction(async (tx) => {
      const existingLock = lockRef ? await tx.get(lockRef) : null;
      if (existingLock?.exists) {
        const lockData = existingLock.data() as any;
        if (lockData.payloadHash !== payloadHash) {
          return {
            ok: false,
            status: 409,
            code: 'IDEMPOTENCY_CONFLICT',
            error: 'Idempotency key already used with different override payload.',
          };
        }
        return {
          ok: true,
          status: 200,
          code: 'OK',
          override: lockData.override as ComplianceOverride,
          replayed: true,
        };
      }

      const docSnap = await tx.get(docRef);
      if (!docSnap.exists) {
        return { ok: false, status: 404, code: 'NOT_FOUND', error: 'Document not found in workspace.' };
      }

      const docData = docSnap.data() as Record<string, any>;
      const profile = resolveComplianceProfile({
        countryCode: docData.localization?.countryCode,
      });
      const rule = profile.rules.find((r) => r.ruleId === params.ruleId);
      if (!rule) {
        return { ok: false, status: 404, code: 'RULE_NOT_FOUND', error: 'Compliance rule not found.' };
      }

      const nowIso = new Date().toISOString();
      const nowTs = Timestamp.now();

      if (!isRuleOverridable(rule)) {
        const auditId = crypto.randomUUID();
        tx.set(db.collection('compliance_audit_events').doc(auditId), {
          eventId: auditId,
          eventType: 'override_rejected',
          companyId,
          documentType: params.documentType,
          documentId: params.documentId,
          profileId: profile.profileId,
          profileVersion: profile.profileVersion,
          ruleId: rule.ruleId,
          actorUid: params.actor.uid,
          reason: trimmedReason,
          createdAt: nowIso,
          createdAtTs: nowTs,
        });
        return {
          ok: false,
          status: 403,
          code: 'MANDATORY_RULE_NOT_OVERRIDABLE',
          error: 'Mandatory errors and verified legal rules cannot be bypassed via override.',
        };
      }

      const overrideId = crypto.randomUUID();
      const override: ComplianceOverride = {
        overrideId,
        ...(params.snapshotId ? { snapshotId: params.snapshotId } : {}),
        documentType: params.documentType,
        documentId: params.documentId,
        companyId,
        ruleId: rule.ruleId,
        originalSeverity: rule.severity,
        originalMessage: rule.description,
        reason: trimmedReason,
        actorUid: params.actor.uid,
        actorEmail: params.actor.email,
        ...(cleanKey ? { idempotencyKey: cleanKey } : {}),
        createdAt: nowIso,
      };

      tx.set(db.collection('compliance_overrides').doc(overrideId), {
        ...override,
        createdAtTs: nowTs,
      });

      const auditId = crypto.randomUUID();
      tx.set(db.collection('compliance_audit_events').doc(auditId), {
        eventId: auditId,
        eventType: 'warning_overridden',
        companyId,
        documentType: params.documentType,
        documentId: params.documentId,
        profileId: profile.profileId,
        profileVersion: profile.profileVersion,
        ruleId: rule.ruleId,
        actorUid: params.actor.uid,
        reason: trimmedReason,
        createdAt: nowIso,
        createdAtTs: nowTs,
      });

      if (lockRef) {
        tx.set(lockRef, {
          payloadHash,
          override,
          createdAt: nowTs,
        });
      }

      return { ok: true, status: 200, code: 'OK', override, replayed: false };
    });
  } catch (err: any) {
    console.error('[Compliance] Override failed:', err?.message || err);
    return { ok: false, status: 500, code: 'OVERRIDE_FAILED', error: 'Failed to record override.' };
  }
}

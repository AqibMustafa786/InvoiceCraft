import crypto from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import type { VerifiedWorkspaceActor } from '@/lib/server-auth';
import {
  buildCanonicalVersionContent,
  computeVersionContentHash,
  diffDocumentVersions,
} from '@/lib/versioning/version-diff';
import { evaluateDocumentCompliance } from '@/lib/compliance/rule-engine';
import type {
  DocumentVersionAuditEvent,
  DocumentVersionDiff,
  DocumentVersionSnapshot,
  VersionedDocumentType,
} from '@/lib/versioning/version-types';

const COLLECTION_BY_TYPE: Record<VersionedDocumentType, string> = {
  invoice: 'invoices',
  estimate: 'estimates',
  quote: 'quotes',
  insurance: 'insurance',
};

export function makeVersionDocId(
  companyId: string,
  documentType: VersionedDocumentType,
  documentId: string,
  versionNumber: number
): string {
  return crypto
    .createHash('sha256')
    .update(`${companyId}:${documentType}:${documentId}:v${versionNumber}`)
    .digest('hex');
}

export async function commitDocumentVersionServer(params: {
  documentType: VersionedDocumentType;
  documentId: string;
  actor: VerifiedWorkspaceActor;
  changeReason?: string;
  expectedVersion?: number;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  status: number;
  code: string;
  error?: string;
  created?: boolean;
  noOp?: boolean;
  replayed?: boolean;
  version?: DocumentVersionSnapshot;
}> {
  const { db } = initializeAdminApp();
  if (!db) {
    return { ok: false, status: 503, code: 'SERVER_UNAVAILABLE', error: 'Server database unavailable.' };
  }

  const companyId = params.actor.companyId;
  const col = COLLECTION_BY_TYPE[params.documentType];
  const docRef = db.collection('companies').doc(companyId).collection(col).doc(params.documentId);
  const reason = params.changeReason?.trim() || 'Document revision saved';
  const cleanKey = params.idempotencyKey?.trim();
  const lockRef = cleanKey
    ? db
        .collection('version_idempotency')
        .doc(
          crypto
            .createHash('sha256')
            .update(`${companyId}:${params.documentType}:${params.documentId}:${cleanKey}`)
            .digest('hex')
        )
    : null;

  try {
    return await db.runTransaction(async (tx) => {
      const existingLock = lockRef ? await tx.get(lockRef) : null;
      if (existingLock?.exists) {
        const lockData = existingLock.data() as any;
        return {
          ok: true,
          status: 200,
          code: 'OK',
          created: Boolean(lockData.created),
          noOp: Boolean(lockData.noOp),
          replayed: true,
          version: lockData.versionSnapshot as DocumentVersionSnapshot,
        };
      }

      const docSnap = await tx.get(docRef);
      if (!docSnap.exists) {
        return { ok: false, status: 404, code: 'NOT_FOUND', error: 'Document not found in workspace.' };
      }

      const docData = docSnap.data() as Record<string, any>;
      const currentVersion = Number(docData.documentVersion ?? docData.version ?? 0);

      if (
        params.expectedVersion !== undefined &&
        currentVersion > 0 &&
        params.expectedVersion !== currentVersion
      ) {
        return {
          ok: false,
          status: 409,
          code: 'VERSION_CONFLICT',
          error: `Version conflict: expected v${params.expectedVersion}, found v${currentVersion}.`,
        };
      }

      const canonicalContent = buildCanonicalVersionContent(params.documentType, docData);
      const contentHash = computeVersionContentHash(canonicalContent);

      // Read prior version if any
      let prevSnapData: DocumentVersionSnapshot | null = null;
      if (currentVersion > 0) {
        const prevId = makeVersionDocId(companyId, params.documentType, params.documentId, currentVersion);
        const prevSnap = await tx.get(db.collection('document_versions').doc(prevId));
        if (prevSnap.exists) {
          prevSnapData = prevSnap.data() as DocumentVersionSnapshot;
        }
      }

      // Meaningful change detection: skip creating duplicate version when canonical content unchanged
      if (prevSnapData && prevSnapData.contentHash === contentHash) {
        const auditId = crypto.randomUUID();
        const nowIso = new Date().toISOString();
        tx.set(db.collection('document_version_audit_events').doc(auditId), {
          eventId: auditId,
          eventType: 'version_noop_skipped',
          companyId,
          documentType: params.documentType,
          documentId: params.documentId,
          versionNumber: currentVersion,
          contentHash,
          actorUid: params.actor.uid,
          reason,
          createdAt: nowIso,
        } satisfies DocumentVersionAuditEvent);

        return {
          ok: true,
          status: 200,
          code: 'NOOP_UNCHANGED',
          created: false,
          noOp: true,
          version: prevSnapData,
        };
      }

      const nextVersion = currentVersion + 1;
      const versionId = makeVersionDocId(companyId, params.documentType, params.documentId, nextVersion);
      const nowIso = new Date().toISOString();
      const nowTs = Timestamp.now();

      const signedOnThisVersion = Boolean(
        docData.clientSignature?.documentVersion &&
          Number(docData.clientSignature.documentVersion) === nextVersion
      );

      // Re-run compliance validation on every meaningful document version change
      const complianceEval = evaluateDocumentCompliance({
        documentType: params.documentType,
        document: docData,
        countryCode: docData.localization?.countryCode,
      });

      const snapshot: DocumentVersionSnapshot = {
        versionId,
        documentId: params.documentId,
        documentType: params.documentType,
        companyId,
        versionNumber: nextVersion,
        contentHash,
        previousVersionHash: prevSnapData?.contentHash || null,
        actorUid: params.actor.uid,
        actorEmail: params.actor.email,
        createdAt: nowIso,
        changeReason: reason,
        restoredFromVersion: null,
        lifecycleState: docData.status || 'draft',
        complianceSnapshotId: docData.complianceSnapshotId || null,
        localizationSnapshot: docData.localization || null,
        signedAtVersion: signedOnThisVersion,
        canonicalContent: {
          ...canonicalContent,
          complianceValidationSummary: {
            profileId: complianceEval.profileId,
            profileVersion: complianceEval.profileVersion,
            valid: complianceEval.valid,
            errors: complianceEval.summary.errors,
            warnings: complianceEval.summary.warnings,
          },
        },
      };

      tx.set(db.collection('document_versions').doc(versionId), {
        ...snapshot,
        createdAtTs: nowTs,
      });

      const docUpdate: Record<string, any> = {
        documentVersion: nextVersion,
        latestVersionHash: contentHash,
        updatedAt: nowIso,
      };

      // Critical: a new edited version must NOT silently inherit an old client signature as approval of new content
      if (
        docData.clientSignature?.signatureId &&
        Number(docData.clientSignature.documentVersion || 0) !== nextVersion
      ) {
        docUpdate.clientSignatureStaleForVersion = Number(docData.clientSignature.documentVersion || 1);
      }

      tx.update(docRef, docUpdate);

      const auditId = crypto.randomUUID();
      tx.set(db.collection('document_version_audit_events').doc(auditId), {
        eventId: auditId,
        eventType: 'version_created',
        companyId,
        documentType: params.documentType,
        documentId: params.documentId,
        versionNumber: nextVersion,
        contentHash,
        actorUid: params.actor.uid,
        reason,
        createdAt: nowIso,
      } satisfies DocumentVersionAuditEvent);

      if (lockRef) {
        tx.set(lockRef, {
          created: true,
          noOp: false,
          versionSnapshot: snapshot,
          createdAt: nowTs,
        });
      }

      return {
        ok: true,
        status: 200,
        code: 'OK',
        created: true,
        noOp: false,
        replayed: false,
        version: snapshot,
      };
    });
  } catch (err: any) {
    console.error('[Versioning] Commit version error:', err?.message || err);
    return { ok: false, status: 500, code: 'VERSION_ERROR', error: 'Failed to commit document version.' };
  }
}

export async function restoreDocumentVersionAsNewServer(params: {
  documentType: VersionedDocumentType;
  documentId: string;
  targetVersionNumber: number;
  actor: VerifiedWorkspaceActor;
  reason?: string;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  status: number;
  code: string;
  error?: string;
  restoredVersion?: DocumentVersionSnapshot;
}> {
  const { db } = initializeAdminApp();
  if (!db) {
    return { ok: false, status: 503, code: 'SERVER_UNAVAILABLE', error: 'Server database unavailable.' };
  }

  const companyId = params.actor.companyId;
  const col = COLLECTION_BY_TYPE[params.documentType];
  const docRef = db.collection('companies').doc(companyId).collection(col).doc(params.documentId);
  const targetVersionId = makeVersionDocId(
    companyId,
    params.documentType,
    params.documentId,
    params.targetVersionNumber
  );
  const restoreReason =
    params.reason?.trim() || `Restored content from version v${params.targetVersionNumber}`;

  try {
    return await db.runTransaction(async (tx) => {
      const [docSnap, targetSnap] = await Promise.all([
        tx.get(docRef),
        tx.get(db.collection('document_versions').doc(targetVersionId)),
      ]);

      if (!docSnap.exists) {
        return { ok: false, status: 404, code: 'NOT_FOUND', error: 'Document not found in workspace.' };
      }
      if (!targetSnap.exists) {
        return {
          ok: false,
          status: 404,
          code: 'VERSION_NOT_FOUND',
          error: `Version v${params.targetVersionNumber} not found.`,
        };
      }

      const currentDoc = docSnap.data() as Record<string, any>;
      const targetVersion = targetSnap.data() as DocumentVersionSnapshot;
      const currentVersionNum = Number(currentDoc.documentVersion ?? currentDoc.version ?? 1);
      const nextVersion = currentVersionNum + 1;

      const restoredCanonical = targetVersion.canonicalContent;
      const restoredHash = computeVersionContentHash(restoredCanonical);
      const newVersionId = makeVersionDocId(
        companyId,
        params.documentType,
        params.documentId,
        nextVersion
      );
      const nowIso = new Date().toISOString();
      const nowTs = Timestamp.now();

      const complianceEval = evaluateDocumentCompliance({
        documentType: params.documentType,
        document: { ...currentDoc, ...restoredCanonical },
        countryCode: restoredCanonical.localization?.countryCode || currentDoc.localization?.countryCode,
      });

      const newSnapshot: DocumentVersionSnapshot = {
        versionId: newVersionId,
        documentId: params.documentId,
        documentType: params.documentType,
        companyId,
        versionNumber: nextVersion,
        contentHash: restoredHash,
        previousVersionHash: currentDoc.latestVersionHash || null,
        actorUid: params.actor.uid,
        actorEmail: params.actor.email,
        createdAt: nowIso,
        changeReason: restoreReason,
        restoredFromVersion: params.targetVersionNumber,
        lifecycleState: currentDoc.status || 'draft',
        complianceSnapshotId: targetVersion.complianceSnapshotId || null,
        localizationSnapshot: targetVersion.localizationSnapshot || null,
        signedAtVersion: false,
        canonicalContent: {
          ...restoredCanonical,
          complianceValidationSummary: {
            profileId: complianceEval.profileId,
            profileVersion: complianceEval.profileVersion,
            valid: complianceEval.valid,
            errors: complianceEval.summary.errors,
            warnings: complianceEval.summary.warnings,
          },
        },
      };

      tx.set(db.collection('document_versions').doc(newVersionId), {
        ...newSnapshot,
        createdAtTs: nowTs,
      });

      // Restore commercial fields ONLY — NEVER overwrite amountPaid, paymentSchedule.paidAmount, or historical signatures
      const docUpdate: Record<string, any> = {
        client: restoredCanonical.client ?? currentDoc.client,
        lineItems: restoredCanonical.lineItems ?? currentDoc.lineItems,
        summary: restoredCanonical.summary ?? currentDoc.summary,
        termsAndConditions: restoredCanonical.termsAndConditions ?? currentDoc.termsAndConditions,
        paymentInstructions: restoredCanonical.paymentInstructions ?? currentDoc.paymentInstructions,
        notes: restoredCanonical.notes ?? currentDoc.notes,
        currency: restoredCanonical.currency ?? currentDoc.currency,
        language: restoredCanonical.language ?? currentDoc.language,
        ...(restoredCanonical.localization ? { localization: restoredCanonical.localization } : {}),
        documentVersion: nextVersion,
        latestVersionHash: restoredHash,
        updatedAt: nowIso,
      };

      tx.update(docRef, docUpdate);

      const auditId = crypto.randomUUID();
      tx.set(db.collection('document_version_audit_events').doc(auditId), {
        eventId: auditId,
        eventType: 'version_restored',
        companyId,
        documentType: params.documentType,
        documentId: params.documentId,
        versionNumber: nextVersion,
        restoredFromVersion: params.targetVersionNumber,
        contentHash: restoredHash,
        actorUid: params.actor.uid,
        reason: restoreReason,
        createdAt: nowIso,
      } satisfies DocumentVersionAuditEvent);

      return { ok: true, status: 200, code: 'OK', restoredVersion: newSnapshot };
    });
  } catch (err: any) {
    console.error('[Versioning] Restore error:', err?.message || err);
    return { ok: false, status: 500, code: 'RESTORE_ERROR', error: 'Failed to restore document version.' };
  }
}

export async function listDocumentVersionsServer(params: {
  companyId: string;
  documentType: VersionedDocumentType;
  documentId: string;
}): Promise<DocumentVersionSnapshot[]> {
  const { db } = initializeAdminApp();
  if (!db) return [];
  const snap = await db
    .collection('document_versions')
    .where('companyId', '==', params.companyId)
    .where('documentType', '==', params.documentType)
    .where('documentId', '==', params.documentId)
    .get();
  return snap.docs
    .map((d) => d.data() as DocumentVersionSnapshot)
    .sort((a, b) => a.versionNumber - b.versionNumber);
}

export async function compareDocumentVersionsServer(params: {
  companyId: string;
  documentType: VersionedDocumentType;
  documentId: string;
  fromVersion: number;
  toVersion: number;
}): Promise<{ ok: boolean; status: number; error?: string; diff?: DocumentVersionDiff }> {
  const { db } = initializeAdminApp();
  if (!db) return { ok: false, status: 503, error: 'Server database unavailable.' };

  const fromId = makeVersionDocId(params.companyId, params.documentType, params.documentId, params.fromVersion);
  const toId = makeVersionDocId(params.companyId, params.documentType, params.documentId, params.toVersion);

  const [fromSnap, toSnap] = await Promise.all([
    db.collection('document_versions').doc(fromId).get(),
    db.collection('document_versions').doc(toId).get(),
  ]);

  if (!fromSnap.exists || !toSnap.exists) {
    return { ok: false, status: 404, error: 'Requested version snapshot not found in workspace.' };
  }

  const fromData = fromSnap.data() as DocumentVersionSnapshot;
  const toData = toSnap.data() as DocumentVersionSnapshot;

  return {
    ok: true,
    status: 200,
    diff: diffDocumentVersions({
      documentId: params.documentId,
      documentType: params.documentType,
      fromVersion: params.fromVersion,
      toVersion: params.toVersion,
      previousContent: fromData.canonicalContent,
      currentContent: toData.canonicalContent,
    }),
  };
}

export async function getHistoricalVersionForPdfServer(params: {
  companyId: string;
  documentType: VersionedDocumentType;
  documentId: string;
  versionNumber: number;
}): Promise<{ ok: boolean; status: number; error?: string; snapshot?: DocumentVersionSnapshot }> {
  const { db } = initializeAdminApp();
  if (!db) return { ok: false, status: 503, error: 'Server database unavailable.' };

  const versionId = makeVersionDocId(
    params.companyId,
    params.documentType,
    params.documentId,
    params.versionNumber
  );
  const snap = await db.collection('document_versions').doc(versionId).get();
  if (!snap.exists) {
    return { ok: false, status: 404, error: 'Historical document version not found.' };
  }
  const data = snap.data() as DocumentVersionSnapshot;
  if (data.companyId !== params.companyId) {
    return { ok: false, status: 403, error: 'Forbidden cross-workspace version access.' };
  }
  return { ok: true, status: 200, snapshot: data };
}

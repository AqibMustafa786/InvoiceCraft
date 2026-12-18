import crypto from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import type { VerifiedWorkspaceActor } from '@/lib/server-auth';
import {
  buildCanonicalVersionContent,
  computeVersionContentHash,
  diffDocumentVersions,
  extractInlineBase64Assets,
} from '@/lib/versioning/version-diff';
import {
  prepareComplianceSnapshotInTx,
  commitComplianceSnapshotInTx,
} from '@/lib/compliance/compliance-service';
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

function hashVersionPayload(payload: Record<string, unknown>): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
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
            .update(`commit:${companyId}:${params.documentType}:${params.documentId}:${cleanKey}`)
            .digest('hex')
        )
    : null;

  const operationNowIso = new Date().toISOString();
  try {
    return await db.runTransaction(async (tx) => {
      // 1. Reads before writes
      const existingLock = lockRef ? await tx.get(lockRef) : null;
      const docSnap = await tx.get(docRef);
      if (!docSnap.exists) {
        return { ok: false, status: 404, code: 'NOT_FOUND', error: 'Document not found in workspace.' };
      }

      const docData = docSnap.data() as Record<string, any>;
      const canonicalContent = buildCanonicalVersionContent(params.documentType, docData);
      const contentHash = computeVersionContentHash(canonicalContent);
      const requestPayloadHash = hashVersionPayload({
        action: 'commit',
        companyId,
        documentType: params.documentType,
        documentId: params.documentId,
        contentHash,
        reason,
      });

      if (existingLock?.exists) {
        const lockData = existingLock.data() as any;
        if (lockData.payloadHash && lockData.payloadHash !== requestPayloadHash) {
          return {
            ok: false,
            status: 409,
            code: 'IDEMPOTENCY_CONFLICT',
            error: 'Idempotency key already used with a different document state or reason.',
          };
        }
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

      let prevSnapData: DocumentVersionSnapshot | null = null;
      if (currentVersion > 0) {
        const prevId = makeVersionDocId(companyId, params.documentType, params.documentId, currentVersion);
        const prevSnap = await tx.get(db.collection('document_versions').doc(prevId));
        if (prevSnap.exists) {
          prevSnapData = prevSnap.data() as DocumentVersionSnapshot;
        }
      }

      const inlineAssets = extractInlineBase64Assets(companyId, docData);
      const existingAssets = await Promise.all(
        inlineAssets.map((a) => tx.get(db.collection('document_version_assets').doc(a.assetId)))
      );

      const nextVersion = currentVersion + 1;

      const preparedCompliance =
        prevSnapData && prevSnapData.contentHash === contentHash
          ? null
          : await prepareComplianceSnapshotInTx(tx, db, {
              documentType: params.documentType,
              documentId: params.documentId,
              companyId,
              documentData: docData,
              actorUid: params.actor.uid,
              triggerEvent: 'version_committed',
              documentVersion: nextVersion,
              fallbackNowIso: operationNowIso,
            });

      // No-op check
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

      const versionId = makeVersionDocId(companyId, params.documentType, params.documentId, nextVersion);
      const nowIso = new Date().toISOString();
      const nowTs = Timestamp.now();

      const signedOnThisVersion = Boolean(
        docData.clientSignature?.documentVersion &&
          Number(docData.clientSignature.documentVersion) === nextVersion
      );

      const complianceEval = preparedCompliance!.validation;
      const complianceSnap = preparedCompliance!.snapshot;

      const assetRefs: NonNullable<DocumentVersionSnapshot['assetRefs']> = {};
      inlineAssets.forEach((asset, idx) => {
        if (asset.kind === 'logo') assetRefs.logoAssetId = asset.assetId;
        if (asset.kind === 'ownerSignature') assetRefs.ownerSignatureAssetId = asset.assetId;
        if (!existingAssets[idx]?.exists) {
          tx.set(db.collection('document_version_assets').doc(asset.assetId), {
            assetId: asset.assetId,
            companyId,
            sha256: asset.sha256,
            dataUri: asset.dataUri,
            createdAt: nowTs,
          });
        }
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
        complianceSnapshotId: complianceSnap.snapshotId,
        complianceProfileId: complianceSnap.profileId,
        complianceProfileVersion: complianceSnap.profileVersion,
        effectiveDateUsed: complianceSnap.effectiveDateUsed,
        effectiveDateSource: complianceSnap.effectiveDateSource,
        localizationSnapshot: docData.localization || null,
        signedAtVersion: signedOnThisVersion,
        ...(Object.keys(assetRefs).length > 0 ? { assetRefs } : {}),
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
        complianceSnapshotId: complianceSnap.snapshotId,
        updatedAt: nowIso,
      };

      if (
        docData.clientSignature?.signatureId &&
        Number(docData.clientSignature.documentVersion || 0) !== nextVersion
      ) {
        docUpdate.clientSignatureStaleForVersion = Number(docData.clientSignature.documentVersion || 1);
      }

      tx.update(docRef, docUpdate);
      commitComplianceSnapshotInTx(tx, db, preparedCompliance!);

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
          payloadHash: requestPayloadHash,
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
  expectedVersion?: number;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  status: number;
  code: string;
  error?: string;
  replayed?: boolean;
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
  const cleanKey = params.idempotencyKey?.trim();
  const payloadHash = hashVersionPayload({
    action: 'restore',
    companyId,
    documentType: params.documentType,
    documentId: params.documentId,
    targetVersionNumber: params.targetVersionNumber,
    reason: restoreReason,
  });
  const lockRef = cleanKey
    ? db
        .collection('version_idempotency')
        .doc(
          crypto
            .createHash('sha256')
            .update(`restore:${companyId}:${params.documentType}:${params.documentId}:${cleanKey}`)
            .digest('hex')
        )
    : null;

  const restoreOpNowIso = new Date().toISOString();
  try {
    return await db.runTransaction(async (tx) => {
      const [existingLock, docSnap, targetSnap] = await Promise.all([
        lockRef ? tx.get(lockRef) : Promise.resolve(null),
        tx.get(docRef),
        tx.get(db.collection('document_versions').doc(targetVersionId)),
      ]);

      if (existingLock?.exists) {
        const lockData = existingLock.data() as any;
        if (lockData.payloadHash !== payloadHash) {
          return {
            ok: false,
            status: 409,
            code: 'IDEMPOTENCY_CONFLICT',
            error: 'Restore idempotency key already used for a different target version or reason.',
          };
        }
        return {
          ok: true,
          status: 200,
          code: 'OK',
          replayed: true,
          restoredVersion: lockData.restoredVersion as DocumentVersionSnapshot,
        };
      }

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
      if (targetVersion.companyId !== companyId) {
        return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Cross-workspace restore forbidden.' };
      }

      const currentVersionNum = Number(currentDoc.documentVersion ?? currentDoc.version ?? 1);
      if (
        params.expectedVersion !== undefined &&
        params.expectedVersion !== currentVersionNum
      ) {
        return {
          ok: false,
          status: 409,
          code: 'VERSION_CONFLICT',
          error: `Version conflict: expected v${params.expectedVersion}, found v${currentVersionNum}.`,
        };
      }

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

      const preparedCompliance = await prepareComplianceSnapshotInTx(tx, db, {
        documentType: params.documentType,
        documentId: params.documentId,
        companyId,
        documentData: { ...currentDoc, ...restoredCanonical },
        actorUid: params.actor.uid,
        triggerEvent: 'version_restored',
        countryCode: restoredCanonical.localization?.countryCode || currentDoc.localization?.countryCode,
        documentVersion: nextVersion,
        fallbackNowIso: restoreOpNowIso,
      });

      const complianceEval = preparedCompliance.validation;
      const complianceSnap = preparedCompliance.snapshot;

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
        complianceSnapshotId: complianceSnap.snapshotId,
        complianceProfileId: complianceSnap.profileId,
        complianceProfileVersion: complianceSnap.profileVersion,
        effectiveDateUsed: complianceSnap.effectiveDateUsed,
        effectiveDateSource: complianceSnap.effectiveDateSource,
        localizationSnapshot: targetVersion.localizationSnapshot || null,
        signedAtVersion: false,
        ...(targetVersion.assetRefs ? { assetRefs: targetVersion.assetRefs } : {}),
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

      // Restore commercial fields ONLY — NEVER overwrite amountPaid, paymentSchedule, or reactivate stale signatures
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
        complianceSnapshotId: complianceSnap.snapshotId,
        updatedAt: nowIso,
        ...(currentDoc.clientSignature?.signatureId
          ? { clientSignatureStaleForVersion: Number(currentDoc.clientSignature.documentVersion || 1) }
          : {}),
      };

      tx.update(docRef, docUpdate);
      commitComplianceSnapshotInTx(tx, db, preparedCompliance);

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

      if (lockRef) {
        tx.set(lockRef, {
          payloadHash,
          restoredVersion: newSnapshot,
          createdAt: nowTs,
        });
      }

      return { ok: true, status: 200, code: 'OK', replayed: false, restoredVersion: newSnapshot };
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
  if (fromData.companyId !== params.companyId || toData.companyId !== params.companyId) {
    return { ok: false, status: 403, error: 'Forbidden cross-workspace version access.' };
  }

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

  // Rehydrate deduplicated inline base64 assets if present and verify SHA-256 integrity
  const rehydratedContent = JSON.parse(JSON.stringify(data.canonicalContent));
  if (data.assetRefs?.logoAssetId) {
    const assetSnap = await db.collection('document_version_assets').doc(data.assetRefs.logoAssetId).get();
    if (assetSnap.exists) {
      const assetData = assetSnap.data() as any;
      const rawUri = String(assetData.dataUri || '');
      const isOwnedByWorkspace = assetData.companyId === params.companyId;
      const isValidSizeAndType = rawUri.startsWith('data:image/') && rawUri.length <= 2_500_000;
      const digest = crypto.createHash('sha256').update(rawUri).digest('hex');
      if (isOwnedByWorkspace && isValidSizeAndType && digest === assetData.sha256 && rehydratedContent.business) {
        rehydratedContent.business.logoUrl = rawUri;
      }
    }
  }

  return {
    ok: true,
    status: 200,
    snapshot: {
      ...data,
      canonicalContent: rehydratedContent,
    },
  };
}

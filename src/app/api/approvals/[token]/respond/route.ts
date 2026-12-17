import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import {
  hashApprovalToken,
  validateApprovalRequest,
  checkApprovalRateLimit,
} from '@/lib/approval-service';
import {
  validateSignaturePayload,
  uploadPrivateSignatureAsset,
  hashClientIp,
  SIGNATURE_CONSENT_VERSION,
  SIGNATURE_CONSENT_TEXT,
} from '@/lib/signature-service';
import { validateRevisionPayload } from '@/lib/revision-service';
import { formatCurrencyAmount } from '@/lib/currencies';
import { buildApprovalResponseNotificationHtml } from '@/lib/email-templates';
import { sendEmail } from '@/ai/flows/send-email-flow';
import {
  prepareComplianceSnapshotInTx,
  commitComplianceSnapshotInTx,
} from '@/lib/compliance/compliance-service';
import { validateLifecycleTransition } from '@/lib/lifecycle/document-state-machine';
import type { ApprovalRequestRecord, Estimate, Quote, SignatureRecord, RevisionRequestRecord } from '@/lib/types';

const SignaturePayloadSchema = z.object({
  method: z.enum(['drawn', 'typed']),
  clientLegalName: z.string().min(2).max(120),
  consentConfirmed: z.boolean(),
  pngDataUrl: z.string().optional(),
  typedText: z.string().max(120).optional(),
});

const RevisionCommentInputSchema = z.object({
  category: z.string().min(1).max(60),
  message: z.string().min(1).max(1000),
});

const RespondSchema = z.object({
  action: z.enum(['approve', 'reject', 'request_changes']),
  comment: z.string().max(2000).optional(),
  revisionComments: z.array(RevisionCommentInputSchema).max(10).optional(),
  actorName: z.string().max(150).optional(),
  signature: SignaturePayloadSchema.optional(),
});

const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL || 'https://invoice-craft-alpha.vercel.app';

export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  try {
    const rawToken = params?.token || '';
    if (!rawToken || rawToken.length < 16) {
      return NextResponse.json(
        { error: 'Invalid approval token.' },
        { status: 400 }
      );
    }

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const userAgent = (req.headers.get('user-agent') || '').slice(0, 300) || null;
    const rl = checkApprovalRateLimit(`respond:${ip}:${rawToken.slice(0, 8)}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many submissions. Please wait a moment.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = RespondSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid response payload.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { action, comment, revisionComments, actorName, signature } = parsed.data;

    let validatedRevision: ReturnType<typeof validateRevisionPayload> | null = null;
    if (action === 'request_changes') {
      validatedRevision = validateRevisionPayload({ revisionComments, comment });
      if (!validatedRevision.valid) {
        return NextResponse.json(
          { error: validatedRevision.error, code: validatedRevision.code },
          { status: 400 }
        );
      }
    }

    // For approvals, require and validate electronic signature + explicit consent server-side
    let validatedSig: ReturnType<typeof validateSignaturePayload> | null = null;
    if (action === 'approve') {
      validatedSig = validateSignaturePayload(signature);
      if (!validatedSig.valid) {
        return NextResponse.json(
          { error: validatedSig.error, code: validatedSig.code },
          { status: 400 }
        );
      }
    }

    const { db } = initializeAdminApp();
    if (!db) {
      return NextResponse.json(
        { error: 'Server database unavailable.' },
        { status: 503 }
      );
    }

    const tokenHash = hashApprovalToken(rawToken);
    const approvalRef = db.collection('approval_requests').doc(tokenHash);

    // Pre-check approval record so we only upload signature image to Cloudinary for a valid active request
    let signatureId: string | null = null;
    let uploadedAssetRef: string | null = null;

    if (action === 'approve' && validatedSig && validatedSig.valid) {
      const preSnap = await approvalRef.get();
      if (!preSnap.exists) {
        return NextResponse.json(
          { error: 'Invalid approval link.', code: 'INVALID_TOKEN' },
          { status: 404 }
        );
      }
      const preApproval = preSnap.data() as ApprovalRequestRecord;
      const preCol = preApproval.documentType === 'quote' ? 'quotes' : 'estimates';
      const preDocSnap = await db
        .collection('companies')
        .doc(preApproval.companyId)
        .collection(preCol)
        .doc(preApproval.documentId)
        .get();
      const preDoc = preDocSnap.exists
        ? ({ id: preDocSnap.id, ...preDocSnap.data() } as Estimate | Quote)
        : null;

      const preValidation = validateApprovalRequest(preApproval, preDoc, new Date());
      if (!preValidation.valid) {
        const httpStatus =
          preValidation.code === 'EXPIRED' || preValidation.code === 'REVOKED'
            ? 410
            : preValidation.code === 'DOCUMENT_NOT_FOUND'
              ? 404
              : 409;
        return NextResponse.json(
          { error: preValidation.message, code: preValidation.code },
          { status: httpStatus }
        );
      }

      if (
        preDoc?.clientSignature?.signatureId &&
        (!preDoc.clientSignature.documentVersion ||
          Number(preDoc.clientSignature.documentVersion) === preApproval.documentVersion)
      ) {
        return NextResponse.json(
          {
            error: 'This document version has already been electronically signed and cannot be re-signed.',
            code: 'ALREADY_SIGNED',
          },
          { status: 409 }
        );
      }

      signatureId = crypto.randomUUID();
      if (validatedSig.method === 'drawn' && validatedSig.pngBuffer) {
        const uploaded = await uploadPrivateSignatureAsset({
          pngBuffer: validatedSig.pngBuffer,
          companyId: preApproval.companyId,
          signatureId,
        });
        uploadedAssetRef = uploaded.assetRef;
      }
    }

    const nextApprovalStatus =
      action === 'approve'
        ? 'approved'
        : action === 'reject'
          ? 'rejected'
          : 'revision_requested';

    const nextDocStatus =
      action === 'approve'
        ? 'accepted'
        : action === 'reject'
          ? 'rejected'
          : 'revision_requested';

    const auditEvent =
      action === 'approve'
        ? 'approval_signed'
        : action === 'reject'
          ? 'approval_rejected'
          : 'approval_revision_requested';

    // Atomic transaction prevents duplicate/concurrent/stale-version approvals & enforces signature immutability
    const txResult = await db.runTransaction(async (tx) => {
      const approvalSnap = await tx.get(approvalRef);
      if (!approvalSnap.exists) {
        return { ok: false as const, status: 404, code: 'INVALID_TOKEN', error: 'Invalid approval link.' };
      }

      const approval = approvalSnap.data() as ApprovalRequestRecord;
      const collectionName = approval.documentType === 'quote' ? 'quotes' : 'estimates';
      const docRef = db
        .collection('companies')
        .doc(approval.companyId)
        .collection(collectionName)
        .doc(approval.documentId);

      const docSnap = await tx.get(docRef);
      const docData = docSnap.exists
        ? ({ id: docSnap.id, ...docSnap.data() } as Estimate | Quote)
        : null;

      const validation = validateApprovalRequest(approval, docData, new Date());
      if (!validation.valid) {
        const httpStatus =
          validation.code === 'EXPIRED' || validation.code === 'REVOKED'
            ? 410
            : validation.code === 'DOCUMENT_NOT_FOUND'
              ? 404
              : 409;
        return {
          ok: false as const,
          status: httpStatus,
          code: validation.code,
          error: validation.message || 'Approval validation failed.',
        };
      }

      const lifecycleCheck = validateLifecycleTransition(
        {
          documentType: approval.documentType,
          status: docData?.status || 'sent',
          amountPaid: Number((docData as any)?.amountPaid || 0),
        },
        nextDocStatus,
        action === 'reject' ? (cleanComment || 'Rejected by client via approval link') : cleanComment || undefined,
        { source: 'approval_service' }
      );
      if (!lifecycleCheck.allowed) {
        return {
          ok: false as const,
          status: lifecycleCheck.code === 'REASON_REQUIRED' ? 400 : 409,
          code: lifecycleCheck.code,
          error: lifecycleCheck.reason,
        };
      }

      if (
        action === 'approve' &&
        docData?.clientSignature?.signatureId &&
        (!docData.clientSignature.documentVersion ||
          Number(docData.clientSignature.documentVersion) === approval.documentVersion)
      ) {
        return {
          ok: false as const,
          status: 409,
          code: 'ALREADY_SIGNED',
          error: 'This document version has already been electronically signed.',
        };
      }

      const nowDate = new Date();
      const nowIsoUtc = nowDate.toISOString();
      const nowTs = Timestamp.fromDate(nowDate);
      const responderName =
        action === 'approve' && validatedSig && validatedSig.valid
          ? validatedSig.clientLegalName
          : (actorName || approval.clientName || 'Client').trim();
      const cleanComment =
        action === 'request_changes' && validatedRevision && validatedRevision.valid
          ? validatedRevision.summaryText
          : comment?.trim() || null;

      let revisionId: string | null = null;
      if (action === 'request_changes' && validatedRevision && validatedRevision.valid) {
        revisionId = crypto.randomUUID();
        const revRecord: RevisionRequestRecord = {
          revisionId,
          documentType: approval.documentType,
          documentId: approval.documentId,
          documentNumber: approval.documentNumber,
          companyId: approval.companyId,
          approvalRequestId: tokenHash,
          documentVersion: approval.documentVersion,
          documentContentHash: approval.contentHash,
          clientName: responderName,
          clientEmail: approval.clientEmail || null,
          categories: validatedRevision.categories,
          revisionComments: validatedRevision.revisionComments,
          summaryText: validatedRevision.summaryText,
          createdAt: nowTs,
          createdAtUtc: nowIsoUtc,
          status: 'open',
          resolvedAt: null,
          resolvedAtUtc: null,
          resolvedBy: null,
          resolutionNotes: null,
        };
        const revRef = db.collection('document_revisions').doc(revisionId);
        tx.set(revRef, revRecord);
      }

      const approvalUpdate: Record<string, any> = {
        status: nextApprovalStatus,
        respondedAt: nowTs,
        respondedBy: {
          name: responderName,
          email: approval.clientEmail || null,
        },
        responseComment: cleanComment,
        ...(revisionId ? { revisionId } : {}),
      };

      const existingAudit = Array.isArray(docData?.auditLog)
        ? docData!.auditLog
        : docData?.auditLog
          ? Object.values(docData.auditLog)
          : [];

      const docPatch: Record<string, any> = {
        status: nextDocStatus,
        updatedAt: nowTs,
        ...(revisionId && validatedRevision && validatedRevision.valid
          ? {
              revisionCount: (Number(docData?.revisionCount) || 0) + 1,
              latestRevisionSummary: validatedRevision.summaryText,
              latestRevisionAt: nowTs,
            }
          : {}),
      };

      let signatureRecord: SignatureRecord | null = null;
      if (action === 'approve' && validatedSig && validatedSig.valid && signatureId) {
        signatureRecord = {
          signatureId,
          approvalRequestId: tokenHash,
          documentType: approval.documentType,
          documentId: approval.documentId,
          documentNumber: approval.documentNumber,
          companyId: approval.companyId,
          clientLegalName: validatedSig.clientLegalName,
          clientEmail: approval.clientEmail || null,
          signatureMethod: validatedSig.method,
          typedSignatureText: validatedSig.method === 'typed' ? validatedSig.typedText || null : null,
          signatureAssetRef: uploadedAssetRef,
          signatureAssetHash: validatedSig.assetHash,
          documentVersion: approval.documentVersion,
          documentContentHash: approval.contentHash,
          consentVersion: SIGNATURE_CONSENT_VERSION,
          consentText: SIGNATURE_CONSENT_TEXT,
          consentConfirmed: true,
          signedAtUtc: nowIsoUtc,
          signedAt: nowTs,
          approvalStatus: 'approved',
          auditMetadata: {
            ipHash: hashClientIp(ip),
            userAgent,
          },
        };

        const sigRef = db.collection('document_signatures').doc(signatureId);
        tx.set(sigRef, signatureRecord);

        approvalUpdate.signatureId = signatureId;
        approvalUpdate.signedAtUtc = nowIsoUtc;

        // Store reference + metadata on document (never raw base64 PNG!)
        docPatch.clientSignature = {
          signatureId,
          method: validatedSig.method,
          signerName: validatedSig.clientLegalName,
          typedText: validatedSig.method === 'typed' ? validatedSig.typedText : null,
          signatureAssetRef: uploadedAssetRef,
          signatureAssetHash: validatedSig.assetHash,
          signedAt: nowTs,
          signedAtUtc: nowIsoUtc,
          documentVersion: approval.documentVersion,
          documentContentHash: approval.contentHash,
          consentVersion: SIGNATURE_CONSENT_VERSION,
        };
      }

      let preparedCompliance = null;
      if (action === 'approve' && docData) {
        preparedCompliance = await prepareComplianceSnapshotInTx(tx, db, {
          documentType: approval.documentType,
          documentId: approval.documentId,
          companyId: approval.companyId,
          documentData: { ...docData, status: nextDocStatus },
          actorUid: approval.clientEmail || `client:${responderName}`,
          triggerEvent: 'approved',
          documentVersion: approval.documentVersion,
        });
        docPatch.complianceSnapshotId = preparedCompliance.snapshot.snapshotId;
      }

      tx.update(approvalRef, approvalUpdate);

      const actionLabel =
        action === 'approve' && validatedSig && validatedSig.valid
          ? `Electronically signed (${validatedSig.method}) & approved by ${responderName} (v${approval.documentVersion}, Consent ${SIGNATURE_CONSENT_VERSION})`
          : action === 'reject'
            ? `Rejected online by ${responderName} (v${approval.documentVersion})${cleanComment ? `: ${cleanComment}` : ''}`
            : `Revision requested by ${responderName} (v${approval.documentVersion}): ${cleanComment}`;

      docPatch.auditLog = [
        ...existingAudit,
        {
          id: crypto.randomUUID(),
          action: nextDocStatus,
          timestamp: nowTs,
          user: { name: responderName, email: approval.clientEmail || null },
          version: approval.documentVersion,
          changes: [actionLabel],
        },
      ];

      tx.set(docRef, docPatch, { merge: true });

      if (preparedCompliance) {
        commitComplianceSnapshotInTx(tx, db, preparedCompliance);
      }

      const auditRef = db.collection('approval_audit_logs').doc();
      tx.set(auditRef, {
        id: auditRef.id,
        event: auditEvent,
        tokenHash,
        signatureId: signatureId || null,
        revisionId: revisionId || null,
        revisionCategories:
          validatedRevision && validatedRevision.valid ? validatedRevision.categories : null,
        signatureMethod: validatedSig && validatedSig.valid ? validatedSig.method : null,
        consentVersion: action === 'approve' ? SIGNATURE_CONSENT_VERSION : null,
        companyId: approval.companyId,
        documentType: approval.documentType,
        documentId: approval.documentId,
        documentNumber: approval.documentNumber,
        documentVersion: approval.documentVersion,
        contentHash: approval.contentHash,
        comment: cleanComment,
        actor: {
          type: 'public_client',
          name: responderName,
          email: approval.clientEmail || null,
        },
        timestamp: nowTs,
      });

      return {
        ok: true as const,
        approval,
        docData: docData!,
        responderName,
        cleanComment,
        signedAtUtc: nowIsoUtc,
        signatureId,
        revisionId,
        revisionCategories:
          validatedRevision && validatedRevision.valid ? validatedRevision.categories : null,
        revisionComments:
          validatedRevision && validatedRevision.valid ? validatedRevision.revisionComments : null,
        signatureMethod: validatedSig && validatedSig.valid ? validatedSig.method : null,
      };
    });

    if (!txResult.ok) {
      return NextResponse.json(
        { error: txResult.error, code: txResult.code },
        { status: txResult.status }
      );
    }

    // Notify business owner via Resend (never undoes committed signature; never includes signature asset URLs)
    const ownerEmail = txResult.docData.business?.email || txResult.approval.createdBy?.email;
    let notificationSent = false;
    if (ownerEmail) {
      try {
        const amountFormatted = formatCurrencyAmount(
          txResult.approval.grandTotal,
          txResult.approval.currency
        );
        const tab = txResult.approval.documentType === 'quote' ? 'quotes' : 'estimates';
        const html = buildApprovalResponseNotificationHtml({
          businessName: txResult.approval.businessName,
          clientName: txResult.responderName,
          docType: txResult.approval.documentType,
          docNumber: txResult.approval.documentNumber,
          action: nextApprovalStatus,
          amountFormatted,
          comment: txResult.cleanComment,
          revisionCategories: txResult.revisionCategories,
          revisionComments: txResult.revisionComments,
          signedAtUtc: action === 'approve' ? txResult.signedAtUtc : null,
          signatureMethod: txResult.signatureMethod,
          documentVersion: txResult.approval.documentVersion,
          dashboardUrl:
            action === 'request_changes'
              ? `${APP_BASE_URL}/create-${txResult.approval.documentType}?draftId=${txResult.approval.documentId}`
              : `${APP_BASE_URL}/dashboard?tab=${tab}`,
        });

        await sendEmail({
          to: ownerEmail,
          subject:
            action === 'approve'
              ? `${txResult.approval.documentType === 'quote' ? 'Quote' : 'Estimate'} #${txResult.approval.documentNumber} — Signed & Approved by ${txResult.responderName}`
              : `${txResult.approval.documentType === 'quote' ? 'Quote' : 'Estimate'} #${txResult.approval.documentNumber} — ${nextApprovalStatus.replace('_', ' ').toUpperCase()}`,
          html,
        });
        notificationSent = true;
      } catch (notifyErr) {
        console.error('[Approval Owner Notification] Failed (signature preserved):', notifyErr);
      }
    }

    return NextResponse.json(
      {
        success: true,
        status: nextApprovalStatus,
        documentStatus: nextDocStatus,
        signatureId: txResult.signatureId,
        revisionId: txResult.revisionId,
        signedAtUtc: action === 'approve' ? txResult.signedAtUtc : null,
        notificationSent,
      },
      {
        headers: {
          'Referrer-Policy': 'no-referrer',
        },
      }
    );
  } catch (error: any) {
    console.error('[POST /api/approvals/[token]/respond] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to submit approval response.' },
      { status: 500 }
    );
  }
}

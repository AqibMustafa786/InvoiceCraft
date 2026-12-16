import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import {
  hashApprovalToken,
  validateApprovalRequest,
  checkApprovalRateLimit,
} from '@/lib/approval-service';
import { formatCurrencyAmount } from '@/lib/currencies';
import { buildApprovalResponseNotificationHtml } from '@/lib/email-templates';
import { sendEmail } from '@/ai/flows/send-email-flow';
import type { ApprovalRequestRecord, Estimate, Quote } from '@/lib/types';

const RespondSchema = z.object({
  action: z.enum(['approve', 'reject', 'request_changes']),
  comment: z.string().max(2000).optional(),
  actorName: z.string().max(150).optional(),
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

    const { action, comment, actorName } = parsed.data;
    if (action === 'request_changes' && (!comment || comment.trim().length < 3)) {
      return NextResponse.json(
        { error: 'Please include a short note describing the requested changes.' },
        { status: 400 }
      );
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
        ? 'approval_approved'
        : action === 'reject'
          ? 'approval_rejected'
          : 'approval_revision_requested';

    // Atomic transaction prevents duplicate/concurrent/stale-version approvals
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

      const nowTs = Timestamp.now();
      const responderName = (actorName || approval.clientName || 'Client').trim();
      const cleanComment = comment?.trim() || null;

      tx.update(approvalRef, {
        status: nextApprovalStatus,
        respondedAt: nowTs,
        respondedBy: {
          name: responderName,
          email: approval.clientEmail || null,
        },
        responseComment: cleanComment,
      });

      // Preserve all financial/conversion metadata — only update status & append audit entry
      const existingAudit = Array.isArray(docData?.auditLog)
        ? docData!.auditLog
        : docData?.auditLog
          ? Object.values(docData.auditLog)
          : [];

      const actionLabel =
        action === 'approve'
          ? `Approved online by ${responderName} (v${approval.documentVersion})`
          : action === 'reject'
            ? `Rejected online by ${responderName} (v${approval.documentVersion})${cleanComment ? `: ${cleanComment}` : ''}`
            : `Revision requested by ${responderName} (v${approval.documentVersion}): ${cleanComment}`;

      tx.set(
        docRef,
        {
          status: nextDocStatus,
          updatedAt: nowTs,
          auditLog: [
            ...existingAudit,
            {
              id: crypto.randomUUID(),
              action: nextDocStatus,
              timestamp: nowTs,
              user: { name: responderName, email: approval.clientEmail || null },
              version: approval.documentVersion,
              changes: [actionLabel],
            },
          ],
        },
        { merge: true }
      );

      // Immutable approval audit record
      const auditRef = db.collection('approval_audit_logs').doc();
      tx.set(auditRef, {
        id: auditRef.id,
        event: auditEvent,
        tokenHash,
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
      };
    });

    if (!txResult.ok) {
      return NextResponse.json(
        { error: txResult.error, code: txResult.code },
        { status: txResult.status }
      );
    }

    // Notify business owner via Resend (best-effort, non-blocking to committed approval)
    const ownerEmail = txResult.docData.business?.email || txResult.approval.createdBy?.email;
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
          dashboardUrl: `${APP_BASE_URL}/dashboard?tab=${tab}`,
        });

        await sendEmail({
          to: ownerEmail,
          subject: `${txResult.approval.documentType === 'quote' ? 'Quote' : 'Estimate'} #${txResult.approval.documentNumber} — ${nextApprovalStatus.replace('_', ' ').toUpperCase()}`,
          html,
        });
      } catch (notifyErr) {
        console.error('[Approval Owner Notification] Failed:', notifyErr);
      }
    }

    return NextResponse.json({
      success: true,
      status: nextApprovalStatus,
      documentStatus: nextDocStatus,
    });
  } catch (error: any) {
    console.error('[POST /api/approvals/[token]/respond] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to submit approval response.' },
      { status: 500 }
    );
  }
}

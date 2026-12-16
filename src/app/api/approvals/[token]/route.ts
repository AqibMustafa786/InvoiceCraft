import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import {
  hashApprovalToken,
  validateApprovalRequest,
  sanitizePublicApprovalDocument,
  checkApprovalRateLimit,
} from '@/lib/approval-service';
import { getSignedSignatureDeliveryUrl } from '@/lib/signature-service';
import type { ApprovalRequestRecord, Estimate, Quote } from '@/lib/types';

export async function GET(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  try {
    const rawToken = params?.token || '';
    if (!rawToken || rawToken.length < 16) {
      return NextResponse.json(
        { valid: false, code: 'INVALID_TOKEN', error: 'Invalid approval token.' },
        { status: 400 }
      );
    }

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const rl = checkApprovalRateLimit(`view:${ip}`, 40, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { valid: false, error: 'Too many requests. Please try again shortly.' },
        { status: 429 }
      );
    }

    const { db } = initializeAdminApp();
    if (!db) {
      return NextResponse.json(
        { valid: false, error: 'Server database unavailable.' },
        { status: 503 }
      );
    }

    const tokenHash = hashApprovalToken(rawToken);
    const approvalRef = db.collection('approval_requests').doc(tokenHash);
    const approvalSnap = await approvalRef.get();

    if (!approvalSnap.exists) {
      return NextResponse.json(
        { valid: false, code: 'INVALID_TOKEN', error: 'This approval link is invalid.' },
        { status: 404 }
      );
    }

    const approval = approvalSnap.data() as ApprovalRequestRecord;
    const collectionName = approval.documentType === 'quote' ? 'quotes' : 'estimates';
    const docRef = db
      .collection('companies')
      .doc(approval.companyId)
      .collection(collectionName)
      .doc(approval.documentId);
    const docSnap = await docRef.get();
    const docData = docSnap.exists
      ? ({ id: docSnap.id, ...docSnap.data() } as Estimate | Quote)
      : null;

    const validation = validateApprovalRequest(approval, docData, new Date());

    // Record first view event if link is valid and not yet viewed
    if (validation.valid && approval.status === 'pending') {
      const nowTs = Timestamp.now();
      await approvalRef.update({ status: 'viewed', viewedAt: nowTs });
      if (docData && (docData.status === 'sent' || docData.status === 'draft')) {
        await docRef.set({ status: 'viewed', updatedAt: nowTs }, { merge: true });
      }
      await db.collection('approval_audit_logs').doc().set({
        event: 'approval_link_viewed',
        tokenHash,
        companyId: approval.companyId,
        documentType: approval.documentType,
        documentId: approval.documentId,
        documentVersion: approval.documentVersion,
        actor: { type: 'public_client', email: approval.clientEmail },
        timestamp: nowTs,
      });
    }

    const signedDeliveryUrl = docData?.clientSignature?.signatureAssetRef
      ? getSignedSignatureDeliveryUrl(docData.clientSignature.signatureAssetRef, 600)
      : undefined;

    return NextResponse.json(
      {
        valid: validation.valid,
        code: validation.code || null,
        message: validation.message || null,
        approval: {
          status: validation.valid && approval.status === 'pending' ? 'viewed' : approval.status,
          documentVersion: approval.documentVersion,
          expiresAt: approval.expiresAt?.toDate?.()?.toISOString?.() || null,
          respondedAt: approval.respondedAt?.toDate?.()?.toISOString?.() || null,
          responseComment: approval.responseComment || null,
        },
        // Only return strictly sanitized public document DTO (never private workspace data or raw asset refs)
        document: docData ? sanitizePublicApprovalDocument(docData, signedDeliveryUrl) : null,
      },
      {
        headers: {
          'Referrer-Policy': 'no-referrer',
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error: any) {
    console.error('[GET /api/approvals/[token]] Error:', error);
    return NextResponse.json(
      { valid: false, error: 'Failed to load approval document.' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { addDays, format } from 'date-fns';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import { verifyWorkspaceMember } from '@/lib/server-auth';
import {
  generateSecureApprovalToken,
  hashApprovalToken,
  computeDocumentContentHash,
  getDocumentVersion,
} from '@/lib/approval-service';
import { calculateDocumentSummary } from '@/lib/document-pricing';
import { formatCurrencyAmount } from '@/lib/currencies';
import { buildApprovalRequestEmailHtml } from '@/lib/email-templates';
import { sendEmail } from '@/ai/flows/send-email-flow';
import type { Estimate, Quote } from '@/lib/types';

const CreateApprovalSchema = z.object({
  documentType: z.enum(['estimate', 'quote']),
  documentId: z.string().min(1),
  companyId: z.string().optional(),
  expiresInDays: z.number().int().min(1).max(90).optional().default(14),
  sendEmailToClient: z.boolean().optional().default(true),
  idempotencyKey: z.string().max(128).optional(),
});

const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL || 'https://invoice-craft-alpha.vercel.app';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateApprovalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const {
      documentType,
      documentId,
      companyId: requestedCompanyId,
      expiresInDays,
      sendEmailToClient,
      idempotencyKey,
    } = parsed.data;

    // 1. Server-side Firebase ID token + workspace membership verification
    const authResult = await verifyWorkspaceMember(req, requestedCompanyId);
    if (!authResult.ok) {
      return NextResponse.json(
        { error: authResult.error },
        { status: authResult.status }
      );
    }
    const { actor } = authResult;

    const { db } = initializeAdminApp();
    if (!db) {
      return NextResponse.json(
        { error: 'Server database unavailable.' },
        { status: 503 }
      );
    }

    // 2. Retry-safe idempotency check (prevents duplicate emails/requests on retries)
    if (idempotencyKey) {
      const existingByKey = await db
        .collection('approval_requests')
        .where('companyId', '==', actor.companyId)
        .where('idempotencyKey', '==', idempotencyKey)
        .limit(1)
        .get();
      if (!existingByKey.empty) {
        const existing = existingByKey.docs[0].data();
        return NextResponse.json({
          success: true,
          deduplicated: true,
          tokenHash: existing.tokenHash,
          emailStatus: existing.emailStatus || 'pending',
          expiresAt: existing.expiresAt?.toDate?.()?.toISOString?.() || null,
        });
      }
    }

    // 3. Load authoritative source document from Firestore (never trust client-submitted totals)
    const collectionName = documentType === 'quote' ? 'quotes' : 'estimates';
    const docRef = db
      .collection('companies')
      .doc(actor.companyId)
      .collection(collectionName)
      .doc(documentId);

    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      return NextResponse.json(
        { error: `${documentType === 'quote' ? 'Quote' : 'Estimate'} not found in your workspace.` },
        { status: 404 }
      );
    }

    const docData = { id: docSnap.id, ...docSnap.data() } as Estimate | Quote;

    if (docData.status === 'converted' || docData.convertedInvoiceId) {
      return NextResponse.json(
        { error: 'Converted documents cannot be sent for approval.' },
        { status: 409 }
      );
    }

    const clientEmail = (docData.client?.email || '').trim();
    if (sendEmailToClient && !clientEmail) {
      return NextResponse.json(
        { error: 'Client email is required to send an approval email.' },
        { status: 400 }
      );
    }

    // 4. Compute authoritative version, content hash, and financial total
    const documentVersion = getDocumentVersion(docData);
    const contentHash = computeDocumentContentHash(docData);
    const summary = calculateDocumentSummary(
      docData.lineItems || [],
      docData.summary,
      docData.currency
    );

    // 5. Generate 256-bit token & SHA-256 hash (ONLY hash is stored in Firestore)
    const rawToken = generateSecureApprovalToken();
    const tokenHash = hashApprovalToken(rawToken);
    const now = new Date();
    const expiresAtDate = addDays(now, expiresInDays);
    const nowTs = Timestamp.fromDate(now);
    const expiresTs = Timestamp.fromDate(expiresAtDate);

    // 6. Supersede any previous active approval requests for this document
    const priorActiveSnap = await db
      .collection('approval_requests')
      .where('companyId', '==', actor.companyId)
      .where('documentType', '==', documentType)
      .where('documentId', '==', documentId)
      .get();

    const batch = db.batch();
    priorActiveSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.status === 'pending' || data.status === 'viewed') {
        batch.update(d.ref, {
          status: 'superseded',
          revoked: true,
          revokedAt: nowTs,
        });
      }
    });

    const approvalRef = db.collection('approval_requests').doc(tokenHash);
    batch.set(approvalRef, {
      tokenHash,
      documentType,
      documentId,
      documentNumber: docData.estimateNumber || documentId,
      companyId: actor.companyId,
      documentVersion,
      contentHash,
      clientEmail,
      clientName: docData.client?.name || 'Valued Client',
      businessName: docData.business?.name || 'InvoiceCraft',
      currency: docData.currency || 'USD',
      grandTotal: summary.grandTotal,
      status: 'pending',
      revoked: false,
      emailStatus: sendEmailToClient ? 'pending' : 'sent',
      emailError: null,
      idempotencyKey: idempotencyKey || null,
      createdBy: {
        uid: actor.uid,
        name: actor.name,
        email: actor.email,
      },
      createdAt: nowTs,
      expiresAt: expiresTs,
    });

    // Write immutable approval audit record
    const auditRef = db.collection('approval_audit_logs').doc();
    batch.set(auditRef, {
      id: auditRef.id,
      event: 'approval_requested',
      tokenHash,
      companyId: actor.companyId,
      documentType,
      documentId,
      documentNumber: docData.estimateNumber || documentId,
      documentVersion,
      contentHash,
      actor: {
        type: 'workspace_member',
        uid: actor.uid,
        name: actor.name,
        email: actor.email,
      },
      timestamp: nowTs,
    });

    // Update source document status to 'sent' (if draft or revision_requested) without touching financial/signature metadata
    if (docData.status === 'draft' || docData.status === 'revision_requested') {
      batch.set(
        docRef,
        {
          status: 'sent',
          updatedAt: nowTs,
        },
        { merge: true }
      );
    }

    await batch.commit();

    const approvalUrl = `${APP_BASE_URL}/approve/${rawToken}`;

    // 7. Send branded approval email via Resend (never falsely mark sent if delivery fails)
    let emailStatus: 'sent' | 'failed' | 'skipped' = sendEmailToClient ? 'sent' : 'skipped';
    let emailError: string | null = null;

    if (sendEmailToClient) {
      try {
        const amountFormatted = formatCurrencyAmount(summary.grandTotal, docData.currency);
        const expiresAtFormatted = format(expiresAtDate, 'MMM d, yyyy');
        const docLabel = documentType === 'quote' ? 'Quote' : 'Estimate';

        const html = buildApprovalRequestEmailHtml({
          businessName: docData.business?.name || 'InvoiceCraft',
          clientName: docData.client?.name || 'Valued Client',
          docType: documentType,
          docNumber: docData.estimateNumber || documentId,
          amountFormatted,
          approvalUrl,
          expiresAtFormatted,
        });

        await sendEmail({
          to: clientEmail,
          subject: `${docLabel} #${docData.estimateNumber || documentId} from ${docData.business?.name || 'InvoiceCraft'} — Ready for Approval`,
          html,
        });

        await approvalRef.update({ emailStatus: 'sent', emailError: null });
        await db.collection('approval_audit_logs').doc().set({
          event: 'approval_email_sent',
          tokenHash,
          companyId: actor.companyId,
          documentType,
          documentId,
          documentVersion,
          recipient: clientEmail,
          timestamp: Timestamp.now(),
        });
      } catch (mailErr: any) {
        emailStatus = 'failed';
        emailError = mailErr?.message || 'Email delivery failed.';
        await approvalRef.update({ emailStatus: 'failed', emailError });
      }
    }

    return NextResponse.json({
      success: true,
      approvalUrl,
      tokenHash,
      documentVersion,
      expiresAt: expiresAtDate.toISOString(),
      emailStatus,
      emailError,
    });
  } catch (error: any) {
    console.error('[POST /api/approvals/create] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to create approval request.' },
      { status: 500 }
    );
  }
}

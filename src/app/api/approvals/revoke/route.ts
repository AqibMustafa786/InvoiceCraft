import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import { verifyWorkspaceMember } from '@/lib/server-auth';

const RevokeApprovalSchema = z.object({
  tokenHash: z.string().min(16),
  companyId: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RevokeApprovalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid revoke payload.' },
        { status: 400 }
      );
    }

    const { tokenHash, companyId: requestedCompanyId } = parsed.data;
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

    const approvalRef = db.collection('approval_requests').doc(tokenHash);
    const snap = await approvalRef.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: 'Approval request not found.' },
        { status: 404 }
      );
    }

    const record = snap.data()!;
    if (record.companyId !== actor.companyId) {
      return NextResponse.json(
        { error: 'Forbidden: approval request belongs to another workspace.' },
        { status: 403 }
      );
    }

    const nowTs = Timestamp.now();
    await approvalRef.update({
      revoked: true,
      status: 'revoked',
      revokedAt: nowTs,
      revokedBy: {
        uid: actor.uid,
        name: actor.name,
        email: actor.email,
      },
    });

    await db.collection('approval_audit_logs').doc().set({
      event: 'approval_revoked',
      tokenHash,
      companyId: actor.companyId,
      documentType: record.documentType,
      documentId: record.documentId,
      documentVersion: record.documentVersion,
      actor: {
        type: 'workspace_member',
        uid: actor.uid,
        name: actor.name,
        email: actor.email,
      },
      timestamp: nowTs,
    });

    return NextResponse.json({ success: true, status: 'revoked' });
  } catch (error: any) {
    console.error('[POST /api/approvals/revoke] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to revoke approval request.' },
      { status: 500 }
    );
  }
}

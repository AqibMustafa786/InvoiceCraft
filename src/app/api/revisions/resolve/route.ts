import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import { verifyWorkspaceMember } from '@/lib/server-auth';

const ResolveRevisionSchema = z.object({
  revisionId: z.string().min(1),
  companyId: z.string().optional(),
  resolutionNotes: z.string().max(1000).optional(),
});

/**
 * Marks a client revision request as resolved without modifying the original client comments.
 * Appends an immutable resolution audit record.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ResolveRevisionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid resolve payload.' },
        { status: 400 }
      );
    }

    const { revisionId, companyId: requestedCompanyId, resolutionNotes } = parsed.data;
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

    const revRef = db.collection('document_revisions').doc(revisionId);
    const snap = await revRef.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: 'Revision record not found.' },
        { status: 404 }
      );
    }

    const record = snap.data()!;
    if (record.companyId !== actor.companyId) {
      return NextResponse.json(
        { error: 'Forbidden: revision belongs to another workspace.' },
        { status: 403 }
      );
    }

    const nowDate = new Date();
    const nowIsoUtc = nowDate.toISOString();
    const nowTs = Timestamp.fromDate(nowDate);

    await revRef.update({
      status: 'resolved',
      resolvedAt: nowTs,
      resolvedAtUtc: nowIsoUtc,
      resolvedBy: {
        uid: actor.uid,
        name: actor.name,
        email: actor.email,
      },
      resolutionNotes: resolutionNotes?.trim() || null,
    });

    await db.collection('approval_audit_logs').doc().set({
      event: 'revision_resolved',
      revisionId,
      companyId: actor.companyId,
      documentType: record.documentType,
      documentId: record.documentId,
      documentNumber: record.documentNumber,
      documentVersion: record.documentVersion,
      resolutionNotes: resolutionNotes?.trim() || null,
      actor: {
        type: 'workspace_member',
        uid: actor.uid,
        name: actor.name,
        email: actor.email,
      },
      timestamp: nowTs,
    });

    return NextResponse.json({
      success: true,
      revisionId,
      status: 'resolved',
      resolvedAtUtc: nowIsoUtc,
    });
  } catch (error: any) {
    console.error('[POST /api/revisions/resolve] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to resolve revision.' },
      { status: 500 }
    );
  }
}

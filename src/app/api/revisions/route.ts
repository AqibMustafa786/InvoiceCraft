import { NextRequest, NextResponse } from 'next/server';
import { initializeAdminApp } from '@/firebase/server';
import { verifyWorkspaceMember } from '@/lib/server-auth';

/**
 * Authenticated workspace-scoped Revision History lookup.
 * Never leaks revision records across company/workspace boundaries.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const companyId = searchParams.get('companyId');
    const documentType = searchParams.get('documentType');
    const documentId = searchParams.get('documentId');

    const authResult = await verifyWorkspaceMember(req, companyId);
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

    let q: FirebaseFirestore.Query = db
      .collection('document_revisions')
      .where('companyId', '==', actor.companyId);

    if (documentType === 'estimate' || documentType === 'quote') {
      q = q.where('documentType', '==', documentType);
    }
    if (documentId) {
      q = q.where('documentId', '==', documentId);
    }

    const snap = await q.get();
    const revisions = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          ...data,
          createdAt: data.createdAt?.toDate?.()?.toISOString?.() || data.createdAtUtc || null,
          resolvedAt: data.resolvedAt?.toDate?.()?.toISOString?.() || data.resolvedAtUtc || null,
        };
      })
      .sort((a: any, b: any) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      });

    return NextResponse.json({ revisions });
  } catch (error: any) {
    console.error('[GET /api/revisions] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to load revision history.' },
      { status: 500 }
    );
  }
}

import type { NextRequest } from 'next/server';
import { initializeAdminApp } from '@/firebase/server';

export interface VerifiedWorkspaceActor {
  uid: string;
  email: string | null;
  name: string | null;
  companyId: string;
}

/**
 * Verifies a Firebase ID token from the Authorization: Bearer header
 * and confirms server-side that the authenticated user is a legitimate
 * member of the target workspace (`companyId`).
 */
export async function verifyWorkspaceMember(
  req: NextRequest,
  requestedCompanyId?: string | null
): Promise<
  | { ok: true; actor: VerifiedWorkspaceActor }
  | { ok: false; status: number; error: string }
> {
  const { auth, db } = initializeAdminApp();
  if (!auth || !db) {
    return {
      ok: false,
      status: 503,
      error: 'Firebase Admin SDK is not configured on the server.',
    };
  }

  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token.' };
  }

  let decoded;
  try {
    decoded = await auth.verifyIdToken(match[1]);
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired authentication token.' };
  }

  const uid = decoded.uid;
  const userSnap = await db.collection('users').doc(uid).get();
  const userData = userSnap.exists ? userSnap.data() : null;
  const userCompanyId = (userData?.companyId as string | undefined) || uid;
  const targetCompanyId = requestedCompanyId || userCompanyId;

  // Verify membership: owner of personal workspace, matching user.companyId, or member doc in companies/{id}/users/{uid}
  let isMember = targetCompanyId === uid || userCompanyId === targetCompanyId;

  if (!isMember) {
    const memberSnap = await db
      .collection('companies')
      .doc(targetCompanyId)
      .collection('users')
      .doc(uid)
      .get();
    isMember = memberSnap.exists && memberSnap.data()?.status !== 'revoked';
  }

  if (!isMember) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: you are not an authorized member of this workspace.',
    };
  }

  return {
    ok: true,
    actor: {
      uid,
      email: decoded.email || (userData?.email as string | null) || null,
      name: decoded.name || (userData?.name as string | null) || decoded.email || null,
      companyId: targetCompanyId,
    },
  };
}

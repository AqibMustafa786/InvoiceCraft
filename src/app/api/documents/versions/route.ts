import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyWorkspaceMember } from '@/lib/server-auth';
import {
  commitDocumentVersionServer,
  compareDocumentVersionsServer,
  getHistoricalVersionForPdfServer,
  listDocumentVersionsServer,
  restoreDocumentVersionAsNewServer,
} from '@/lib/versioning/version-service';
import type { VersionedDocumentType } from '@/lib/versioning/version-types';

const PostVersionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('commit'),
    documentType: z.enum(['invoice', 'estimate', 'quote', 'insurance']),
    documentId: z.string().min(1),
    companyId: z.string().optional(),
    changeReason: z.string().max(500).optional(),
    expectedVersion: z.number().int().nonnegative().optional(),
    idempotencyKey: z.string().min(4).max(128).optional(),
  }),
  z.object({
    action: z.literal('restore'),
    documentType: z.enum(['invoice', 'estimate', 'quote', 'insurance']),
    documentId: z.string().min(1),
    companyId: z.string().optional(),
    targetVersionNumber: z.number().int().positive(),
    expectedVersion: z.number().int().positive().optional(),
    reason: z.string().max(500).optional(),
    idempotencyKey: z.string().min(4).max(128).optional(),
  }),
]);

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const documentType = searchParams.get('documentType') as VersionedDocumentType | null;
  const documentId = searchParams.get('documentId');
  const companyId = searchParams.get('companyId');
  const versionParam = searchParams.get('version');
  const fromVersion = searchParams.get('fromVersion');
  const toVersion = searchParams.get('toVersion');

  if (!documentType || !['invoice', 'estimate', 'quote', 'insurance'].includes(documentType) || !documentId) {
    return NextResponse.json({ ok: false, error: 'Missing documentType or documentId.' }, { status: 400 });
  }

  const authResult = await verifyWorkspaceMember(req, companyId);
  if (!authResult.ok) {
    return NextResponse.json({ ok: false, error: authResult.error }, { status: authResult.status });
  }

  if (fromVersion && toVersion) {
    const fNum = Number(fromVersion);
    const tNum = Number(toVersion);
    if (!Number.isInteger(fNum) || fNum <= 0 || !Number.isInteger(tNum) || tNum <= 0) {
      return NextResponse.json({ ok: false, error: 'Invalid version range parameters.' }, { status: 400 });
    }
    const diffRes = await compareDocumentVersionsServer({
      companyId: authResult.actor.companyId,
      documentType,
      documentId,
      fromVersion: fNum,
      toVersion: tNum,
    });
    return NextResponse.json(diffRes, { status: diffRes.status });
  }

  if (versionParam) {
    const vNum = Number(versionParam);
    if (!Number.isInteger(vNum) || vNum <= 0) {
      return NextResponse.json({ ok: false, error: 'Invalid version parameter.' }, { status: 400 });
    }
    const histRes = await getHistoricalVersionForPdfServer({
      companyId: authResult.actor.companyId,
      documentType,
      documentId,
      versionNumber: vNum,
    });
    return NextResponse.json(histRes, { status: histRes.status });
  }

  const versions = await listDocumentVersionsServer({
    companyId: authResult.actor.companyId,
    documentType,
    documentId,
  });
  return NextResponse.json({ ok: true, versions }, { status: 200 });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = PostVersionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Invalid version payload.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const authResult = await verifyWorkspaceMember(req, parsed.data.companyId);
  if (!authResult.ok) {
    return NextResponse.json({ ok: false, error: authResult.error }, { status: authResult.status });
  }

  if (parsed.data.action === 'commit') {
    const result = await commitDocumentVersionServer({
      documentType: parsed.data.documentType,
      documentId: parsed.data.documentId,
      actor: authResult.actor,
      changeReason: parsed.data.changeReason,
      expectedVersion: parsed.data.expectedVersion,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    return NextResponse.json(result, { status: result.status });
  }

  const result = await restoreDocumentVersionAsNewServer({
    documentType: parsed.data.documentType,
    documentId: parsed.data.documentId,
    targetVersionNumber: parsed.data.targetVersionNumber,
    expectedVersion: parsed.data.expectedVersion,
    actor: authResult.actor,
    reason: parsed.data.reason,
    idempotencyKey: parsed.data.idempotencyKey,
  });
  return NextResponse.json(result, { status: result.status });
}

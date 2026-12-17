import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyWorkspaceMember } from '@/lib/server-auth';
import { recordComplianceOverrideServer } from '@/lib/compliance/compliance-service';

const OverrideSchema = z.object({
  documentType: z.enum(['invoice', 'estimate', 'quote', 'insurance']),
  documentId: z.string().min(1),
  companyId: z.string().min(1).optional(),
  ruleId: z.string().min(1),
  reason: z.string().min(1).max(500),
  idempotencyKey: z.string().min(4).max(128).optional(),
  snapshotId: z.string().optional(),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = OverrideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Invalid compliance override payload.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const authResult = await verifyWorkspaceMember(req, parsed.data.companyId);
  if (!authResult.ok) {
    return NextResponse.json({ ok: false, error: authResult.error }, { status: authResult.status });
  }

  const result = await recordComplianceOverrideServer({
    documentType: parsed.data.documentType,
    documentId: parsed.data.documentId,
    ruleId: parsed.data.ruleId,
    reason: parsed.data.reason,
    actor: authResult.actor,
    idempotencyKey: parsed.data.idempotencyKey,
    snapshotId: parsed.data.snapshotId,
  });

  return NextResponse.json(result, { status: result.status });
}

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyWorkspaceMember } from '@/lib/server-auth';
import { validateAndMaybeCaptureSnapshot } from '@/lib/compliance/compliance-service';

const ValidateSchema = z.object({
  documentType: z.enum(['invoice', 'estimate', 'quote', 'insurance']),
  documentId: z.string().min(1),
  companyId: z.string().min(1).optional(),
  countryCode: z.string().min(2).max(8).optional(),
  triggerEvent: z.enum(['issued', 'sent', 'approved', 'converted']).optional(),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = ValidateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Invalid compliance validation payload.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const authResult = await verifyWorkspaceMember(req, parsed.data.companyId);
  if (!authResult.ok) {
    return NextResponse.json({ ok: false, error: authResult.error }, { status: authResult.status });
  }

  const result = await validateAndMaybeCaptureSnapshot({
    documentType: parsed.data.documentType,
    documentId: parsed.data.documentId,
    actor: authResult.actor,
    countryCode: parsed.data.countryCode,
    triggerEvent: parsed.data.triggerEvent,
  });

  return NextResponse.json(result, { status: result.status });
}

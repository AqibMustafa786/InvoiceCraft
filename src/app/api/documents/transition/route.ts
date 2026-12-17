import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyWorkspaceMember } from '@/lib/server-auth';
import { transitionDocumentLifecycle } from '@/lib/lifecycle/document-lifecycle-service';
import type { DocumentStatus } from '@/lib/types';

const TransitionRequestSchema = z.object({
  documentType: z.enum(['invoice', 'estimate', 'quote', 'insurance']),
  documentId: z.string().min(1),
  companyId: z.string().min(1).optional(),
  targetStatus: z.enum([
    'draft',
    'sent',
    'viewed',
    'pending_approval',
    'approved',
    'paid',
    'overdue',
    'accepted',
    'rejected',
    'revision_requested',
    'expired',
    'active',
    'cancelled',
    'void',
    'archived',
    'unpaid',
    'partially-paid',
    'partially_paid',
    'converted',
  ]),
  expectedVersion: z.number().int().positive().optional(),
  idempotencyKey: z.string().min(4).max(128).optional(),
  reason: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: 'INVALID_JSON', error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = TransitionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: 'INVALID_PAYLOAD',
        error: 'Invalid lifecycle transition payload.',
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const authResult = await verifyWorkspaceMember(req, parsed.data.companyId);
  if (!authResult.ok) {
    return NextResponse.json(
      { ok: false, code: 'UNAUTHORIZED', error: authResult.error },
      { status: authResult.status }
    );
  }

  const result = await transitionDocumentLifecycle({
    documentType: parsed.data.documentType,
    documentId: parsed.data.documentId,
    targetStatus: parsed.data.targetStatus as DocumentStatus,
    actor: authResult.actor,
    expectedVersion: parsed.data.expectedVersion,
    idempotencyKey: parsed.data.idempotencyKey,
    reason: parsed.data.reason,
  });

  return NextResponse.json(result, { status: result.status });
}

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeAdminApp } from '@/firebase/server';
import { verifyWorkspaceMember } from '@/lib/server-auth';
import { calculateDocumentSummary } from '@/lib/document-pricing';
import {
  reconcilePaymentSchedule,
  validateManualPayment,
  getCurrencyDecimals,
} from '@/lib/payment-schedule-service';
import { roundCurrency } from '@/lib/document-pricing';
import { validateLifecycleTransition } from '@/lib/lifecycle/document-state-machine';
import type { Invoice, PaymentTransactionRecord } from '@/lib/types';

const RecordPaymentSchema = z.object({
  documentType: z.enum(['invoice', 'estimate', 'quote']).default('invoice'),
  documentId: z.string().min(1),
  companyId: z.string().optional(),
  milestoneId: z.string().optional(),
  amount: z.number().positive(),
  currency: z.string().min(3).max(5),
  paymentDate: z.string().min(4).max(32),
  paymentMethod: z.enum(['Bank Transfer', 'Card', 'Cash', 'Check', 'Stripe', 'Other']),
  reference: z.string().max(200).optional(),
  idempotencyKey: z.string().max(128).optional(),
});

/**
 * Authenticated, transaction-safe manual payment recording endpoint.
 * - Verifies workspace membership server-side.
 * - Deduplicates via `idempotencyKey` inside Firestore.
 * - Validates currency match and blocks overpayment against both document & milestone balances.
 * - Never marks an invoice paid without an actual recorded payment transaction.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RecordPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid payment payload.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const {
      documentType,
      documentId,
      companyId: requestedCompanyId,
      milestoneId,
      amount,
      currency,
      paymentDate,
      paymentMethod,
      reference,
      idempotencyKey,
    } = parsed.data;

    const authResult = await verifyWorkspaceMember(req, requestedCompanyId);
    if (!authResult.ok) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { actor } = authResult;

    const { db } = initializeAdminApp();
    if (!db) {
      return NextResponse.json({ error: 'Server database unavailable.' }, { status: 503 });
    }

    const colName =
      documentType === 'invoice'
        ? 'invoices'
        : documentType === 'quote'
          ? 'quotes'
          : 'estimates';
    const docRef = db
      .collection('companies')
      .doc(actor.companyId)
      .collection(colName)
      .doc(documentId);

    const decimalsForHash = getCurrencyDecimals(currency);
    const requestPayloadHash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          documentType,
          documentId,
          milestoneId: milestoneId || null,
          amount: roundCurrency(amount, decimalsForHash),
          currency: currency.toUpperCase(),
        })
      )
      .digest('hex');

    const idempotencyRef = idempotencyKey
      ? db
          .collection('payment_idempotency')
          .doc(
            `${actor.companyId}_${crypto
              .createHash('sha256')
              .update(idempotencyKey)
              .digest('hex')}`
          )
      : null;

    const txResult = await db.runTransaction(async (tx) => {
      // Read ALL required documents before any writes (Firestore transaction requirement)
      const [docSnap, idemSnap] = await Promise.all([
        tx.get(docRef),
        idempotencyRef ? tx.get(idempotencyRef) : Promise.resolve(null),
      ]);

      if (idemSnap && idemSnap.exists) {
        const idemData = idemSnap.data()!;
        if (idemData.payloadHash !== requestPayloadHash) {
          return {
            ok: false as const,
            status: 409,
            code: 'IDEMPOTENCY_CONFLICT',
            error: 'Idempotency key was already used with different payment parameters.',
          };
        }
        return {
          ok: true as const,
          deduplicated: true,
          paymentId: idemData.paymentId as string,
          amountPaid: idemData.amountPaid as number,
          paymentSchedule: idemData.paymentSchedule || null,
        };
      }

      if (!docSnap.exists) {
        return { ok: false as const, status: 404, error: 'Document not found in workspace.' };
      }

      const docData = { id: docSnap.id, ...docSnap.data() } as Invoice & Record<string, any>;
      const docCurrency = docData.currency || 'USD';
      const decimals = getCurrencyDecimals(docCurrency);
      const computed = calculateDocumentSummary(docData.lineItems || [], docData.summary, docCurrency);
      const currentPaid = roundCurrency(Number(docData.amountPaid) || 0, decimals);
      const docRemaining = roundCurrency(Math.max(0, computed.grandTotal - currentPaid), decimals);

      let milestoneRemaining: number | undefined;
      const schedule = docData.paymentSchedule;
      if (milestoneId && schedule?.milestones) {
        const target = schedule.milestones.find((m: any) => m.milestoneId === milestoneId);
        if (!target) {
          return { ok: false as const, status: 404, error: 'Milestone not found on this document.' };
        }
        milestoneRemaining = roundCurrency(
          Math.max(0, Number(target.amount) - (Number(target.paidAmount) || 0)),
          decimals
        );
      }

      const validation = validateManualPayment({
        amount,
        currency,
        documentCurrency: docCurrency,
        documentRemaining: docRemaining,
        milestoneRemaining,
      });

      if (!validation.valid) {
        return { ok: false as const, status: 400, error: validation.error, code: validation.code };
      }

      const paymentId = crypto.randomUUID();
      const nowDate = new Date();
      const nowIsoUtc = nowDate.toISOString();
      const nowTs = Timestamp.fromDate(nowDate);
      const cleanAmount = roundCurrency(amount, decimals);
      const nextAmountPaid = roundCurrency(currentPaid + cleanAmount, decimals);

      const paymentRecord: PaymentTransactionRecord = {
        paymentId,
        idempotencyKey: idempotencyKey || null,
        companyId: actor.companyId,
        documentType,
        documentId,
        documentNumber: docData.invoiceNumber || docData.estimateNumber || documentId,
        scheduleId: schedule?.scheduleId || null,
        milestoneId: milestoneId || null,
        amount: cleanAmount,
        currency: docCurrency,
        paymentDate,
        paymentMethod,
        reference: reference?.trim() || null,
        recordedBy: {
          uid: actor.uid,
          name: actor.name,
          email: actor.email,
        },
        verificationStatus: 'manual_recorded',
        createdAt: nowTs,
        createdAtUtc: nowIsoUtc,
      };

      tx.set(db.collection('payment_transactions').doc(paymentId), paymentRecord);

      const docPatch: Record<string, any> = {
        amountPaid: nextAmountPaid,
        updatedAt: nowTs,
      };

      if (documentType === 'invoice') {
        const nextStatus =
          nextAmountPaid >= computed.grandTotal && computed.grandTotal > 0
            ? 'paid'
            : nextAmountPaid > 0
              ? 'partially_paid'
              : null;
        if (nextStatus && nextStatus !== docData.status) {
          const lcCheck = validateLifecycleTransition(
            {
              documentType: 'invoice',
              status: docData.status,
              amountPaid: nextAmountPaid,
              grandTotal: computed.grandTotal,
            },
            nextStatus,
            undefined,
            { source: 'payment_ledger' }
          );
          if (lcCheck.allowed) {
            docPatch.status = nextStatus;
          }
        }
      }

      if (schedule && Array.isArray(schedule.milestones)) {
        let remainingToApply = cleanAmount;
        const updatedMilestones = schedule.milestones.map((m: any) => {
          if (milestoneId) {
            if (m.milestoneId !== milestoneId) return m;
            return {
              ...m,
              paidAmount: roundCurrency((Number(m.paidAmount) || 0) + cleanAmount, decimals),
              paymentReferences: [...(m.paymentReferences || []), paymentId],
            };
          }
          // Allocate chronologically if no specific milestoneId was passed
          if (remainingToApply <= 0 || m.status === 'cancelled') return m;
          const mRem = roundCurrency(Math.max(0, Number(m.amount) - (Number(m.paidAmount) || 0)), decimals);
          if (mRem <= 0) return m;
          const apply = roundCurrency(Math.min(mRem, remainingToApply), decimals);
          remainingToApply = roundCurrency(remainingToApply - apply, decimals);
          return {
            ...m,
            paidAmount: roundCurrency((Number(m.paidAmount) || 0) + apply, decimals),
            paymentReferences: [...(m.paymentReferences || []), paymentId],
          };
        });

        const reconciled = reconcilePaymentSchedule({
          schedule: { ...schedule, milestones: updatedMilestones, updatedAt: nowIsoUtc },
          documentTotal: computed.grandTotal,
          currency: docCurrency,
          documentType,
          documentId,
          companyId: actor.companyId,
        });
        docPatch.paymentSchedule = reconciled.schedule;
      }

      const existingAudit = Array.isArray(docData.auditLog)
        ? docData.auditLog
        : docData.auditLog
          ? Object.values(docData.auditLog)
          : [];
      const nextVer = (existingAudit[existingAudit.length - 1]?.version || 0) + 1;
      docPatch.auditLog = [
        ...existingAudit,
        {
          id: crypto.randomUUID(),
          action: 'updated',
          timestamp: nowTs,
          user: { name: actor.name || actor.email || 'User', email: actor.email || null },
          version: nextVer,
          changes: [
            `Recorded ${paymentMethod} payment of ${cleanAmount} ${docCurrency} (Ref: ${reference?.trim() || paymentId})`,
          ],
        },
      ];

      tx.set(docRef, docPatch, { merge: true });

      if (idempotencyRef) {
        tx.set(idempotencyRef, {
          companyId: actor.companyId,
          payloadHash: requestPayloadHash,
          paymentId,
          amountPaid: nextAmountPaid,
          paymentSchedule: docPatch.paymentSchedule || null,
          createdAt: nowTs,
        });
      }

      return {
        ok: true as const,
        deduplicated: false,
        paymentId,
        amountPaid: nextAmountPaid,
        paymentSchedule: docPatch.paymentSchedule || null,
      };
    });

    if (!txResult.ok) {
      return NextResponse.json(
        { error: txResult.error, code: (txResult as any).code },
        { status: txResult.status }
      );
    }

    return NextResponse.json({
      success: true,
      deduplicated: Boolean((txResult as any).deduplicated),
      paymentId: txResult.paymentId,
      amountPaid: txResult.amountPaid,
      paymentSchedule: txResult.paymentSchedule,
    });
  } catch (error: any) {
    console.error('[POST /api/payments/record] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to record payment.' },
      { status: 500 }
    );
  }
}

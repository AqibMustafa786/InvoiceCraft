'use client';

import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import {
  CheckCircle2,
  XCircle,
  MessageSquareWarning,
  Download,
  ShieldCheck,
  Clock,
  AlertTriangle,
  Loader2,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { formatCurrencyAmount, isRtlLanguage } from '@/lib/currencies';
import { downloadDocumentPDF, buildPdfFileName } from '@/lib/pdf-export';
import {
  ApprovalSignaturePad,
  type ApprovalSignatureResult,
} from '@/components/approval-signature-pad';
import { RevisionRequestPanel } from '@/components/revision-request-panel';
import type { PublicApprovalDocument, RevisionCategory } from '@/lib/types';

interface ApprovalApiResponse {
  valid: boolean;
  code?: string | null;
  message?: string | null;
  error?: string | null;
  approval?: {
    status: string;
    documentVersion: number;
    expiresAt: string | null;
    respondedAt: string | null;
    responseComment: string | null;
  };
  document?: PublicApprovalDocument | null;
}

export default function PublicApprovalPage({
  params,
}: {
  params: { token: string };
}) {
  const { toast } = useToast();
  const [data, setData] = useState<ApprovalApiResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [activeAction, setActiveAction] = useState<
    null | 'approve' | 'reject' | 'request_changes'
  >(null);
  const [actorName, setActorName] = useState('');
  const [comment, setComment] = useState('');

  const loadApproval = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/approvals/${encodeURIComponent(params.token)}`, {
        cache: 'no-store',
      });
      const json: ApprovalApiResponse = await res.json();
      setData(json);
      if (json.document?.client?.name) {
        setActorName((prev) => prev || json.document!.client.name);
      }
    } catch {
      setData({
        valid: false,
        error: 'Unable to load this approval link. Please try again.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadApproval();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.token]);

  const handleSubmitResponse = async (
    action: 'approve' | 'reject' | 'request_changes',
    signaturePayload?: ApprovalSignatureResult,
    revisionPayload?: {
      actorName: string;
      revisionComments: Array<{ category: RevisionCategory; message: string }>;
    }
  ) => {
    setIsSubmitting(true);
    try {
      const res = await fetch(
        `/api/approvals/${encodeURIComponent(params.token)}/respond`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            actorName:
              signaturePayload?.clientLegalName ||
              revisionPayload?.actorName ||
              actorName.trim() ||
              undefined,
            comment: comment.trim() || undefined,
            revisionComments: revisionPayload?.revisionComments,
            signature: signaturePayload,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Could not submit response.');
      }

      toast({
        title:
          action === 'approve'
            ? 'Document Electronically Signed & Approved'
            : action === 'reject'
              ? 'Document Declined'
              : 'Revision Request Sent',
        description: 'Your response has been recorded securely and the sender has been notified.',
      });
      setActiveAction(null);
      setComment('');
      await loadApproval();
    } catch (err: any) {
      toast({
        title: 'Submission Failed',
        description: err?.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!data?.document) return;
    setIsDownloading(true);
    try {
      const doc = data.document;
      const pdfDoc: any = {
        ...doc,
        estimateDate: doc.estimateDate ? new Date(doc.estimateDate) : new Date(),
        validUntilDate: doc.validUntilDate ? new Date(doc.validUntilDate) : new Date(),
      };
      const label = doc.documentType === 'quote' ? 'Quote' : 'Estimate';
      const fileName = buildPdfFileName(doc.estimateNumber, doc.client?.name, label);
      await downloadDocumentPDF(pdfDoc, fileName, doc.language || 'en', 'free');
    } finally {
      setIsDownloading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Verifying secure approval link...</p>
      </div>
    );
  }

  const doc = data?.document;
  const approval = data?.approval;
  const isValid = Boolean(data?.valid);
  const status = approval?.status || 'invalid';

  if (!doc) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border bg-card p-8 text-center shadow-sm space-y-4">
          <div className="mx-auto h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center">
            <AlertTriangle className="h-6 w-6 text-destructive" />
          </div>
          <h1 className="text-lg font-bold">Approval Link Unavailable</h1>
          <p className="text-sm text-muted-foreground">
            {data?.message || data?.error || 'This link is invalid, expired, or has been revoked.'}
          </p>
        </div>
      </div>
    );
  }

  const rtl = isRtlLanguage(doc.language);
  const fmt = (val: number) => formatCurrencyAmount(val, doc.currency);
  const docLabel = doc.documentType === 'quote' ? 'Quote' : 'Estimate';

  return (
    <div className="min-h-screen bg-muted/30 py-8 px-4">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Top Security & Status Action Bar */}
        <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-bold">
                  {doc.business.name} — {docLabel} #{doc.estimateNumber}
                </h1>
                <Badge variant="outline" className="text-[11px] capitalize">
                  {status.replace('_', ' ')}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5">
                <Clock className="h-3 w-3" />
                {approval?.expiresAt
                  ? `Valid until ${format(new Date(approval.expiresAt), 'MMM d, yyyy')} · Version ${approval.documentVersion}`
                  : `Version ${approval?.documentVersion || 1}`}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDownloadPdf}
            disabled={isDownloading}
            className="rounded-full shrink-0"
          >
            {isDownloading ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5 mr-1.5" />
            )}
            Download PDF
          </Button>
        </div>

        {/* Status Banner (if already resolved or invalidated) */}
        {!isValid && (
          <div
            className={`rounded-2xl border p-4 flex items-start gap-3 ${
              status === 'approved'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                : status === 'rejected'
                  ? 'border-destructive/30 bg-destructive/10 text-destructive'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
            }`}
          >
            {status === 'approved' ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
            ) : status === 'rejected' ? (
              <XCircle className="h-5 w-5 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                {status === 'approved'
                  ? 'This document has been approved.'
                  : status === 'rejected'
                    ? 'This document has been declined.'
                    : status === 'revision_requested'
                      ? 'Changes have been requested on this document.'
                      : 'Action unavailable on this link'}
              </p>
              {data?.message && <p className="text-xs opacity-90">{data.message}</p>}
              {approval?.responseComment && (
                <p className="text-xs mt-1 italic">Note: &ldquo;{approval.responseComment}&rdquo;</p>
              )}
            </div>
          </div>
        )}

        {/* Sanitized Client-Facing Document Card */}
        <div
          dir={rtl ? 'rtl' : 'ltr'}
          className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden"
        >
          {/* Header */}
          <div className="p-6 sm:p-8 border-b border-border/70 flex flex-col sm:flex-row justify-between gap-6">
            <div className="space-y-1.5">
              {doc.business.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={doc.business.logoUrl}
                  alt={doc.business.name}
                  className="h-12 w-auto object-contain mb-2"
                />
              ) : (
                <div className="inline-flex items-center gap-2 mb-1">
                  <FileText className="h-5 w-5 text-primary" />
                  <span className="text-xl font-bold">{doc.business.name}</span>
                </div>
              )}
              <p className="text-xs text-muted-foreground whitespace-pre-line">
                {doc.business.address}
              </p>
              {doc.business.email && (
                <p className="text-xs text-muted-foreground">{doc.business.email}</p>
              )}
              {doc.business.phone && (
                <p className="text-xs text-muted-foreground">{doc.business.phone}</p>
              )}
              {doc.business.taxId && (
                <p className="text-xs font-medium text-muted-foreground">
                  Tax ID: {doc.business.taxId}
                </p>
              )}
            </div>

            <div className={rtl ? 'sm:text-left space-y-1' : 'sm:text-right space-y-1'}>
              <p className="text-2xl font-extrabold uppercase tracking-tight text-primary">
                {docLabel}
              </p>
              <p className="text-sm font-mono font-semibold">#{doc.estimateNumber}</p>
              {doc.estimateDate && (
                <p className="text-xs text-muted-foreground">
                  Issued: {format(new Date(doc.estimateDate), 'MMM d, yyyy')}
                </p>
              )}
              {doc.validUntilDate && (
                <p className="text-xs text-muted-foreground">
                  Valid Until: {format(new Date(doc.validUntilDate), 'MMM d, yyyy')}
                </p>
              )}
            </div>
          </div>

          {/* Client & Project Details */}
          <div className="p-6 sm:p-8 border-b border-border/70 grid grid-cols-1 sm:grid-cols-2 gap-6 bg-muted/20">
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Prepared For
              </p>
              <p className="text-sm font-semibold">{doc.client.name}</p>
              {doc.client.companyName && (
                <p className="text-xs text-muted-foreground">{doc.client.companyName}</p>
              )}
              <p className="text-xs text-muted-foreground whitespace-pre-line">
                {doc.client.address}
              </p>
              {doc.client.email && (
                <p className="text-xs text-muted-foreground">{doc.client.email}</p>
              )}
              {doc.client.taxId && (
                <p className="text-xs font-medium text-muted-foreground">
                  Tax ID: {doc.client.taxId}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Project &amp; Reference
              </p>
              <p className="text-sm font-semibold">{doc.projectTitle || '—'}</p>
              {doc.referenceNumber && (
                <p className="text-xs text-muted-foreground">Ref: {doc.referenceNumber}</p>
              )}
              <p className="text-xs text-muted-foreground">Currency: {doc.currency}</p>
            </div>
          </div>

          {/* Line Items */}
          <div className="p-6 sm:p-8 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                  <th className="py-2.5 text-start font-semibold">Item</th>
                  <th className="py-2.5 text-center font-semibold w-20">Qty</th>
                  <th className="py-2.5 text-end font-semibold w-32">Unit Price</th>
                  <th className="py-2.5 text-end font-semibold w-32">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {doc.lineItems.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3.5 pe-4">
                      <p className="font-semibold">{item.name}</p>
                      {item.description && (
                        <p className="text-xs text-muted-foreground mt-0.5 whitespace-pre-line">
                          {item.description}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 text-center tabular-nums">{item.quantity}</td>
                    <td className="py-3.5 text-end tabular-nums">{fmt(item.unitPrice)}</td>
                    <td className="py-3.5 text-end font-medium tabular-nums">
                      {fmt(item.quantity * item.unitPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals Breakdown */}
            <div className="mt-6 flex justify-end">
              <div className="w-full sm:w-80 space-y-2 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{fmt(doc.summary.subtotal)}</span>
                </div>

                {doc.summary.taxBreakdown && doc.summary.taxBreakdown.length > 0 ? (
                  doc.summary.taxBreakdown.map((tb) => (
                    <div key={tb.id} className="flex justify-between text-muted-foreground">
                      <span>
                        {tb.name} ({tb.rate}%)
                        {doc.summary.taxMode === 'inclusive' ? ' Incl.' : ''}
                      </span>
                      <span className="tabular-nums">{fmt(tb.amount)}</span>
                    </div>
                  ))
                ) : doc.summary.taxAmount > 0 ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      {doc.summary.taxLabel || 'Tax'} ({doc.summary.taxPercentage}%)
                      {doc.summary.taxMode === 'inclusive' ? ' Incl.' : ''}
                    </span>
                    <span className="tabular-nums">{fmt(doc.summary.taxAmount)}</span>
                  </div>
                ) : null}

                {doc.summary.discount > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      Discount
                      {doc.summary.discountType === 'percentage'
                        ? ` (${doc.summary.discountValue}%)`
                        : ''}
                    </span>
                    <span className="tabular-nums">-{fmt(doc.summary.discount)}</span>
                  </div>
                )}

                {doc.summary.shippingCost > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Shipping</span>
                    <span className="tabular-nums">{fmt(doc.summary.shippingCost)}</span>
                  </div>
                )}

                <div className="flex justify-between pt-3 border-t border-border text-base font-bold">
                  <span>Grand Total</span>
                  <span className="tabular-nums text-primary">
                    {fmt(doc.summary.grandTotal)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Payment Schedule (Deposits & Milestones) */}
          {doc.paymentSchedule && doc.paymentSchedule.milestones?.length > 0 && (
            <div className="px-6 sm:px-8 pb-6 sm:pb-8">
              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Payment Schedule ({doc.paymentSchedule.scheduleType})
                  </p>
                  <span className="text-xs font-semibold tabular-nums">
                    Scheduled: {fmt(doc.paymentSchedule.scheduledAmount)} · Remaining: {fmt(doc.paymentSchedule.remainingAmount)}
                  </span>
                </div>
                <div className="divide-y divide-border/60 text-xs">
                  {doc.paymentSchedule.milestones.map((ms) => (
                    <div key={ms.milestoneId} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {ms.title}
                          {ms.percentage !== undefined ? ` (${ms.percentage}%)` : ''}
                        </p>
                        {ms.dueDate && (
                          <p className="text-[11px] text-muted-foreground">Due: {ms.dueDate}</p>
                        )}
                      </div>
                      <div className="text-end shrink-0">
                        <p className="font-semibold tabular-nums">{fmt(ms.amount)}</p>
                        <p className="text-[10px] uppercase text-muted-foreground">
                          {ms.status.replace('_', ' ')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Terms & Conditions */}
          {doc.termsAndConditions && (
            <div className="px-6 sm:px-8 pb-6 sm:pb-8">
              <div className="rounded-xl bg-muted/40 border border-border/60 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Terms &amp; Conditions
                </p>
                <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">
                  {doc.termsAndConditions}
                </p>
              </div>
            </div>
          )}

          {/* Signed Electronic Signature Certificate (Visible once signed) */}
          {doc.clientSignature && (
            <div className="px-6 sm:px-8 pb-6 sm:pb-8">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Electronically Signed ({doc.clientSignature.method === 'typed' ? 'Typed' : 'Drawn'})
                  </p>
                  <p className="text-sm font-bold">{doc.clientSignature.signerName}</p>
                  {doc.clientSignature.signedAtUtc && (
                    <p className="text-xs text-muted-foreground">
                      Signed UTC: {doc.clientSignature.signedAtUtc}
                    </p>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Document #{doc.estimateNumber}
                    {doc.clientSignature.documentVersion ? ` · Version ${doc.clientSignature.documentVersion}` : ''}
                    {doc.clientSignature.consentVersion ? ` · Consent ${doc.clientSignature.consentVersion}` : ''}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-white p-3 min-w-[180px] flex items-center justify-center">
                  {doc.clientSignature.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={doc.clientSignature.image}
                      alt="Client Electronic Signature"
                      className="max-h-14 w-auto object-contain"
                    />
                  ) : doc.clientSignature.typedText ? (
                    <span className="font-serif italic text-2xl text-zinc-900">
                      {doc.clientSignature.typedText}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Client Decision Panel (only when approval request is valid & active) */}
        {isValid && (
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold">Your Response</h2>
              <p className="text-xs text-muted-foreground">
                Approve &amp; electronically sign this {docLabel.toLowerCase()}, request revisions, or decline it securely.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() =>
                  setActiveAction(activeAction === 'approve' ? null : 'approve')
                }
                className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <CheckCircle2 className="h-4 w-4 mr-1.5" />
                Approve &amp; Sign {docLabel}
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() =>
                  setActiveAction(
                    activeAction === 'request_changes' ? null : 'request_changes'
                  )
                }
                className="rounded-full"
              >
                <MessageSquareWarning className="h-4 w-4 mr-1.5" />
                Request Changes
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() =>
                  setActiveAction(activeAction === 'reject' ? null : 'reject')
                }
                className="rounded-full text-destructive border-destructive/30 hover:bg-destructive/10"
              >
                <XCircle className="h-4 w-4 mr-1.5" />
                Reject {docLabel}
              </Button>
            </div>

            {activeAction === 'approve' && (
              <ApprovalSignaturePad
                defaultName={actorName || doc.client.name}
                docLabel={docLabel}
                isSubmitting={isSubmitting}
                onSubmitSignature={(sig) => handleSubmitResponse('approve', sig)}
                onCancel={() => setActiveAction(null)}
              />
            )}

            {activeAction === 'request_changes' && (
              <RevisionRequestPanel
                defaultName={actorName || doc.client.name}
                docLabel={docLabel}
                isSubmitting={isSubmitting}
                onSubmitRevision={(rev) =>
                  handleSubmitResponse('request_changes', undefined, rev)
                }
                onCancel={() => setActiveAction(null)}
              />
            )}

            {activeAction === 'reject' && (
              <div className="space-y-3 pt-2 border-t border-border">
                <div className="space-y-1.5 max-w-sm">
                  <Label htmlFor="approverName" className="text-xs">
                    Your Name
                  </Label>
                  <Input
                    id="approverName"
                    value={actorName}
                    onChange={(e) => setActorName(e.target.value)}
                    placeholder="Enter your full name"
                    className="h-9 text-xs"
                  />
                </div>
                <Label htmlFor="responseComment" className="text-xs">
                  Reason for declining (Optional)
                </Label>
                <Textarea
                  id="responseComment"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Optional note for the sender..."
                  className="text-xs min-h-[80px]"
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    disabled={isSubmitting}
                    variant="destructive"
                    onClick={() => handleSubmitResponse('reject')}
                    className="rounded-full"
                  >
                    {isSubmitting && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                    Confirm Reject {docLabel}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={isSubmitting}
                    onClick={() => setActiveAction(null)}
                    className="rounded-full"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

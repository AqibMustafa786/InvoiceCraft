'use client';

import React, { useMemo } from 'react';
import { ShieldAlert, CheckCircle2, Info, ExternalLink, AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { evaluateDocumentCompliance } from '@/lib/compliance/rule-engine';
import {
  PAKISTAN_AUTHORITY_LABELS,
  type PakistanRegistrationStatus,
  type PakistanSupplyType,
  type PakistanTaxJurisdiction,
} from '@/lib/compliance/modules/pakistan/pakistan-sources';
import {
  extractPakistanContext,
  type PakistanDocumentContext,
} from '@/lib/compliance/modules/pakistan/pakistan-rules';

interface PakistanCompliancePanelProps {
  document: Record<string, any>;
  onUpdateContext: (next: PakistanDocumentContext) => void;
}

export function PakistanCompliancePanel({
  document,
  onUpdateContext,
}: PakistanCompliancePanelProps) {
  const ctx = extractPakistanContext(document);
  const authority = PAKISTAN_AUTHORITY_LABELS[ctx.jurisdiction];

  const evaluation = useMemo(
    () =>
      evaluateDocumentCompliance({
        documentType: 'invoice',
        document,
        countryCode: 'PK',
      }),
    [document]
  );

  return (
    <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold flex items-center gap-1.5">
            Pakistan Tax &amp; FBR Compliance Profile
            <Badge variant={evaluation.valid ? 'secondary' : 'destructive'} className="text-[10px]">
              {evaluation.valid ? 'No Mandatory Errors' : `${evaluation.summary.errors} Required Issue(s)`}
            </Badge>
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {authority.authority} — {authority.scope}
          </p>
        </div>
        <a
          href="https://www.fbr.gov.pk/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline shrink-0"
        >
          FBR Official Portal <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label className="text-[11px]">Tax Jurisdiction / Authority</Label>
          <Select
            value={ctx.jurisdiction}
            onValueChange={(val) =>
              onUpdateContext({ ...ctx, jurisdiction: val as PakistanTaxJurisdiction })
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="PK-UNSPECIFIED">Select Jurisdiction...</SelectItem>
              <SelectItem value="PK-FED">Federal — FBR (Goods)</SelectItem>
              <SelectItem value="PK-PB">Punjab — PRA (Services)</SelectItem>
              <SelectItem value="PK-SD">Sindh — SRB (Services)</SelectItem>
              <SelectItem value="PK-KP">Khyber Pakhtunkhwa — KPRA</SelectItem>
              <SelectItem value="PK-BA">Balochistan — BRA</SelectItem>
              <SelectItem value="PK-ICT">Islamabad ICT — FBR (Services)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-[11px]">Supply Classification</Label>
          <Select
            value={ctx.supplyType}
            onValueChange={(val) =>
              onUpdateContext({ ...ctx, supplyType: val as PakistanSupplyType })
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="goods">Taxable Goods</SelectItem>
              <SelectItem value="services">Taxable Services</SelectItem>
              <SelectItem value="mixed">Mixed (Goods &amp; Services)</SelectItem>
              <SelectItem value="exempt_or_zero_rated">Exempt / Zero-Rated</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-[11px]">Supplier Tax Registration</Label>
          <Select
            value={ctx.registrationStatus}
            onValueChange={(val) =>
              onUpdateContext({ ...ctx, registrationStatus: val as PakistanRegistrationStatus })
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unregistered">Unregistered</SelectItem>
              <SelectItem value="registered">Sales Tax Registered (NTN/STRN)</SelectItem>
              <SelectItem value="exempt">Exempt Entity</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {evaluation.issues.length === 0 ? (
        <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          All configured Pakistan compliance checks passed for this document.
        </div>
      ) : (
        <div className="space-y-2">
          {evaluation.issues.map((issue) => (
            <div
              key={issue.ruleId}
              className="rounded-lg border border-border bg-background p-2.5 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold flex items-center gap-1.5">
                  {issue.severity === 'error' ? (
                    <ShieldAlert className="h-3.5 w-3.5 text-destructive shrink-0" />
                  ) : issue.severity === 'warning' ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  ) : (
                    <Info className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                  )}
                  {issue.title}
                </span>
                <Badge
                  variant={issue.classification === 'verified_legal' ? 'destructive' : 'outline'}
                  className="text-[10px] h-4 px-1.5"
                >
                  {issue.classification === 'verified_legal'
                    ? 'Legally Required (FBR)'
                    : issue.classification === 'user_configured'
                    ? 'User Configured'
                    : 'Recommended Practice'}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">{issue.message}</p>
              <p className="text-[10px] text-muted-foreground/80">
                Source: {issue.sourceReference} · Effective: {evaluation.effectiveDateUsed.slice(0, 10)}
              </p>
            </div>
          ))}
        </div>
      )}

      <p className="text-[10px] text-muted-foreground">
        Note: Automated checks assist document preparation and do not verify active FBR ATL status or constitute legal tax certification.
      </p>
    </div>
  );
}

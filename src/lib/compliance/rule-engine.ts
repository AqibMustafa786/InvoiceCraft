import crypto from 'node:crypto';
import type {
  ComplianceDocumentType,
  ComplianceOverride,
  ComplianceProfile,
  ComplianceRule,
  ComplianceValidationIssue,
  ComplianceValidationResult,
  EffectiveDateSource,
  EvaluatedRuleMetadata,
} from '@/lib/compliance/compliance-types';
import { resolveComplianceProfile } from '@/lib/compliance/compliance-registry';

/**
 * Separates legal classification, severity, and override policy:
 * - `verified_legal` rules can NEVER be bypassed via ordinary override regardless of severity.
 * - Non-legal rules (`business_best_practice`, `user_configured`) may be overridden only if explicitly marked `overridable: true`.
 */
export function isRuleOverridable(rule: Pick<ComplianceRule, 'classification' | 'overridable'>): boolean {
  if (rule.classification === 'verified_legal') return false;
  return Boolean(rule.overridable);
}

/**
 * Resolves the authoritative issuance/effective date for compliance profile selection.
 * Distinguishes actual issuance/evaluation timestamp (`issuedAt` / `createdAt`) from
 * potentially future-dated commercial dates (`invoiceDate` / `estimateDate`).
 */
export function resolveDocumentEffectiveDate(
  document: Record<string, any>,
  triggerEvent?: string,
  fallbackNowIso?: string
): { effectiveDateUsed: string; effectiveDateSource: EffectiveDateSource } {
  const candidates: Array<{ source: EffectiveDateSource; value: unknown }> =
    triggerEvent === 'approved'
      ? [
          { source: 'approvedAt', value: document?.approvedAt },
          { source: 'sentAt', value: document?.sentAt },
          { source: 'issuedAt', value: document?.issuedAt },
        ]
      : triggerEvent === 'converted'
      ? [
          { source: 'convertedAt', value: document?.convertedAt },
          { source: 'approvedAt', value: document?.approvedAt },
          { source: 'issuedAt', value: document?.issuedAt },
        ]
      : triggerEvent === 'issued' || triggerEvent === 'sent'
      ? [
          { source: 'sentAt', value: document?.sentAt },
          { source: 'issuedAt', value: document?.issuedAt },
        ]
      : [
          { source: 'issuedAt', value: document?.issuedAt },
          { source: 'sentAt', value: document?.sentAt },
        ];

  for (const c of candidates) {
    if (!c.value) continue;
    const parsed =
      c.value && typeof (c.value as any)?.toDate === 'function'
        ? (c.value as any).toDate()
        : new Date(c.value as any);
    if (!Number.isNaN(parsed.getTime())) {
      return { effectiveDateUsed: parsed.toISOString(), effectiveDateSource: c.source };
    }
  }
  return {
    effectiveDateUsed: fallbackNowIso || new Date().toISOString(),
    effectiveDateSource: 'fallback_now',
  };
}

function canonicalizeValue(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof (val as any)?.toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  if (typeof val === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      const v = (val as Record<string, unknown>)[k];
      if (v !== undefined) sorted[k] = canonicalizeValue(v);
    }
    return sorted;
  }
  return val;
}

export function computeComplianceContentHash(document: Record<string, any>): string {
  const canonical = canonicalizeValue({
    documentType: document.documentType || null,
    invoiceNumber: document.invoiceNumber || null,
    estimateNumber: document.estimateNumber || null,
    policyNumber: document.policyNumber || null,
    currency: document.currency || null,
    business: {
      name: document.business?.name || null,
      taxId: document.business?.taxId || null,
      address: document.business?.address || null,
    },
    client: {
      name: document.client?.name || null,
      taxId: document.client?.taxId || null,
      email: document.client?.email || null,
    },
    summary: document.summary || null,
    localization: document.localization || null,
    complianceContext: document.complianceContext || null,
  });
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function evaluateDocumentCompliance(params: {
  documentType: ComplianceDocumentType;
  document: Record<string, any>;
  countryCode?: string | null;
  asOfDate?: Date | string | null;
  fallbackNowIso?: string;
  triggerEvent?: string;
  profileVersion?: string | null;
  activeOverrides?: Pick<ComplianceOverride, 'ruleId'>[];
  customProfiles?: ComplianceProfile[];
}): ComplianceValidationResult & {
  effectiveDateUsed: string;
  effectiveDateSource: EffectiveDateSource;
  evaluatedRules: EvaluatedRuleMetadata[];
} {
  const countryCode =
    params.countryCode ||
    params.document?.localization?.countryCode ||
    'INTL';

  const resolvedDate = params.asOfDate
    ? {
        effectiveDateUsed: new Date(params.asOfDate).toISOString(),
        effectiveDateSource: 'explicit_asOfDate' as const,
      }
    : resolveDocumentEffectiveDate(params.document, params.triggerEvent, params.fallbackNowIso);
  const { effectiveDateUsed, effectiveDateSource } = resolvedDate;

  const profile = resolveComplianceProfile({
    countryCode,
    asOfDate: effectiveDateUsed,
    profileVersion: params.profileVersion,
    customProfiles: params.customProfiles,
  });

  const overriddenRuleIds = new Set(
    (params.activeOverrides || []).map((o) => o.ruleId)
  );

  const applicableRules = profile.rules.filter((rule) =>
    rule.documentTypes.includes(params.documentType)
  );

  const issues: ComplianceValidationIssue[] = [];
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  let overriddenWarnings = 0;

  for (const rule of applicableRules) {
    const outcome = rule.evaluate({
      documentType: params.documentType,
      document: params.document || {},
      countryCode: profile.countryCode,
      jurisdiction: profile.jurisdiction,
      profileVersion: profile.profileVersion,
    });

    if (outcome.passed) continue;

    const canOverride = isRuleOverridable(rule);
    const isOverridden = canOverride && overriddenRuleIds.has(rule.ruleId);

    if (rule.severity === 'error') errors += 1;
    else if (rule.severity === 'warning') {
      if (isOverridden) overriddenWarnings += 1;
      else warnings += 1;
    } else if (rule.severity === 'info') infos += 1;

    issues.push({
      ruleId: rule.ruleId,
      title: rule.title,
      message: outcome.message || rule.description,
      category: rule.category,
      severity: rule.severity,
      classification: rule.classification,
      overridable: canOverride,
      overridden: isOverridden,
      fieldPath: outcome.fieldPath,
      sourceReference: rule.sourceReference,
    });
  }

  return {
    valid: errors === 0,
    legalCertificationClaimed: false,
    profileId: profile.profileId,
    profileVersion: profile.profileVersion,
    effectiveDateUsed,
    effectiveDateSource,
    countryCode: profile.countryCode,
    jurisdiction: profile.jurisdiction,
    documentType: params.documentType,
    evaluatedAt: new Date().toISOString(),
    evaluatedRuleIds: applicableRules.map((r) => r.ruleId),
    evaluatedRules: applicableRules.map((r) => ({
      ruleId: r.ruleId,
      ruleVersion: r.ruleVersion || '1.0.0',
      title: r.title,
      classification: r.classification,
      severity: r.severity,
      sourceReference: r.sourceReference,
    })),
    issues,
    summary: {
      errors,
      warnings,
      infos,
      overriddenWarnings,
    },
  };
}

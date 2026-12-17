import crypto from 'node:crypto';
import type {
  ComplianceDocumentType,
  ComplianceOverride,
  ComplianceProfile,
  ComplianceRule,
  ComplianceValidationIssue,
  ComplianceValidationResult,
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
  triggerEvent?: string
): string {
  let candidate: unknown;
  if (triggerEvent === 'approved') {
    candidate = document?.approvedAt || document?.sentAt || document?.issuedAt;
  } else if (triggerEvent === 'converted') {
    candidate = document?.convertedAt || document?.approvedAt || document?.issuedAt;
  } else if (triggerEvent === 'issued' || triggerEvent === 'sent') {
    candidate = document?.sentAt || document?.issuedAt;
  } else {
    // Draft/ad-hoc validation uses actual issuance timestamp only if already issued; otherwise current date
    candidate = document?.issuedAt || document?.sentAt;
  }

  if (candidate) {
    const parsed = candidate && typeof (candidate as any)?.toDate === 'function'
      ? (candidate as any).toDate()
      : new Date(candidate as any);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date().toISOString();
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
  });
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function evaluateDocumentCompliance(params: {
  documentType: ComplianceDocumentType;
  document: Record<string, any>;
  countryCode?: string | null;
  asOfDate?: Date | string | null;
  triggerEvent?: string;
  profileVersion?: string | null;
  activeOverrides?: Pick<ComplianceOverride, 'ruleId'>[];
  customProfiles?: ComplianceProfile[];
}): ComplianceValidationResult & {
  effectiveDateUsed: string;
  evaluatedRules: EvaluatedRuleMetadata[];
} {
  const countryCode =
    params.countryCode ||
    params.document?.localization?.countryCode ||
    'INTL';

  const effectiveDateUsed = params.asOfDate
    ? new Date(params.asOfDate).toISOString()
    : resolveDocumentEffectiveDate(params.document, params.triggerEvent);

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

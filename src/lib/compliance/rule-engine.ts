import crypto from 'node:crypto';
import type {
  ComplianceDocumentType,
  ComplianceOverride,
  ComplianceProfile,
  ComplianceValidationIssue,
  ComplianceValidationResult,
} from '@/lib/compliance/compliance-types';
import { resolveComplianceProfile } from '@/lib/compliance/compliance-registry';

export function computeComplianceContentHash(document: Record<string, any>): string {
  const canonical = {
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
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function evaluateDocumentCompliance(params: {
  documentType: ComplianceDocumentType;
  document: Record<string, any>;
  countryCode?: string | null;
  asOfDate?: Date | string | null;
  profileVersion?: string | null;
  activeOverrides?: Pick<ComplianceOverride, 'ruleId'>[];
  customProfiles?: ComplianceProfile[];
}): ComplianceValidationResult {
  const countryCode =
    params.countryCode ||
    params.document?.localization?.countryCode ||
    'INTL';

  const profile = resolveComplianceProfile({
    countryCode,
    asOfDate: params.asOfDate,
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

    // Verified legal rules or non-overridable rules can NEVER be bypassed by an ordinary override
    const canOverride =
      rule.overridable &&
      rule.severity === 'warning' &&
      rule.classification !== 'verified_legal';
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
    countryCode: profile.countryCode,
    jurisdiction: profile.jurisdiction,
    documentType: params.documentType,
    evaluatedAt: new Date().toISOString(),
    evaluatedRuleIds: applicableRules.map((r) => r.ruleId),
    issues,
    summary: {
      errors,
      warnings,
      infos,
      overriddenWarnings,
    },
  };
}

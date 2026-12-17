export type ComplianceDocumentType = 'invoice' | 'estimate' | 'quote' | 'insurance';

export type ComplianceSeverity = 'error' | 'warning' | 'info';

export type ComplianceRuleClassification =
  | 'verified_legal'
  | 'business_best_practice'
  | 'user_configured';

export type ComplianceRuleCategory =
  | 'required_document_fields'
  | 'business_registration'
  | 'tax_registration'
  | 'client_information'
  | 'document_numbering'
  | 'currency_formatting'
  | 'required_disclosures';

export type ComplianceProfileStatus = 'active' | 'deprecated';

export type ComplianceSnapshotTrigger =
  | 'issued'
  | 'sent'
  | 'approved'
  | 'converted'
  | 'version_committed'
  | 'version_restored';

export type EffectiveDateSource =
  | 'explicit_asOfDate'
  | 'approvedAt'
  | 'convertedAt'
  | 'sentAt'
  | 'issuedAt'
  | 'fallback_now';

export const COMPLIANCE_SNAPSHOT_TRIGGERS: readonly ComplianceSnapshotTrigger[] = [
  'issued',
  'sent',
  'approved',
  'converted',
  'version_committed',
  'version_restored',
] as const;

export interface ComplianceEvaluationContext {
  documentType: ComplianceDocumentType;
  document: Record<string, any>;
  countryCode: string;
  jurisdiction: string;
  profileVersion: string;
}

export interface ComplianceRuleOutcome {
  passed: boolean;
  message?: string;
  fieldPath?: string;
}

export interface ComplianceRule {
  ruleId: string;
  ruleVersion?: string;
  title: string;
  description: string;
  category: ComplianceRuleCategory;
  severity: ComplianceSeverity;
  classification: ComplianceRuleClassification;
  documentTypes: ComplianceDocumentType[];
  sourceReference: string;
  lastVerifiedAt: string;
  overridable: boolean;
  evaluate: (ctx: ComplianceEvaluationContext) => ComplianceRuleOutcome;
}

export interface ComplianceProfile {
  profileId: string;
  countryCode: string;
  jurisdiction: string;
  profileVersion: string;
  effectiveFrom: string;
  effectiveTo?: string;
  status: ComplianceProfileStatus;
  applicableDocumentTypes: ComplianceDocumentType[];
  sourceName: string;
  sourceUrl?: string;
  lastVerifiedAt: string;
  limitations: string;
  rules: ComplianceRule[];
}

export interface ComplianceValidationIssue {
  ruleId: string;
  title: string;
  message: string;
  category: ComplianceRuleCategory;
  severity: ComplianceSeverity;
  classification: ComplianceRuleClassification;
  overridable: boolean;
  overridden?: boolean;
  fieldPath?: string;
  sourceReference: string;
}

export interface ComplianceValidationResult {
  valid: boolean;
  legalCertificationClaimed: false;
  profileId: string;
  profileVersion: string;
  effectiveDateUsed: string;
  effectiveDateSource: EffectiveDateSource;
  countryCode: string;
  jurisdiction: string;
  documentType: ComplianceDocumentType;
  evaluatedAt: string;
  evaluatedRuleIds: string[];
  issues: ComplianceValidationIssue[];
  summary: {
    errors: number;
    warnings: number;
    infos: number;
    overriddenWarnings: number;
  };
}

export interface EvaluatedRuleMetadata {
  ruleId: string;
  ruleVersion: string;
  title: string;
  classification: ComplianceRuleClassification;
  severity: ComplianceSeverity;
  sourceReference: string;
}

export interface ComplianceSnapshot {
  snapshotId: string;
  documentType: ComplianceDocumentType;
  documentId: string;
  companyId: string;
  profileId: string;
  profileVersion: string;
  effectiveDateUsed: string;
  effectiveDateSource: EffectiveDateSource;
  countryCode: string;
  jurisdiction: string;
  documentVersion: number;
  contentHash: string;
  triggerEvent: ComplianceSnapshotTrigger;
  evaluatedRuleIds: string[];
  evaluatedRules: EvaluatedRuleMetadata[];
  issues: ComplianceValidationIssue[];
  valid: boolean;
  legalCertificationClaimed: false;
  capturedAt: string;
  capturedByUid: string;
}

export interface ComplianceOverride {
  overrideId: string;
  snapshotId?: string;
  documentType: ComplianceDocumentType;
  documentId: string;
  companyId: string;
  ruleId: string;
  originalSeverity: ComplianceSeverity;
  originalMessage: string;
  reason: string;
  actorUid: string;
  actorEmail: string | null;
  idempotencyKey?: string;
  createdAt: string;
}

export interface ComplianceAuditEvent {
  eventId: string;
  eventType:
    | 'validation_run'
    | 'snapshot_captured'
    | 'warning_overridden'
    | 'override_rejected';
  companyId: string;
  documentType: ComplianceDocumentType;
  documentId: string;
  profileId: string;
  profileVersion: string;
  ruleId?: string;
  actorUid: string;
  reason?: string;
  createdAt: string;
}

import { COUNTRY_PRESETS, COUNTRY_PROFILES_VERSION } from '@/lib/localization/country-presets';
import type {
  ComplianceDocumentType,
  ComplianceProfile,
  ComplianceRule,
} from '@/lib/compliance/compliance-types';
import { PAKISTAN_COMPLIANCE_RULES } from '@/lib/compliance/modules/pakistan/pakistan-rules';

const ALL_DOC_TYPES: ComplianceDocumentType[] = ['invoice', 'estimate', 'quote', 'insurance'];

const BASELINE_RULES: ComplianceRule[] = [
  {
    ruleId: 'CORE-NUM-001',
    title: 'Document Number Present',
    description: 'Every commercial document should carry a non-empty document or policy number.',
    category: 'document_numbering',
    severity: 'error',
    classification: 'business_best_practice',
    documentTypes: ALL_DOC_TYPES,
    sourceReference: 'InvoiceCraft Core Accounting Integrity Standard',
    lastVerifiedAt: '2026-12-18',
    overridable: false,
    evaluate: ({ documentType, document }) => {
      const num =
        documentType === 'invoice'
          ? document.invoiceNumber
          : documentType === 'insurance'
          ? document.policyNumber || document.documentNumber
          : document.estimateNumber || document.quoteNumber;
      const ok = typeof num === 'string' && num.trim().length > 0;
      return ok
        ? { passed: true }
        : {
            passed: false,
            message: 'Document number is missing.',
            fieldPath: documentType === 'invoice' ? 'invoiceNumber' : 'estimateNumber',
          };
    },
  },
  {
    ruleId: 'CORE-BIZ-001',
    title: 'Issuer Business Name',
    description: 'The issuing business or agency name should be populated.',
    category: 'business_registration',
    severity: 'error',
    classification: 'business_best_practice',
    documentTypes: ALL_DOC_TYPES,
    sourceReference: 'InvoiceCraft Core Commercial Standard',
    lastVerifiedAt: '2026-12-18',
    overridable: false,
    evaluate: ({ document }) => {
      const name = document.business?.name || document.agency?.name;
      return typeof name === 'string' && name.trim().length > 0
        ? { passed: true }
        : {
            passed: false,
            message: 'Issuing business name is required.',
            fieldPath: 'business.name',
          };
    },
  },
  {
    ruleId: 'CORE-CLI-001',
    title: 'Recipient / Client Name',
    description: 'The recipient client or policyholder name should be specified.',
    category: 'client_information',
    severity: 'error',
    classification: 'business_best_practice',
    documentTypes: ALL_DOC_TYPES,
    sourceReference: 'InvoiceCraft Core Commercial Standard',
    lastVerifiedAt: '2026-12-18',
    overridable: false,
    evaluate: ({ document }) => {
      const name = document.client?.name || document.policyholder?.name;
      return typeof name === 'string' && name.trim().length > 0
        ? { passed: true }
        : {
            passed: false,
            message: 'Client or recipient name is required.',
            fieldPath: 'client.name',
          };
    },
  },
  {
    ruleId: 'CORE-CUR-001',
    title: 'Valid ISO Currency Code',
    description: 'Document should specify a 3-letter ISO 4217 currency code.',
    category: 'currency_formatting',
    severity: 'warning',
    classification: 'business_best_practice',
    documentTypes: ALL_DOC_TYPES,
    sourceReference: 'ISO 4217 Currency Code Standard',
    lastVerifiedAt: '2026-12-18',
    overridable: true,
    evaluate: ({ document }) => {
      const cur = typeof document.currency === 'string' ? document.currency.trim() : '';
      return /^[A-Z]{3}$/.test(cur)
        ? { passed: true }
        : {
            passed: false,
            message: 'Currency code is missing or not a 3-letter ISO code.',
            fieldPath: 'currency',
          };
    },
  },
  {
    ruleId: 'CORE-TAX-001',
    title: 'Seller Tax Registration ID Recommended When Tax Applied',
    description:
      'When tax is charged on a document, including the seller tax registration ID is recommended.',
    category: 'tax_registration',
    severity: 'warning',
    classification: 'business_best_practice',
    documentTypes: ['invoice', 'estimate', 'quote'],
    sourceReference: 'InvoiceCraft Tax Documentation Practice (non-statutory baseline)',
    lastVerifiedAt: '2026-12-18',
    overridable: true,
    evaluate: ({ document }) => {
      const taxAmount = Number(document.summary?.taxAmount || 0);
      if (taxAmount <= 0) return { passed: true };
      const taxId = document.business?.taxId;
      return typeof taxId === 'string' && taxId.trim().length > 0
        ? { passed: true }
        : {
            passed: false,
            message:
              'Tax is applied on this document, but seller Tax ID / VAT / NTN / EIN is not filled in.',
            fieldPath: 'business.taxId',
          };
    },
  },
  {
    ruleId: 'CORE-DIS-001',
    title: 'Payment Terms or Disclosure Note',
    description: 'Including payment terms or commercial disclosures helps prevent client disputes.',
    category: 'required_disclosures',
    severity: 'info',
    classification: 'business_best_practice',
    documentTypes: ['invoice', 'estimate', 'quote'],
    sourceReference: 'InvoiceCraft Commercial Documentation Practice',
    lastVerifiedAt: '2026-12-18',
    overridable: true,
    evaluate: ({ document }) => {
      const terms = document.termsAndConditions;
      return typeof terms === 'string' && terms.trim().length > 0
        ? { passed: true }
        : {
            passed: false,
            message: 'Consider adding Terms & Conditions or payment disclosures.',
            fieldPath: 'termsAndConditions',
          };
    },
  },
];

function buildProfileForCountry(countryCode: string): ComplianceProfile {
  const preset = COUNTRY_PRESETS[countryCode] || COUNTRY_PRESETS.INTL;
  const isPakistan = preset.countryCode === 'PK';
  return {
    profileId: `compliance-${preset.countryCode.toLowerCase()}`,
    countryCode: preset.countryCode,
    jurisdiction: preset.countryName,
    profileVersion: preset.profileVersion || COUNTRY_PROFILES_VERSION,
    effectiveFrom: '2026-01-01T00:00:00.000Z',
    status: 'active',
    applicableDocumentTypes: ALL_DOC_TYPES,
    sourceName: isPakistan
      ? 'FBR (Sales Tax Act, 1990 s.23) & Provincial Services Authorities (PRA/SRB/KPRA/BRA)'
      : 'InvoiceCraft Baseline Compliance Foundation',
    sourceUrl: isPakistan ? 'https://www.fbr.gov.pk/' : undefined,
    lastVerifiedAt: '2026-12-18',
    limitations: isPakistan
      ? 'Verifies FBR Section 23(1) registered invoice particulars and federal/provincial jurisdiction separation. Does not verify active FBR ATL status or apply hardcoded statutory tax/withholding rates.'
      : 'Foundation profile only: validates structural completeness and best-practice disclosures. Does not constitute statutory tax advice or legal compliance certification.',
    rules: isPakistan ? [...BASELINE_RULES, ...PAKISTAN_COMPLIANCE_RULES] : BASELINE_RULES,
  };
}

const COMPLIANCE_PROFILES: ComplianceProfile[] = Object.keys(COUNTRY_PRESETS).map(
  buildProfileForCountry
);

export function getAllComplianceProfiles(): ComplianceProfile[] {
  return COMPLIANCE_PROFILES;
}

export function resolveComplianceProfile(params: {
  countryCode?: string | null;
  asOfDate?: Date | string | null;
  profileVersion?: string | null;
  customProfiles?: ComplianceProfile[];
}): ComplianceProfile {
  const code = (params.countryCode || 'INTL').trim().toUpperCase();
  const pool = params.customProfiles || COMPLIANCE_PROFILES;
  const checkDate = params.asOfDate ? new Date(params.asOfDate).getTime() : Date.now();

  const matches = pool.filter((p) => {
    if (p.countryCode.toUpperCase() !== code) return false;
    if (params.profileVersion && p.profileVersion !== params.profileVersion) return false;
    const fromMs = new Date(p.effectiveFrom).getTime();
    const toMs = p.effectiveTo ? new Date(p.effectiveTo).getTime() : Number.POSITIVE_INFINITY;
    return checkDate >= fromMs && checkDate <= toMs;
  });

  if (matches.length > 0) {
    return matches[0];
  }

  // Fallback to INTL active profile if country unknown or date outside range
  const intl = pool.find((p) => p.countryCode === 'INTL' && p.status === 'active');
  return intl || buildProfileForCountry('INTL');
}

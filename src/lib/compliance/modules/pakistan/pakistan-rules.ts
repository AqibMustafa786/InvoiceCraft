import type { ComplianceRule } from '@/lib/compliance/compliance-types';
import {
  PAKISTAN_OFFICIAL_SOURCES,
  type PakistanRegistrationStatus,
  type PakistanSupplyType,
  type PakistanTaxJurisdiction,
} from '@/lib/compliance/modules/pakistan/pakistan-sources';

export interface PakistanDocumentContext {
  jurisdiction: PakistanTaxJurisdiction;
  supplyType: PakistanSupplyType;
  registrationStatus: PakistanRegistrationStatus;
  buyerType?: 'b2b_registered' | 'unregistered_consumer';
  withholdingApplicable?: boolean;
  withholdingSection?: string;
}

export function extractPakistanContext(doc: Record<string, any>): PakistanDocumentContext {
  const ctx = doc?.complianceContext || {};
  return {
    jurisdiction: (ctx.jurisdiction || 'PK-UNSPECIFIED') as PakistanTaxJurisdiction,
    supplyType: (ctx.supplyType || 'goods') as PakistanSupplyType,
    registrationStatus: (ctx.registrationStatus || 'unregistered') as PakistanRegistrationStatus,
    buyerType: ctx.buyerType || 'unregistered_consumer',
    withholdingApplicable: Boolean(ctx.withholdingApplicable),
    withholdingSection: ctx.withholdingSection || undefined,
  };
}

const PROVINCIAL_SERVICE_JURISDICTIONS = new Set<PakistanTaxJurisdiction>([
  'PK-PB',
  'PK-SD',
  'PK-KP',
  'PK-BA',
]);

export const PAKISTAN_COMPLIANCE_RULES: ComplianceRule[] = [
  {
    ruleId: 'PK-JUR-001',
    ruleVersion: '1.0.0',
    title: 'Select Pakistan Tax Jurisdiction Explicitly',
    description:
      'Federal goods tax (FBR) and provincial services taxes (PRA, SRB, KPRA, BRA) are separate legal regimes. Select the applicable jurisdiction explicitly.',
    category: 'tax_registration',
    severity: 'warning',
    classification: 'business_best_practice',
    documentTypes: ['invoice'],
    sourceReference: 'https://www.fbr.gov.pk/ (Federal vs Provincial Tax Separation)',
    lastVerifiedAt: '2026-12-18',
    overridable: true,
    evaluate: ({ document }) => {
      const { jurisdiction } = extractPakistanContext(document);
      if (jurisdiction !== 'PK-UNSPECIFIED') return { passed: true };
      return {
        passed: false,
        message:
          'Pakistan tax jurisdiction is not selected (Federal FBR vs PRA/SRB/KPRA/BRA). Configure jurisdiction in compliance settings.',
        fieldPath: 'complianceContext.jurisdiction',
      };
    },
  },
  {
    ruleId: 'PK-SEP-001',
    ruleVersion: '1.0.0',
    title: 'Federal Goods vs Provincial Services Regime Separation',
    description:
      'Federal Sales Tax (FBR) applies to goods/ICT services; PRA, SRB, KPRA, and BRA administer provincial sales tax on services.',
    category: 'tax_registration',
    severity: 'warning',
    classification: 'business_best_practice',
    documentTypes: ['invoice'],
    sourceReference: 'Sales Tax Act, 1990 (FBR) & Provincial Sales Tax on Services Acts',
    lastVerifiedAt: '2026-12-18',
    overridable: true,
    evaluate: ({ document }) => {
      const { jurisdiction, supplyType } = extractPakistanContext(document);
      if (jurisdiction === 'PK-FED' && supplyType === 'services') {
        return {
          passed: false,
          message:
            'Supply type is Services under Federal FBR. If services are rendered in Punjab, Sindh, KP, or Balochistan, select PRA, SRB, KPRA, or BRA instead.',
          fieldPath: 'complianceContext.jurisdiction',
        };
      }
      if (PROVINCIAL_SERVICE_JURISDICTIONS.has(jurisdiction) && supplyType === 'goods') {
        return {
          passed: false,
          message:
            'Provincial authorities (PRA/SRB/KPRA/BRA) govern services, not supply of goods. Select Federal (FBR) for taxable goods.',
          fieldPath: 'complianceContext.supplyType',
        };
      }
      return { passed: true };
    },
  },
  {
    ruleId: 'PK-FBR-INV-001',
    ruleVersion: '1.0.0',
    title: 'FBR Section 23(1) Registered Tax Invoice Particulars',
    description:
      'Registered suppliers making taxable supplies under the Sales Tax Act, 1990 must state supplier address, NTN/STRN, serial number, date, description/quantity, value exclusive of tax, sales tax amount, and value inclusive of tax.',
    category: 'required_document_fields',
    severity: 'error',
    classification: 'verified_legal',
    documentTypes: ['invoice'],
    sourceReference: `${PAKISTAN_OFFICIAL_SOURCES.FBR_STA_1990_S23.legislation} — ${PAKISTAN_OFFICIAL_SOURCES.FBR_STA_1990_S23.sectionOrRule} (${PAKISTAN_OFFICIAL_SOURCES.FBR_STA_1990_S23.officialUrl})`,
    lastVerifiedAt: '2026-12-18',
    overridable: false,
    evaluate: ({ documentType, document }) => {
      if (documentType !== 'invoice') return { passed: true };
      const ctx = extractPakistanContext(document);
      if (ctx.registrationStatus !== 'registered') return { passed: true };
      if (ctx.supplyType === 'exempt_or_zero_rated') return { passed: true };
      if (ctx.jurisdiction !== 'PK-FED' && ctx.jurisdiction !== 'PK-ICT') {
        return { passed: true };
      }

      const missing: string[] = [];
      if (!document.business?.address?.trim()) missing.push('Supplier Address');
      if (!document.business?.taxId?.trim()) missing.push('Supplier NTN/STRN');
      if (!document.invoiceNumber?.trim()) missing.push('Serial Invoice Number');
      if (!document.invoiceDate) missing.push('Issue Date');
      if (!Array.isArray(document.lineItems) || document.lineItems.length === 0) {
        missing.push('Line Item Description & Quantity');
      }
      if (document.summary?.subtotal === undefined || document.summary?.grandTotal === undefined) {
        missing.push('Exclusive & Inclusive Tax Totals');
      }

      return missing.length === 0
        ? { passed: true }
        : {
            passed: false,
            message: `Missing Section 23(1) registered tax invoice particulars: ${missing.join(', ')}.`,
            fieldPath: 'business.taxId',
          };
    },
  },
  {
    ruleId: 'PK-FBR-B2B-002',
    ruleVersion: '1.0.0',
    title: 'FBR Section 23(1) B2B Buyer Particulars',
    description:
      'For B2B registered tax invoices, buyer name, address, and buyer NTN/STRN are required for input tax credit eligibility.',
    category: 'client_information',
    severity: 'warning',
    classification: 'verified_legal',
    documentTypes: ['invoice'],
    sourceReference: `${PAKISTAN_OFFICIAL_SOURCES.FBR_STA_1990_S23.legislation} — ${PAKISTAN_OFFICIAL_SOURCES.FBR_STA_1990_S23.sectionOrRule} (${PAKISTAN_OFFICIAL_SOURCES.FBR_STA_1990_S23.officialUrl})`,
    lastVerifiedAt: '2026-12-18',
    overridable: false,
    evaluate: ({ documentType, document }) => {
      if (documentType !== 'invoice') return { passed: true };
      const ctx = extractPakistanContext(document);
      if (ctx.registrationStatus !== 'registered' || ctx.buyerType !== 'b2b_registered') {
        return { passed: true };
      }
      const missing: string[] = [];
      if (!document.client?.address?.trim()) missing.push('Buyer Address');
      if (!document.client?.taxId?.trim()) missing.push('Buyer NTN/STRN');
      return missing.length === 0
        ? { passed: true }
        : {
            passed: false,
            message: `B2B registered supply missing buyer particulars (${missing.join(', ')}) under Section 23(1).`,
            fieldPath: 'client.taxId',
          };
    },
  },
  {
    ruleId: 'PK-FBR-LANG-003',
    ruleVersion: '1.0.0',
    title: 'Sales Tax Invoice Language (English or Urdu)',
    description:
      'Under Section 23(1) of the Sales Tax Act, 1990, a sales tax invoice must be issued in English or Urdu.',
    category: 'required_disclosures',
    severity: 'warning',
    classification: 'verified_legal',
    documentTypes: ['invoice'],
    sourceReference: `${PAKISTAN_OFFICIAL_SOURCES.FBR_STA_1990_S23.legislation} — Section 23(1)`,
    lastVerifiedAt: '2026-12-18',
    overridable: false,
    evaluate: ({ documentType, document }) => {
      if (documentType !== 'invoice') return { passed: true };
      const ctx = extractPakistanContext(document);
      if (ctx.registrationStatus !== 'registered') return { passed: true };
      const lang = (document.localization?.primaryLanguage || document.language || 'en')
        .toLowerCase()
        .split('-')[0];
      return lang === 'en' || lang === 'ur'
        ? { passed: true }
        : {
            passed: false,
            message: `Registered Pakistan tax invoice language ('${lang}') should be English ('en') or Urdu ('ur') per Section 23(1).`,
            fieldPath: 'language',
          };
    },
  },
  {
    ruleId: 'PK-REG-FMT-001',
    ruleVersion: '1.0.0',
    title: 'NTN / STRN Format Check (Non-Statutory Hint)',
    description:
      'Checks basic NTN (7-digit/CNIC) or 13-digit STRN formatting. Format validity alone does NOT verify active FBR ATL or STRN status.',
    category: 'tax_registration',
    severity: 'info',
    classification: 'business_best_practice',
    documentTypes: ['invoice', 'estimate', 'quote', 'insurance'],
    sourceReference: 'FBR Taxpayer Registration Format Guidance (non-ATL verification)',
    lastVerifiedAt: '2026-12-18',
    overridable: true,
    evaluate: ({ document }) => {
      const raw = document.business?.taxId?.trim();
      if (!raw) return { passed: true };
      const digitsOnly = raw.replace(/[^0-9]/g, '');
      const plausible = digitsOnly.length === 7 || digitsOnly.length === 8 || digitsOnly.length === 13;
      return plausible
        ? { passed: true }
        : {
            passed: false,
            message:
              'Supplier Tax ID does not match common 7-digit NTN or 13-digit CNIC/STRN digit length (verify manually on FBR ATL).',
            fieldPath: 'business.taxId',
          };
    },
  },
  {
    ruleId: 'PK-WHT-001',
    ruleVersion: '1.0.0',
    title: 'Withholding Tax Metadata Framework (Informational)',
    description:
      'Records user-configured withholding-tax references when applicable. InvoiceCraft does not automatically deduct statutory withholding taxes.',
    category: 'required_disclosures',
    severity: 'info',
    classification: 'user_configured',
    documentTypes: ['invoice'],
    sourceReference: 'Income Tax Ordinance, 2001 (user-configured metadata only)',
    lastVerifiedAt: '2026-12-18',
    overridable: true,
    evaluate: ({ document }) => {
      const ctx = extractPakistanContext(document);
      if (!ctx.withholdingApplicable || ctx.withholdingSection) return { passed: true };
      return {
        passed: false,
        message:
          'Withholding tax is marked applicable; specify the withholding section/reference in compliance notes.',
        fieldPath: 'complianceContext.withholdingSection',
      };
    },
  },
];

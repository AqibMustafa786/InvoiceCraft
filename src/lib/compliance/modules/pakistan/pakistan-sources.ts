export type PakistanTaxJurisdiction =
  | 'PK-UNSPECIFIED'
  | 'PK-FED'
  | 'PK-PB'
  | 'PK-SD'
  | 'PK-KP'
  | 'PK-BA'
  | 'PK-ICT';

export type PakistanSupplyType =
  | 'goods'
  | 'services'
  | 'mixed'
  | 'exempt_or_zero_rated';

export type PakistanRegistrationStatus =
  | 'registered'
  | 'unregistered'
  | 'exempt';

export interface PakistanOfficialSourceRecord {
  sourceId: string;
  authorityName: string;
  jurisdiction: PakistanTaxJurisdiction;
  legislation: string;
  sectionOrRule: string;
  officialUrl: string;
  effectiveFrom: string;
  effectiveTo?: string;
  lastVerifiedAt: string;
  verifiedStatus: 'verified' | 'framework_only';
  evidenceNotes: string;
}

export const PAKISTAN_AUTHORITY_LABELS: Record<
  PakistanTaxJurisdiction,
  { name: string; authority: string; scope: string }
> = {
  'PK-UNSPECIFIED': {
    name: 'Pakistan (Jurisdiction Not Selected)',
    authority: 'Configure Federal (FBR) or Provincial Authority',
    scope: 'Select jurisdiction explicitly before applying statutory invoice checks.',
  },
  'PK-FED': {
    name: 'Pakistan Federal (Goods & Federal Excise)',
    authority: 'Federal Board of Revenue (FBR)',
    scope: 'Federal Sales Tax on Goods under the Sales Tax Act, 1990.',
  },
  'PK-ICT': {
    name: 'Islamabad Capital Territory (Services)',
    authority: 'Federal Board of Revenue (FBR)',
    scope: 'ICT Sales Tax on Services Ordinance, 2001.',
  },
  'PK-PB': {
    name: 'Punjab (Services)',
    authority: 'Punjab Revenue Authority (PRA)',
    scope: 'Punjab Sales Tax on Services Act, 2012.',
  },
  'PK-SD': {
    name: 'Sindh (Services)',
    authority: 'Sindh Revenue Board (SRB)',
    scope: 'Sindh Sales Tax on Services Act, 2011.',
  },
  'PK-KP': {
    name: 'Khyber Pakhtunkhwa (Services)',
    authority: 'Khyber Pakhtunkhwa Revenue Authority (KPRA)',
    scope: 'Khyber Pakhtunkhwa Finance Act, 2013 (Sales Tax on Services).',
  },
  'PK-BA': {
    name: 'Balochistan (Services)',
    authority: 'Balochistan Revenue Authority (BRA)',
    scope: 'Balochistan Sales Tax on Services Act, 2015.',
  },
};

export const PAKISTAN_OFFICIAL_SOURCES: Record<string, PakistanOfficialSourceRecord> = {
  FBR_STA_1990_S23: {
    sourceId: 'FBR_STA_1990_S23',
    authorityName: 'Federal Board of Revenue (FBR)',
    jurisdiction: 'PK-FED',
    legislation: 'Sales Tax Act, 1990',
    sectionOrRule: 'Section 23(1) — Tax Invoice Particulars',
    officialUrl: 'https://www.fbr.gov.pk/',
    effectiveFrom: '1990-11-01T00:00:00.000Z',
    lastVerifiedAt: '2026-12-18',
    verifiedStatus: 'verified',
    evidenceNotes:
      'Registered person making a taxable supply must issue a serially numbered tax invoice in Urdu or English stating supplier name, address, NTN/STRN, buyer details, date, description/quantity, value exclusive of tax, sales tax amount, and value inclusive of tax.',
  },
  PAK_CODE_STA_1990: {
    sourceId: 'PAK_CODE_STA_1990',
    authorityName: 'Pakistan Code / Ministry of Law & Justice',
    jurisdiction: 'PK-FED',
    legislation: 'Sales Tax Act, 1990 (Statutory Text)',
    sectionOrRule: 'Sections 8 & 23',
    officialUrl: 'https://pakistancode.gov.pk/',
    effectiveFrom: '1990-11-01T00:00:00.000Z',
    lastVerifiedAt: '2026-12-18',
    verifiedStatus: 'verified',
    evidenceNotes: 'Primary statutory repository for federal tax legislation.',
  },
  PRA_PUNJAB_2012: {
    sourceId: 'PRA_PUNJAB_2012',
    authorityName: 'Punjab Revenue Authority (PRA)',
    jurisdiction: 'PK-PB',
    legislation: 'Punjab Sales Tax on Services Act, 2012',
    sectionOrRule: 'Provincial Services Tax Framework',
    officialUrl: 'https://www.pra.punjab.gov.pk/',
    effectiveFrom: '2012-07-01T00:00:00.000Z',
    lastVerifiedAt: '2026-12-18',
    verifiedStatus: 'framework_only',
    evidenceNotes:
      'Official authority verified. Service-specific rates and Second Schedule exemptions must be configured per service tariff.',
  },
  SRB_SINDH_2011: {
    sourceId: 'SRB_SINDH_2011',
    authorityName: 'Sindh Revenue Board (SRB)',
    jurisdiction: 'PK-SD',
    legislation: 'Sindh Sales Tax on Services Act, 2011',
    sectionOrRule: 'Provincial Services Tax Framework',
    officialUrl: 'https://www.srb.gos.pk/',
    effectiveFrom: '2011-07-01T00:00:00.000Z',
    lastVerifiedAt: '2026-12-18',
    verifiedStatus: 'framework_only',
    evidenceNotes:
      'Official authority verified. Service-specific rates depend on tariff classification and notifications.',
  },
  KPRA_KP_2013: {
    sourceId: 'KPRA_KP_2013',
    authorityName: 'Khyber Pakhtunkhwa Revenue Authority (KPRA)',
    jurisdiction: 'PK-KP',
    legislation: 'Khyber Pakhtunkhwa Finance Act, 2013',
    sectionOrRule: 'Provincial Services Tax Framework',
    officialUrl: 'https://kpra.gov.pk/',
    effectiveFrom: '2013-07-01T00:00:00.000Z',
    lastVerifiedAt: '2026-12-18',
    verifiedStatus: 'framework_only',
    evidenceNotes:
      'Official authority verified. Applicable rate varies by taxable service schedule.',
  },
  BRA_BALOCHISTAN_2015: {
    sourceId: 'BRA_BALOCHISTAN_2015',
    authorityName: 'Balochistan Revenue Authority (BRA)',
    jurisdiction: 'PK-BA',
    legislation: 'Balochistan Sales Tax on Services Act, 2015',
    sectionOrRule: 'Provincial Services Tax Framework',
    officialUrl: 'https://bra.gob.pk/',
    effectiveFrom: '2015-07-01T00:00:00.000Z',
    lastVerifiedAt: '2026-12-18',
    verifiedStatus: 'framework_only',
    evidenceNotes:
      'Official authority verified. Applicable rate varies by taxable service schedule.',
  },
};

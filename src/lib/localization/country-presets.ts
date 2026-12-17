export const COUNTRY_PROFILES_VERSION = '2026.1';

export type DocumentPageSize = 'A4' | 'LETTER';
export type LayoutDirection = 'ltr' | 'rtl';

export interface CountryProfile {
  countryCode: string;
  countryName: string;
  defaultCurrency: string;
  defaultLocale: string;
  defaultLanguage: string;
  supportedLanguages: string[];
  profileVersion: string;
  document: {
    pageSize: DocumentPageSize;
    defaultDirection: LayoutDirection;
    bilingualSupported: boolean;
    secondaryLanguage?: string;
  };
  formatting: {
    dateFormat: string;
    decimalSeparator: string;
    thousandsSeparator: string;
  };
  tax: {
    defaultLabels: string[];
    taxIdLabels: string[];
    supportsCompoundTax: boolean;
  };
  complianceModules: string[];
  optionalFields: string[];
}

/**
 * Versioned Global Country Profile Registry.
 * Supplies localization & compliance configuration only — NEVER mutates monetary calculations.
 */
export const COUNTRY_PRESETS: Record<string, CountryProfile> = {
  INTL: {
    countryCode: 'INTL',
    countryName: 'General / International',
    defaultCurrency: 'USD',
    defaultLocale: 'en-US',
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'es', 'fr', 'de', 'ar', 'ur', 'he', 'zh', 'hi', 'pt', 'tr'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'ltr',
      bilingualSupported: false,
    },
    formatting: {
      dateFormat: 'yyyy-MM-dd',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['Tax', 'VAT', 'GST'],
      taxIdLabels: ['Tax ID'],
      supportsCompoundTax: true,
    },
    complianceModules: ['bank-details', 'company-seal', 'purchase-order'],
    optionalFields: ['taxId'],
  },
  US: {
    countryCode: 'US',
    countryName: 'United States',
    defaultCurrency: 'USD',
    defaultLocale: 'en-US',
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'es'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'LETTER',
      defaultDirection: 'ltr',
      bilingualSupported: false,
    },
    formatting: {
      dateFormat: 'MM/dd/yyyy',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['Sales Tax', 'Tax'],
      taxIdLabels: ['EIN', 'State Tax ID'],
      supportsCompoundTax: false,
    },
    complianceModules: ['purchase-order', 'bank-details'],
    optionalFields: ['ein', 'poNumber'],
  },
  SA: {
    countryCode: 'SA',
    countryName: 'Saudi Arabia',
    defaultCurrency: 'SAR',
    defaultLocale: 'ar-SA',
    defaultLanguage: 'ar',
    supportedLanguages: ['ar', 'en'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'rtl',
      bilingualSupported: true,
      secondaryLanguage: 'en',
    },
    formatting: {
      dateFormat: 'dd/MM/yyyy',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['VAT'],
      taxIdLabels: ['VAT Registration Number'],
      supportsCompoundTax: false,
    },
    complianceModules: ['zatca', 'company-seal', 'bank-details'],
    optionalFields: ['sellerVatNumber', 'buyerVatNumber'],
  },
  AE: {
    countryCode: 'AE',
    countryName: 'United Arab Emirates',
    defaultCurrency: 'AED',
    defaultLocale: 'en-AE',
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'ar'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'ltr',
      bilingualSupported: true,
      secondaryLanguage: 'ar',
    },
    formatting: {
      dateFormat: 'dd/MM/yyyy',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['VAT'],
      taxIdLabels: ['TRN'],
      supportsCompoundTax: false,
    },
    complianceModules: ['uae-vat', 'company-seal', 'bank-details'],
    optionalFields: ['sellerTRN', 'buyerTRN'],
  },
  PK: {
    countryCode: 'PK',
    countryName: 'Pakistan',
    defaultCurrency: 'PKR',
    defaultLocale: 'en-PK',
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'ur'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'ltr',
      bilingualSupported: true,
      secondaryLanguage: 'ur',
    },
    formatting: {
      dateFormat: 'dd/MM/yyyy',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['Sales Tax', 'NTN / SST', 'GST'],
      taxIdLabels: ['NTN', 'STRN'],
      supportsCompoundTax: false,
    },
    complianceModules: ['pakistan-tax', 'company-seal', 'bank-details'],
    optionalFields: ['ntn', 'strn'],
  },
  IN: {
    countryCode: 'IN',
    countryName: 'India',
    defaultCurrency: 'INR',
    defaultLocale: 'en-IN',
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'hi'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'ltr',
      bilingualSupported: false,
    },
    formatting: {
      dateFormat: 'dd/MM/yyyy',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['CGST + SGST', 'GST', 'IGST'],
      taxIdLabels: ['GSTIN', 'PAN'],
      supportsCompoundTax: false,
    },
    complianceModules: ['india-gst', 'amount-in-words', 'bank-details', 'company-seal'],
    optionalFields: ['gstin', 'pan', 'placeOfSupply', 'hsnSac'],
  },
  GB: {
    countryCode: 'GB',
    countryName: 'United Kingdom',
    defaultCurrency: 'GBP',
    defaultLocale: 'en-GB',
    defaultLanguage: 'en',
    supportedLanguages: ['en'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'ltr',
      bilingualSupported: false,
    },
    formatting: {
      dateFormat: 'dd/MM/yyyy',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['VAT'],
      taxIdLabels: ['VAT Reg No', 'Company Reg No'],
      supportsCompoundTax: false,
    },
    complianceModules: ['uk-vat', 'bank-details', 'purchase-order'],
    optionalFields: ['vatNumber', 'companyRegNo'],
  },
  DE: {
    countryCode: 'DE',
    countryName: 'Germany (EU)',
    defaultCurrency: 'EUR',
    defaultLocale: 'de-DE',
    defaultLanguage: 'de',
    supportedLanguages: ['de', 'en'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'ltr',
      bilingualSupported: false,
    },
    formatting: {
      dateFormat: 'dd.MM.yyyy',
      decimalSeparator: ',',
      thousandsSeparator: '.',
    },
    tax: {
      defaultLabels: ['MwSt', 'VAT'],
      taxIdLabels: ['USt-IdNr', 'Steuernummer'],
      supportsCompoundTax: false,
    },
    complianceModules: ['eu-vat', 'bank-details'],
    optionalFields: ['euVatId', 'iban', 'bic'],
  },
  FR: {
    countryCode: 'FR',
    countryName: 'France (EU)',
    defaultCurrency: 'EUR',
    defaultLocale: 'fr-FR',
    defaultLanguage: 'fr',
    supportedLanguages: ['fr', 'en'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'ltr',
      bilingualSupported: false,
    },
    formatting: {
      dateFormat: 'dd/MM/yyyy',
      decimalSeparator: ',',
      thousandsSeparator: ' ',
    },
    tax: {
      defaultLabels: ['TVA', 'VAT'],
      taxIdLabels: ['Numéro TVA', 'SIRET'],
      supportsCompoundTax: false,
    },
    complianceModules: ['eu-vat', 'bank-details'],
    optionalFields: ['euVatId', 'siret', 'iban'],
  },
  CA: {
    countryCode: 'CA',
    countryName: 'Canada',
    defaultCurrency: 'CAD',
    defaultLocale: 'en-CA',
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'fr'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'LETTER',
      defaultDirection: 'ltr',
      bilingualSupported: true,
      secondaryLanguage: 'fr',
    },
    formatting: {
      dateFormat: 'yyyy-MM-dd',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['HST', 'GST', 'GST + PST'],
      taxIdLabels: ['GST/HST Number', 'Business Number (BN)'],
      supportsCompoundTax: true,
    },
    complianceModules: ['canada-tax', 'purchase-order', 'bank-details'],
    optionalFields: ['gstHstNumber', 'poNumber'],
  },
  AU: {
    countryCode: 'AU',
    countryName: 'Australia',
    defaultCurrency: 'AUD',
    defaultLocale: 'en-AU',
    defaultLanguage: 'en',
    supportedLanguages: ['en'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'ltr',
      bilingualSupported: false,
    },
    formatting: {
      dateFormat: 'dd/MM/yyyy',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['GST'],
      taxIdLabels: ['ABN'],
      supportsCompoundTax: false,
    },
    complianceModules: ['au-gst', 'bank-details'],
    optionalFields: ['abn', 'bsb'],
  },
  NZ: {
    countryCode: 'NZ',
    countryName: 'New Zealand',
    defaultCurrency: 'NZD',
    defaultLocale: 'en-NZ',
    defaultLanguage: 'en',
    supportedLanguages: ['en'],
    profileVersion: COUNTRY_PROFILES_VERSION,
    document: {
      pageSize: 'A4',
      defaultDirection: 'ltr',
      bilingualSupported: false,
    },
    formatting: {
      dateFormat: 'dd/MM/yyyy',
      decimalSeparator: '.',
      thousandsSeparator: ',',
    },
    tax: {
      defaultLabels: ['GST'],
      taxIdLabels: ['GST Number', 'NZBN'],
      supportsCompoundTax: false,
    },
    complianceModules: ['nz-gst', 'bank-details'],
    optionalFields: ['nzbn'],
  },
};

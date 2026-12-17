import {
  COUNTRY_PRESETS,
  COUNTRY_PROFILES_VERSION,
  type CountryProfile,
  type DocumentPageSize,
} from '@/lib/localization/country-presets';
import { isRtlLanguage } from '@/lib/currencies';
import type {
  BusinessLocalizationSettings,
  DocumentLocalizationSnapshot,
} from '@/lib/types';

export function getCountryProfile(countryCode?: string | null): CountryProfile {
  if (!countryCode) return COUNTRY_PRESETS.INTL;
  const key = countryCode.trim().toUpperCase();
  return COUNTRY_PRESETS[key] || COUNTRY_PRESETS.INTL;
}

export function getAllCountryProfiles(): CountryProfile[] {
  return Object.values(COUNTRY_PRESETS);
}

export function getDefaultBusinessLocalization(
  countryCode = 'US'
): BusinessLocalizationSettings {
  const profile = getCountryProfile(countryCode);
  return {
    countryCode: profile.countryCode,
    defaultCurrency: profile.defaultCurrency,
    preferredLanguage: profile.defaultLanguage,
    secondaryLanguage: profile.document.secondaryLanguage,
    bilingualMode: false,
    layoutDirection: 'auto',
    pageSize: profile.document.pageSize,
    profileVersion: profile.profileVersion,
    enabledModules: [...profile.complianceModules],
  };
}

/**
 * Builds an immutable localization snapshot to store on each issued document
 * so historical invoices/estimates/quotes remain 100% reproducible even if
 * company settings or country presets change later.
 */
export function buildDocumentLocalizationSnapshot(params: {
  countryCode?: string | null;
  regionCode?: string | null;
  currency?: string | null;
  primaryLanguage?: string | null;
  secondaryLanguage?: string | null;
  bilingual?: boolean;
  pageSize?: DocumentPageSize;
  direction?: 'ltr' | 'rtl' | 'auto';
  complianceProfileVersion?: string;
}): DocumentLocalizationSnapshot {
  const profile = getCountryProfile(params.countryCode);
  const primaryLanguage = params.primaryLanguage || profile.defaultLanguage || 'en';
  const direction: 'ltr' | 'rtl' =
    params.direction && params.direction !== 'auto'
      ? params.direction
      : isRtlLanguage(primaryLanguage)
        ? 'rtl'
        : profile.document.defaultDirection;

  const bilingual = Boolean(params.bilingual && profile.document.bilingualSupported);
  const secondaryLanguage = bilingual
    ? params.secondaryLanguage || profile.document.secondaryLanguage || (primaryLanguage === 'en' ? 'ar' : 'en')
    : undefined;

  return {
    countryCode: profile.countryCode,
    regionCode: params.regionCode || undefined,
    currency: params.currency || profile.defaultCurrency,
    locale: profile.defaultLocale,
    primaryLanguage,
    secondaryLanguage,
    direction,
    bilingual,
    pageSize: params.pageSize || profile.document.pageSize,
    profileVersion: profile.profileVersion || COUNTRY_PROFILES_VERSION,
    complianceProfileVersion: params.complianceProfileVersion,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Safely switches a document's country profile WITHOUT ever mutating monetary line items,
 * silently converting currencies, or overwriting saved business/client tax IDs.
 */
export function buildCountryProfilePatch(params: {
  nextCountryCode: string;
  currentCurrency: string;
  currentLanguage: string;
  currentTaxLabel?: string;
  currentBilingual?: boolean;
}): {
  localization: DocumentLocalizationSnapshot;
  suggestedTaxLabel?: string;
} {
  const profile = getCountryProfile(params.nextCountryCode);

  const localization = buildDocumentLocalizationSnapshot({
    countryCode: profile.countryCode,
    currency: params.currentCurrency, // Never silently convert currency!
    primaryLanguage: params.currentLanguage, // Keep language independent of country!
    bilingual:
      params.currentBilingual !== undefined
        ? params.currentBilingual && profile.document.bilingualSupported
        : false,
    pageSize: profile.document.pageSize,
  });

  // Only suggest a tax label if user hasn't customized it away from generic 'Tax'
  const suggestedTaxLabel =
    !params.currentTaxLabel || params.currentTaxLabel === 'Tax'
      ? profile.tax.defaultLabels[0]
      : undefined;

  return { localization, suggestedTaxLabel };
}

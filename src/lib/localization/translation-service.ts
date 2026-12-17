import { dictionaries, type Dictionary, type Language } from '@/lib/i18n/dictionaries';
import { uiTranslations } from '@/lib/localization/ui-translations';

export type PdfLabels = Dictionary['pdf'];

const SUPPORTED_LANGUAGES = new Set<string>(Object.keys(dictionaries));

export function normalizeLanguageCode(lang?: string | null): Language {
  if (!lang) return 'en';
  const base = lang.toLowerCase().split('-')[0];
  return (SUPPORTED_LANGUAGES.has(base) ? base : 'en') as Language;
}

/**
 * Resolves a dot-path translation key (e.g. 'pdf.grandTotal' or 'builder.billTo')
 * with guaranteed English fallback and optional `{variable}` interpolation.
 */
export function translateKey(
  language: string | null | undefined,
  keyPath: string,
  vars?: Record<string, string | number>
): string {
  const lang = normalizeLanguageCode(language);
  const parts = keyPath.split('.');

  const resolveFrom = (dict: any): string | undefined => {
    let cur = dict;
    for (const part of parts) {
      if (cur && typeof cur === 'object' && part in cur) {
        cur = cur[part];
      } else {
        return undefined;
      }
    }
    return typeof cur === 'string' ? cur : undefined;
  };

  const langUi = (uiTranslations as Record<string, any>)[lang];
  let result =
    resolveFrom(dictionaries[lang]) ??
    resolveFrom(langUi) ??
    resolveFrom(dictionaries.en) ??
    resolveFrom(uiTranslations.en) ??
    keyPath;

  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      result = result.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }

  return result;
}

/**
 * Formats a single or bilingual label cleanly without duplicating monetary values.
 */
export function formatBilingualLabel(
  primary: string,
  secondary?: string,
  bilingual = false
): string {
  if (!bilingual || !secondary || primary.trim() === secondary.trim()) {
    return primary;
  }
  return `${primary} / ${secondary}`;
}

/**
 * Returns the complete PDF label dictionary for a document, supporting:
 * - Any primary language (`en`, `ar`, `ur`, `he`, `es`, `fr`, `de`, `pt`, `zh`, `hi`)
 * - English fallback for any missing key
 * - Optional bilingual mode (`primary / secondary`, e.g., Arabic + English for Saudi/UAE)
 */
export function getPdfTranslationBundle(params: {
  primaryLanguage?: string | null;
  secondaryLanguage?: string | null;
  bilingual?: boolean;
}): PdfLabels {
  const primaryCode = normalizeLanguageCode(params.primaryLanguage);
  const secondaryCode = params.secondaryLanguage
    ? normalizeLanguageCode(params.secondaryLanguage)
    : primaryCode === 'en'
      ? 'ar'
      : 'en';

  const enPdf = dictionaries.en.pdf;
  const primaryPdf = { ...enPdf, ...(dictionaries[primaryCode]?.pdf || {}) };
  const secondaryPdf = { ...enPdf, ...(dictionaries[secondaryCode]?.pdf || {}) };

  if (!params.bilingual || primaryCode === secondaryCode) {
    return primaryPdf;
  }

  const bilingualPdf = {} as PdfLabels;
  for (const key of Object.keys(enPdf) as Array<keyof PdfLabels>) {
    bilingualPdf[key] = formatBilingualLabel(
      primaryPdf[key],
      secondaryPdf[key],
      true
    );
  }
  return bilingualPdf;
}

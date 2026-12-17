import crypto from 'node:crypto';
import type {
  DocumentVersionDiff,
  LineItemDiffEntry,
  VersionedDocumentType,
} from '@/lib/versioning/version-types';

const INSURANCE_FIELDS = [
  'policyNumber',
  'policyType',
  'carrierName',
  'coverageAmount',
  'deductible',
  'effectiveDate',
  'expirationDate',
  'insuredItems',
  'beneficiaries',
  'endorsements',
] as const;

function sanitizeAssetRef(val: unknown): unknown {
  if (typeof val !== 'string') return val ?? null;
  if (val.startsWith('data:') && val.length > 512) {
    return {
      omittedBase64: true,
      sha256: crypto.createHash('sha256').update(val).digest('hex'),
    };
  }
  return val;
}

export function extractInlineBase64Assets(
  companyId: string,
  doc: Record<string, any>
): Array<{ assetId: string; sha256: string; dataUri: string; kind: 'logo' | 'ownerSignature' }> {
  const assets: Array<{ assetId: string; sha256: string; dataUri: string; kind: 'logo' | 'ownerSignature' }> = [];
  const candidates: Array<{ raw: unknown; kind: 'logo' | 'ownerSignature' }> = [
    { raw: doc.business?.logoUrl, kind: 'logo' },
    { raw: doc.business?.ownerSignature?.image, kind: 'ownerSignature' },
  ];
  for (const c of candidates) {
    if (typeof c.raw === 'string' && c.raw.startsWith('data:image/') && c.raw.length > 512) {
      const sha256 = crypto.createHash('sha256').update(c.raw).digest('hex');
      assets.push({
        assetId: `${companyId}_${sha256}`,
        sha256,
        dataUri: c.raw,
        kind: c.kind,
      });
    }
  }
  return assets;
}

function canonicalize(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof (val as any)?.toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  if (Array.isArray(val)) return val.map(canonicalize);
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      const v = (val as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = canonicalize(v);
    }
    return out;
  }
  return val;
}

/**
 * Extracts canonical commercial & compliance content for version snapshots,
 * excluding UI-only state (theme colors, fonts, modal flags, timestamps) and
 * deduplicating large base64 image payloads.
 */
export function buildCanonicalVersionContent(
  documentType: VersionedDocumentType,
  doc: Record<string, any>
): Record<string, any> {
  const insurancePayload: Record<string, unknown> = {};
  if (documentType === 'insurance') {
    for (const key of INSURANCE_FIELDS) {
      if (doc[key] !== undefined) insurancePayload[key] = doc[key];
    }
  }

  return canonicalize({
    documentType,
    documentNumber:
      documentType === 'invoice'
        ? doc.invoiceNumber || null
        : documentType === 'insurance'
        ? doc.policyNumber || doc.documentNumber || null
        : doc.estimateNumber || doc.quoteNumber || null,
    ...(doc.invoiceNumber ? { invoiceNumber: doc.invoiceNumber } : {}),
    ...(doc.estimateNumber ? { estimateNumber: doc.estimateNumber } : {}),
    ...(doc.quoteNumber ? { quoteNumber: doc.quoteNumber } : {}),
    currency: doc.currency || 'USD',
    language: doc.language || 'en',
    business: doc.business
      ? {
          ...doc.business,
          logoUrl: sanitizeAssetRef(doc.business.logoUrl),
          ownerSignature: doc.business.ownerSignature
            ? {
                ...doc.business.ownerSignature,
                image: sanitizeAssetRef(doc.business.ownerSignature.image),
              }
            : null,
        }
      : null,
    client: doc.client || null,
    lineItems: Array.isArray(doc.lineItems)
      ? doc.lineItems.map((item: any, idx: number) => ({
          id: item.id || `idx-${idx}`,
          name: item.name || '',
          description: item.description || '',
          quantity: Number(item.quantity ?? 1),
          unitPrice: Number(item.unitPrice ?? 0),
          taxable: item.taxable !== false,
        }))
      : [],
    summary: doc.summary || null,
    paymentSchedule: doc.paymentSchedule || null,
    termsAndConditions: doc.termsAndConditions || '',
    paymentInstructions: doc.paymentInstructions || '',
    notes: doc.notes || '',
    customFields: Array.isArray(doc.customFields) ? doc.customFields : [],
    localization: doc.localization || null,
    ...insurancePayload,
  }) as Record<string, any>;
}

export function computeVersionContentHash(canonicalContent: Record<string, any>): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalize(canonicalContent)))
    .digest('hex');
}

export function diffDocumentVersions(params: {
  documentId: string;
  documentType: VersionedDocumentType;
  fromVersion: number;
  toVersion: number;
  previousContent: Record<string, any>;
  currentContent: Record<string, any>;
}): DocumentVersionDiff {
  const prev = params.previousContent || {};
  const curr = params.currentContent || {};
  const changedFields: string[] = [];

  const keys = Array.from(new Set([...Object.keys(prev), ...Object.keys(curr)])).sort();
  for (const k of keys) {
    if (k === 'lineItems') continue;
    if (JSON.stringify(canonicalize(prev[k])) !== JSON.stringify(canonicalize(curr[k]))) {
      changedFields.push(k);
    }
  }

  const prevItems = new Map<string, any>(
    (Array.isArray(prev.lineItems) ? prev.lineItems : []).map((it: any, i: number) => [
      String(it.id || `idx-${i}`),
      it,
    ])
  );
  const currItems = new Map<string, any>(
    (Array.isArray(curr.lineItems) ? curr.lineItems : []).map((it: any, i: number) => [
      String(it.id || `idx-${i}`),
      it,
    ])
  );

  const lineItemChanges: LineItemDiffEntry[] = [];
  for (const [id, currIt] of currItems.entries()) {
    const prevIt = prevItems.get(id);
    if (!prevIt) {
      lineItemChanges.push({
        id,
        name: currIt.name || '',
        changeType: 'added',
        current: {
          quantity: Number(currIt.quantity ?? 1),
          unitPrice: Number(currIt.unitPrice ?? 0),
          description: currIt.description,
        },
      });
    } else {
      const changedProps: string[] = [];
      if (prevIt.name !== currIt.name) changedProps.push('name');
      if (prevIt.description !== currIt.description) changedProps.push('description');
      if (Number(prevIt.quantity) !== Number(currIt.quantity)) changedProps.push('quantity');
      if (Number(prevIt.unitPrice) !== Number(currIt.unitPrice)) changedProps.push('unitPrice');
      if (Boolean(prevIt.taxable) !== Boolean(currIt.taxable)) changedProps.push('taxable');
      if (changedProps.length > 0) {
        lineItemChanges.push({
          id,
          name: currIt.name || prevIt.name || '',
          changeType: 'modified',
          changedProperties: changedProps,
          previous: {
            quantity: Number(prevIt.quantity ?? 1),
            unitPrice: Number(prevIt.unitPrice ?? 0),
            description: prevIt.description,
          },
          current: {
            quantity: Number(currIt.quantity ?? 1),
            unitPrice: Number(currIt.unitPrice ?? 0),
            description: currIt.description,
          },
        });
      }
    }
  }

  for (const [id, prevIt] of prevItems.entries()) {
    if (!currItems.has(id)) {
      lineItemChanges.push({
        id,
        name: prevIt.name || '',
        changeType: 'removed',
        previous: {
          quantity: Number(prevIt.quantity ?? 1),
          unitPrice: Number(prevIt.unitPrice ?? 0),
          description: prevIt.description,
        },
      });
    }
  }

  if (lineItemChanges.length > 0) changedFields.push('lineItems');

  const taxOrDiscountChanged =
    JSON.stringify(canonicalize(prev.summary)) !== JSON.stringify(canonicalize(curr.summary));
  const scheduleChanged =
    JSON.stringify(canonicalize(prev.paymentSchedule)) !==
    JSON.stringify(canonicalize(curr.paymentSchedule));
  const termsChanged =
    prev.termsAndConditions !== curr.termsAndConditions ||
    prev.paymentInstructions !== curr.paymentInstructions ||
    prev.notes !== curr.notes;
  const insuranceFieldsChanged =
    params.documentType === 'insurance' &&
    INSURANCE_FIELDS.some(
      (f) => JSON.stringify(canonicalize(prev[f])) !== JSON.stringify(canonicalize(curr[f]))
    );

  return {
    documentId: params.documentId,
    documentType: params.documentType,
    fromVersion: params.fromVersion,
    toVersion: params.toVersion,
    hasMeaningfulChanges: changedFields.length > 0,
    changedFields,
    lineItemChanges,
    taxOrDiscountChanged,
    scheduleChanged,
    termsChanged,
    insuranceFieldsChanged,
  };
}

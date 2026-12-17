import type { DocumentStatus } from '@/lib/types';

export type VersionedDocumentType = 'invoice' | 'estimate' | 'quote' | 'insurance';

export interface DocumentVersionMetadata {
  versionId: string;
  documentId: string;
  documentType: VersionedDocumentType;
  companyId: string;
  versionNumber: number;
  contentHash: string;
  previousVersionHash: string | null;
  actorUid: string;
  actorEmail: string | null;
  createdAt: string;
  changeReason: string;
  restoredFromVersion?: number | null;
  lifecycleState: DocumentStatus | string;
  complianceSnapshotId?: string | null;
  complianceProfileId?: string | null;
  complianceProfileVersion?: string | null;
  effectiveDateUsed?: string | null;
  effectiveDateSource?: string | null;
  localizationSnapshot?: Record<string, any> | null;
  signedAtVersion?: boolean;
  assetRefs?: {
    logoAssetId?: string | null;
    ownerSignatureAssetId?: string | null;
  };
}

export interface DocumentVersionSnapshot extends DocumentVersionMetadata {
  canonicalContent: Record<string, any>;
}

export type DocumentVersion = DocumentVersionSnapshot;

export interface LineItemDiffEntry {
  id: string;
  name: string;
  changeType: 'added' | 'removed' | 'modified';
  changedProperties?: string[];
  previous?: { quantity: number; unitPrice: number; description?: string };
  current?: { quantity: number; unitPrice: number; description?: string };
}

export interface DocumentVersionDiff {
  documentId: string;
  documentType: VersionedDocumentType;
  fromVersion: number;
  toVersion: number;
  hasMeaningfulChanges: boolean;
  changedFields: string[];
  lineItemChanges: LineItemDiffEntry[];
  taxOrDiscountChanged: boolean;
  scheduleChanged: boolean;
  termsChanged: boolean;
  insuranceFieldsChanged: boolean;
}

export interface DocumentVersionAuditEvent {
  eventId: string;
  eventType: 'version_created' | 'version_restored' | 'version_noop_skipped';
  companyId: string;
  documentType: VersionedDocumentType;
  documentId: string;
  versionNumber: number;
  restoredFromVersion?: number | null;
  contentHash: string;
  actorUid: string;
  reason: string;
  createdAt: string;
}

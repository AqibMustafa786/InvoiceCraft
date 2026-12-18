'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import {
  History,
  Save,
  GitCompare,
  RotateCcw,
  Download,
  Loader2,
  RefreshCw,
  AlertTriangle,
  PenTool,
  CheckCircle2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useUserAuth } from '@/context/auth-provider';
import { useLanguage } from '@/context/language-context';
import { useToast } from '@/hooks/use-toast';
import { downloadDocumentPDF, buildPdfFileName } from '@/lib/pdf-export';
import type {
  DocumentVersionDiff,
  DocumentVersionSnapshot,
  VersionedDocumentType,
} from '@/lib/versioning/version-types';

interface DocumentVersionHistoryPanelProps {
  documentType: VersionedDocumentType;
  documentId?: string;
  companyId?: string | null;
  currentVersion?: number;
  onBeforeCommit?: () => Promise<boolean>;
  onVersionRestored?: (restoredSnapshot: DocumentVersionSnapshot) => void;
}

export function DocumentVersionHistoryPanel({
  documentType,
  documentId,
  companyId,
  currentVersion,
  onBeforeCommit,
  onVersionRestored,
}: DocumentVersionHistoryPanelProps) {
  const { user, userProfile } = useUserAuth();
  const { direction, language } = useLanguage();
  const { toast } = useToast();

  const [versions, setVersions] = useState<DocumentVersionSnapshot[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingVersion, setIsSavingVersion] = useState(false);
  const [changeReason, setChangeReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Compare dialog state
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [compareFrom, setCompareFrom] = useState<number>(1);
  const [compareTo, setCompareTo] = useState<number>(2);
  const [diffResult, setDiffResult] = useState<DocumentVersionDiff | null>(null);
  const [isComparing, setIsComparing] = useState(false);

  // Restore confirmation dialog state
  const [restoreTarget, setRestoreTarget] = useState<DocumentVersionSnapshot | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [downloadingVersion, setDownloadingVersion] = useState<number | null>(null);
  const saveIdempotencyRef = useRef<string | null>(null);
  const restoreIdempotencyRef = useRef<string | null>(null);

  const loadVersions = useCallback(async () => {
    if (!user || !documentId || !companyId) return;
    setIsLoading(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const qs = new URLSearchParams({
        documentType,
        documentId,
        companyId,
      });
      const res = await fetch(`/api/documents/versions?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not load version history.');
        return;
      }
      setVersions(Array.isArray(data.versions) ? data.versions : []);
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch version history.');
    } finally {
      setIsLoading(false);
    }
  }, [user, documentType, documentId, companyId]);

  useEffect(() => {
    void loadVersions();
  }, [loadVersions]);

  useEffect(() => {
    saveIdempotencyRef.current = null;
  }, [changeReason, documentId]);

  const handleSaveVersion = async () => {
    if (!user || !documentId || !companyId || isSavingVersion) return;
    setIsSavingVersion(true);
    if (!saveIdempotencyRef.current) {
      saveIdempotencyRef.current = crypto.randomUUID();
    }
    try {
      if (onBeforeCommit) {
        const savedOk = await onBeforeCommit();
        if (!savedOk) {
          setIsSavingVersion(false);
          return;
        }
      }
      const token = await user.getIdToken();
      const res = await fetch('/api/documents/versions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'commit',
          documentType,
          documentId,
          companyId,
          changeReason: changeReason.trim() || 'Manual version snapshot',
          ...(currentVersion && currentVersion > 0 ? { expectedVersion: currentVersion } : {}),
          idempotencyKey: saveIdempotencyRef.current,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 409) {
          saveIdempotencyRef.current = null;
        }
        toast({
          title: data.code === 'VERSION_CONFLICT' ? 'Version Conflict' : 'Version Save Failed',
          description: data.error || 'Could not save document version.',
          variant: 'destructive',
        });
        return;
      }
      saveIdempotencyRef.current = null;
      if (data.noOp) {
        toast({
          title: 'No Meaningful Changes',
          description: 'Document content matches the latest saved version.',
        });
      } else {
        setChangeReason('');
        toast({
          title: `Version v${data.version?.versionNumber} Saved`,
          description: 'Immutable version snapshot & compliance evidence recorded.',
        });
        await loadVersions();
      }
    } catch (err: any) {
      toast({
        title: 'Save Failed',
        description: err?.message || 'Could not save version.',
        variant: 'destructive',
      });
    } finally {
      setIsSavingVersion(false);
    }
  };

  const handleCompare = async (fromV: number, toV: number) => {
    if (!user || !documentId || !companyId) return;
    setCompareFrom(fromV);
    setCompareTo(toV);
    setIsCompareOpen(true);
    setIsComparing(true);
    setDiffResult(null);
    try {
      const token = await user.getIdToken();
      const qs = new URLSearchParams({
        documentType,
        documentId,
        companyId,
        fromVersion: String(fromV),
        toVersion: String(toV),
      });
      const res = await fetch(`/api/documents/versions?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setDiffResult(data.diff);
      } else {
        toast({
          title: 'Comparison Failed',
          description: data.error || 'Could not compare versions.',
          variant: 'destructive',
        });
      }
    } finally {
      setIsComparing(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!user || !documentId || !companyId || !restoreTarget || isRestoring) return;
    setIsRestoring(true);
    if (!restoreIdempotencyRef.current) {
      restoreIdempotencyRef.current = crypto.randomUUID();
    }
    try {
      const token = await user.getIdToken();
      const latestVer =
        versions.length > 0 ? versions[versions.length - 1].versionNumber : currentVersion;
      const res = await fetch('/api/documents/versions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'restore',
          documentType,
          documentId,
          companyId,
          targetVersionNumber: restoreTarget.versionNumber,
          ...(latestVer ? { expectedVersion: latestVer } : {}),
          reason: `Restored from v${restoreTarget.versionNumber}`,
          idempotencyKey: restoreIdempotencyRef.current,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 409) {
          restoreIdempotencyRef.current = null;
        }
        toast({
          title: 'Restore Failed',
          description: data.error || 'Could not restore historical version.',
          variant: 'destructive',
        });
        return;
      }
      restoreIdempotencyRef.current = null;
      toast({
        title: `Restored as v${data.restoredVersion?.versionNumber}`,
        description: `Created new version v${data.restoredVersion?.versionNumber} from v${restoreTarget.versionNumber}. Financial ledger & historical approvals preserved.`,
      });
      setRestoreTarget(null);
      await loadVersions();
      if (onVersionRestored && data.restoredVersion) {
        onVersionRestored(data.restoredVersion);
      }
    } finally {
      setIsRestoring(false);
    }
  };

  const handleDownloadHistoricalPdf = async (versionNumber: number) => {
    if (!user || !documentId || !companyId) return;
    setDownloadingVersion(versionNumber);
    try {
      const token = await user.getIdToken();
      const qs = new URLSearchParams({
        documentType,
        documentId,
        companyId,
        version: String(versionNumber),
      });
      const res = await fetch(`/api/documents/versions?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.snapshot?.canonicalContent) {
        toast({
          title: 'Historical PDF Failed',
          description: data.error || 'Could not load historical version snapshot.',
          variant: 'destructive',
        });
        return;
      }
      const snap = data.snapshot as DocumentVersionSnapshot;
      const docPayload = {
        ...snap.canonicalContent,
        localization: snap.localizationSnapshot || snap.canonicalContent.localization,
      };
      const fileName = buildPdfFileName(
        `${snap.canonicalContent.documentNumber || documentId}_v${versionNumber}`,
        snap.canonicalContent.client?.name,
        documentType
      );
      await downloadDocumentPDF(
        docPayload as any,
        fileName,
        snap.localizationSnapshot?.primaryLanguage || snap.canonicalContent.language || language,
        userProfile?.plan || 'free'
      );
    } finally {
      setDownloadingVersion(null);
    }
  };

  if (!documentId || !companyId) return null;

  const latestVersionNum =
    versions.length > 0 ? versions[versions.length - 1].versionNumber : currentVersion || 0;

  return (
    <Card dir={direction} className="mt-6 border-border bg-card/80 shadow-sm print:hidden">
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-primary" />
          <CardTitle className="text-base">Version History &amp; Audit Snapshots</CardTitle>
          {latestVersionNum > 0 && (
            <Badge variant="secondary" className="text-xs">
              v{latestVersionNum}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Input
            value={changeReason}
            onChange={(e) => setChangeReason(e.target.value)}
            placeholder="Optional change note..."
            className="h-8 text-xs w-44 sm:w-56"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void loadVersions()}
            disabled={isLoading}
            aria-label="Refresh version history"
            className="h-8 w-8"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSaveVersion}
            disabled={isSavingVersion}
            aria-label="Save document version"
            className="h-8 text-xs"
          >
            {isSavingVersion ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5 mr-1.5" />
            )}
            Save Version
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading immutable version history...
          </div>
        ) : error ? (
          <div className="text-xs text-destructive py-3">{error}</div>
        ) : versions.length === 0 ? (
          <div className="text-xs text-muted-foreground py-3">
            No immutable versions recorded yet. Save a draft and click &ldquo;Save Version&rdquo; to create v1.
          </div>
        ) : (
          <ScrollArea className="max-h-72 pr-2">
            <div className="space-y-2.5">
              {[...versions].reverse().map((v) => {
                const isLatest = v.versionNumber === latestVersionNum;
                const compSummary = v.canonicalContent?.complianceValidationSummary;
                return (
                  <div
                    key={v.versionId}
                    className="rounded-xl border border-border bg-background/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold">v{v.versionNumber}</span>
                        {isLatest && (
                          <Badge className="text-[10px] h-4 px-1.5">Current</Badge>
                        )}
                        {v.restoredFromVersion && (
                          <Badge variant="outline" className="text-[10px] h-4 px-1.5">
                            Restored from v{v.restoredFromVersion}
                          </Badge>
                        )}
                        {v.signedAtVersion && (
                          <Badge variant="secondary" className="text-[10px] h-4 px-1.5 text-emerald-700">
                            <PenTool className="h-2.5 w-2.5 mr-1" /> Signed
                          </Badge>
                        )}
                        {compSummary && (
                          <Badge variant="outline" className="text-[10px] h-4 px-1.5">
                            {compSummary.valid ? (
                              <CheckCircle2 className="h-2.5 w-2.5 mr-1 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="h-2.5 w-2.5 mr-1 text-amber-600" />
                            )}
                            {compSummary.profileId?.replace('compliance-', '').toUpperCase()}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-foreground truncate">{v.changeReason}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {v.actorEmail || v.actorUid} · {format(new Date(v.createdAt), 'MMM dd, yyyy HH:mm')}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {versions.length > 1 && v.versionNumber > 1 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => handleCompare(v.versionNumber - 1, v.versionNumber)}
                        >
                          <GitCompare className="h-3 w-3 mr-1" />
                          Diff
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-[11px]"
                        disabled={downloadingVersion === v.versionNumber}
                        onClick={() => handleDownloadHistoricalPdf(v.versionNumber)}
                      >
                        {downloadingVersion === v.versionNumber ? (
                          <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3 mr-1" />
                        )}
                        PDF
                      </Button>
                      {!isLatest && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => setRestoreTarget(v)}
                        >
                          <RotateCcw className="h-3 w-3 mr-1" />
                          Restore
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        )}
      </CardContent>

      {/* Version Diff Dialog */}
      <Dialog open={isCompareOpen} onOpenChange={setIsCompareOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">
              Compare v{compareFrom} → v{compareTo}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Server-verified commercial &amp; compliance diff between historical snapshots.
            </DialogDescription>
          </DialogHeader>
          {versions.length >= 2 && (
            <div className="flex items-center gap-2 text-xs pb-1">
              <select
                aria-label="Compare from version"
                value={compareFrom}
                onChange={(e) => void handleCompare(Number(e.target.value), compareTo)}
                className="h-8 rounded-md border border-border bg-background px-2 text-xs"
              >
                {versions.map((v) => (
                  <option key={v.versionId} value={v.versionNumber}>v{v.versionNumber}</option>
                ))}
              </select>
              <span>→</span>
              <select
                aria-label="Compare to version"
                value={compareTo}
                onChange={(e) => void handleCompare(compareFrom, Number(e.target.value))}
                className="h-8 rounded-md border border-border bg-background px-2 text-xs"
              >
                {versions.map((v) => (
                  <option key={v.versionId} value={v.versionNumber}>v{v.versionNumber}</option>
                ))}
              </select>
            </div>
          )}
          {isComparing ? (
            <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Computing version diff...
            </div>
          ) : diffResult ? (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {diffResult.changedFields.map((f) => (
                  <Badge key={f} variant="outline">{f}</Badge>
                ))}
                {diffResult.taxOrDiscountChanged && <Badge>Tax / Discount Changed</Badge>}
                {diffResult.scheduleChanged && <Badge>Schedule Changed</Badge>}
                {diffResult.termsChanged && <Badge>Terms Changed</Badge>}
                {diffResult.insuranceFieldsChanged && <Badge>Insurance Fields Changed</Badge>}
              </div>
              {diffResult.lineItemChanges.length > 0 && (
                <div className="space-y-1.5 border-t pt-2">
                  <p className="font-semibold">Line Item Changes:</p>
                  {diffResult.lineItemChanges.map((item) => (
                    <div key={item.id} className="rounded-lg border p-2 bg-muted/40">
                      <span className="font-medium capitalize">{item.changeType}:</span> {item.name}
                      {item.changedProperties && item.changedProperties.length > 0 && (
                        <span className="text-muted-foreground"> ({item.changedProperties.join(', ')})</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {!diffResult.hasMeaningfulChanges && (
                <p className="text-muted-foreground">No meaningful commercial changes detected.</p>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Restore Confirmation Dialog */}
      <AlertDialog open={Boolean(restoreTarget)} onOpenChange={(o) => !o && setRestoreTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore Version v{restoreTarget?.versionNumber}?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs space-y-2">
              <span className="block">
                Restoring v{restoreTarget?.versionNumber} will create a <strong>new version (v{latestVersionNum + 1})</strong> using v{restoreTarget?.versionNumber}&apos;s commercial content without deleting any historical versions or snapshots.
              </span>
              <span className="block">
                Payment ledger balances, recorded transactions, and historical client signatures remain intact and will never be reactivated on the new version.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isRestoring}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmRestore} disabled={isRestoring}>
              {isRestoring ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
              Create v{latestVersionNum + 1} from v{restoreTarget?.versionNumber}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

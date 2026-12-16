'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  MessageSquareWarning,
  CheckCircle2,
  Send,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useUserAuth } from '@/context/auth-provider';
import { useToast } from '@/hooks/use-toast';
import type { RevisionRequestRecord } from '@/lib/types';

interface RevisionHistoryPanelProps {
  documentType: 'estimate' | 'quote';
  documentId?: string;
  companyId?: string;
  onResendApproval?: () => void | Promise<void>;
}

export function RevisionHistoryPanel({
  documentType,
  documentId,
  companyId,
  onResendApproval,
}: RevisionHistoryPanelProps) {
  const { user } = useUserAuth();
  const { toast } = useToast();
  const [revisions, setRevisions] = useState<RevisionRequestRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);

  const loadRevisions = useCallback(async () => {
    if (!user || !documentId || !companyId) return;
    setIsLoading(true);
    try {
      const idToken = await user.getIdToken();
      const params = new URLSearchParams({
        companyId,
        documentType,
        documentId,
      });
      const res = await fetch(`/api/revisions?${params.toString()}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return;
      const json = await res.json();
      setRevisions(Array.isArray(json.revisions) ? json.revisions : []);
    } catch {
      // Non-blocking
    } finally {
      setIsLoading(false);
    }
  }, [user, documentId, companyId, documentType]);

  useEffect(() => {
    loadRevisions();
  }, [loadRevisions]);

  const handleResolve = async (revisionId: string) => {
    if (!user || !companyId) return;
    setResolvingId(revisionId);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/revisions/resolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ revisionId, companyId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not resolve revision.');

      toast({
        title: 'Revision Marked Resolved',
        description: 'Save your updated document and send a fresh approval link to the client.',
      });
      await loadRevisions();
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err?.message || 'Failed to resolve revision.',
        variant: 'destructive',
      });
    } finally {
      setResolvingId(null);
    }
  };

  if (isLoading || revisions.length === 0) return null;

  const openCount = revisions.filter((r) => r.status === 'open').length;

  return (
    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex items-center gap-2 text-left"
        >
          <MessageSquareWarning className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="text-xs font-bold text-foreground">
            Client Revision History ({revisions.length})
          </span>
          {openCount > 0 && (
            <Badge className="text-[10px] h-5 bg-amber-500 text-white hover:bg-amber-600">
              {openCount} Open
            </Badge>
          )}
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </button>

        {onResendApproval && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onResendApproval}
            className="h-7 px-2.5 text-[11px] rounded-full border-primary/40 bg-background"
          >
            <Send className="h-3 w-3 mr-1 text-primary" />
            Resend Approval Link
          </Button>
        )}
      </div>

      {expanded && (
        <div className="space-y-2.5">
          {revisions.map((rev) => (
            <div
              key={rev.revisionId}
              className="rounded-xl border border-border bg-card p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold">{rev.clientName}</span>
                  <Badge variant="outline" className="text-[10px] h-4 px-1.5">
                    v{rev.documentVersion}
                  </Badge>
                  <Badge
                    variant={rev.status === 'resolved' ? 'secondary' : 'outline'}
                    className={
                      rev.status === 'resolved'
                        ? 'text-[10px] h-4 px-1.5 text-emerald-700 dark:text-emerald-400'
                        : 'text-[10px] h-4 px-1.5 border-amber-500/40 text-amber-700 dark:text-amber-400'
                    }
                  >
                    {rev.status === 'resolved' ? 'Resolved' : 'Open'}
                  </Badge>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {rev.createdAt ? format(new Date(rev.createdAt), 'MMM d, yyyy HH:mm') : ''}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {rev.categories?.map((cat) => (
                  <span
                    key={cat}
                    className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground"
                  >
                    {cat}
                  </span>
                ))}
              </div>

              <ul className="space-y-1 text-xs text-foreground/90">
                {rev.revisionComments?.map((c) => (
                  <li key={c.id} className="leading-relaxed">
                    <span className="font-semibold text-muted-foreground">[{c.category}]</span>{' '}
                    {c.message}
                  </li>
                ))}
              </ul>

              {rev.status === 'open' && (
                <div className="pt-1 flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={resolvingId === rev.revisionId}
                    onClick={() => handleResolve(rev.revisionId)}
                    className="h-7 px-2.5 text-[11px] rounded-full"
                  >
                    {resolvingId === rev.revisionId ? (
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3 w-3 mr-1 text-emerald-600" />
                    )}
                    Mark Resolved
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

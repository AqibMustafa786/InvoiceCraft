'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, Loader2, Send, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RevisionCategory } from '@/lib/types';

const CATEGORIES: RevisionCategory[] = [
  'Pricing',
  'Quantity',
  'Description',
  'Scope of Work',
  'Terms & Conditions',
  'Client Information',
  'Other',
];

export interface RevisionDraftItem {
  id: string;
  category: RevisionCategory;
  message: string;
}

interface RevisionRequestPanelProps {
  defaultName?: string;
  docLabel: string;
  isSubmitting: boolean;
  onSubmitRevision: (payload: {
    actorName: string;
    revisionComments: Array<{ category: RevisionCategory; message: string }>;
  }) => void | Promise<void>;
  onCancel: () => void;
}

export function RevisionRequestPanel({
  defaultName = '',
  docLabel,
  isSubmitting,
  onSubmitRevision,
  onCancel,
}: RevisionRequestPanelProps) {
  const [actorName, setActorName] = useState(defaultName);
  const [items, setItems] = useState<RevisionDraftItem[]>([
    { id: 'rev-1', category: 'Pricing', message: '' },
  ]);
  const [confirmStep, setConfirmStep] = useState(false);

  const validItems = items.filter((i) => i.message.trim().length >= 3);
  const canContinue = validItems.length > 0 && !isSubmitting;

  const handleAddComment = () => {
    if (items.length >= 10) return;
    setItems((prev) => [
      ...prev,
      { id: `rev-${Date.now()}-${prev.length}`, category: 'Scope of Work', message: '' },
    ]);
    setConfirmStep(false);
  };

  const handleUpdate = (id: string, patch: Partial<RevisionDraftItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
    setConfirmStep(false);
  };

  const handleRemove = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((it) => it.id !== id));
    setConfirmStep(false);
  };

  const handleFinalSubmit = async () => {
    if (!canContinue) return;
    await onSubmitRevision({
      actorName: actorName.trim() || defaultName || 'Client',
      revisionComments: validItems.map((i) => ({
        category: i.category,
        message: i.message.trim(),
      })),
    });
  };

  return (
    <div className="space-y-4 pt-3 border-t border-border">
      <div className="space-y-1.5 max-w-sm">
        <Label htmlFor="revClientName" className="text-xs font-medium">
          Your Name
        </Label>
        <Input
          id="revClientName"
          value={actorName}
          onChange={(e) => setActorName(e.target.value)}
          placeholder="Enter your name"
          className="h-9 text-xs rounded-xl"
        />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-semibold">
            Requested Changes ({items.length}/10)
          </Label>
          {items.length < 10 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddComment}
              className="h-7 px-2.5 text-[11px] rounded-full"
            >
              <Plus className="h-3 w-3 mr-1" /> Add Another Note
            </Button>
          )}
        </div>

        {items.map((item, idx) => (
          <div
            key={item.id}
            className="rounded-xl border border-border bg-muted/25 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-muted-foreground">
                Change #{idx + 1} — Select Category
              </span>
              {items.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemove(item.id)}
                  className="h-6 w-6 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleUpdate(item.id, { category: cat })}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors',
                    item.category === cat
                      ? 'bg-foreground text-background border-foreground'
                      : 'bg-background text-muted-foreground border-border hover:text-foreground'
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>

            <Textarea
              value={item.message}
              onChange={(e) => handleUpdate(item.id, { message: e.target.value })}
              placeholder={`Describe the ${item.category.toLowerCase()} change you'd like...`}
              className="text-xs min-h-[72px] rounded-xl bg-background"
            />
          </div>
        ))}
      </div>

      {/* Confirmation Preview before Final Submission */}
      {confirmStep ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
          <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
            Confirm Revision Request ({validItems.length} note{validItems.length > 1 ? 's' : ''})
          </p>
          <ul className="space-y-1.5 text-xs">
            {validItems.map((it) => (
              <li key={it.id} className="flex items-start gap-2">
                <Badge variant="outline" className="text-[10px] shrink-0">
                  {it.category}
                </Badge>
                <span className="text-foreground/90">{it.message}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={handleFinalSubmit}
              className="rounded-full"
            >
              {isSubmitting ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
              )}
              Confirm &amp; Send Revision Request
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={isSubmitting}
              onClick={() => setConfirmStep(false)}
              className="rounded-full"
            >
              Edit Notes
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            disabled={!canContinue}
            onClick={() => setConfirmStep(true)}
            className="rounded-full"
          >
            <Send className="h-3.5 w-3.5 mr-1.5" />
            Review &amp; Submit Changes for {docLabel}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={isSubmitting}
            onClick={onCancel}
            className="rounded-full"
          >
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

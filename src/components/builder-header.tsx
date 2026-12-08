'use client';

import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ArrowLeft,
  Brush,
  Download,
  Loader2,
  MoreVertical,
  Printer,
  Save,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface BuilderHeaderProps {
  title: string;
  documentNumber?: string;
  status?: string;
  dashboardHref?: string;
  isSavingDraft?: boolean;
  isSavingPdf?: boolean;
  isTemplatesOpen?: boolean;
  onToggleTemplates?: () => void;
  onSaveDraft: () => void | Promise<void>;
  onSavePdf: () => void | Promise<void>;
  onPrint: () => void;
  moreMenuItems?: React.ReactNode;
  disabled?: boolean;
}

export function BuilderHeader({
  title,
  documentNumber,
  status = 'draft',
  dashboardHref = '/dashboard',
  isSavingDraft = false,
  isSavingPdf = false,
  isTemplatesOpen = false,
  onToggleTemplates,
  onSaveDraft,
  onSavePdf,
  onPrint,
  moreMenuItems,
  disabled = false,
}: BuilderHeaderProps) {
  const isBusy = disabled || isSavingDraft || isSavingPdf;

  return (
    <header className="sticky top-0 z-30 w-full border-b border-border/60 bg-background/85 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70 shadow-sm print-hide">
      <div className="container mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-3">
        {/* Left: Back to Dashboard + Title + Live Document Pill */}
        <div className="flex items-center gap-3 min-w-0">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/70 rounded-lg shrink-0"
          >
            <Link href={dashboardHref}>
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
          </Button>

          <div className="h-5 w-px bg-border/60 hidden sm:block" />

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-1 rounded-full bg-gradient-to-b from-primary to-violet-500 hidden md:block shrink-0" />
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="text-base md:text-lg font-bold tracking-tight truncate bg-gradient-to-r from-foreground to-foreground/75 bg-clip-text text-transparent">
                {title}
              </h1>
              {documentNumber && (
                <Badge
                  variant="outline"
                  className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded-full border-border/70 bg-muted/40 text-muted-foreground"
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      status === 'paid' || status === 'active' || status === 'accepted'
                        ? 'bg-emerald-500'
                        : status === 'sent'
                          ? 'bg-blue-500'
                          : 'bg-amber-500'
                    )}
                  />
                  {documentNumber}
                </Badge>
              )}
            </div>
          </div>
        </div>

        {/* Right: Enterprise SaaS Action Bar */}
        <div className="flex items-center gap-2 shrink-0">
          {onToggleTemplates && (
            <Button
              type="button"
              onClick={onToggleTemplates}
              variant={isTemplatesOpen ? 'secondary' : 'outline'}
              size="sm"
              className={cn(
                'h-9 px-3 text-xs font-medium rounded-lg border-border/60 hidden md:inline-flex transition-all',
                isTemplatesOpen && 'border-primary/40 bg-primary/10 text-primary'
              )}
            >
              <Brush className="mr-1.5 h-3.5 w-3.5" />
              Templates
            </Button>
          )}

          <div className="flex items-center bg-muted/40 p-1 rounded-lg border border-border/60">
            <Button
              type="button"
              onClick={onSaveDraft}
              disabled={isBusy}
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 md:px-3 text-xs font-medium hover:bg-background hover:shadow-sm transition-all rounded-md"
            >
              {isSavingDraft ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin text-primary" />
              ) : (
                <Save className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
              )}
              <span>{isSavingDraft ? 'Saving...' : 'Save Draft'}</span>
            </Button>

            <div className="w-px h-4 bg-border/60 mx-0.5 hidden sm:block" />

            <Button
              type="button"
              onClick={onPrint}
              disabled={isBusy}
              variant="ghost"
              size="sm"
              title="Print Document"
              className="h-7 px-2.5 text-xs font-medium hover:bg-background hover:shadow-sm transition-all rounded-md hidden sm:inline-flex"
            >
              <Printer className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          </div>

          {/* Primary CTA: Save to Dashboard & Download PDF */}
          <Button
            type="button"
            onClick={onSavePdf}
            disabled={isBusy}
            size="sm"
            className="h-9 px-3.5 md:px-4 text-xs font-semibold rounded-lg bg-gradient-to-r from-primary via-primary to-violet-600 text-primary-foreground shadow-md shadow-primary/25 hover:shadow-lg hover:shadow-primary/30 hover:opacity-95 transition-all"
          >
            {isSavingPdf ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="mr-1.5 h-3.5 w-3.5" />
            )}
            <span>{isSavingPdf ? 'Saving PDF...' : 'Save PDF'}</span>
          </Button>

          {moreMenuItems && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 rounded-lg border-border/60 bg-background/60 hover:bg-background hover:border-primary/30 transition-all"
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {moreMenuItems}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </header>
  );
}

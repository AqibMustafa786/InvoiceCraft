'use client';

import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ArrowLeft,
  ArrowRightLeft,
  Brush,
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  Loader2,
  MoreVertical,
  Printer,
  Save,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TemplateCategoryOption } from '@/components/document-template-selector';

interface BuilderHeaderProps {
  title: string;
  documentNumber?: string;
  status?: string;
  dashboardHref?: string;
  isSavingDraft?: boolean;
  isSavingPdf?: boolean;
  isTemplatesOpen?: boolean;
  onToggleTemplates?: () => void;
  templateCategories?: TemplateCategoryOption[];
  selectedTemplateCategory?: string;
  onSelectTemplateCategory?: (category: string) => void;
  onSaveDraft: () => void | Promise<void>;
  onSavePdf: () => void | Promise<void>;
  onPrint: () => void;
  onConvertToInvoice?: () => void | Promise<void>;
  isConverting?: boolean;
  convertedInvoiceId?: string;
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
  templateCategories,
  selectedTemplateCategory = 'All',
  onSelectTemplateCategory,
  onSaveDraft,
  onSavePdf,
  onPrint,
  onConvertToInvoice,
  isConverting = false,
  convertedInvoiceId,
  moreMenuItems,
  disabled = false,
}: BuilderHeaderProps) {
  const isBusy = disabled || isSavingDraft || isSavingPdf || isConverting;
  const totalTemplatesCount = templateCategories?.reduce((acc, c) => acc + c.count, 0) || 0;

  return (
    <header className="sticky top-0 z-30 w-full border-b border-border/80 bg-background/95 backdrop-blur-md shadow-[0_1px_2px_rgba(0,0,0,0.03)] print-hide">
      <div className="container mx-auto px-3 sm:px-5 md:px-8 h-14 flex items-center justify-between gap-2 md:gap-3">
        {/* Left: Back to Dashboard + Title + Live Document Pill */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-full shrink-0"
          >
            <Link href={dashboardHref}>
              <ArrowLeft className="h-3.5 w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
          </Button>

          <div className="h-4 w-px bg-border hidden sm:block" />

          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2.5 w-2.5 rounded-full bg-primary hidden md:inline-block shrink-0" />
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight truncate text-foreground">
                {title}
              </h1>
              {documentNumber && (
                <Badge
                  variant="outline"
                  className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-0.5 rounded-full border-border bg-muted/50 text-foreground/80"
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      status === 'paid' || status === 'active' || status === 'accepted' || status === 'converted'
                        ? 'bg-emerald-500'
                        : status === 'sent' || status === 'viewed'
                          ? 'bg-blue-500'
                          : status === 'rejected'
                            ? 'bg-rose-500'
                            : 'bg-amber-500'
                    )}
                  />
                  {documentNumber}
                </Badge>
              )}
            </div>
          </div>
        </div>

        {/* Right: Sleek Dashboard-Matched Pill Action Bar (Ultra-clean on Mobile: Save PDF + ⋮ Menu) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Desktop-only Templates Category Dropdown (moved into ⋮ menu on mobile) */}
          <div className="hidden md:flex items-center gap-1.5 sm:gap-2">
          {templateCategories && templateCategories.length > 0 && onSelectTemplateCategory ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant={isTemplatesOpen ? 'secondary' : 'outline'}
                  size="sm"
                  className={cn(
                    'h-8 px-3 text-xs font-medium rounded-full border-border transition-all',
                    isTemplatesOpen && 'border-primary/50 bg-primary/15 text-foreground'
                  )}
                >
                  <Brush className="h-3.5 w-3.5 mr-1.5" />
                  <span>Templates</span>
                  <ChevronDown className="ml-1 h-3 w-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 p-0">
                <DropdownMenuLabel className="text-xs font-semibold px-3 py-2 text-muted-foreground">
                  Template Categories
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="my-0" />
                <ScrollArea className="max-h-72">
                  <div className="p-1">
                    <DropdownMenuItem
                      onClick={() => onSelectTemplateCategory('All')}
                      className="flex items-center justify-between text-xs cursor-pointer rounded-md"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Check
                          className={cn(
                            'h-3.5 w-3.5 text-primary',
                            selectedTemplateCategory === 'All' && isTemplatesOpen ? 'opacity-100' : 'opacity-0'
                          )}
                        />
                        All Templates
                      </span>
                      <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                        {totalTemplatesCount}
                      </Badge>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {templateCategories.map((cat) => (
                      <DropdownMenuItem
                        key={cat.name}
                        onClick={() => onSelectTemplateCategory(cat.name)}
                        className="flex items-center justify-between text-xs cursor-pointer rounded-md"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Check
                            className={cn(
                              'h-3.5 w-3.5 text-primary shrink-0',
                              selectedTemplateCategory === cat.name && isTemplatesOpen ? 'opacity-100' : 'opacity-0'
                            )}
                          />
                          <span className="truncate">{cat.name}</span>
                        </span>
                        <Badge variant="outline" className="text-[10px] h-4 px-1.5 ml-2 shrink-0">
                          {cat.count}
                        </Badge>
                      </DropdownMenuItem>
                    ))}
                  </div>
                </ScrollArea>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : onToggleTemplates ? (
            <Button
              type="button"
              onClick={onToggleTemplates}
              variant={isTemplatesOpen ? 'secondary' : 'outline'}
              size="sm"
              className={cn(
                'h-8 px-3 text-xs font-medium rounded-full border-border transition-all',
                isTemplatesOpen && 'border-primary/50 bg-primary/15 text-foreground'
              )}
            >
              <Brush className="mr-1.5 h-3.5 w-3.5" />
              <span>Templates</span>
            </Button>
          ) : null}

          <div className="flex items-center bg-muted/50 p-0.5 rounded-full border border-border">
            <Button
              type="button"
              onClick={onSaveDraft}
              disabled={isBusy}
              variant="ghost"
              size="sm"
              title="Save Draft"
              className="h-7 px-2.5 sm:px-3 text-xs font-medium hover:bg-background hover:shadow-sm transition-all rounded-full"
            >
              {isSavingDraft ? (
                <Loader2 className="h-3.5 w-3.5 sm:mr-1.5 animate-spin text-primary" />
              ) : (
                <Save className="h-3.5 w-3.5 sm:mr-1.5 text-muted-foreground" />
              )}
              <span className="hidden md:inline">{isSavingDraft ? 'Saving...' : 'Save Draft'}</span>
            </Button>

            <div className="w-px h-4 bg-border mx-0.5 hidden sm:block" />

            <Button
              type="button"
              onClick={onPrint}
              disabled={isBusy}
              variant="ghost"
              size="sm"
              title="Print Document"
              className="h-7 px-2 text-xs font-medium hover:bg-background hover:shadow-sm transition-all rounded-full hidden sm:inline-flex"
            >
              <Printer className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          </div>

          {/* Convert to Invoice / View Converted Invoice CTA (Desktop only; also in ⋮ menu on mobile) */}
          {convertedInvoiceId ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-8 px-3 text-xs font-semibold rounded-full border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 transition-all"
            >
              <Link href={`/create-invoice?draftId=${convertedInvoiceId}`}>
                <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                <span>View Invoice</span>
              </Link>
            </Button>
          ) : onConvertToInvoice ? (
            <Button
              type="button"
              onClick={onConvertToInvoice}
              disabled={isBusy}
              variant="outline"
              size="sm"
              title="Convert to Invoice"
              className="h-8 px-3 text-xs font-semibold rounded-full border-primary/40 bg-primary/10 text-foreground hover:bg-primary/20 transition-all"
            >
              {isConverting ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin text-primary" />
              ) : (
                <ArrowRightLeft className="h-3.5 w-3.5 mr-1.5 text-primary" />
              )}
              <span>{isConverting ? 'Converting...' : 'Convert to Invoice'}</span>
            </Button>
          ) : null}
          </div>

          {/* Primary CTA: Always visible, crisp pill */}
          <Button
            type="button"
            onClick={onSavePdf}
            disabled={isBusy}
            size="sm"
            className="h-8 px-3 sm:px-4 text-xs font-semibold rounded-full bg-primary text-primary-foreground shadow-sm shadow-primary/25 hover:brightness-95 dark:hover:brightness-110 transition-all"
          >
            {isSavingPdf ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="mr-1.5 h-3.5 w-3.5" />
            )}
            <span>{isSavingPdf ? 'Saving...' : 'Save PDF'}</span>
          </Button>

          {/* 3-Dots Unified Actions Menu (contains all mobile actions + secondary actions) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="More actions"
                className="h-8 w-8 rounded-full border-border bg-background hover:bg-muted transition-all"
              >
                <MoreVertical className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 rounded-xl">
              {/* Mobile Quick Actions (hidden on desktop where they are in the top bar) */}
              <div className="md:hidden">
                <DropdownMenuLabel className="text-[11px] font-semibold text-muted-foreground">
                  Quick Actions
                </DropdownMenuLabel>
                <DropdownMenuItem onClick={onSaveDraft} disabled={isBusy} className="text-xs cursor-pointer">
                  {isSavingDraft ? (
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin text-primary" />
                  ) : (
                    <Save className="mr-2 h-3.5 w-3.5" />
                  )}
                  {isSavingDraft ? 'Saving Draft...' : 'Save Draft'}
                </DropdownMenuItem>
                {(onToggleTemplates || onSelectTemplateCategory) && (
                  <DropdownMenuItem
                    onClick={() => {
                      if (onToggleTemplates) onToggleTemplates();
                      else if (onSelectTemplateCategory) onSelectTemplateCategory(selectedTemplateCategory);
                    }}
                    className="text-xs cursor-pointer"
                  >
                    <Brush className="mr-2 h-3.5 w-3.5" />
                    Browse Templates
                  </DropdownMenuItem>
                )}
                {convertedInvoiceId ? (
                  <DropdownMenuItem asChild className="text-xs cursor-pointer text-emerald-600 dark:text-emerald-400">
                    <Link href={`/create-invoice?draftId=${convertedInvoiceId}`}>
                      <ExternalLink className="mr-2 h-3.5 w-3.5" />
                      View Linked Invoice
                    </Link>
                  </DropdownMenuItem>
                ) : onConvertToInvoice ? (
                  <DropdownMenuItem onClick={onConvertToInvoice} disabled={isBusy} className="text-xs cursor-pointer">
                    {isConverting ? (
                      <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin text-primary" />
                    ) : (
                      <ArrowRightLeft className="mr-2 h-3.5 w-3.5 text-primary" />
                    )}
                    {isConverting ? 'Converting...' : 'Convert to Invoice'}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
              </div>
              {moreMenuItems}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}

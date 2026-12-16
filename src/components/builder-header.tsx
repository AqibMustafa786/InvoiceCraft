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
    <header className="sticky top-0 z-30 w-full border-b border-border/60 bg-background/85 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70 shadow-sm print-hide">
      <div className="container mx-auto px-3 sm:px-4 md:px-8 h-14 md:h-16 flex items-center justify-between gap-2 md:gap-3">
        {/* Left: Back to Dashboard + Title + Live Document Pill */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-8 px-2 sm:px-2.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/70 rounded-lg shrink-0"
          >
            <Link href={dashboardHref}>
              <ArrowLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
          </Button>

          <div className="h-5 w-px bg-border/60 hidden sm:block" />

          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-1 rounded-full bg-gradient-to-b from-primary to-violet-500 hidden md:block shrink-0" />
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-base md:text-lg font-bold tracking-tight truncate bg-gradient-to-r from-foreground to-foreground/75 bg-clip-text text-transparent">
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
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Templates Category Dropdown right next to Save Draft */}
          {templateCategories && templateCategories.length > 0 && onSelectTemplateCategory ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant={isTemplatesOpen ? 'secondary' : 'outline'}
                  size="sm"
                  className={cn(
                    'h-8 sm:h-9 px-2 sm:px-3 text-xs font-medium rounded-lg border-border/60 transition-all',
                    isTemplatesOpen && 'border-primary/40 bg-primary/10 text-primary'
                  )}
                >
                  <Brush className="h-3.5 w-3.5 sm:mr-1.5" />
                  <span className="hidden sm:inline">Templates</span>
                  <ChevronDown className="ml-1 h-3 w-3 sm:h-3.5 sm:w-3.5 opacity-60" />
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
                'h-9 px-3 text-xs font-medium rounded-lg border-border/60 transition-all',
                isTemplatesOpen && 'border-primary/40 bg-primary/10 text-primary'
              )}
            >
              <Brush className="mr-1.5 h-3.5 w-3.5" />
              <span>Templates</span>
            </Button>
          ) : null}

          <div className="flex items-center bg-muted/40 p-0.5 sm:p-1 rounded-lg border border-border/60">
            <Button
              type="button"
              onClick={onSaveDraft}
              disabled={isBusy}
              variant="ghost"
              size="sm"
              title="Save Draft"
              className="h-7 px-2 sm:px-3 text-xs font-medium hover:bg-background hover:shadow-sm transition-all rounded-md"
            >
              {isSavingDraft ? (
                <Loader2 className="h-3.5 w-3.5 sm:mr-1.5 animate-spin text-primary" />
              ) : (
                <Save className="h-3.5 w-3.5 sm:mr-1.5 text-muted-foreground" />
              )}
              <span className="hidden md:inline">{isSavingDraft ? 'Saving...' : 'Save Draft'}</span>
            </Button>

            <div className="w-px h-4 bg-border/60 mx-0.5 hidden sm:block" />

            <Button
              type="button"
              onClick={onPrint}
              disabled={isBusy}
              variant="ghost"
              size="sm"
              title="Print Document"
              className="h-7 px-2 text-xs font-medium hover:bg-background hover:shadow-sm transition-all rounded-md hidden sm:inline-flex"
            >
              <Printer className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          </div>

          {/* Convert to Invoice / View Converted Invoice CTA (Estimate & Quote) */}
          {convertedInvoiceId ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-8 px-2.5 sm:px-3 text-xs font-semibold rounded-lg border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 transition-all"
            >
              <Link href={`/create-invoice?draftId=${convertedInvoiceId}`}>
                <ExternalLink className="h-3.5 w-3.5 sm:mr-1.5" />
                <span className="hidden md:inline">View Invoice</span>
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
              className="h-8 px-2.5 sm:px-3 text-xs font-semibold rounded-lg border-primary/40 bg-primary/5 text-foreground hover:bg-primary/15 transition-all"
            >
              {isConverting ? (
                <Loader2 className="h-3.5 w-3.5 sm:mr-1.5 animate-spin text-primary" />
              ) : (
                <ArrowRightLeft className="h-3.5 w-3.5 sm:mr-1.5 text-primary" />
              )}
              <span className="hidden md:inline">{isConverting ? 'Converting...' : 'Convert to Invoice'}</span>
            </Button>
          ) : null}

          {/* Primary CTA: Save to Dashboard & Download PDF */}
          <Button
            type="button"
            onClick={onSavePdf}
            disabled={isBusy}
            size="sm"
            className="h-8 sm:h-9 px-2.5 sm:px-3.5 md:px-4 text-xs font-semibold rounded-lg bg-gradient-to-r from-primary via-primary to-violet-600 text-primary-foreground shadow-md shadow-primary/25 hover:shadow-lg hover:shadow-primary/30 hover:opacity-95 transition-all"
          >
            {isSavingPdf ? (
              <Loader2 className="mr-1 sm:mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="mr-1 sm:mr-1.5 h-3.5 w-3.5" />
            )}
            <span>{isSavingPdf ? 'Saving...' : 'Save PDF'}</span>
          </Button>

          {moreMenuItems && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg border-border/60 bg-background/60 hover:bg-background hover:border-primary/30 transition-all"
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

import type { Dispatch, SetStateAction } from 'react';
import type { DocumentStatus } from '@/lib/types';
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
  SheetClose,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/datepicker";
import { Filter, Search, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DashboardFilters {
  clientName: string;
  status: DocumentStatus | null;
  amountMin: number | null;
  amountMax: number | null;
  dateFrom: Date | null;
  dateTo: Date | null;
}

interface FilterSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: DashboardFilters;
  onFiltersChange: Dispatch<SetStateAction<DashboardFilters>>;
  onReset: () => void;
}

const STATUS_OPTIONS: DocumentStatus[] = ['draft', 'sent', 'paid', 'overdue', 'accepted', 'rejected', 'expired'];

export function FilterSheet({ open, onOpenChange, filters, onFiltersChange, onReset }: FilterSheetProps) {
  const handleReset = () => {
    onReset();
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex flex-col w-full sm:max-w-[380px] p-0 bg-card border-l border-border shadow-2xl">
        {/* Clean Bento Header */}
        <SheetHeader className="px-5 pt-5 pb-4 pr-12 border-b border-border text-left">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <Filter className="h-4 w-4" />
            </div>
            <div>
              <SheetTitle className="text-base font-semibold tracking-tight">Filter Documents</SheetTitle>
              <SheetDescription className="text-xs">
                Refine your list by client, status, amount, or date.
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        {/* Scrollable Filter Controls */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {/* Client Name Search */}
          <div className="space-y-1.5">
            <Label htmlFor="filter-clientName" className="text-xs font-semibold text-foreground">
              Client or Company
            </Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                id="filter-clientName"
                value={filters.clientName}
                onChange={(e) => onFiltersChange(f => ({ ...f, clientName: e.target.value }))}
                placeholder="Search by client or company..."
                className="pl-9 h-9 text-xs rounded-xl border-border bg-background"
              />
            </div>
          </div>

          {/* Status Pill Selector (Matches Template Pill Aesthetics) */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-foreground">Status</Label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onFiltersChange(f => ({ ...f, status: null }))}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-medium border transition-all',
                  filters.status === null
                    ? 'bg-foreground text-background border-foreground shadow-sm'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/60'
                )}
              >
                All
              </button>
              {STATUS_OPTIONS.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => onFiltersChange(f => ({ ...f, status }))}
                  className={cn(
                    'px-3 py-1.5 rounded-full text-xs font-medium capitalize border transition-all',
                    filters.status === status
                      ? 'bg-foreground text-background border-foreground shadow-sm'
                      : 'bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/60'
                  )}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {/* Amount Range */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Amount Range</Label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-[11px] text-muted-foreground block mb-1">Min Amount</span>
                <Input
                  id="filter-amountMin"
                  type="number"
                  value={filters.amountMin ?? ''}
                  onChange={(e) => onFiltersChange(f => ({ ...f, amountMin: e.target.value ? parseFloat(e.target.value) : null }))}
                  placeholder="$0"
                  className="h-9 text-xs rounded-xl border-border bg-background"
                />
              </div>
              <div>
                <span className="text-[11px] text-muted-foreground block mb-1">Max Amount</span>
                <Input
                  id="filter-amountMax"
                  type="number"
                  value={filters.amountMax ?? ''}
                  onChange={(e) => onFiltersChange(f => ({ ...f, amountMax: e.target.value ? parseFloat(e.target.value) : null }))}
                  placeholder="$1000"
                  className="h-9 text-xs rounded-xl border-border bg-background"
                />
              </div>
            </div>
          </div>

          {/* Date Range */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Date Range</Label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-[11px] text-muted-foreground block mb-1">From Date</span>
                <DatePicker
                  date={filters.dateFrom ?? undefined}
                  setDate={(date) => onFiltersChange(f => ({ ...f, dateFrom: date || null }))}
                  className="h-9 text-xs rounded-xl"
                />
              </div>
              <div>
                <span className="text-[11px] text-muted-foreground block mb-1">To Date</span>
                <DatePicker
                  date={filters.dateTo ?? undefined}
                  setDate={(date) => onFiltersChange(f => ({ ...f, dateTo: date || null }))}
                  className="h-9 text-xs rounded-xl"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Pill Footer */}
        <SheetFooter className="px-5 py-4 border-t border-border bg-muted/20 flex flex-row items-center justify-between gap-2 sm:space-x-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleReset}
            className="rounded-full h-9 px-4 text-xs font-medium border-border flex-1"
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset
          </Button>
          <SheetClose asChild>
            <Button
              size="sm"
              className="rounded-full h-9 px-5 text-xs font-semibold bg-primary text-primary-foreground shadow-sm flex-1"
            >
              Apply Filters
            </Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

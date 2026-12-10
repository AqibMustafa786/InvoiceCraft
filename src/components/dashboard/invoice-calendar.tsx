'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  format,
  isSameMonth,
  isSameDay,
  isToday,
} from 'date-fns';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import type { Invoice, Estimate, Quote, InsuranceDocument } from '@/lib/types';
import { toDateSafe, cn } from '@/lib/utils';

type AnyDoc = Invoice | Estimate | Quote | InsuranceDocument;

interface InvoiceCalendarProps {
  documents: AnyDoc[];
  className?: string;
}

const WEEKDAYS = ['Mo', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function InvoiceCalendar({ documents, className }: InvoiceCalendarProps) {
  const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  // Map YYYY-MM-DD -> array of documents on that date (dueDate or invoiceDate or createdAt)
  const docsByDate = useMemo(() => {
    const map = new Map<string, AnyDoc[]>();
    documents.forEach((doc: any) => {
      const dateVal =
        toDateSafe(doc.dueDate) ||
        toDateSafe(doc.invoiceDate) ||
        toDateSafe(doc.estimateDate) ||
        toDateSafe(doc.createdAt);
      if (dateVal) {
        const key = format(dateVal, 'yyyy-MM-dd');
        const list = map.get(key) || [];
        list.push(doc);
        map.set(key, list);
      }
    });
    return map;
  }, [documents]);

  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: gridStart, end: gridEnd });
  }, [currentMonth]);

  const selectedKey = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null;
  const selectedDocs = selectedKey ? docsByDate.get(selectedKey) || [] : [];

  const getDocUrl = (doc: any) => {
    const docType = doc.documentType || (doc.policyNumber ? 'insurance' : 'invoice');
    if (docType === 'invoice') return `/create-invoice?draftId=${doc.id}`;
    if (docType === 'estimate') return `/create-estimate?draftId=${doc.id}`;
    if (docType === 'quote') return `/create-quote?draftId=${doc.id}`;
    return `/create-insurance?draftId=${doc.id}`;
  };

  return (
    <div
      className={cn(
        'rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] flex flex-col justify-between',
        className
      )}
    >
      {/* Month Header + Arrows (Exact Reference Style) */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-semibold tracking-tight text-foreground">
          {format(currentMonth, 'MMMM yyyy')}
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
            className="h-7 w-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
            className="h-7 w-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-1 mb-2 text-center">
        {WEEKDAYS.map((day) => (
          <div key={day} className="text-[11px] font-medium text-muted-foreground py-1">
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Days Grid */}
      <div className="grid grid-cols-7 gap-y-1.5 gap-x-1 text-center">
        {calendarDays.map((day) => {
          const key = format(day, 'yyyy-MM-dd');
          const inMonth = isSameMonth(day, currentMonth);
          const dayDocs = docsByDate.get(key) || [];
          const hasDocs = dayDocs.length > 0;
          const isSelected = selectedDate ? isSameDay(day, selectedDate) : false;
          const today = isToday(day);

          return (
            <div key={key} className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => setSelectedDate(isSelected ? null : day)}
                title={hasDocs ? `${dayDocs.length} document(s) on ${format(day, 'MMM d')}` : format(day, 'MMM d, yyyy')}
                className={cn(
                  'relative h-9 w-9 rounded-full text-xs font-medium flex items-center justify-center transition-all duration-150',
                  !inMonth && 'text-muted-foreground/35',
                  inMonth && !hasDocs && !isSelected && !today && 'text-foreground/85 hover:bg-muted/70',
                  hasDocs && !isSelected && 'bg-primary/20 text-foreground font-semibold ring-1 ring-primary/40 shadow-sm hover:bg-primary/30',
                  today && !isSelected && !hasDocs && 'ring-1 ring-foreground/40 text-foreground font-semibold',
                  isSelected && 'bg-primary text-primary-foreground font-bold shadow-md shadow-primary/30'
                )}
              >
                {format(day, 'd')}
                {hasDocs && !isSelected && (
                  <span className="absolute bottom-1 h-1 w-1 rounded-full bg-primary" />
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Selected Day Document Preview */}
      {selectedDate && (
        <div className="mt-4 pt-3 border-t border-border space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="font-semibold text-foreground">{format(selectedDate, 'MMM d, yyyy')}</span>
            <span>{selectedDocs.length} {selectedDocs.length === 1 ? 'item' : 'items'}</span>
          </div>
          {selectedDocs.length > 0 ? (
            <div className="space-y-1 max-h-24 overflow-y-auto">
              {selectedDocs.slice(0, 3).map((doc: any) => (
                <Link
                  key={doc.id}
                  href={getDocUrl(doc)}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-muted/50 hover:bg-muted text-xs transition-colors"
                >
                  <span className="flex items-center gap-1.5 truncate font-medium text-foreground">
                    <FileText className="h-3 w-3 text-primary shrink-0" />
                    <span className="truncate">{doc.invoiceNumber || doc.estimateNumber || doc.policyNumber || 'Document'}</span>
                  </span>
                  <span className="text-[11px] text-muted-foreground capitalize shrink-0">{doc.status || 'draft'}</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">No documents scheduled on this date.</p>
          )}
        </div>
      )}
    </div>
  );
}

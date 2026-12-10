'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDistanceToNow } from 'date-fns';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
} from 'recharts';
import {
  ArrowUpRight,
  ArrowDownRight,
  Link2,
  FileText,
  CheckCircle2,
  AlertCircle,
  Clock,
  Shield,
  ArrowRight,
} from 'lucide-react';
import type { Invoice, Estimate, Quote, InsuranceDocument, Client } from '@/lib/types';
import { toDateSafe, toNumberSafe, cn } from '@/lib/utils';
import { InvoiceCalendar } from '@/components/dashboard/invoice-calendar';

type AnyDoc = Invoice | Estimate | Quote | InsuranceDocument;

interface BentoOverviewProps {
  invoices: Invoice[];
  estimates: Estimate[];
  quotes: Quote[];
  insuranceDocs: InsuranceDocument[];
  clients: Client[];
  calculateTotal: (doc: AnyDoc) => number;
  currencySymbols: Record<string, string>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function BentoOverview({
  invoices,
  estimates,
  quotes,
  insuranceDocs,
  clients,
  calculateTotal,
  currencySymbols,
}: BentoOverviewProps) {
  const router = useRouter();

  const allDocs = useMemo(() => {
    return [...invoices, ...estimates, ...quotes, ...insuranceDocs].sort((a, b) => {
      const da = toDateSafe((a as any).updatedAt || a.createdAt)?.getTime() || 0;
      const db = toDateSafe((b as any).updatedAt || b.createdAt)?.getTime() || 0;
      return db - da;
    });
  }, [invoices, estimates, quotes, insuranceDocs]);

  const symbol = currencySymbols[(invoices[0] as any)?.currency || 'USD'] || '$';

  // 1. Monthly Revenue / Volume Pill Bar Data (Jan -> Dec)
  const monthlyData = useMemo(() => {
    const totals = new Array(12).fill(0);
    const counts = new Array(12).fill(0);
    const currentMonth = new Date().getMonth();

    invoices.forEach((inv) => {
      const d = toDateSafe((inv as any).invoiceDate || inv.createdAt);
      if (d) {
        const m = d.getMonth();
        totals[m] += calculateTotal(inv);
        counts[m] += 1;
      }
    });

    const maxVal = Math.max(...totals, 1);
    const hasAnyValue = totals.some((v) => v > 0);
    // Find peak month to highlight with primary gradient (or current month if no data yet)
    const peakIndex = hasAnyValue
      ? totals.indexOf(Math.max(...totals))
      : currentMonth;

    // Gentle placeholder wave heights when brand new so the pill chart looks crisp immediately
    const fallbackHeights = [72, 58, 44, 64, 30, 34, 52, 40, 60, 18, 62, 42];

    return MONTHS.map((month, idx) => {
      const rawPct = hasAnyValue
        ? Math.max(12, Math.round((totals[idx] / maxVal) * 100))
        : fallbackHeights[idx];
      return {
        month,
        total: totals[idx],
        count: counts[idx],
        heightPct: rawPct,
        isHighlighted: idx === peakIndex,
      };
    });
  }, [invoices, calculateTotal]);

  // 2. Quadrant KPI Metrics
  const kpis = useMemo(() => {
    const paidInvoices = invoices.filter((i) => i.status === 'paid');
    const pendingInvoices = invoices.filter((i) => i.status === 'sent' || i.status === 'partially-paid');
    const overdueInvoices = invoices.filter((i) => i.status === 'overdue');
    const draftInvoices = invoices.filter((i) => i.status === 'draft');

    const totalRevenue = paidInvoices.reduce((acc, i) => acc + calculateTotal(i), 0);
    const pendingAmount = pendingInvoices.reduce((acc, i) => acc + calculateTotal(i), 0);

    return {
      totalDocs: allDocs.length,
      totalInvoices: invoices.length,
      paidCount: paidInvoices.length,
      pendingCount: pendingInvoices.length,
      overdueCount: overdueInvoices.length,
      draftCount: draftInvoices.length,
      totalRevenue,
      pendingAmount,
      clientCount: clients.length,
    };
  }, [invoices, allDocs.length, clients.length, calculateTotal]);

  // 3. Invoice Performance Pie Data
  const performanceData = useMemo(() => {
    const paid = kpis.paidCount;
    const pending = kpis.pendingCount;
    const draftsOrOverdue = kpis.draftCount + kpis.overdueCount;
    const total = paid + pending + draftsOrOverdue;

    if (total === 0) {
      return [
        { name: 'Paid', value: 70, pct: 70, color: 'hsl(var(--primary))' },
        { name: 'Pending', value: 20, pct: 20, color: '#10b981' },
        { name: 'Draft / Due', value: 10, pct: 10, color: '#f59e0b' },
      ];
    }

    return [
      { name: 'Paid', value: paid, pct: Math.round((paid / total) * 100), color: 'hsl(var(--primary))' },
      { name: 'Pending', value: pending, pct: Math.round((pending / total) * 100), color: '#10b981' },
      { name: 'Draft / Due', value: draftsOrOverdue, pct: Math.round((draftsOrOverdue / total) * 100), color: '#f59e0b' },
    ].filter((d) => d.value > 0);
  }, [kpis]);

  // 4. Top Clients (like Top Routes in reference)
  const topClients = useMemo(() => {
    const map = new Map<string, { id?: string; name: string; company?: string; count: number; revenue: number }>();

    clients.forEach((c) => {
      map.set(c.id, { id: c.id, name: c.name, company: c.companyName, count: 0, revenue: 0 });
    });

    invoices.forEach((inv) => {
      const cid = (inv.client as any)?.clientId || inv.client?.name || 'Client';
      const existing = map.get(cid) || {
        id: (inv.client as any)?.clientId,
        name: inv.client?.name || 'Unnamed Client',
        company: inv.client?.companyName,
        count: 0,
        revenue: 0,
      };
      existing.count += 1;
      existing.revenue += calculateTotal(inv);
      map.set(cid, existing);
    });

    return Array.from(map.values())
      .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
      .slice(0, 5);
  }, [clients, invoices, calculateTotal]);

  const getDocEditUrl = (doc: any) => {
    const docType = doc.documentType || (doc.policyNumber ? 'insurance' : 'invoice');
    if (docType === 'invoice') return `/create-invoice?draftId=${doc.id}`;
    if (docType === 'estimate') return `/create-estimate?draftId=${doc.id}`;
    if (docType === 'quote') return `/create-quote?draftId=${doc.id}`;
    return `/create-insurance?draftId=${doc.id}`;
  };

  const getDocNumber = (doc: any) =>
    doc.invoiceNumber || doc.estimateNumber || doc.policyNumber || `#${String(doc.id).slice(0, 8)}`;

  const getStatusTextClass = (status: string) => {
    if (status === 'paid' || status === 'accepted' || status === 'active') return 'text-emerald-600 dark:text-emerald-400';
    if (status === 'sent' || status === 'partially-paid') return 'text-amber-600 dark:text-amber-400';
    if (status === 'overdue' || status === 'rejected' || status === 'expired' || status === 'cancelled') return 'text-rose-600 dark:text-rose-400';
    return 'text-muted-foreground';
  };

  return (
    <div className="space-y-5">
      {/* ROW 1: Monthly Pill Bar Chart (8 cols) + 2x2 Quadrant KPI Card (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Revenue Overview Card */}
        <div className="lg:col-span-8 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)]">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-sm sm:text-base font-semibold tracking-tight text-foreground">
                Revenue Overview
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Monthly billing volume across the year
              </p>
            </div>
            <Link
              href="/dashboard/analytics"
              title="Open Full Analytics"
              className="h-9 w-9 rounded-xl bg-primary/15 text-primary hover:bg-primary/25 flex items-center justify-center transition-colors"
            >
              <Link2 className="h-4 w-4" />
            </Link>
          </div>

          <div className="flex items-end gap-3 h-44 pt-2">
            {/* Y-axis percentage ticks */}
            <div className="hidden sm:flex flex-col justify-between h-full pb-6 text-[11px] text-muted-foreground font-medium pr-1">
              <span>100%</span>
              <span>70%</span>
              <span>40%</span>
              <span>0%</span>
            </div>

            {/* 12 Rounded Pill Bars (Exact Reference Style) */}
            <div className="flex-1 grid grid-cols-12 gap-1.5 sm:gap-3 items-end h-full">
              {monthlyData.map((item) => (
                <div key={item.month} className="flex flex-col items-center justify-end h-full gap-2 group">
                  <div className="relative w-full flex-1 flex items-end justify-center">
                    <div
                      title={`${item.month}: ${symbol}${item.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${item.count} invoices)`}
                      style={{ height: `${item.heightPct}%` }}
                      className={cn(
                        "w-full max-w-[26px] rounded-full transition-all duration-300 group-hover:opacity-90",
                        item.isHighlighted
                          ? "bg-gradient-to-b from-primary via-primary/80 to-primary/20 shadow-md shadow-primary/20"
                          : "bg-muted/90 dark:bg-zinc-800 group-hover:bg-primary/30"
                      )}
                    />
                  </div>
                  <span className={cn(
                    "text-[10px] sm:text-[11px] font-medium",
                    item.isHighlighted ? "text-foreground font-semibold" : "text-muted-foreground"
                  )}>
                    {item.month}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Unified 2x2 Quadrant KPI Card (Exact Reference Style) */}
        <div className="lg:col-span-4 rounded-2xl border border-border bg-card shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] overflow-hidden grid grid-cols-2 divide-x divide-y divide-border">
          <button
            type="button"
            onClick={() => router.push('/dashboard?tab=invoices', { scroll: false })}
            className="p-5 text-left hover:bg-muted/30 transition-colors flex flex-col justify-between"
          >
            <span className="text-xs font-medium text-muted-foreground">Total Invoices</span>
            <div className="my-2 text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {kpis.totalInvoices.toLocaleString()}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              <ArrowUpRight className="h-3.5 w-3.5" />
              {kpis.paidCount} paid
            </span>
          </button>

          <button
            type="button"
            onClick={() => router.push('/dashboard?tab=invoices', { scroll: false })}
            className="p-5 text-left hover:bg-muted/30 transition-colors flex flex-col justify-between"
          >
            <span className="text-xs font-medium text-muted-foreground">Pending</span>
            <div className="my-2 text-2xl font-bold tracking-tight tabular-nums text-foreground truncate">
              {symbol}{kpis.pendingAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
              <ArrowDownRight className="h-3.5 w-3.5" />
              {kpis.pendingCount} awaiting
            </span>
          </button>

          <button
            type="button"
            onClick={() => router.push('/dashboard/analytics')}
            className="p-5 text-left hover:bg-muted/30 transition-colors flex flex-col justify-between"
          >
            <span className="text-xs font-medium text-muted-foreground">Total Revenue</span>
            <div className="my-2 text-2xl font-bold tracking-tight tabular-nums text-foreground truncate">
              {symbol}{kpis.totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              <ArrowUpRight className="h-3.5 w-3.5" />
              Collected
            </span>
          </button>

          <button
            type="button"
            onClick={() => router.push('/dashboard?tab=clients', { scroll: false })}
            className="p-5 text-left hover:bg-muted/30 transition-colors flex flex-col justify-between"
          >
            <span className="text-xs font-medium text-muted-foreground">Total Clients</span>
            <div className="my-2 text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {kpis.clientCount.toLocaleString()}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
              <ArrowUpRight className="h-3.5 w-3.5" />
              {kpis.draftCount} drafts
            </span>
          </button>
        </div>
      </div>

      {/* ROW 2: Recent Documents Table (8 cols) + Performance Pie Chart (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Documents */}
        <div className="lg:col-span-8 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-foreground">
              Recent Documents
            </h2>
            <button
              type="button"
              onClick={() => router.push('/dashboard?tab=invoices', { scroll: false })}
              className="rounded-full border border-primary/50 text-primary hover:bg-primary/10 px-3.5 py-1 text-xs font-medium transition-colors"
            >
              View All Invoices
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-muted/60 text-muted-foreground text-xs">
                  <th className="py-2.5 px-3 font-semibold rounded-l-lg">Doc ID</th>
                  <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">Category</th>
                  <th className="py-2.5 px-3 font-semibold">Client</th>
                  <th className="py-2.5 px-3 font-semibold">Amount</th>
                  <th className="py-2.5 px-3 font-semibold text-right rounded-r-lg">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/80 text-xs">
                {allDocs.length > 0 ? (
                  allDocs.slice(0, 5).map((doc: any) => {
                    const docType = doc.documentType || (doc.policyNumber ? 'insurance' : 'invoice');
                    const clientName = doc.client?.name || doc.policyHolder?.name || 'Unnamed Client';
                    const docSymbol = currencySymbols[doc.currency] || '$';
                    return (
                      <tr
                        key={`${docType}-${doc.id}`}
                        onClick={() => router.push(getDocEditUrl(doc))}
                        className="hover:bg-muted/40 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-3 font-medium text-foreground whitespace-nowrap">
                          {getDocNumber(doc)}
                        </td>
                        <td className="py-3 px-3 text-muted-foreground capitalize hidden sm:table-cell">
                          {doc.category || docType}
                        </td>
                        <td className="py-3 px-3 font-medium text-foreground truncate max-w-[160px]">
                          {clientName}
                        </td>
                        <td className="py-3 px-3 font-semibold tabular-nums text-foreground whitespace-nowrap">
                          {docSymbol}{toNumberSafe(calculateTotal(doc)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className={cn("py-3 px-3 text-right font-semibold capitalize whitespace-nowrap", getStatusTextClass(doc.status || 'draft'))}>
                          {doc.status || 'draft'}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-muted-foreground">
                      No documents yet. Click <strong>Create Document</strong> above to get started.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Invoice Performance Pie Chart (Exact Reference Style) */}
        <div className="lg:col-span-4 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] flex flex-col">
          <h2 className="text-sm sm:text-base font-semibold tracking-tight text-foreground mb-2">
            Invoice Performance
          </h2>
          <div className="flex-1 flex items-center justify-between gap-2 min-h-[190px]">
            <div className="w-[62%] h-[190px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={performanceData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={76}
                    strokeWidth={2}
                    stroke="hsl(var(--card))"
                  >
                    {performanceData.map((entry, idx) => (
                      <Cell key={`cell-${idx}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="w-[38%] space-y-2.5">
              {performanceData.map((item) => (
                <div key={item.name} className="flex items-center justify-between gap-1.5 text-xs">
                  <span className="flex items-center gap-1.5 text-muted-foreground truncate">
                    <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                    <span className="truncate">{item.name}</span>
                  </span>
                  <span className="font-semibold tabular-nums text-foreground">{item.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ROW 3: Recent Activity Feed (8 cols) + Top Clients (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Activity */}
        <div className="lg:col-span-8 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-foreground">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => router.push('/dashboard/settings/audit')}
              className="rounded-full border border-primary/50 text-primary hover:bg-primary/10 px-3.5 py-1 text-xs font-medium transition-colors"
            >
              View All Activity
            </button>
          </div>

          <div className="space-y-3">
            {allDocs.length > 0 ? (
              allDocs.slice(0, 4).map((doc: any) => {
                const docType = doc.documentType || (doc.policyNumber ? 'insurance' : 'invoice');
                const clientName = doc.client?.name || doc.policyHolder?.name || 'Client';
                const updatedDate = toDateSafe(doc.updatedAt || doc.createdAt);
                const timeAgo = updatedDate ? formatDistanceToNow(updatedDate, { addSuffix: true }) : 'Recently';
                const isPaid = doc.status === 'paid' || doc.status === 'accepted' || doc.status === 'active';
                const isOverdue = doc.status === 'overdue' || doc.status === 'rejected';

                return (
                  <Link
                    key={`act-${docType}-${doc.id}`}
                    href={getDocEditUrl(doc)}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-muted/50 transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          "h-10 w-10 rounded-xl flex items-center justify-center shrink-0",
                          isPaid
                            ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                            : isOverdue
                              ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
                              : "bg-primary/15 text-primary"
                        )}
                      >
                        {isPaid ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : isOverdue ? (
                          <AlertCircle className="h-4 w-4" />
                        ) : docType === 'insurance' ? (
                          <Shield className="h-4 w-4" />
                        ) : (
                          <FileText className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-foreground group-hover:text-primary transition-colors truncate capitalize">
                          {docType} {doc.status === 'draft' ? 'Saved as Draft' : doc.status}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {getDocNumber(doc)} for {clientName}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] text-muted-foreground whitespace-nowrap shrink-0 flex items-center gap-1">
                      <Clock className="h-3 w-3 hidden sm:inline opacity-60" />
                      {timeAgo}
                    </span>
                  </Link>
                );
              })
            ) : (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No recent activity yet. Create your first invoice or client to see activity here.
              </p>
            )}
          </div>
        </div>

        {/* Top Clients + Schedule Calendar (4 cols) */}
        <div className="lg:col-span-4 space-y-5">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)]">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-sm sm:text-base font-semibold tracking-tight text-foreground">
                Top Clients
              </h2>
              <button
                type="button"
                onClick={() => router.push('/dashboard?tab=clients', { scroll: false })}
                className="text-xs font-medium text-primary hover:underline"
              >
                See all
              </button>
            </div>

            <div className="space-y-3">
              {topClients.length > 0 ? (
                topClients.map((c, idx) => (
                  <div
                    key={c.id || `${c.name}-${idx}`}
                    onClick={() => c.id && router.push(`/dashboard/clients/${c.id}`)}
                    className={cn(
                      "flex items-center justify-between gap-2 py-1.5 px-2 -mx-2 rounded-lg transition-colors text-xs",
                      c.id && "cursor-pointer hover:bg-muted/50"
                    )}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 font-semibold text-foreground">
                      <span className="truncate">{c.name}</span>
                      {c.company && (
                        <>
                          <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className="text-muted-foreground font-normal truncate">{c.company}</span>
                        </>
                      )}
                    </div>
                    <span className="text-muted-foreground font-medium whitespace-nowrap shrink-0 tabular-nums">
                      {c.count} {c.count === 1 ? 'Invoice' : 'Invoices'}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No clients added yet.
                </p>
              )}
            </div>
          </div>

          <InvoiceCalendar documents={allDocs} />
        </div>
      </div>
    </div>
  );
}

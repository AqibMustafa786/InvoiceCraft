'use client';

import { useMemo, useState } from 'react';
import { useUserAuth } from '@/context/auth-provider';
import { useCollection, useDoc, deleteDocumentNonBlocking, updateDocumentNonBlocking } from '@/firebase';
import { collection, query, where, doc } from 'firebase/firestore';
import type { Client, Estimate, Invoice, Quote, AuditLogEntry, DocumentStatus } from '@/lib/types';
import { useParams, useRouter } from 'next/navigation';
import {
  Area,
  AreaChart,
  Pie,
  PieChart,
  Cell,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import dynamic from 'next/dynamic';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import {
  Mail,
  Phone,
  Edit,
  ArrowLeft,
  FilePlus2,
  FileText,
  FileQuestion,
  Trash2,
  History,
  MoreHorizontal,
  Loader2,
  MapPin,
  Globe,
  Hash,
  Copy,
  Check,
  Search,
  Building2,
  Clock,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  StickyNote,
} from 'lucide-react';
import Link from 'next/link';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { format, subYears, eachMonthOfInterval, isAfter, formatDistanceToNow } from 'date-fns';
import { ClientFormDialog } from '@/components/dashboard/client-form-dialog';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { HistoryModal } from '@/components/dashboard/history-modal';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { motion } from 'framer-motion';
import { useFirebase, useMemoFirebase } from '@/firebase/provider';
import { toDateSafe, toNumberSafe, cn } from '@/lib/utils';
import { sendDocumentByEmail } from '@/app/actions';

const PDFDownloadButton = dynamic(
  () => import('@/components/pdf/pdf-download-button').then(mod => mod.PDFDownloadButton),
  { ssr: false }
);

const STATUS_COLORS: Record<string, string> = {
  paid: '#10b981',
  accepted: '#10b981',
  active: '#10b981',
  sent: '#f59e0b',
  'partially-paid': '#f59e0b',
  overdue: '#ef4444',
  rejected: '#ef4444',
  expired: '#71717a',
  cancelled: '#71717a',
  draft: 'hsl(var(--primary))',
};

const currencySymbols: Record<string, string> = {
  USD: '$', CAD: '$', AUD: '$', NZD: '$', SGD: '$', EUR: '€', GBP: '£', JPY: '¥', PKR: '₨ ',
};

const STATUS_OPTIONS: DocumentStatus[] = ['draft', 'sent', 'paid', 'overdue', 'accepted', 'rejected', 'expired'];

const safeFormat = (date: any, formatString: string) => {
  const d = toDateSafe(date);
  return d ? format(d, formatString) : '—';
};

export default function ClientPage() {
  const { firestore } = useFirebase();
  const { user, userProfile } = useUserAuth();
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();
  const { clientId } = params;

  const [isClientDialogOpen, setIsClientDialogOpen] = useState(false);
  const [historyModalState, setHistoryModalState] = useState<{ isOpen: boolean; auditLog: AuditLogEntry[] }>({
    isOpen: false,
    auditLog: [],
  });
  const [deleteCandidate, setDeleteCandidate] = useState<{ id: string; collection: string } | null>(null);
  const [isSendingEmail, setIsSendingEmail] = useState<string | null>(null);
  const [docTab, setDocTab] = useState<'invoices' | 'estimates' | 'quotes'>('invoices');
  const [docSearch, setDocSearch] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const companyId = userProfile?.companyId || user?.uid;

  // Firestore Refs
  const clientRef = useMemoFirebase(() => {
    if (!firestore || !companyId || !clientId) return null;
    return doc(firestore, 'companies', companyId, 'clients', clientId as string);
  }, [firestore, companyId, clientId]);

  const invoicesQuery = useMemoFirebase(() => {
    if (!firestore || !companyId || !clientId) return null;
    return query(collection(firestore, 'companies', companyId, 'invoices'), where('client.clientId', '==', clientId));
  }, [firestore, companyId, clientId]);

  const estimatesQuery = useMemoFirebase(() => {
    if (!firestore || !companyId || !clientId) return null;
    return query(collection(firestore, 'companies', companyId, 'estimates'), where('client.clientId', '==', clientId));
  }, [firestore, companyId, clientId]);

  const quotesQuery = useMemoFirebase(() => {
    if (!firestore || !companyId || !clientId) return null;
    return query(collection(firestore, 'companies', companyId, 'quotes'), where('client.clientId', '==', clientId));
  }, [firestore, companyId, clientId]);

  const { data: rawClient, isLoading: isClientLoading } = useDoc<Client>(clientRef);
  const { data: rawInvoices, isLoading: isInvoicesLoading } = useCollection<Invoice>(invoicesQuery);
  const { data: rawEstimates } = useCollection<Estimate>(estimatesQuery);
  const { data: rawQuotes } = useCollection<Quote>(quotesQuery);

  const client = rawClient;
  const invoices = useMemo(
    () =>
      [...(rawInvoices || [])].sort(
        (a, b) => (toDateSafe(b.updatedAt || b.createdAt)?.getTime() || 0) - (toDateSafe(a.updatedAt || a.createdAt)?.getTime() || 0)
      ),
    [rawInvoices]
  );
  const estimates = useMemo(
    () =>
      [...(rawEstimates || [])].sort(
        (a, b) => (toDateSafe(b.updatedAt || b.createdAt)?.getTime() || 0) - (toDateSafe(a.updatedAt || a.createdAt)?.getTime() || 0)
      ),
    [rawEstimates]
  );
  const quotes = useMemo(
    () =>
      [...(rawQuotes || [])].sort(
        (a, b) => (toDateSafe(b.updatedAt || b.createdAt)?.getTime() || 0) - (toDateSafe(a.updatedAt || a.createdAt)?.getTime() || 0)
      ),
    [rawQuotes]
  );

  const symbol = currencySymbols[(invoices[0] as any)?.currency || 'USD'] || '$';

  // Client Financial KPIs
  const stats = useMemo(() => {
    const paidInvoices = invoices.filter((i) => i.status === 'paid');
    const totalRevenue = paidInvoices.reduce((acc, i) => acc + toNumberSafe(i.summary?.grandTotal), 0);
    const pending = invoices
      .filter((i) => i.status === 'sent' || i.status === 'partially-paid')
      .reduce((acc, i) => acc + Math.max(0, toNumberSafe(i.summary?.grandTotal) - toNumberSafe(i.amountPaid)), 0);
    const overdue = invoices
      .filter((i) => i.status === 'overdue')
      .reduce((acc, i) => acc + Math.max(0, toNumberSafe(i.summary?.grandTotal) - toNumberSafe(i.amountPaid)), 0);
    const totalDocs = invoices.length + estimates.length + quotes.length;
    const paidRate = invoices.length > 0 ? Math.round((paidInvoices.length / invoices.length) * 100) : 0;

    return { totalRevenue, pending, overdue, totalDocs, paidCount: paidInvoices.length, paidRate };
  }, [invoices, estimates.length, quotes.length]);

  // Revenue Trend (Last 12 Months)
  const revenueChartData = useMemo(() => {
    const now = new Date();
    const months = eachMonthOfInterval({ start: subYears(now, 1), end: now });
    const dataMap = new Map(months.map((d) => [format(d, 'MMM yy'), { name: format(d, 'MMM'), revenue: 0 }]));

    invoices.forEach((inv) => {
      const date = toDateSafe(inv.invoiceDate || inv.createdAt);
      if (date && isAfter(date, subYears(now, 1))) {
        const key = format(date, 'MMM yy');
        if (dataMap.has(key)) {
          dataMap.get(key)!.revenue += toNumberSafe(inv.summary?.grandTotal);
        }
      }
    });
    return Array.from(dataMap.values());
  }, [invoices]);

  // Status Distribution for Donut Chart
  const statusDistribution = useMemo(() => {
    if (!invoices.length) {
      return [{ name: 'No Invoices', value: 1, pct: 0, color: 'hsl(var(--muted))' }];
    }
    const counts: Record<string, number> = {};
    invoices.forEach((inv) => {
      const st = inv.status || 'draft';
      counts[st] = (counts[st] || 0) + 1;
    });
    const total = invoices.length;
    return Object.entries(counts).map(([name, value]) => ({
      name: name.charAt(0).toUpperCase() + name.slice(1),
      value,
      pct: Math.round((value / total) * 100),
      color: STATUS_COLORS[name.toLowerCase()] || 'hsl(var(--primary))',
    }));
  }, [invoices]);

  // Recent Activity Timeline across Invoices, Estimates, Quotes
  const recentTimeline = useMemo(() => {
    const combined = [
      ...invoices.map((d) => ({ ...d, _type: 'invoice' as const, _number: d.invoiceNumber, _url: `/create-invoice?draftId=${d.id}` })),
      ...estimates.map((d) => ({ ...d, _type: 'estimate' as const, _number: d.estimateNumber, _url: `/create-estimate?draftId=${d.id}` })),
      ...quotes.map((d) => ({ ...d, _type: 'quote' as const, _number: d.estimateNumber, _url: `/create-quote?draftId=${d.id}` })),
    ];
    return combined
      .sort((a, b) => (toDateSafe(b.updatedAt || b.createdAt)?.getTime() || 0) - (toDateSafe(a.updatedAt || a.createdAt)?.getTime() || 0))
      .slice(0, 5);
  }, [invoices, estimates, quotes]);

  // Filtered Documents for active tab
  const filteredDocs = useMemo(() => {
    const list = docTab === 'invoices' ? invoices : docTab === 'estimates' ? estimates : quotes;
    if (!docSearch.trim()) return list;
    const q = docSearch.toLowerCase();
    return list.filter((d: any) => {
      const num = (d.invoiceNumber || d.estimateNumber || '').toLowerCase();
      const status = (d.status || '').toLowerCase();
      return num.includes(q) || status.includes(q);
    });
  }, [docTab, invoices, estimates, quotes, docSearch]);

  // Actions
  const handleCreateDocument = (docType: 'invoice' | 'estimate' | 'quote') => {
    if (!client) return;
    const q = new URLSearchParams({
      clientId: client.id,
      clientName: client.name,
      clientAddress: client.address || '',
      clientEmail: client.email || '',
    });
    router.push(`/create-${docType}?${q.toString()}`);
  };

  const handleDeleteConfirmed = () => {
    if (!deleteCandidate || !firestore || !companyId) return;
    if (deleteCandidate.id === 'client') {
      if (!clientRef) return;
      deleteDocumentNonBlocking(clientRef);
      toast({ title: 'Client Deleted', description: 'Client has been removed successfully.' });
      router.push('/dashboard?tab=clients');
    } else {
      const targetRef = doc(firestore, 'companies', companyId, deleteCandidate.collection, deleteCandidate.id);
      deleteDocumentNonBlocking(targetRef);
      toast({ title: 'Document Deleted', description: 'The document has been permanently removed.' });
    }
    setDeleteCandidate(null);
  };

  const handleStatusChange = (id: string, collectionName: string, newStatus: DocumentStatus) => {
    if (!firestore || !companyId) return;
    const docRef = doc(firestore, 'companies', companyId, collectionName, id);
    updateDocumentNonBlocking(docRef, { status: newStatus });
    toast({ title: 'Status Updated', description: `Document marked as ${newStatus}.` });
  };

  const handleEmail = async (id: string, type: 'invoice' | 'estimate' | 'quote') => {
    setIsSendingEmail(id);
    try {
      const { success, message } = await sendDocumentByEmail({ docId: id, docType: type });
      toast({
        title: success ? 'Email Sent' : 'Email Failed',
        description: message,
        variant: success ? 'default' : 'destructive',
      });
    } catch {
      toast({
        title: 'Error',
        description: 'An unexpected error occurred while sending the email.',
        variant: 'destructive',
      });
    } finally {
      setIsSendingEmail(null);
    }
  };

  const handleCopy = (label: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1600);
    toast({ title: 'Copied', description: `${label} copied to clipboard.` });
  };

  const handleHistoryClick = (auditLog?: AuditLogEntry[]) => {
    const sortedLog = [...(auditLog || [])].sort((a, b) => {
      const da = toDateSafe(a.timestamp)?.getTime() || 0;
      const db = toDateSafe(b.timestamp)?.getTime() || 0;
      return db - da;
    });
    setHistoryModalState({ isOpen: true, auditLog: sortedLog });
  };

  if (isClientLoading || isInvoicesLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-3">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
        <p className="text-xs text-muted-foreground">Loading client workspace...</p>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="rounded-2xl border border-border bg-card p-12 text-center space-y-4">
        <p className="text-base font-semibold text-foreground">Client not found</p>
        <p className="text-xs text-muted-foreground">This client may have been deleted or belongs to another workspace.</p>
        <Button size="sm" className="rounded-full" onClick={() => router.push('/dashboard?tab=clients')}>
          <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Clients
        </Button>
      </div>
    );
  }

  const accountHealth =
    stats.overdue > 0
      ? { label: 'Overdue Balance', dot: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-500/10 border-rose-500/25' }
      : stats.pending > 0
        ? { label: 'Payment Pending', dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-500/10 border-amber-500/25' }
        : { label: 'Active Client', dot: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/25' };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-5"
    >
      {/* Modals */}
      <ClientFormDialog
        open={isClientDialogOpen}
        onOpenChange={setIsClientDialogOpen}
        client={client}
        onSave={() => setIsClientDialogOpen(false)}
      />
      <HistoryModal
        isOpen={historyModalState.isOpen}
        onClose={() => setHistoryModalState({ isOpen: false, auditLog: [] })}
        auditLog={historyModalState.auditLog}
      />

      {/* 1. LINEAR / STRIPE HERO HEADER + BREADCRUMB */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <Button
            variant="outline"
            size="icon"
            onClick={() => router.push('/dashboard?tab=clients')}
            className="h-9 w-9 rounded-full border-border bg-card hover:bg-muted shrink-0"
            title="Back to Clients"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>

          <Avatar className="h-12 w-12 rounded-2xl border border-border shadow-sm shrink-0">
            <AvatarImage src={client.avatarUrl} alt={client.name} />
            <AvatarFallback className="rounded-2xl bg-primary/15 text-primary font-bold text-base">
              {client.name.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate">
                {client.name}
              </h1>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border',
                  accountHealth.bg,
                  accountHealth.text
                )}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full', accountHealth.dot)} />
                {accountHealth.label}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mt-0.5">
              {client.companyName && (
                <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
                  <Building2 className="h-3 w-3 text-muted-foreground" />
                  {client.companyName}
                </span>
              )}
              {client.email && (
                <span className="inline-flex items-center gap-1 truncate">
                  <Mail className="h-3 w-3 text-muted-foreground" />
                  {client.email}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Crisp Action Pill Bar */}
        <div className="flex items-center gap-2 shrink-0">
          {client.email && (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="rounded-full h-9 px-3.5 text-xs font-medium border-border bg-card hover:bg-muted"
            >
              <a href={`mailto:${client.email}`}>
                <Mail className="mr-1.5 h-3.5 w-3.5" /> Email
              </a>
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsClientDialogOpen(true)}
            className="rounded-full h-9 px-3.5 text-xs font-medium border-border bg-card hover:bg-muted"
          >
            <Edit className="mr-1.5 h-3.5 w-3.5" /> Edit Profile
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                className="rounded-full h-9 px-4 text-xs font-semibold bg-primary text-primary-foreground shadow-sm shadow-primary/25 hover:opacity-90"
              >
                <FilePlus2 className="mr-1.5 h-3.5 w-3.5" /> Create Document
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 rounded-xl">
              <DropdownMenuItem onClick={() => handleCreateDocument('invoice')} className="cursor-pointer text-xs">
                <FileText className="mr-2 h-3.5 w-3.5 text-primary" /> New Invoice
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleCreateDocument('estimate')} className="cursor-pointer text-xs">
                <FileQuestion className="mr-2 h-3.5 w-3.5 text-emerald-500" /> New Estimate
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleCreateDocument('quote')} className="cursor-pointer text-xs">
                <FileText className="mr-2 h-3.5 w-3.5 text-violet-500" /> New Quote
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* 2. UNIFIED 4-SEGMENT HORIZONTAL BENTO KPI STRIP (Matches App Design System) */}
      <div className="rounded-2xl border border-border bg-card shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] overflow-hidden grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border">
        <div className="px-5 py-3.5">
          <div className="text-xl font-bold tracking-tight tabular-nums text-foreground">
            {symbol}{stats.totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground font-medium">
            <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
            <span>Total Paid Revenue</span>
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-xl font-bold tracking-tight tabular-nums text-foreground">
            {symbol}{stats.pending.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground font-medium">
            <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
            <span>Outstanding Balance</span>
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-xl font-bold tracking-tight tabular-nums text-foreground">
            {symbol}{stats.overdue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground font-medium">
            <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />
            <span>Overdue Amount</span>
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-xl font-bold tracking-tight tabular-nums text-foreground">
            {stats.totalDocs} <span className="text-xs font-medium text-muted-foreground">({stats.paidRate}% paid)</span>
          </div>
          <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground font-medium">
            <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
            <span>Total Documents</span>
          </div>
        </div>
      </div>

      {/* 3. ASYMMETRIC 12-COLUMN BENTO WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (8 Cols): Revenue Chart + Documents Hub */}
        <div className="lg:col-span-8 space-y-5">
          {/* Revenue Trend Bento Card */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm sm:text-base font-semibold tracking-tight text-foreground">
                  Billing & Revenue Trend
                </h2>
                <p className="text-xs text-muted-foreground">Last 12 months billing volume for {client.name}</p>
              </div>
              <span className="text-xs font-medium text-muted-foreground px-2.5 py-1 rounded-full bg-muted/60">
                12 Months
              </span>
            </div>
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="clientRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.5} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} tick={{ fill: 'currentColor', opacity: 0.6 }} />
                  <YAxis fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `${symbol}${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`} tick={{ fill: 'currentColor', opacity: 0.6 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderRadius: '12px',
                      border: '1px solid hsl(var(--border))',
                      fontSize: '12px',
                    }}
                    formatter={(value: any) => [`${symbol}${Number(value).toLocaleString()}`, 'Billed']}
                  />
                  <Area type="monotone" dataKey="revenue" stroke="hsl(var(--primary))" strokeWidth={2.5} fill="url(#clientRevGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Client Documents Hub Card */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {/* Pill Tabs */}
              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-muted/60 border border-border/60 w-fit">
                {(
                  [
                    { id: 'invoices', label: 'Invoices', count: invoices.length },
                    { id: 'estimates', label: 'Estimates', count: estimates.length },
                    { id: 'quotes', label: 'Quotes', count: quotes.length },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDocTab(t.id)}
                    className={cn(
                      'px-3.5 py-1 rounded-full text-xs font-medium transition-all',
                      docTab === t.id
                        ? 'bg-foreground text-background font-semibold shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {t.label} <span className="opacity-70 ml-0.5">({t.count})</span>
                  </button>
                ))}
              </div>

              {/* Inline Search */}
              <div className="relative w-full sm:w-56">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder={`Search ${docTab}...`}
                  className="pl-8 h-8 text-xs rounded-full bg-background border-border"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/60">
                  <TableRow className="hover:bg-transparent border-border">
                    <TableHead className="text-xs font-semibold text-foreground py-2.5 rounded-l-lg">Doc #</TableHead>
                    <TableHead className="text-xs font-semibold text-foreground py-2.5">Date</TableHead>
                    <TableHead className="text-xs font-semibold text-foreground py-2.5">Status</TableHead>
                    <TableHead className="text-xs font-semibold text-foreground py-2.5 text-right">Amount</TableHead>
                    <TableHead className="text-xs font-semibold text-foreground py-2.5 text-right rounded-r-lg">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border/70">
                  {filteredDocs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="py-12 text-center">
                        <p className="text-xs font-medium text-muted-foreground">
                          No {docTab} found for {client.name}.
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-3 rounded-full h-8 text-xs border-border"
                          onClick={() => handleCreateDocument(docTab === 'invoices' ? 'invoice' : docTab === 'estimates' ? 'estimate' : 'quote')}
                        >
                          <FilePlus2 className="mr-1.5 h-3.5 w-3.5" />
                          Create {docTab === 'invoices' ? 'Invoice' : docTab === 'estimates' ? 'Estimate' : 'Quote'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredDocs.map((item: any) => {
                      const docType = docTab === 'invoices' ? 'invoice' : docTab === 'estimates' ? 'estimate' : 'quote';
                      const docNumber = item.invoiceNumber || item.estimateNumber || `#${item.id.slice(0, 8)}`;
                      const docDate = item.invoiceDate || item.estimateDate || item.createdAt;
                      const editHref = `/create-${docType}?draftId=${item.id}`;
                      const isPositive = item.status === 'paid' || item.status === 'accepted';
                      const isNegative = item.status === 'overdue' || item.status === 'rejected' || item.status === 'expired';
                      const isPending = item.status === 'sent' || item.status === 'partially-paid';

                      return (
                        <TableRow key={item.id} className="hover:bg-muted/40 border-border/60 transition-colors">
                          <TableCell className="py-3 font-semibold text-xs">
                            <Link href={editHref} className="hover:text-primary transition-colors">
                              {docNumber}
                            </Link>
                          </TableCell>
                          <TableCell className="py-3 text-xs text-muted-foreground whitespace-nowrap">
                            {safeFormat(docDate, 'MMM d, yyyy')}
                          </TableCell>
                          <TableCell className="py-3">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  className={cn(
                                    'inline-flex items-center gap-1.5 text-xs font-semibold capitalize hover:opacity-80',
                                    isPositive
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : isNegative
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : isPending
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-muted-foreground'
                                  )}
                                >
                                  <span
                                    className={cn(
                                      'h-2 w-2 rounded-full',
                                      isPositive
                                        ? 'bg-emerald-500'
                                        : isNegative
                                          ? 'bg-rose-500'
                                          : isPending
                                            ? 'bg-amber-500'
                                            : 'bg-zinc-400'
                                    )}
                                  />
                                  {item.status || 'draft'}
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="rounded-xl">
                                {STATUS_OPTIONS.map((st) => (
                                  <DropdownMenuItem
                                    key={st}
                                    onClick={() => handleStatusChange(item.id, docTab, st)}
                                    className="capitalize text-xs cursor-pointer"
                                  >
                                    {st}
                                  </DropdownMenuItem>
                                ))}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                          <TableCell className="py-3 text-right text-xs font-semibold tabular-nums whitespace-nowrap">
                            {currencySymbols[item.currency] || '$'}
                            {toNumberSafe(item.summary?.grandTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </TableCell>
                          <TableCell className="py-3 text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full hover:bg-muted">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44 rounded-xl">
                                <DropdownMenuItem asChild className="cursor-pointer text-xs">
                                  <Link href={editHref}>
                                    <Edit className="mr-2 h-3.5 w-3.5" /> Open / Edit
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                  <div className="w-full cursor-pointer">
                                    <PDFDownloadButton document={item} fileName={`${docType}_${docNumber}.pdf`} />
                                  </div>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleEmail(item.id, docType)}
                                  disabled={isSendingEmail === item.id}
                                  className="cursor-pointer text-xs"
                                >
                                  {isSendingEmail === item.id ? (
                                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Mail className="mr-2 h-3.5 w-3.5" />
                                  )}
                                  Send Email
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleHistoryClick(item.auditLog)} className="cursor-pointer text-xs">
                                  <History className="mr-2 h-3.5 w-3.5" /> History
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => setDeleteCandidate({ id: item.id, collection: docTab })}
                                  className="text-destructive focus:text-destructive cursor-pointer text-xs"
                                >
                                  <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (4 Cols): Contact CRM Card + Status Donut + Activity Timeline */}
        <div className="lg:col-span-4 space-y-5">
          {/* Contact & Company Profile Card */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-tight text-foreground">Contact Details</h2>
              <button
                type="button"
                onClick={() => setIsClientDialogOpen(true)}
                className="text-xs font-medium text-primary hover:underline"
              >
                Edit
              </button>
            </div>

            <div className="divide-y divide-border/70 text-xs">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-muted-foreground shrink-0">
                  <Mail className="h-3.5 w-3.5" /> Email
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-medium text-foreground truncate">{client.email || 'Not set'}</span>
                  {client.email && (
                    <button
                      type="button"
                      onClick={() => handleCopy('Email', client.email)}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                      title="Copy email"
                    >
                      {copiedField === 'Email' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    </button>
                  )}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-muted-foreground shrink-0">
                  <Phone className="h-3.5 w-3.5" /> Phone
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-medium text-foreground truncate">{client.phone || 'Not set'}</span>
                  {client.phone && (
                    <button
                      type="button"
                      onClick={() => handleCopy('Phone', client.phone!)}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                      title="Copy phone"
                    >
                      {copiedField === 'Phone' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    </button>
                  )}
                </div>
              </div>

              {client.companyName && (
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-muted-foreground shrink-0">
                    <Building2 className="h-3.5 w-3.5" /> Company
                  </span>
                  <span className="font-medium text-foreground truncate">{client.companyName}</span>
                </div>
              )}

              {client.website && (
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-muted-foreground shrink-0">
                    <Globe className="h-3.5 w-3.5" /> Website
                  </span>
                  <a
                    href={client.website.startsWith('http') ? client.website : `https://${client.website}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-primary hover:underline inline-flex items-center gap-1 truncate"
                  >
                    {client.website} <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
              )}

              {client.taxId && (
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-muted-foreground shrink-0">
                    <Hash className="h-3.5 w-3.5" /> Tax ID
                  </span>
                  <span className="font-mono font-medium text-foreground">{client.taxId}</span>
                </div>
              )}

              <div className="py-2.5 space-y-1">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" /> Billing Address
                </span>
                <p className="font-medium text-foreground whitespace-pre-line pl-5 leading-relaxed">
                  {client.address || 'No address provided'}
                </p>
              </div>

              {client.notes && (
                <div className="py-2.5 space-y-1">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <StickyNote className="h-3.5 w-3.5" /> Notes
                  </span>
                  <p className="text-muted-foreground pl-5 leading-relaxed whitespace-pre-line">{client.notes}</p>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-border">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start text-xs text-rose-600 dark:text-rose-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-xl h-8"
                onClick={() => setDeleteCandidate({ id: 'client', collection: 'clients' })}
              >
                <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete Client Profile
              </Button>
            </div>
          </div>

          {/* Invoice Status Breakdown Donut Card */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)]">
            <h2 className="text-sm font-semibold tracking-tight text-foreground mb-2">Invoice Breakdown</h2>
            <div className="flex items-center justify-between gap-2 h-[170px]">
              <div className="w-[58%] h-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusDistribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={68}
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {statusDistribution.map((entry, idx) => (
                        <Cell key={`cell-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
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
              <div className="w-[42%] space-y-2">
                {statusDistribution.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs gap-1">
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

          {/* Recent Activity Timeline */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)]">
            <h2 className="text-sm font-semibold tracking-tight text-foreground mb-3">Recent Activity</h2>
            {recentTimeline.length > 0 ? (
              <div className="space-y-2.5">
                {recentTimeline.map((item: any) => {
                  const isPaid = item.status === 'paid' || item.status === 'accepted';
                  const isOverdue = item.status === 'overdue' || item.status === 'rejected';
                  const ts = toDateSafe(item.updatedAt || item.createdAt);
                  return (
                    <Link
                      key={`${item._type}-${item.id}`}
                      href={item._url}
                      className="flex items-center justify-between gap-2.5 p-2 -mx-2 rounded-xl hover:bg-muted/50 transition-colors group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={cn(
                            'h-8 w-8 rounded-xl flex items-center justify-center shrink-0',
                            isPaid
                              ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                              : isOverdue
                                ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                                : 'bg-primary/15 text-primary'
                          )}
                        >
                          {isPaid ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : isOverdue ? (
                            <AlertCircle className="h-3.5 w-3.5" />
                          ) : (
                            <FileText className="h-3.5 w-3.5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground group-hover:text-primary truncate">
                            {item._number}
                          </p>
                          <p className="text-[11px] text-muted-foreground capitalize truncate">
                            {item._type} • {item.status || 'draft'}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0 flex items-center gap-1">
                        <Clock className="h-3 w-3 opacity-60" />
                        {ts ? formatDistanceToNow(ts, { addSuffix: true }) : 'Recently'}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground py-4 text-center">No activity recorded yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteCandidate !== null} onOpenChange={(open) => !open && setDeleteCandidate(null)}>
        <AlertDialogContent className="rounded-2xl border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the selected{' '}
              {deleteCandidate?.id === 'client' ? 'client profile' : 'document'}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full" onClick={() => setDeleteCandidate(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteConfirmed} className="rounded-full bg-destructive hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.div>
  );
}

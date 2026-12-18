
'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { Quote, LineItem, Estimate, AuditLogEntry, Client } from '@/lib/types';
import { DocumentForm } from '@/components/document-form';
import { DocumentVersionHistoryPanel } from '@/components/document-version-history-panel';
import { ClientDocumentPreview } from '@/components/document-preview';
import { Button } from '@/components/ui/button';
import { Printer, FilePlus, LayoutDashboard, Edit, Share2, Mail, Loader2, MoreVertical, Brush, X, ShieldCheck } from 'lucide-react';
import { addDays, isValid } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { useFirebase, useMemoFirebase } from '@/firebase/provider';
import { doc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { setDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDoc } from '@/firebase/firestore/use-doc';
import { sendDocumentByEmail } from '@/app/actions';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"

import { UpgradeModal } from '@/components/upgrade-modal';
import { checkUsageLimit } from '@/lib/limits';
import { useUserAuth } from '@/context/auth-provider';
import { getCollectionPath } from '@/lib/data-helper';
import { BuilderHeader } from '@/components/builder-header';
import { RevisionHistoryPanel } from '@/components/revision-history-panel';
import { downloadDocumentPDF, buildPdfFileName } from '@/lib/pdf-export';
import { calculateDocumentSummary } from '@/lib/document-pricing';
import { convertSourceDocumentToInvoice } from '@/lib/document-conversion';
import { toDateSafe } from '@/lib/utils';
import { DocumentTemplateSelector, getTemplateCategories } from '@/components/document-template-selector';
import { ScrollArea } from '@/components/ui/scroll-area';
import { motion, AnimatePresence } from 'framer-motion';

const QUOTES_COLLECTION = 'quotes';
const CLIENTS_COLLECTION = 'clients';

const getInitialLineItem = (): LineItem => ({ id: crypto.randomUUID(), name: '', description: '', quantity: 1, unitPrice: 0, taxable: true });

const normalizeAuditLog = (auditLog: any): AuditLogEntry[] => {
  if (!auditLog) return [];
  const entries = Array.isArray(auditLog) ? auditLog : Object.values(auditLog);
  return entries.map((entry: any) => ({
    ...entry,
    timestamp: toDateSafe(entry.timestamp),
  }));
};

const diffQuote = (original: any, updated: any): string[] => {
  const changes: string[] = [];
  if (!original || !updated) return changes;

  const formatKey = (key: string) =>
    key.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase());

  const isDate = (value: any) =>
    value instanceof Date || (value && typeof value.toDate === 'function');

  const formatValue = (value: any): string => {
    if (value === null || value === undefined || value === '') return 'empty';
    if (isDate(value)) return toDateSafe(value)?.toLocaleDateString() || 'invalid date';
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) return '[details]';
    if (typeof value === 'boolean') return value ? 'checked' : 'unchecked';
    const strValue = String(value);
    return `"${strValue.substring(0, 30)}${strValue.length > 30 ? '...' : ''}"`;
  };

  const compareValues = (key: string, originalValue: any, updatedValue: any, prefix = '') => {
    let originalComp = JSON.stringify(originalValue);
    let updatedComp = JSON.stringify(updatedValue);

    if (isDate(originalValue) || isDate(updatedValue)) {
      originalComp = originalValue ? toDateSafe(originalValue)?.toISOString() ?? 'null' : 'null';
      updatedComp = updatedValue ? toDateSafe(updatedValue)?.toISOString() ?? 'null' : 'null';
    }

    if (originalComp !== updatedComp) {
      changes.push(`${prefix}${formatKey(key)} changed from ${formatValue(originalValue)} to ${formatValue(updatedValue)}`);
    }
  };

  const allTopLevelKeys = new Set([...Object.keys(original), ...Object.keys(updated)]);
  allTopLevelKeys.forEach((key) => {
    if (['id', 'auditLog', 'updatedAt', 'createdAt', 'lineItems', 'userId', 'companyId', 'isPublic', 'documentType'].includes(key)) return;

    const originalValue = original[key];
    const updatedValue = updated[key];

    if (updatedValue && typeof updatedValue === 'object' && !Array.isArray(updatedValue) && !isDate(updatedValue)) {
      const subKeys = new Set([...Object.keys(originalValue || {}), ...Object.keys(updatedValue)]);
      subKeys.forEach((subKey) => {
        if (typeof updatedValue[subKey] !== 'object' || isDate(updatedValue[subKey]) || Array.isArray(updatedValue[subKey])) {
          compareValues(subKey, originalValue?.[subKey], updatedValue?.[subKey], `${formatKey(key)} > `);
        }
      });
    } else {
      compareValues(key, originalValue, updatedValue);
    }
  });

  if (JSON.stringify(original.lineItems || []) !== JSON.stringify(updated.lineItems || [])) {
    changes.push('Line items were updated');
  }

  return changes;
};

const getInitialQuote = (): Omit<Quote, 'userId'> => ({
  id: crypto.randomUUID(),
  estimateNumber: `QTE-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`,
  estimateDate: new Date(),
  validUntilDate: addDays(new Date(), 30),
  status: 'draft',

  business: {
    name: 'Your Company',
    address: '123 Main St, Anytown, USA 12345',
    phone: '+1 (123) 456-7890',
    email: 'contact@yourcompany.com',
    website: 'www.yourcompany.com',
    licenseNumber: 'LICENSE-12345',
    logoUrl: '',
    taxId: '',
  },

  client: {
    name: 'Client Name',
    companyName: 'Client Company',
    address: '456 Oak Ave, Someplace, USA 54321',
    phone: '+1 (987) 654-3210',
    email: 'client@example.com',
  },

  lineItems: [{ ...getInitialLineItem(), name: 'Sample Service (e.g., Website Development)', unitPrice: 1500 }],

  summary: {
    subtotal: 1500,
    taxPercentage: 8.25,
    taxAmount: 123.75,
    discount: 0,
    grandTotal: 1623.75,
    shippingCost: 0,
  },

  projectTitle: 'New Project',
  referenceNumber: 'REF-001',

  termsAndConditions: 'This quote is valid for 30 days. Prices are subject to change thereafter. Payment Terms: 50% upfront, 50% on completion.',

  template: 'default',
  documentType: 'quote',
  category: 'Generic',
  language: 'en',
  currency: 'USD',
  fontFamily: 'Inter',
  fontSize: 14,
  companyId: '',
  isPublic: false,
  auditLog: [],
});


function PrintableDocument({ doc, accentColor }: { doc: Quote, accentColor: string }) {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  if (!isMounted) {
    return null;
  }

  const printRoot = document.getElementById('print-container');
  if (!printRoot) {
    return null;
  }

  return createPortal(
    <ClientDocumentPreview document={doc} accentColor={accentColor} id="quote-preview-print" isPrint={true} plan={doc.userId ? 'free' : 'free'} />,
    printRoot
  );
}


import { hasAccess } from '@/lib/permissions';

export default function CreateQuotePage() {
  const [document, setDocument] = useState<Quote | Estimate | null>(null);
  const [originalDocument, setOriginalDocument] = useState<Quote | Estimate | null>(null);
  const [accentColor, setAccentColor] = useState<string>('hsl(var(--primary))');
  const [backgroundColor, setBackgroundColor] = useState<string>('#FFFFFF');
  const [textColor, setTextColor] = useState<string>('#374151');
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const { toast } = useToast();
  const { firestore } = useFirebase();
  const { user, userProfile, isLoading: isUserLoading } = useUserAuth();
  const router = useRouter();
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedTemplateCategory, setSelectedTemplateCategory] = useState<string>('All');
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [isSendingApproval, setIsSendingApproval] = useState(false);
  const quoteTemplateCategories = useMemo(() => getTemplateCategories('quote'), []);
  const searchParams = useSearchParams();

  const draftId = searchParams.get('draftId');
  const prefillClientId = searchParams.get('clientId');
  const companyId = userProfile?.companyId || user?.uid;

  // Permission check
  useEffect(() => {
    if (isUserLoading || !userProfile) return;

    if (!hasAccess(userProfile, 'create:quote')) {
      toast({
        title: "Access Denied",
        description: "You do not have permission to create quotes.",
        variant: "destructive",
      });
      router.push('/dashboard');
    }
  }, [userProfile, isUserLoading, router, toast]);

  const docRef = useMemoFirebase(() => {
    if (!draftId || !firestore) return null;
    const path = getCollectionPath(userProfile, QUOTES_COLLECTION);
    return path ? doc(firestore, path, draftId) : null;
  }, [draftId, firestore, userProfile]);

  const clientRef = useMemoFirebase(() => {
    if (!prefillClientId || !firestore || !companyId) return null;
    return doc(firestore, 'companies', companyId, CLIENTS_COLLECTION, prefillClientId);
  }, [prefillClientId, firestore, companyId]);

  const { data: remoteDraft, isLoading: isDraftLoading } = useDoc<Quote>(docRef);
  const { data: prefillClient, isLoading: isClientLoading } = useDoc<Client>(clientRef);

  const computeSummary = useCallback((est: Estimate | Quote): Quote => {
    const computed = calculateDocumentSummary(est.lineItems, est.summary, est.currency);

    return {
      ...est,
      documentType: 'quote',
      summary: {
        ...est.summary,
        ...computed,
      }
    } as Quote;
  }, []);

  useEffect(() => {
    if (isUserLoading || (draftId && (!docRef || isDraftLoading)) || (prefillClientId && (!clientRef || isClientLoading))) return;
    if (!user) {
      router.push('/login');
      return;
    }

    let initialQuote: Quote;

    if (draftId && remoteDraft) {
      const fromJSON = (key: string, value: any) => {
        if (['estimateDate', 'validUntilDate', 'createdAt', 'updatedAt', 'timestamp'].includes(key) && value) {
          return value.toDate ? value.toDate() : (isValid(new Date(value)) ? new Date(value) : null);
        }
        return value;
      };
      const loadedDraft = JSON.parse(JSON.stringify(remoteDraft), fromJSON);
      initialQuote = {
        ...getInitialQuote(),
        ...loadedDraft,
        id: draftId,
        userId: user.uid,
        auditLog: normalizeAuditLog(loadedDraft.auditLog),
      };
    } else {
      initialQuote = {
        ...getInitialQuote(),
        userId: user.uid,
        companyId: companyId || '',
        auditLog: [
          {
            id: crypto.randomUUID(),
            action: 'created',
            timestamp: new Date(),
            user: { name: user.displayName || user.email, email: user.email },
            version: 1,
          },
        ],
      };

      if (prefillClient) {
        initialQuote.client = {
          clientId: prefillClient.id,
          name: prefillClient.name,
          companyName: prefillClient.companyName,
          address: prefillClient.address,
          phone: prefillClient.phone || '',
          email: prefillClient.email,
        };
      } else if (prefillClientId) {
        initialQuote.client = {
          clientId: prefillClientId,
          name: searchParams.get('clientName') || '',
          address: searchParams.get('clientAddress') || '',
          email: searchParams.get('clientEmail') || '',
          phone: searchParams.get('clientPhone') || '',
          companyName: searchParams.get('clientCompany') || '',
        };
      }
    }

    setDocument(initialQuote);
    setOriginalDocument(JSON.parse(JSON.stringify(initialQuote)));
    setBackgroundColor(initialQuote.backgroundColor || '#FFFFFF');
    setTextColor(initialQuote.textColor || '#374151');
    if (initialQuote.accentColor) setAccentColor(initialQuote.accentColor);

    if (typeof window !== 'undefined' && window.document) {
      const computedColor = getComputedStyle(window.document.documentElement).getPropertyValue('--primary').trim();
      if (computedColor && !initialQuote.accentColor) {
        setAccentColor(`hsl(${computedColor})`);
      }
    }
  }, [draftId, docRef, remoteDraft, isDraftLoading, prefillClientId, clientRef, prefillClient, isClientLoading, user, isUserLoading, companyId, router, searchParams]);

  const handleConvertToInvoice = async () => {
    if (!document || !firestore || !user || !userProfile) return;
    if (!hasAccess(userProfile, 'create:invoice')) {
      toast({
        title: 'Access Denied',
        description: 'You do not have permission to create invoices.',
        variant: 'destructive',
      });
      return;
    }

    setIsConverting(true);
    try {
      const saved = await handleSaveDraft(true);
      if (!saved) return;

      const sourcePath = getCollectionPath(userProfile, QUOTES_COLLECTION);
      const invoicesPath = getCollectionPath(userProfile, 'invoices');
      if (!sourcePath || !invoicesPath) {
        throw new Error('Could not resolve workspace collection paths.');
      }

      const computedQuote = computeSummary(document);
      const result = await convertSourceDocumentToInvoice({
        firestore,
        source: computedQuote,
        sourceCollectionPath: sourcePath,
        invoicesCollectionPath: invoicesPath,
        companyId: userProfile.companyId || user.uid,
        actor: {
          uid: user.uid,
          name: user.displayName || userProfile.name || user.email,
          email: user.email,
        },
      });

      setDocument((prev) =>
        prev
          ? {
              ...prev,
              status: 'converted',
              convertedInvoiceId: result.invoiceId,
              convertedInvoiceNumber: result.invoiceNumber,
            }
          : prev
      );

      toast({
        title: result.alreadyConverted ? 'Already Converted' : 'Converted to Invoice',
        description: result.alreadyConverted
          ? 'Opening the existing linked invoice (no duplicate created).'
          : `Invoice #${result.invoiceNumber} created. Original quote was preserved.`,
      });

      router.push(`/create-invoice?draftId=${result.invoiceId}`);
    } catch (error: any) {
      console.error('Quote conversion error:', error);
      toast({
        title: 'Conversion Failed',
        description: error?.message || 'Could not convert quote to invoice.',
        variant: 'destructive',
      });
    } finally {
      setIsConverting(false);
    }
  };

  const handleSendForApproval = async () => {
    if (!document || !user || !userProfile) return;
    setIsSendingApproval(true);
    try {
      const saved = await handleSaveDraft(true);
      if (!saved) return;

      const idToken = await user.getIdToken();
      const hasClientEmail = Boolean(document.client?.email?.trim());
      const res = await fetch('/api/approvals/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          documentType: 'quote',
          documentId: document.id,
          companyId: userProfile.companyId || user.uid,
          expiresInDays: 14,
          sendEmailToClient: hasClientEmail,
          idempotencyKey: `qte-approve-${document.id}-${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Could not create approval link.');
      }

      if (json.approvalUrl && navigator?.clipboard) {
        await navigator.clipboard.writeText(json.approvalUrl).catch(() => {});
      }

      toast({
        title:
          json.emailStatus === 'sent'
            ? 'Approval Link Sent & Copied!'
            : json.emailStatus === 'failed'
              ? 'Approval Link Created (Email Failed)'
              : 'Approval Link Copied!',
        description:
          json.emailStatus === 'sent'
            ? `Secure approval link emailed to ${document.client.email} and copied to clipboard.`
            : json.emailStatus === 'failed'
              ? `Link copied to clipboard, but email failed: ${json.emailError}`
              : 'Secure approval link copied to clipboard (add client email to send automatically).',
        variant: json.emailStatus === 'failed' ? 'destructive' : 'default',
      });
    } catch (err: any) {
      toast({
        title: 'Approval Request Failed',
        description: err?.message || 'Could not create approval request.',
        variant: 'destructive',
      });
    } finally {
      setIsSendingApproval(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleSaveDraft = async (silent = false): Promise<boolean> => {
    if (!document || !firestore || !user || !userProfile) return false;
    if (!silent) setIsSavingDraft(true);

    try {
      const normalizeDate = (val: any): Timestamp | null => {
        if (!val) return null;
        if (val instanceof Timestamp) return val;
        const d = val.toDate ? val.toDate() : new Date(val);
        return isValid(d) ? Timestamp.fromDate(d) : null;
      };

      const effectiveCompanyId = userProfile.companyId || user.uid;
      const changes = originalDocument ? diffQuote(originalDocument, document) : [];
      const existingLog = normalizeAuditLog(document.auditLog);
      const updatedAuditLog: AuditLogEntry[] = [...existingLog];

      if (changes.length > 0) {
        const newVersion = (existingLog[existingLog.length - 1]?.version || 0) + 1;
        updatedAuditLog.push({
          id: crypto.randomUUID(),
          action: 'updated',
          timestamp: new Date(),
          user: { name: user.displayName || user.email, email: user.email },
          version: newVersion,
          changes,
        });
      }

      const draftToSave: any = {
        ...computeSummary(document),
        userId: user.uid,
        companyId: effectiveCompanyId,
        client: {
          ...document.client,
          clientId: document.client.clientId || null,
        },
        auditLog: updatedAuditLog.map((log) => ({
          ...log,
          timestamp: normalizeDate(log.timestamp) || Timestamp.now(),
        })),
        updatedAt: serverTimestamp(),
        createdAt: document.createdAt || serverTimestamp(),
        accentColor: document.accentColor || accentColor,
        backgroundColor: document.backgroundColor || backgroundColor,
        textColor: document.textColor || textColor,
      };

      const estimateDate = normalizeDate(document.estimateDate);
      if (estimateDate) draftToSave.estimateDate = estimateDate;

      const validUntilDate = normalizeDate(document.validUntilDate);
      if (validUntilDate) draftToSave.validUntilDate = validUntilDate;

      const path = getCollectionPath(userProfile, QUOTES_COLLECTION);
      if (!path) {
        toast({ title: "Error", description: "Could not determine save path.", variant: "destructive" });
        return false;
      }
      const saveDocRef = doc(firestore, path, document.id);
      await setDocumentNonBlocking(saveDocRef, draftToSave, { merge: true });

      const updatedLocalDoc = { ...document, auditLog: updatedAuditLog };
      setDocument(updatedLocalDoc);
      setOriginalDocument(JSON.parse(JSON.stringify(updatedLocalDoc)));

      if (!silent) {
        toast({
          title: "Quote Draft Saved",
          description: "Your quote has been saved to your Dashboard.",
        });
      }
      if (!searchParams.get('draftId')) {
        router.push(`/create-quote?draftId=${document.id}`, { scroll: false });
      }
      return true;
    } finally {
      if (!silent) setIsSavingDraft(false);
    }
  };

  const handleSavePdf = async () => {
    if (!document) return;
    setIsSavingPdf(true);
    try {
      await handleSaveDraft(true);
      const computed = computeSummary(document);
      const fileName = buildPdfFileName(computed.estimateNumber, computed.client?.name, 'Quote');
      const downloaded = await downloadDocumentPDF(computed, fileName, computed.language || 'en', userProfile?.plan || 'free');
      if (downloaded) {
        toast({
          title: "PDF Saved & Downloaded",
          description: `Saved to your Dashboard and downloaded as ${fileName}.`,
        });
      } else {
        toast({
          title: "Saved to Dashboard",
          description: "Your quote is saved. Opening print dialog to save PDF.",
        });
        window.print();
      }
    } finally {
      setIsSavingPdf(false);
    }
  };

  const handleNew = async () => {
    if (!user || !userProfile) return;

    const newQuote = { ...getInitialQuote(), userId: user.uid };
    setDocument(newQuote);
    if (typeof window !== 'undefined' && window.document) {
      const computedColor = getComputedStyle(window.document.documentElement).getPropertyValue('--primary').trim();
      if (computedColor) {
        setAccentColor(`hsl(${computedColor})`);
      }
    }
    router.push('/create-quote');
    toast({
      title: "New Quote",
      description: "A new blank quote has been created.",
    });
  };

  const handleShare = async () => {
    if (!document) return;
    await handleSaveDraft(true);
    const url = `${window.location.origin}/quote/${document.id}`;
    navigator.clipboard.writeText(url);
    toast({
      title: "Link Copied!",
      description: "The shareable link has been copied to your clipboard.",
    });
  };

  const handleEmail = async () => {
    if (!document) return;
    if (!document.client.email) {
      toast({ title: "Client Email Missing", description: "Please enter the client's email address first.", variant: 'destructive' });
      return;
    }

    setIsSendingEmail(true);
    try {
      await handleSaveDraft(true);
      const result = await sendDocumentByEmail({ docId: document.id, docType: 'quote' });

      if (result.success) {
        toast({
          title: "Email Sent",
          description: "The quote has been successfully sent to the client.",
        });
      } else {
        throw new Error(result.message || 'An unknown error occurred.');
      }
    } catch (error: any) {
      console.error("Failed to send email:", error);
      toast({
        title: "Email Failed",
        description: error.message || "Could not send the email. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSendingEmail(false);
    }
  };

  useEffect(() => {
    if (document) {
      const newQuote = computeSummary(document);
      if (JSON.stringify(newQuote.summary) !== JSON.stringify(document.summary)) {
        setDocument(newQuote);
      }
    }
  }, [document, computeSummary]);


  if (!document || (draftId && isDraftLoading) || isUserLoading) {
    return (
      <div className="container mx-auto p-4 md:p-8">
        <h1 className="text-3xl font-bold font-headline">Loading...</h1>
      </div>
    );
  }

  return (
    <>
      <UpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        featureName="Quotes"
      />
      <BuilderHeader
        title="Create Quote"
        documentNumber={document.estimateNumber}
        status={document.status}
        dashboardHref="/dashboard?tab=quotes"
        isSavingDraft={isSavingDraft}
        isSavingPdf={isSavingPdf}
        isTemplatesOpen={isSidebarOpen}
        onToggleTemplates={() => setIsSidebarOpen(!isSidebarOpen)}
        templateCategories={quoteTemplateCategories}
        selectedTemplateCategory={selectedTemplateCategory}
        onSelectTemplateCategory={(cat) => {
          setSelectedTemplateCategory(cat);
          setIsSidebarOpen(true);
        }}
        onSaveDraft={() => handleSaveDraft(false)}
        onSavePdf={handleSavePdf}
        onPrint={handlePrint}
        onConvertToInvoice={handleConvertToInvoice}
        isConverting={isConverting}
        convertedInvoiceId={document.convertedInvoiceId}
        moreMenuItems={
          <>
            <DropdownMenuItem onClick={handleNew}>
              <FilePlus className="mr-2 h-4 w-4" /> New Quote
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handlePrint}>
              <Printer className="mr-2 h-4 w-4" /> Print Preview
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleSendForApproval} disabled={isSendingApproval || document.status === 'converted'}>
              {isSendingApproval ? (<Loader2 className="mr-2 h-4 w-4 animate-spin" />) : (<ShieldCheck className="mr-2 h-4 w-4 text-emerald-600" />)}
              Send for Approval
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleEmail} disabled={isSendingEmail}>
              {isSendingEmail ? (<Loader2 className="mr-2 h-4 w-4 animate-spin" />) : (<Mail className="mr-2 h-4 w-4" />)}
              Email
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setIsSidebarOpen(!isSidebarOpen)}>
              <Brush className="mr-2 h-4 w-4" /> Templates
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/dashboard?tab=quotes">
                <LayoutDashboard className="mr-2 h-4 w-4" /> Dashboard
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleShare}>
              <Share2 className="mr-2 h-4 w-4" /> Share
            </DropdownMenuItem>
          </>
        }
      />
      <div className="builder-canvas">
      <div className="container mx-auto px-3 sm:px-5 md:px-8 py-6">

        <div className="flex flex-col lg:flex-row lg:items-start gap-6">
          <div className={isSidebarOpen ? 'builder-form-column w-full lg:w-[35%] transition-all duration-300' : 'builder-form-column w-full lg:w-1/2 transition-all duration-300'}>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-primary" />
                  <h2 className="text-sm font-bold tracking-tight text-foreground">Quote Editor</h2>
                </div>
                <span className="text-[11px] text-muted-foreground">Fill in details below</span>
              </div>
              <RevisionHistoryPanel
                documentType="quote"
                documentId={draftId || document?.id}
                companyId={companyId}
                onResendApproval={handleSendForApproval}
              />
              <DocumentForm
                document={document}
                setDocument={setDocument as React.Dispatch<React.SetStateAction<Estimate | Quote>>}
                accentColor={accentColor}
                setAccentColor={setAccentColor}
                backgroundColor={backgroundColor}
                setBackgroundColor={setBackgroundColor}
                textColor={textColor}
                setTextColor={setTextColor}
                toast={toast}
                documentType="quote"
              />
              <DocumentVersionHistoryPanel
                documentType="quote"
                documentId={document?.id}
                companyId={companyId}
                currentVersion={(document as any)?.documentVersion}
                onBeforeCommit={() => handleSaveDraft(true)}
                onVersionRestored={(snap) => {
                  const c = snap.canonicalContent;
                  setDocument((prev) =>
                    prev
                      ? ({
                          ...prev,
                          client: c.client ?? prev.client,
                          lineItems: c.lineItems ?? prev.lineItems,
                          summary: c.summary ?? prev.summary,
                          termsAndConditions: c.termsAndConditions ?? prev.termsAndConditions,
                          currency: c.currency ?? prev.currency,
                          documentVersion: snap.versionNumber,
                        } as Quote)
                      : prev
                  );
                }}
              />
            </div>
          </div>
          <div className={isSidebarOpen ? 'w-full lg:w-[35%] transition-all duration-300' : 'w-full lg:w-1/2 transition-all duration-300'}>
            <div className="lg:sticky lg:top-20 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <h2 className="text-sm font-bold tracking-tight text-foreground">Live Preview</h2>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-card border border-border text-muted-foreground">
                  Auto-synced
                </span>
              </div>
              <div className="builder-preview-frame">
                <ClientDocumentPreview document={computeSummary(document)} accentColor={accentColor} backgroundColor={backgroundColor} textColor={textColor} plan={userProfile?.plan || 'free'} />
              </div>
            </div>
          </div>
          <AnimatePresence>
            {isSidebarOpen && (
              <>
                <div
                  className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"
                  onClick={() => setIsSidebarOpen(false)}
                />
                <motion.div
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.25, ease: 'easeInOut' }}
                  className="fixed inset-y-0 right-0 z-50 w-[88vw] max-w-sm lg:sticky lg:top-20 lg:inset-auto lg:z-auto lg:w-[30%] lg:max-w-none lg:h-[calc(100vh-6rem)]"
                >
                  <div className="h-full w-full flex flex-col bg-card border-l lg:border border-border lg:rounded-xl p-4 overflow-hidden shadow-2xl lg:shadow-sm">
                    <div className="flex justify-between items-center mb-3 shrink-0">
                      <h2 className="text-lg md:text-xl font-semibold tracking-tight">Templates</h2>
                      <Button onClick={() => setIsSidebarOpen(false)} variant="ghost" size="icon" className="h-8 w-8 rounded-full">
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-1">
                      <DocumentTemplateSelector
                        selectedTemplate={document.template}
                        onSelectTemplate={(template) => setDocument(prev => prev ? ({ ...prev, template }) : null)}
                        documentType="quote"
                        category={document.category}
                        selectedCategory={selectedTemplateCategory}
                        onSelectCategory={setSelectedTemplateCategory}
                      />
                    </div>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>
      </div>
      {document && <PrintableDocument doc={computeSummary(document)} accentColor={accentColor} />}
    </>
  );
}









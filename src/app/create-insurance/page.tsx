'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { InsuranceDocument, LineItem, AuditLogEntry, Client } from '@/lib/types';
import { InsuranceForm } from '@/components/insurance-form';
import { DocumentVersionHistoryPanel } from '@/components/document-version-history-panel';
import { InsurancePreview } from '@/components/insurance-preview';
import { Button } from '@/components/ui/button';
import { Printer, FilePlus, LayoutDashboard, Brush, MoreVertical, Edit, History, Loader2, Copy, Archive, ShieldCheck, Share2, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { InsuranceTemplateSelector } from '@/components/insurance-template-selector';
import Link from 'next/link';
import { serverTimestamp, doc, collection, Timestamp } from 'firebase/firestore';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { addDays, isValid } from 'date-fns';
import { useFirebase, useMemoFirebase } from '@/firebase';
import { useUserAuth } from '@/context/auth-provider';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDoc } from '@/firebase/firestore/use-doc';
import { setDocumentNonBlocking, updateDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { checkUsageLimit } from '@/lib/limits';
import { UpgradeModal } from '@/components/upgrade-modal';
import { getCollectionPath } from '@/lib/data-helper';
import { hasAccess } from '@/lib/permissions';
import { BuilderHeader } from '@/components/builder-header';
import { Skeleton } from '@/components/ui/skeleton';
import { HistoryModal } from '@/components/dashboard/history-modal';
import { ScrollArea } from '@/components/ui/scroll-area';
import { motion, AnimatePresence } from 'framer-motion';

const INSURANCE_COLLECTION = 'insurance';
const CLIENTS_COLLECTION = 'clients';

const getInitialLineItem = (): LineItem => ({ id: crypto.randomUUID(), name: 'Premium', quantity: 1, rate: 1200, unitPrice: 1200 });

const normalizeAuditLog = (auditLog: any): AuditLogEntry[] => {
  if (Array.isArray(auditLog)) return auditLog;
  if (auditLog && typeof auditLog === 'object') {
    return Object.values(auditLog);
  }
  return [];
};

const toDateSafe = (value: any): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (value.toDate && typeof value.toDate === 'function') {
    return value.toDate();
  }
  const d = new Date(value);
  return isValid(d) ? d : null;
};

const diff = (original: any, updated: any): string[] => {
  const changes: string[] = [];
  if (!original || !updated) return changes;

  const formatKey = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase());

  const isDate = (value: any) => value instanceof Date || (value && typeof value.toDate === 'function');

  const formatValue = (value: any): string => {
    if (value === null || value === undefined || value === '') return 'empty';
    if (isDate(value)) return toDateSafe(value)!.toLocaleDateString();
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
      const keyName = formatKey(key);
      changes.push(`${prefix}${keyName} changed from ${formatValue(originalValue)} to ${formatValue(updatedValue)}`);
    }
  };

  const allTopLevelKeys = new Set([...Object.keys(original), ...Object.keys(updated)]);
  allTopLevelKeys.forEach(key => {
    if (['id', 'auditLog', 'updatedAt', 'createdAt', 'items', 'userId', 'companyId'].includes(key)) return;

    const originalValue = original[key];
    const updatedValue = updated[key];

    if (updatedValue && typeof updatedValue === 'object' && !Array.isArray(updatedValue) && !isDate(updatedValue)) {
      const subKeys = new Set([...Object.keys(originalValue || {}), ...Object.keys(updatedValue)]);
      subKeys.forEach(subKey => {
        if (typeof updatedValue[subKey] !== 'object' || isDate(updatedValue[subKey]) || Array.isArray(updatedValue[subKey])) {
          compareValues(subKey, originalValue?.[subKey], updatedValue?.[subKey], `${formatKey(key)} > `);
        }
      });
    } else {
      compareValues(key, originalValue, updatedValue);
    }
  });

  const originalItems = original.items || [];
  const updatedItems = updated.items || [];
  if (JSON.stringify(originalItems) !== JSON.stringify(updatedItems)) {
    changes.push('Line items were updated');
  }

  return changes;
};

const getInitialInsuranceDoc = (): Omit<InsuranceDocument, 'userId' | 'companyId'> => ({
  id: '',
  logoUrl: '',
  business: {
    name: 'Your Company',
    address: '123 Main St, Anytown, USA',
    phone: '+1 (123) 456-7890',
    email: 'contact@yourcompany.com',
    website: 'www.yourcompany.com',
    licenseNumber: 'LIC-12345',
    taxId: 'XX-XXXXXXX',
  },

  policyHolder: {
    name: 'John Doe',
    companyName: 'Doe Industries',
    address: '456 Oak Ave, Someplace, USA',
    phone: '555-555-5555',
    email: 'john.doe@example.com',
    identificationNumber: 'ID-98765'
  },

  policyId: `POL-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`,
  claimNumber: 'CLM-67890',
  dateOfLoss: new Date().toISOString().split('T')[0],
  typeOfClaim: 'Property Damage',

  insuranceCompany: {
    name: 'Example Insurance Co.',
    address: '789 Insurance Plaza, Big City, USA',
    phone: '555-0101',
    email: 'claims@exampleinsurance.com',
    agentName: 'Jane Smith',
    agentLicenseNumber: 'AGENT-54321',
  },

  policyNumber: `DOC-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`,
  documentDate: new Date(),

  items: [getInitialLineItem()],
  tax: 5,
  discount: 0,
  shippingCost: 0,

  termsAndConditions: 'This policy is subject to the terms, conditions, and exclusions as specified in the full policy document. This document serves as a summary and does not override the master policy agreement. All claims are subject to verification and investigation. This policy is governed by the laws of the specified jurisdiction.',
  internalNotes: '',

  currency: 'USD',
  language: 'en',
  template: 'usa-claim-default',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  textColor: '#374151',
  backgroundColor: '#FFFFFF',
  fontFamily: 'Inter',

  // Insured Entity Details
  insuranceCategory: 'Vehicle',
  insuredItemDescription: 'A 2023 sedan involved in a minor collision.',
  coveragePurpose: 'Repair of damages as per policy terms.',
  coverageAmount: 10000,
  deductibleAmount: 500,
  coverageScope: '- Collision with other vehicles\n- Fire and theft\n- Natural disasters (flood, earthquake)',
  includedRisks: '- Collision with other vehicles\n- Fire and theft\n- Natural disasters (flood, earthquake)',
  excludedRisks: '- Wear and tear\n- Mechanical breakdown\n- Intentional damage',

  health: {
    insuredPersonName: '',
    dateOfBirth: null,
    gender: 'Other',
  },
  vehicle: {
    vehicleMake: '',
    model: '',
    registrationNumber: '',
    engineNumber: '',
    chassisNumber: '',
  },
  property: {
    propertyAddress: '',
    propertyType: 'Residential',
    estimatedValue: null,
  },

  // New Policy Information
  policyType: 'Comprehensive',
  policyStartDate: new Date(),
  policyEndDate: addDays(new Date(), 365),
  renewalOption: true,
  status: 'draft',
  paymentFrequency: 'Monthly',
  paymentMethod: 'Online',
  paymentStatus: 'Unpaid',
  attachments: [],
  auditLog: [],
});


function PrintableInsuranceDoc({ doc, accentColor }: { doc: InsuranceDocument, accentColor: string }) {
  const serializedData = useMemo(() => JSON.stringify(doc), [doc]);
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setContainer(document.getElementById('print-container'));
  }, []);

  if (!container) return null;

  return createPortal(
    <InsurancePreview
      doc={JSON.parse(serializedData)}
      accentColor={accentColor}
      backgroundColor={doc.backgroundColor || '#FFFFFF'}
      textColor={doc.textColor || '#374151'}
      id="insurance-preview-print"
      isPrint={true}
    />,
    container
  );
}



export default function CreateInsurancePage() {
  const { user, userProfile, isLoading: isAuthLoading } = useUserAuth();
  const [document, setDocument] = useState<InsuranceDocument | null>(null);
  const [originalDocument, setOriginalDocument] = useState<InsuranceDocument | null>(null);
  const [accentColor, setAccentColor] = useState<string>('hsl(var(--primary))');
  const [backgroundColor, setBackgroundColor] = useState<string>('#FFFFFF');
  const [textColor, setTextColor] = useState<string>('#374151');
  const { toast } = useToast();
  const { firestore } = useFirebase();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [historyModalState, setHistoryModalState] = useState<{ isOpen: boolean, auditLog: AuditLogEntry[] }>({ isOpen: false, auditLog: [] });

  // Permission check
  useEffect(() => {
    if (isAuthLoading || !userProfile) return;

    if (!hasAccess(userProfile, 'create:insurance')) {
      toast({
        title: "Access Denied",
        description: "You do not have permission to create insurance documents.",
        variant: "destructive",
      });
      router.push('/dashboard');
    }
  }, [userProfile, isAuthLoading, router, toast]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSavingPdf, setIsSavingPdf] = useState(false);

  const draftId = searchParams.get('draftId');
  const prefillClientId = searchParams.get('clientId');
  const companyId = userProfile?.companyId || user?.uid;

  const docRef = useMemoFirebase(() => {
    if (!draftId || !firestore) return null;
    const path = getCollectionPath(userProfile, INSURANCE_COLLECTION);
    return path ? doc(firestore, path, draftId as string) : null;
  }, [draftId, firestore, userProfile]);

  const clientRef = useMemoFirebase(() => {
    if (!prefillClientId || !firestore || !companyId) return null;
    return doc(firestore, 'companies', companyId, CLIENTS_COLLECTION, prefillClientId);
  }, [prefillClientId, firestore, companyId]);

  const { data: remoteDraft, isLoading: isDraftLoading } = useDoc<InsuranceDocument>(docRef);
  const { data: prefillClient, isLoading: isClientLoading } = useDoc<Client>(clientRef);

  useEffect(() => {
    if (isAuthLoading || (draftId && (!docRef || isDraftLoading)) || (prefillClientId && (!clientRef || isClientLoading))) return;
    if (!user || !userProfile) {
      router.push('/login');
      return;
    }
    let initialDocument: InsuranceDocument;

    const processData = (data: any): any => {
      const processed: any = {};
      for (const key in data) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          const value = data[key];
          if (value && typeof value === 'object' && value.toDate) { // Firestore Timestamp check
            processed[key] = value.toDate();
          } else if (value && typeof value === 'object' && !Array.isArray(value)) {
            processed[key] = processData(value); // Recurse for nested objects
          } else {
            processed[key] = value;
          }
        }
      }
      return processed;
    };

    if (draftId && remoteDraft) {
      const baseDoc = getInitialInsuranceDoc();
      const loadedDraft = processData(remoteDraft);
      initialDocument = {
        ...baseDoc,
        ...loadedDraft,
        id: draftId,
        userId: user.uid,
        companyId: userProfile.companyId || user.uid,
      };
    } else {
      const newDocId = firestore ? doc(collection(firestore, 'companies', 'temp', INSURANCE_COLLECTION)).id : crypto.randomUUID();
      const newAuditLogEntry: AuditLogEntry = {
        id: crypto.randomUUID(),
        action: 'created',
        timestamp: new Date(),
        user: { name: user.displayName || user.email || '', email: user.email || '' },
        version: 1,
      };
      initialDocument = {
        ...getInitialInsuranceDoc(),
        id: newDocId,
        userId: user.uid,
        companyId: userProfile.companyId || '',
        auditLog: [newAuditLogEntry]
      };

      if (prefillClient) {
        initialDocument.policyHolder = {
          clientId: prefillClient.id,
          name: prefillClient.name,
          companyName: prefillClient.companyName,
          address: prefillClient.address,
          phone: prefillClient.phone || '',
          email: prefillClient.email,
        };
      } else if (prefillClientId) {
        initialDocument.policyHolder = {
          clientId: prefillClientId,
          name: searchParams.get('clientName') || '',
          address: searchParams.get('clientAddress') || '',
          email: searchParams.get('clientEmail') || '',
          phone: searchParams.get('clientPhone') || '',
          companyName: '',
        }
      }
    }

    setDocument(initialDocument);
    setOriginalDocument(JSON.parse(JSON.stringify(initialDocument)));

    if (typeof window !== 'undefined' && window.document) {
      const computedColor = getComputedStyle(window.document.documentElement).getPropertyValue('--primary').trim();
      if (computedColor) {
        setAccentColor(`hsl(${computedColor})`);
      }
    }
  }, [draftId, remoteDraft, isDraftLoading, prefillClientId, prefillClient, isClientLoading, user, userProfile, isAuthLoading, firestore, router, searchParams]);

  const handleHistoryClick = (auditLog?: AuditLogEntry[]) => {
    const sortedLog = (auditLog || []).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    setHistoryModalState({ isOpen: true, auditLog: sortedLog });
  };

  const generateNewId = (doc: InsuranceDocument): string => {
    const clientName = doc.policyHolder.name.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    const policyNumber = doc.policyNumber || 'new';
    return `${clientName}-${policyNumber}`;
  }

  const handlePrint = () => {
    window.print();
  };

  const handleSaveDraft = async (silent = false): Promise<boolean> => {
    if (!document || !firestore || !user || !userProfile || !originalDocument) {
      toast({
        title: "Cannot Save Draft",
        description: "You must be logged in to save a draft.",
        variant: "destructive",
      });
      return false;
    }

    if (!silent) setIsSavingDraft(true);
    try {
      const effectiveCompanyId = userProfile.companyId || user.uid;
      const isNew = !searchParams.get('draftId');
      const newId = isNew ? generateNewId(document) : document.id;

      const changes = diff(originalDocument, document);
      const existingLog = normalizeAuditLog(document.auditLog);

      let updatedAuditLog: AuditLogEntry[] = [...existingLog];

      if (changes.length > 0) {
        const newVersion = (existingLog[existingLog.length - 1]?.version || 0) + 1;
        const newAuditLogEntry: AuditLogEntry = {
          id: crypto.randomUUID(),
          action: 'updated',
          timestamp: new Date(),
          user: { name: user.displayName || user.email || '', email: user.email || '' },
          version: newVersion,
          changes: changes,
        };
        updatedAuditLog.push(newAuditLogEntry);
      }

      const safeTimestamp = (value: any): Timestamp | null => {
        if (!value) return null;
        if (value instanceof Timestamp) return value;
        const d = value.toDate ? value.toDate() : new Date(value);
        return isValid(d) ? Timestamp.fromDate(d) : null;
      };

      const draftToSave: any = {
        ...document,
        id: newId,
        userId: user.uid,
        companyId: effectiveCompanyId,
        policyHolder: {
          ...document.policyHolder,
          clientId: document.policyHolder.clientId || null,
        },
        updatedAt: Timestamp.now(),
        auditLog: updatedAuditLog.map(log => ({ ...log, timestamp: safeTimestamp(log.timestamp) })),
        documentDate: safeTimestamp(document.documentDate),
        policyStartDate: safeTimestamp(document.policyStartDate),
        policyEndDate: safeTimestamp(document.policyEndDate),
        createdAt: safeTimestamp(document.createdAt) || Timestamp.now(),
      };

      const path = getCollectionPath(userProfile, INSURANCE_COLLECTION);
      if (!path) {
        toast({ title: "Error", description: "Could not determine save path.", variant: "destructive" });
        return false;
      }
      const finalDocRef = doc(firestore, path, newId);
      await setDocumentNonBlocking(finalDocRef, draftToSave, { merge: true });

      if (!silent) {
        toast({
          title: "Insurance Document Saved",
          description: "Your document has been saved to your Dashboard.",
        });
      }

      const updatedDocState = { ...document, id: newId, auditLog: updatedAuditLog };
      setDocument(updatedDocState);
      setOriginalDocument(JSON.parse(JSON.stringify(updatedDocState)));

      if (isNew) {
        router.push(`/create-insurance?draftId=${newId}`, { scroll: false });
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
      toast({
        title: "Saved to Dashboard",
        description: "Your insurance document is saved. Opening Save as PDF dialog.",
      });
      window.print();
    } finally {
      setIsSavingPdf(false);
    }
  };

  const handleNew = async () => {
    if (!user || !userProfile) return;

    const effectiveCompanyId = companyId || user.uid;
    const newDocId = firestore ? doc(collection(firestore, 'companies', effectiveCompanyId, INSURANCE_COLLECTION)).id : crypto.randomUUID();
    const newAuditLogEntry: AuditLogEntry = {
      id: crypto.randomUUID(),
      action: 'created',
      timestamp: new Date(),
      user: { name: user.displayName || user.email || '', email: user.email || '' },
      version: 1,
    };
    const newDoc: InsuranceDocument = {
      ...getInitialInsuranceDoc(),
      id: newDocId,
      userId: user.uid,
      companyId: companyId,
      auditLog: [newAuditLogEntry]
    };
    setDocument(newDoc);
    setOriginalDocument(JSON.parse(JSON.stringify(newDoc)));
    router.push('/create-insurance', { scroll: false });
  };

  const handleDuplicate = () => {
    if (!document || !user || !companyId) return;
    const newDocId = firestore ? doc(collection(firestore, 'companies', companyId, INSURANCE_COLLECTION)).id : crypto.randomUUID();
    const newAuditLogEntry: AuditLogEntry = {
      id: crypto.randomUUID(),
      action: 'created',
      timestamp: new Date(),
      user: { name: user.displayName || user.email || '', email: user.email || '' },
      version: 1,
    };
    const duplicatedDoc: InsuranceDocument = {
      ...document,
      id: newDocId,
      policyNumber: `${document.policyNumber}-COPY`,
      auditLog: [newAuditLogEntry],
    };
    setDocument(duplicatedDoc);
    setOriginalDocument(JSON.parse(JSON.stringify(duplicatedDoc)));
    router.push(`/create-insurance?draftId=${newDocId}`, { scroll: false });
    toast({ title: "Document Duplicated", description: "A new draft has been created from the original." });
  };

  const handleShare = () => {
    if (!document?.id) return;
    handleSaveDraft();
    const url = `${window.location.origin}/insurance/${document.id}`;
    navigator.clipboard.writeText(url);
    toast({
      title: "COI Link Copied!",
      description: "The shareable Certificate of Insurance link has been copied.",
    });
  };

  const handleStatusChange = async (status: 'active' | 'cancelled') => {
    if (!document || !user || !companyId) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/documents/transition', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          documentType: 'insurance',
          documentId: document.id,
          companyId,
          targetStatus: status,
          ...(status === 'cancelled' ? { reason: 'Cancelled by workspace user' } : {}),
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.ok) {
        toast({
          title: "Transition Blocked",
          description: payload?.error || `Cannot change status to "${status}".`,
          variant: "destructive",
        });
        return;
      }
      setDocument(prev => prev ? ({ ...prev, status }) : null);
      toast({ title: "Status Updated", description: `Document status changed to "${status}".` });
    } catch (err: any) {
      toast({
        title: "Update Failed",
        description: err?.message || "Failed to update status.",
        variant: "destructive",
      });
    }
  };


  if (!document || (draftId && isDraftLoading)) {
    return (
      <div className="container mx-auto p-4 md:p-8 space-y-8">
        <div className="flex justify-between items-center">
          <Skeleton className="h-9 w-48" />
          <div className="flex gap-2">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-9" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          <div className="lg:col-span-3 space-y-6">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-96 w-full" />
          </div>
          <div className="lg:col-span-2">
            <Skeleton className="h-[800px] w-full" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <UpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        featureName="Insurance Documents"
      />
      <HistoryModal
        isOpen={historyModalState.isOpen}
        onClose={() => setHistoryModalState({ isOpen: false, auditLog: [] })}
        auditLog={historyModalState.auditLog}
      />
      <BuilderHeader
        title="Create Insurance Document"
        documentNumber={document.policyNumber || document.claimNumber}
        status={document.status}
        dashboardHref="/dashboard?tab=insurance"
        isSavingDraft={isSavingDraft}
        isSavingPdf={isSavingPdf}
        isTemplatesOpen={isSidebarOpen}
        onToggleTemplates={() => setIsSidebarOpen(!isSidebarOpen)}
        onSaveDraft={() => handleSaveDraft(false)}
        onSavePdf={handleSavePdf}
        onPrint={handlePrint}
        moreMenuItems={
          <>
            <DropdownMenuItem onClick={() => setIsSidebarOpen(!isSidebarOpen)}>
              <Brush className="mr-2 h-4 w-4" /> Templates
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handlePrint}>
              <Printer className="mr-2 h-4 w-4" /> Print Preview
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleNew}>
              <FilePlus className="mr-2 h-4 w-4" /> New
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleDuplicate}>
              <Copy className="mr-2 h-4 w-4" /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/dashboard?tab=insurance">
                <LayoutDashboard className="mr-2 h-4 w-4" /> Dashboard
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleShare}>
              <Share2 className="mr-2 h-4 w-4" /> Share COI
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => handleStatusChange('active')}>
              <ShieldCheck className="mr-2 h-4 w-4" /> Activate Policy
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleStatusChange('cancelled')} className="text-destructive">
              <Archive className="mr-2 h-4 w-4" /> Archive (Cancel)
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => handleHistoryClick(document.auditLog)}>
              <History className="mr-2 h-4 w-4" /> History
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
                  <h2 className="text-sm font-bold tracking-tight text-foreground">Insurance Policy Editor</h2>
                </div>
                <span className="text-[11px] text-muted-foreground">Fill in details below</span>
              </div>
              <InsuranceForm
                document={document}
                setDocument={setDocument as React.Dispatch<React.SetStateAction<InsuranceDocument>>}
                accentColor={accentColor}
                setAccentColor={setAccentColor}
                backgroundColor={backgroundColor}
                setBackgroundColor={setBackgroundColor}
                textColor={textColor}
                setTextColor={setTextColor}
                toast={toast}
              />
              <DocumentVersionHistoryPanel
                documentType="insurance"
                documentId={document?.id}
                companyId={companyId}
                currentVersion={(document as any)?.documentVersion}
                onBeforeCommit={async () => {
                  await handleSaveDraft(true);
                  return true;
                }}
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
                        } as InsuranceDocument)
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
                <InsurancePreview doc={document} accentColor={accentColor} backgroundColor={backgroundColor} textColor={textColor} />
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
                      <InsuranceTemplateSelector
                        selectedTemplate={document.template}
                        onSelectTemplate={(template) => setDocument(prev => prev ? ({ ...prev, template }) : null)}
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
      {document && <PrintableInsuranceDoc doc={document} accentColor={accentColor} />}
    </>
  );
}

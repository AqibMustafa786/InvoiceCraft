'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { Estimate, LineItem, Quote, AuditLogEntry, Client } from '@/lib/types';
import { DocumentForm } from '@/components/document-form';
import { DocumentVersionHistoryPanel } from '@/components/document-version-history-panel';
import { ClientDocumentPreview } from '@/components/document-preview';
import { Button } from '@/components/ui/button';
import { Printer, FilePlus, LayoutDashboard, Edit, Share2, Mail, Loader2, MoreVertical, Brush, X, ShieldCheck } from 'lucide-react';
import { addDays, isValid } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { useFirebase, useMemoFirebase } from '@/firebase';
import { useUserAuth } from '@/context/auth-provider';
import { doc, serverTimestamp, Timestamp, collection, addDoc, getDoc, setDoc, getDocs, query, where, CollectionReference } from 'firebase/firestore';
import { setDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDoc } from '@/firebase/firestore/use-doc';
import { sendDocumentByEmail } from '@/app/actions';
import { DocumentTemplateSelector, getTemplateCategories } from '@/components/document-template-selector';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu"
import { Skeleton } from '@/components/ui/skeleton';
import { toNumberSafe, toDateSafe } from '@/lib/utils';
import { motion, AnimatePresence } from 'framer-motion';
import { ScrollArea } from '@/components/ui/scroll-area';
import { checkUsageLimit } from '@/lib/limits';
import { UpgradeModal } from '@/components/upgrade-modal';
import { getCollectionPath } from '@/lib/data-helper';
import { BuilderHeader } from '@/components/builder-header';
import { RevisionHistoryPanel } from '@/components/revision-history-panel';
import { downloadDocumentPDF, buildPdfFileName } from '@/lib/pdf-export';
import { calculateDocumentSummary } from '@/lib/document-pricing';
import { convertSourceDocumentToInvoice } from '@/lib/document-conversion';

const ESTIMATES_COLLECTION = 'estimates';
const CLIENTS_COLLECTION = 'clients';

const getInitialLineItem = (): LineItem => ({ id: crypto.randomUUID(), name: '', description: '', quantity: 1, unitPrice: 0, taxable: true });

const normalizeAuditLog = (auditLog: any): AuditLogEntry[] => {
  if (!auditLog) return [];
  const entries = Array.isArray(auditLog) ? auditLog : Object.values(auditLog);
  return entries.map(entry => ({
    ...entry,
    timestamp: toDateSafe(entry.timestamp)
  }));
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
    if (['id', 'auditLog', 'updatedAt', 'createdAt', 'lineItems', 'userId', 'companyId', 'isPublic', 'documentType'].includes(key)) return;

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

  const originalItems = original.lineItems || [];
  const updatedItems = updated.lineItems || [];
  if (JSON.stringify(originalItems) !== JSON.stringify(updatedItems)) {
    changes.push('Line items were updated');
  }

  return changes;
};

const getInitialEstimate = (): Omit<Estimate, 'userId' | 'companyId'> => ({
  id: '',
  estimateNumber: '',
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
    clientId: '',
    name: 'Client Name',
    companyName: 'Client Company',
    address: '456 Oak Ave, Someplace, USA 54321',
    phone: '+1 (987) 654-3210',
    email: 'client@example.com',
    projectLocation: '',
  },

  lineItems: [{ ...getInitialLineItem(), name: 'Website Development', description: 'Sample Service (e.g., Website Development)', unitPrice: 0 }],

  summary: {
    subtotal: 0,
    taxPercentage: 8.25,
    taxAmount: 0,
    discount: 0,
    grandTotal: 0,
    shippingCost: 0,
  },

  projectTitle: 'New Project',
  referenceNumber: 'REF-001',

  termsAndConditions: 'This estimate is valid for 30 days. Prices are subject to change thereafter. Payment Terms: 50% upfront, 50% on completion.',

  template: 'default',
  documentType: 'estimate',
  category: 'Generic',
  language: 'en',
  currency: 'USD',
  isPublic: false,
  fontFamily: 'Inter',
  fontSize: 14,
  backgroundColor: '#FFFFFF',
  textColor: '#374151',
  auditLog: [],

  homeRemodeling: {
    projectType: 'Kitchen Remodel',
    propertyType: 'House',
    squareFootage: null,
    roomsIncluded: 'Kitchen, Dining Area',
    materialGrade: 'Standard',
    demolitionRequired: true,
    permitRequired: false,
    specialInstructions: '',
    expectedStartDate: null,
    expectedCompletionDate: null,
  },
  roofing: {
    roofType: 'Shingle',
    squareFootage: null,
    pitch: 'Medium (5/12 – 7/12)',
    tearOffRequired: false,
    underlaymentType: 'Synthetic Underlayment',
    dumpsterFee: null,
  },
  hvac: {
    unitType: 'AC',
    modelNumber: '',
    refrigerantType: '',
    maintenanceFee: null,
  },
  plumbing: {
    serviceType: 'Leak Repair',
    pipeMaterial: 'Copper',
    fixtureName: '',
    emergencyFee: null,
  },
  electrical: {
    serviceType: 'Install',
    voltage: '120V',
    fixtureDevice: '',
    permitCost: null,
  },
  landscaping: {
    serviceType: 'Lawn Mowing',
    lawnSquareFootage: null,
    equipmentFee: null,
    disposalFee: null,
  },
  cleaning: {
    cleaningType: 'Standard',
    numberOfRooms: null,
    squareFootage: null,
    suppliesFee: null,
    recurringSchedule: 'One-time',
  },
  autoRepair: {
    vehicleMake: '',
    vehicleModel: '',
    year: null,
    licensePlate: '',
    vin: '',
    odometer: null,
    laborHours: null,
    laborRate: null,
    diagnosticFee: null,
    shopSupplyFee: null,
    towingFee: null,
    parts: [],
  },
  construction: {
    jobSiteAddress: '',
    permitNumber: '',
    laborRate: null,
    equipmentRentalFees: null,
    wasteDisposalFee: null,
    projectStartDate: null,
    projectEndDate: null,
  },
  itFreelance: {
    projectName: '',
    hourlyRate: null,
    fixedRate: null,
    hoursLogged: null,
    milestoneDescription: '',
  },
});


function PrintableDocument({ doc, accentColor }: { doc: Estimate | Quote, accentColor: string }) {
  const serializedData = useMemo(() => JSON.stringify(doc), [doc]);
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setContainer(document.getElementById('print-container'));
  }, []);

  if (!container) return null;

  return createPortal(
    <ClientDocumentPreview
      document={JSON.parse(serializedData)}
      accentColor={accentColor}
      backgroundColor={doc.backgroundColor || '#FFFFFF'}
      textColor={doc.textColor || '#374151'}
      id="estimate-preview-print"
      isPrint={true}
      plan={doc.userId ? 'free' : 'free'}
    />,
    container
  );
}

import { hasAccess } from '@/lib/permissions';

export default function CreateEstimatePage() {
  const { user, userProfile, isLoading: isAuthLoading } = useUserAuth();
  const [document, setDocument] = useState<Estimate | Quote | null>(null);
  const [originalDocument, setOriginalDocument] = useState<Estimate | Quote | null>(null);
  const [accentColor, setAccentColor] = useState<string>('hsl(var(--primary))');
  const [backgroundColor, setBackgroundColor] = useState<string>('#FFFFFF');
  const [textColor, setTextColor] = useState<string>('#374151');
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const { toast } = useToast();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedTemplateCategory, setSelectedTemplateCategory] = useState<string>('All');
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [isSendingApproval, setIsSendingApproval] = useState(false);
  const estimateTemplateCategories = useMemo(() => getTemplateCategories('estimate'), []);

  const { firestore } = useFirebase();
  const router = useRouter();
  const searchParams = useSearchParams();

  const draftId = searchParams.get('draftId');
  const prefillClientId = searchParams.get('clientId');
  const companyId = userProfile?.companyId || user?.uid;

  // Permission check
  useEffect(() => {
    if (isAuthLoading || !userProfile) return;

    if (!hasAccess(userProfile, 'create:estimate')) {
      toast({
        title: "Access Denied",
        description: "You do not have permission to create estimates.",
        variant: "destructive",
      });
      router.push('/dashboard');
    }
  }, [userProfile, isAuthLoading, router, toast]);

  const docRef = useMemoFirebase(() => {
    if (!draftId || !firestore) return null;
    const path = getCollectionPath(userProfile, ESTIMATES_COLLECTION);
    return path ? doc(firestore, path, draftId) : null;
  }, [draftId, firestore, userProfile]);

  const clientRef = useMemoFirebase(() => {
    if (!prefillClientId || !firestore || !companyId) return null;
    return doc(firestore, 'companies', companyId, CLIENTS_COLLECTION, prefillClientId);
  }, [prefillClientId, firestore, companyId]);

  const { data: remoteDraft, isLoading: isDraftLoading } = useDoc<Estimate>(docRef);
  const { data: prefillClient, isLoading: isClientLoading } = useDoc<Client>(clientRef);

  const processedDocument = useMemo(() => {
    if (!document) return null;
    const computedSummary = calculateDocumentSummary(document.lineItems, document.summary, document.currency);
    return {
      ...document,
      summary: { ...document.summary, ...computedSummary }
    };
  }, [document]);

  useEffect(() => {
    if (isAuthLoading || (draftId && (!docRef || isDraftLoading)) || (prefillClientId && (!clientRef || isClientLoading))) return;
    if (!user || !userProfile) {
      router.push('/login');
      return;
    }

    let initialDocument: Estimate;
    const companyId = userProfile.companyId || user.uid;

    const processData = (data: any): any => {
      const processed: any = {};
      for (const key in data) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          const value = data[key];
          if (value && typeof value === 'object' && value.toDate) { // Firestore Timestamp check
            processed[key] = toDateSafe(value);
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
      const baseEstimate = getInitialEstimate();
      const loadedDraft = processData(remoteDraft);

      initialDocument = {
        ...baseEstimate,
        ...loadedDraft,
        id: draftId,
        userId: user.uid,
        companyId: companyId || '',
        business: { ...baseEstimate.business, ...loadedDraft.business },
        client: { ...baseEstimate.client, ...loadedDraft.client },
        summary: { ...baseEstimate.summary, ...loadedDraft.summary },
        homeRemodeling: { ...baseEstimate.homeRemodeling, ...(loadedDraft.homeRemodeling || {}) },
        roofing: { ...baseEstimate.roofing, ...(loadedDraft.roofing || {}) },
        hvac: { ...baseEstimate.hvac, ...(loadedDraft.hvac || {}) },
        plumbing: { ...baseEstimate.plumbing, ...(loadedDraft.plumbing || {}) },
        electrical: { ...baseEstimate.electrical, ...(loadedDraft.electrical || {}) },
        landscaping: { ...baseEstimate.landscaping, ...(loadedDraft.landscaping || {}) },
        cleaning: { ...baseEstimate.cleaning, ...(loadedDraft.cleaning || {}) },
        autoRepair: { ...baseEstimate.autoRepair, ...(loadedDraft.autoRepair || {}) },
        construction: { ...baseEstimate.construction, ...(loadedDraft.construction || {}) },
        itFreelance: { ...baseEstimate.itFreelance, ...(loadedDraft.itFreelance || {}) },
      };

    } else {
      const newDocId = firestore ? doc(collection(firestore, 'companies', 'temp', ESTIMATES_COLLECTION)).id : crypto.randomUUID();
      const newAuditLogEntry: AuditLogEntry = {
        id: crypto.randomUUID(),
        action: 'created',
        timestamp: new Date(),
        user: { name: user.displayName || user.email, email: user.email },
        version: 1,
      };
      initialDocument = {
        ...getInitialEstimate(),
        id: newDocId, // temporary random ID
        estimateNumber: `EST-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`,
        userId: user.uid,
        companyId: companyId || '',
        auditLog: [newAuditLogEntry]
      };

      if (prefillClient) {
        initialDocument.client = {
          clientId: prefillClient.id,
          name: prefillClient.name,
          companyName: prefillClient.companyName,
          address: prefillClient.address,
          phone: prefillClient.phone || '',
          email: prefillClient.email,
          projectLocation: '',
        };
      } else if (prefillClientId) {
        initialDocument.client = {
          clientId: prefillClientId,
          name: searchParams.get('clientName') || '',
          address: searchParams.get('clientAddress') || '',
          email: searchParams.get('clientEmail') || '',
          phone: searchParams.get('clientPhone') || '',
          companyName: '',
          projectLocation: '',
        }
      }
    }

    setDocument(initialDocument);
    setOriginalDocument(JSON.parse(JSON.stringify(initialDocument)));
    if (initialDocument.accentColor) setAccentColor(initialDocument.accentColor);
    if (initialDocument.backgroundColor) setBackgroundColor(initialDocument.backgroundColor);
    if (initialDocument.textColor) setTextColor(initialDocument.textColor);

  }, [draftId, remoteDraft, isDraftLoading, prefillClientId, prefillClient, isClientLoading, user, userProfile, isAuthLoading, companyId, firestore, router, searchParams]);


  useEffect(() => {
    if (typeof window !== 'undefined' && window.document) {
      const computedColor = getComputedStyle(window.document.documentElement).getPropertyValue('--primary').trim();
      if (computedColor) {
        setAccentColor(`hsl(${computedColor})`);
      }
    }
  }, []);

  const generateNewId = (doc: Estimate | Quote): string => {
    const clientName = doc.client.name.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    const estimateNumber = doc.estimateNumber || 'new';
    return `${clientName}-${estimateNumber}`;
  }

  const handleConvertToInvoice = async () => {
    if (!processedDocument || !firestore || !user || !userProfile) return;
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

      const sourcePath = getCollectionPath(userProfile, ESTIMATES_COLLECTION);
      const invoicesPath = getCollectionPath(userProfile, 'invoices');
      if (!sourcePath || !invoicesPath) {
        throw new Error('Could not resolve workspace collection paths.');
      }

      const effectiveId = searchParams.get('draftId') || (processedDocument.id ? processedDocument.id : generateNewId(processedDocument));
      const result = await convertSourceDocumentToInvoice({
        firestore,
        source: { ...processedDocument, id: effectiveId },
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
          : `Invoice #${result.invoiceNumber} created. Original estimate was preserved.`,
      });

      router.push(`/create-invoice?draftId=${result.invoiceId}`);
    } catch (error: any) {
      console.error('Estimate conversion error:', error);
      toast({
        title: 'Conversion Failed',
        description: error?.message || 'Could not convert estimate to invoice.',
        variant: 'destructive',
      });
    } finally {
      setIsConverting(false);
    }
  };

  const handleSendForApproval = async () => {
    if (!processedDocument || !user || !userProfile) return;
    setIsSendingApproval(true);
    try {
      const saved = await handleSaveDraft(true);
      if (!saved) return;

      const idToken = await user.getIdToken();
      const effectiveId =
        searchParams.get('draftId') ||
        (processedDocument.id ? processedDocument.id : generateNewId(processedDocument));

      const hasClientEmail = Boolean(processedDocument.client?.email?.trim());
      const res = await fetch('/api/approvals/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          documentType: 'estimate',
          documentId: effectiveId,
          companyId: userProfile.companyId || user.uid,
          expiresInDays: 14,
          sendEmailToClient: hasClientEmail,
          idempotencyKey: `est-approve-${effectiveId}-${Date.now()}`,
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
            ? `Secure approval link emailed to ${processedDocument.client.email} and copied to clipboard.`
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
          user: { name: user.displayName || user.email, email: user.email },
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
        ...processedDocument,
        id: newId,
        userId: user.uid,
        companyId: effectiveCompanyId,
        client: {
          ...document.client,
          clientId: document.client.clientId || null,
        },
        updatedAt: Timestamp.now(),
        auditLog: updatedAuditLog.map(log => ({ ...log, timestamp: safeTimestamp(log.timestamp) })),
        estimateDate: safeTimestamp(document.estimateDate),
        validUntilDate: safeTimestamp(document.validUntilDate),
        createdAt: safeTimestamp(document.createdAt) || Timestamp.now(),
        accentColor: document.accentColor || accentColor,
        backgroundColor: document.backgroundColor || backgroundColor,
        textColor: document.textColor || textColor,
      };

      // Correctly handle optional category data
      if (document.homeRemodeling) {
        draftToSave.homeRemodeling = { ...document.homeRemodeling };
        const start = safeTimestamp(document.homeRemodeling.expectedStartDate);
        if (start) draftToSave.homeRemodeling.expectedStartDate = start;
        const end = safeTimestamp(document.homeRemodeling.expectedCompletionDate);
        if (end) draftToSave.homeRemodeling.expectedCompletionDate = end;
      }

      const path = getCollectionPath(userProfile, ESTIMATES_COLLECTION);
      if (!path) {
        toast({ title: "Error", description: "Could not determine save path.", variant: "destructive" });
        return false;
      }
      const finalDocRef = doc(firestore, path, newId);
      await setDocumentNonBlocking(finalDocRef, draftToSave, { merge: true });

      if (!silent) {
        toast({
          title: "Estimate Draft Saved",
          description: "Your estimate has been saved to your Dashboard.",
        });
      }

      const updatedDocState = { ...document, id: newId, auditLog: updatedAuditLog };
      setDocument(updatedDocState);
      setOriginalDocument(JSON.parse(JSON.stringify(updatedDocState)));

      if (isNew) {
        router.push(`/create-estimate?draftId=${newId}`, { scroll: false });
      }
      return true;
    } finally {
      if (!silent) setIsSavingDraft(false);
    }
  };

  const handleSavePdf = async () => {
    if (!processedDocument) return;
    setIsSavingPdf(true);
    try {
      await handleSaveDraft(true);
      const fileName = buildPdfFileName(processedDocument.estimateNumber, processedDocument.client?.name, 'Estimate');
      const downloaded = await downloadDocumentPDF(processedDocument, fileName, processedDocument.language || 'en', userProfile?.plan || 'free');
      if (downloaded) {
        toast({
          title: "PDF Saved & Downloaded",
          description: `Saved to your Dashboard and downloaded as ${fileName}.`,
        });
      } else {
        toast({
          title: "Saved to Dashboard",
          description: "Your estimate is saved. Opening print dialog to save PDF.",
        });
        window.print();
      }
    } finally {
      setIsSavingPdf(false);
    }
  };


  const handleNew = async () => {
    if (!user || !userProfile) return;

    const effectiveCompanyId = companyId || user.uid;
    const newDocId = firestore ? doc(collection(firestore, 'companies', effectiveCompanyId, ESTIMATES_COLLECTION)).id : crypto.randomUUID();
    const newAuditLogEntry: AuditLogEntry = {
      id: crypto.randomUUID(),
      action: 'created',
      timestamp: new Date(),
      user: { name: user.displayName || user.email, email: user.email },
      version: 1,
    };
    const newDoc: Estimate = {
      ...getInitialEstimate(),
      id: newDocId,
      estimateNumber: `EST-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`,
      userId: user.uid,
      companyId: companyId || '',
      auditLog: [newAuditLogEntry]
    };
    setDocument(newDoc);
    setOriginalDocument(JSON.parse(JSON.stringify(newDoc)));
    router.push('/create-estimate', { scroll: false });
  };

  const handleShare = () => {
    if (!document) return;
    handleSaveDraft();
    const url = `${window.location.origin}/estimate/${document.id}`;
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

    setTimeout(async () => {
      try {
        handleSaveDraft();

        const result = await sendDocumentByEmail({ docId: document.id, docType: 'estimate' });

        if (result.success) {
          toast({
            title: "Email Sent",
            description: "The estimate has been successfully sent to the client.",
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
    }, 0);
  };

  if (!processedDocument) {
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
          <div className="lg:col-span-2 space-y-6">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-96 w-full" />
          </div>
          <div className="lg:col-span-2">
            <Skeleton className="h-[800px] w-full" />
          </div>
          <div className="lg:col-span-1">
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
        featureName="Estimates"
      />
      <BuilderHeader
        title="Create Estimate"
        documentNumber={document?.estimateNumber}
        status={document?.status}
        dashboardHref="/dashboard?tab=estimates"
        isSavingDraft={isSavingDraft}
        isSavingPdf={isSavingPdf}
        isTemplatesOpen={isSidebarOpen}
        onToggleTemplates={() => setIsSidebarOpen(!isSidebarOpen)}
        templateCategories={estimateTemplateCategories}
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
        convertedInvoiceId={document?.convertedInvoiceId}
        disabled={!document}
        moreMenuItems={
          <>
            <DropdownMenuItem onClick={() => setIsSidebarOpen(!isSidebarOpen)}>
              <Brush className="mr-2 h-4 w-4" /> Templates
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handlePrint} disabled={!document}>
              <Printer className="mr-2 h-4 w-4" /> Print Preview
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/dashboard?tab=estimates">
                <LayoutDashboard className="mr-2 h-4 w-4" /> Dashboard
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleNew}>
              <FilePlus className="mr-2 h-4 w-4" /> New Estimate
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleSendForApproval} disabled={isSendingApproval || !document || document?.status === 'converted'}>
              {isSendingApproval ? (<Loader2 className="mr-2 h-4 w-4 animate-spin" />) : (<ShieldCheck className="mr-2 h-4 w-4 text-emerald-600" />)}
              Send for Approval
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleEmail} disabled={isSendingEmail || !document}>
              {isSendingEmail ? (<Loader2 className="mr-2 h-4 w-4 animate-spin" />) : (<Mail className="mr-2 h-4 w-4" />)}
              Email
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleShare} disabled={!document}>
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
                  <h2 className="text-sm font-bold tracking-tight text-foreground">Estimate Editor</h2>
                </div>
                <span className="text-[11px] text-muted-foreground">Fill in details below</span>
              </div>
              <RevisionHistoryPanel
                documentType="estimate"
                documentId={draftId || document?.id}
                companyId={companyId}
                onResendApproval={handleSendForApproval}
              />
              <DocumentForm
                document={document!}
                setDocument={setDocument as React.Dispatch<React.SetStateAction<Estimate | Quote>>}
                accentColor={accentColor}
                setAccentColor={setAccentColor}
                backgroundColor={backgroundColor}
                setBackgroundColor={setBackgroundColor}
                textColor={textColor}
                setTextColor={setTextColor}
                toast={toast}
                documentType="estimate"
              />
              <DocumentVersionHistoryPanel
                documentType="estimate"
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
                        } as Estimate)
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
                <ClientDocumentPreview document={processedDocument} accentColor={accentColor} backgroundColor={backgroundColor} textColor={textColor} plan={userProfile?.plan || 'free'} />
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
                        selectedTemplate={document!.template}
                        onSelectTemplate={(template) => setDocument(prev => prev ? ({ ...prev, template }) : null)}
                        documentType="estimate"
                        category={document!.category}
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
      {processedDocument && <PrintableDocument doc={processedDocument} accentColor={accentColor} />}
    </>
  );
}

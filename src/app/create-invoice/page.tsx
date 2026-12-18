'use client';

import { useState, useEffect, useCallback, useMemo, ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Invoice, LineItem, AuditLogEntry, Client } from '@/lib/types';
import { InvoiceForm } from '@/components/invoice-form';
import { DocumentVersionHistoryPanel } from '@/components/document-version-history-panel';
import { ClientInvoicePreview } from '@/components/invoice-preview';
import { Button } from '@/components/ui/button';
import { Printer, Edit, FilePlus, LayoutDashboard, MoreVertical, Brush, X } from 'lucide-react';
import { addDays, isValid } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useFirebase, useMemoFirebase } from '@/firebase';
import { doc, serverTimestamp, Timestamp, collection, getDoc } from 'firebase/firestore';
import { setDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { useDoc } from '@/firebase/firestore/use-doc';
import { DocumentTemplateSelector, getTemplateCategories } from '@/components/document-template-selector';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu"
import { useUserAuth } from '@/context/auth-provider';
import { motion, AnimatePresence } from 'framer-motion';
import { toNumberSafe, toDateSafe } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { ScrollArea } from '@/components/ui/scroll-area';
import { checkUsageLimit } from '@/lib/limits';
import { getCollectionPath } from '@/lib/data-helper';
import { UpgradeModal } from '@/components/upgrade-modal';
import { hasAccess } from '@/lib/permissions';
import { BuilderHeader } from '@/components/builder-header';
import { downloadDocumentPDF, buildPdfFileName } from '@/lib/pdf-export';
import { calculateDocumentSummary } from '@/lib/document-pricing';

const INVOICES_COLLECTION = 'invoices';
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

const getInitialInvoice = (): Omit<Invoice, 'userId' | 'companyId'> => ({
  id: '',
  invoiceNumber: '',
  invoiceDate: new Date(),
  dueDate: addDays(new Date(), 30),
  status: 'draft',

  business: {
    name: 'Your Company',
    address: '123 Main St, Anytown, USA 12345',
    phone: '+1 (123) 456-7890',
    email: 'contact@yourcompany.com',
    website: 'www.yourcompany.com',
    licenseNumber: '',
    logoUrl: '',
    taxId: '',
  },

  client: {
    clientId: '',
    name: 'Client Name',
    address: '456 Oak Ave, Someplace, USA 54321',
    phone: '+1 (987) 654-3210',
    email: 'client@example.com',
    shippingAddress: ''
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

  paymentInstructions: 'Thank you for your business. Please make payment to the account specified below.',

  template: 'default',
  documentType: 'invoice',
  category: 'General Services',
  language: 'en',
  currency: 'USD',
  fontFamily: 'Inter',
  fontSize: 10,
  backgroundColor: '#FFFFFF',
  textColor: '#374151',
  amountPaid: 0,
  poNumber: '',
  auditLog: [],

  construction: {
    jobSiteAddress: '',
    permitNumber: '',
    laborRate: null,
    equipmentRentalFees: null,
    wasteDisposalFee: null,
    projectStartDate: null,
    projectEndDate: null,
  },
  plumbing: {
    serviceType: 'Repair',
    pipeMaterial: 'PVC',
    fixtureName: '',
    emergencyFee: null,
  },
  electrical: {
    serviceType: 'Wiring',
    voltage: '120V',
    fixtureDevice: '',
    permitCost: null,
  },
  hvac: {
    unitType: 'AC',
    modelNumber: '',
    refrigerantType: '',
    maintenanceFee: null,
  },
  roofing: {
    roofType: 'Shingle',
    squareFootage: null,
    pitch: '',
    tearOffRequired: false,
    underlaymentType: '',
    dumpsterFee: null,
  },
  landscaping: {
    lawnSquareFootage: null,
    serviceType: 'Mowing',
    equipmentFee: null,
    disposalFee: null,
  },
  cleaning: {
    cleaningType: 'Home',
    numberOfRooms: null,
    squareFootage: null,
    suppliesFee: null,
    recurringSchedule: 'One-time',
  },
  freelance: {
    projectName: '',
    hourlyRate: null,
    fixedRate: null,
    hoursLogged: null,
    milestoneDescription: '',
  },
  consulting: {
    consultationType: '',
    sessionHours: null,
    retainerFee: null,
  },
  legal: {
    caseName: '',
    caseNumber: '',
    serviceType: 'Consultation',
    hourlyRate: null,
    hoursWorked: null,
    retainerAmount: null,
    courtFilingFees: null,
    travelTime: null,
    additionalDisbursements: null,
  },
  medical: {
    patientName: '',
    patientId: '',
    serviceType: 'Consultation',
    cptCode: '',
    icdCode: '',
    visitDate: null,
    physicianName: '',
    copayAmount: null,
    labFee: null,
    medicationCharges: null,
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
  ecommerce: {
    orderNumber: '',
    sku: '',
    productCategory: '',
    weight: null,
    quantity: null,
    shippingCost: null,
    shippingCarrier: '',
    trackingId: '',
    salesTax: null,
    packagingFee: null,
  },
  rental: {
    rentalItemName: '',
    rentalStartDate: null,
    rentalEndDate: null,
    dailyRate: null,
    hourlyRate: null,
    numberOfDays: null,
    numberOfHours: null,
    securityDeposit: null,
    damageCharges: null,
    deliveryFee: null,
    pickupFee: null,
  },
  retail: {
    sku: '',
    productName: '',
    productCategory: '',
    unitOfMeasure: '',
    batchNumber: '',
    stockQuantity: null,
    wholesalePrice: null,
    shippingPalletCost: null,
  },
  photography: {
    eventType: 'Portrait',
    shootDate: null,
    hoursOfCoverage: null,
    packageSelected: '',
    editedPhotosCount: null,
    rawFilesCost: null,
  },
  realEstate: {
    propertyAddress: '',
    unitNumber: '',
    leaseTerm: '',
    tenantName: '',
    monthlyRent: null,
    cleaningFee: null,
    maintenanceFee: null,
    lateFee: null,
    hoaCharges: null,
    utilityCharges: null,
  },
  transportation: {
    pickupLocation: '',
    dropoffLocation: '',
    milesDriven: null,
    ratePerMile: null,
    weight: null,
    loadType: '',
    fuelSurcharge: null,
    tollCharges: null,
    detentionFee: null,
  },
  itServices: {
    serviceType: 'Support',
    hourlyRate: null,
    hardwareReplacementCost: null,
    monthlyMaintenanceFee: null,
    deviceType: '',
    serialNumber: '',
    hoursWorked: null,
  },
});


function PrintableInvoice({ invoice, accentColor, backgroundColor, textColor }: { invoice: Invoice, accentColor: string, backgroundColor: string, textColor: string }) {
  const serializedData = useMemo(() => JSON.stringify(invoice), [invoice]);
  const serializedAccentColor = useMemo(() => accentColor, [accentColor]);
  const serializedBackgroundColor = useMemo(() => backgroundColor, [backgroundColor]);
  const serializedTextColor = useMemo(() => textColor, [textColor]);
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setContainer(document.getElementById('print-container'));
  }, []);

  if (!container) return null;

  return createPortal(
    <ClientInvoicePreview
      invoice={JSON.parse(serializedData)}
      accentColor={serializedAccentColor}
      backgroundColor={serializedBackgroundColor}
      textColor={serializedTextColor}
      id="invoice-preview-print"
      isPrint={true}
      plan={invoice.userId ? 'free' : 'free'}
    />,
    container
  );
}


export default function CreateInvoicePage() {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [originalInvoice, setOriginalInvoice] = useState<Invoice | null>(null);
  const [accentColor, setAccentColor] = useState<string>('hsl(var(--primary))');
  const [backgroundColor, setBackgroundColor] = useState<string>('#FFFFFF');
  const [textColor, setTextColor] = useState<string>('#374151');
  const [isUploading, setIsUploading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedTemplateCategory, setSelectedTemplateCategory] = useState<string>('All');
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const invoiceTemplateCategories = useMemo(() => getTemplateCategories('invoice'), []);
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { firestore } = useFirebase();
  const { user, userProfile, isLoading: isAuthLoading } = useUserAuth();

  const draftId = searchParams.get('draftId');
  const prefillClientId = searchParams.get('clientId');
  const companyId = userProfile?.companyId || user?.uid;

  // Permission check
  useEffect(() => {
    if (isAuthLoading || !userProfile) return;

    if (!hasAccess(userProfile, 'create:invoice')) {
      toast({
        title: "Access Denied",
        description: "You do not have permission to create invoices.",
        variant: "destructive",
      });
      router.push('/dashboard');
    }
  }, [userProfile, isAuthLoading, router, toast]);

  const docRef = useMemoFirebase(() => {
    if (!draftId || !firestore || !companyId) return null;
    return doc(firestore, 'companies', companyId, INVOICES_COLLECTION, draftId);
  }, [draftId, firestore, companyId]);

  const clientRef = useMemoFirebase(() => {
    if (!prefillClientId || !firestore || !companyId) return null;
    return doc(firestore, 'companies', companyId, CLIENTS_COLLECTION, prefillClientId);
  }, [prefillClientId, firestore, companyId]);

  const companyDocRef = useMemoFirebase(() => {
    if (!firestore || !companyId) return null;
    return doc(firestore, 'companies', companyId);
  }, [firestore, companyId]);

  const { data: remoteDraft, isLoading: isDraftLoading } = useDoc<Invoice>(docRef);
  const { data: prefillClient, isLoading: isClientLoading } = useDoc<Client>(clientRef);
  const { data: companyData, isLoading: isCompanyLoading } = useDoc(companyDocRef);

  const processedInvoice = useMemo(() => {
    if (!invoice) return null;
    const computedSummary = calculateDocumentSummary(invoice.lineItems, invoice.summary, invoice.currency);
    return {
      ...invoice,
      summary: {
        ...invoice.summary,
        ...computedSummary,
      }
    };
  }, [invoice]);

  useEffect(() => {
    if (isAuthLoading || (draftId && (!docRef || isDraftLoading)) || (prefillClientId && (!clientRef || isClientLoading)) || isCompanyLoading) return;
    if (!user || !userProfile) {
      router.push('/login');
      return;
    }
    const effectiveCompanyId = userProfile.companyId || user.uid;
    let initialInvoice: Invoice;

    const processData = (data: any): any => {
      if (!data) return null;
      const processed: any = {};
      for (const key in data) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          const value = data[key];
          if (value && typeof value === 'object' && !Array.isArray(value)) {
            if (value.toDate) { // Is it a Firestore Timestamp?
              processed[key] = value.toDate();
            } else {
              processed[key] = processData(value); // Recurse for nested objects
            }
          } else {
            processed[key] = value;
          }
        }
      }
      return processed;
    };

    if (draftId && remoteDraft) {
      const baseInvoice = getInitialInvoice();
      const loadedDraft = processData(remoteDraft);

      initialInvoice = {
        ...baseInvoice,
        ...loadedDraft,
        id: draftId,
        userId: user.uid,
        companyId: effectiveCompanyId || '',
        business: { ...baseInvoice.business, ...loadedDraft.business },
        client: { ...baseInvoice.client, ...loadedDraft.client },
        summary: { ...baseInvoice.summary, ...loadedDraft.summary },
        construction: { ...baseInvoice.construction, ...(loadedDraft.construction || {}) },
        plumbing: { ...baseInvoice.plumbing, ...(loadedDraft.plumbing || {}) },
        electrical: { ...baseInvoice.electrical, ...(loadedDraft.electrical || {}) },
        hvac: { ...baseInvoice.hvac, ...(loadedDraft.hvac || {}) },
        roofing: { ...baseInvoice.roofing, ...(loadedDraft.roofing || {}) },
        landscaping: { ...baseInvoice.landscaping, ...(loadedDraft.landscaping || {}) },
        cleaning: { ...baseInvoice.cleaning, ...(loadedDraft.cleaning || {}) },
        freelance: { ...baseInvoice.freelance, ...(loadedDraft.freelance || {}) },
        consulting: { ...baseInvoice.consulting, ...(loadedDraft.consulting || {}) },
        legal: { ...baseInvoice.legal, ...(loadedDraft.legal || {}) },
        medical: { ...baseInvoice.medical, ...(loadedDraft.medical || {}) },
        autoRepair: { ...baseInvoice.autoRepair, ...(loadedDraft.autoRepair || {}) },
        ecommerce: { ...baseInvoice.ecommerce, ...(loadedDraft.ecommerce || {}) },
        rental: { ...baseInvoice.rental, ...(loadedDraft.rental || {}) },
        retail: { ...baseInvoice.retail, ...(loadedDraft.retail || {}) },
        photography: { ...baseInvoice.photography, ...(loadedDraft.photography || {}) },
        realEstate: { ...baseInvoice.realEstate, ...(loadedDraft.realEstate || {}) },
        transportation: { ...baseInvoice.transportation, ...(loadedDraft.transportation || {}) },
        itServices: { ...baseInvoice.itServices, ...(loadedDraft.itServices || {}) },
      };

    } else {
      const newDocId = firestore ? doc(collection(firestore, 'companies', 'temp', INVOICES_COLLECTION)).id : crypto.randomUUID();
      const newAuditLogEntry: AuditLogEntry = {
        id: crypto.randomUUID(),
        action: 'created',
        timestamp: new Date(),
        user: { name: user.displayName || user.email, email: user.email },
        version: 1,
      };

      const baseInvoice = getInitialInvoice();

      initialInvoice = {
        ...baseInvoice,
        business: {
          ...baseInvoice.business,
          name: companyData?.name || 'Your Company',
          address: companyData?.address || '123 Main St, Anytown, USA 12345',
          phone: companyData?.phone || '+1 (123) 456-7890',
          email: companyData?.email || user.email || 'contact@yourcompany.com',
          website: companyData?.website || 'www.yourcompany.com',
          logoUrl: companyData?.logoUrl || '',
        },
        id: newDocId,
        invoiceNumber: `INV-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`,
        userId: user.uid,
        companyId: companyId || '',
        auditLog: [newAuditLogEntry]
      };

      if (prefillClient) {
        initialInvoice.client = {
          clientId: prefillClient.id,
          name: prefillClient.name,
          companyName: prefillClient.companyName,
          address: prefillClient.address,
          phone: prefillClient.phone || '',
          email: prefillClient.email,
          shippingAddress: prefillClient.shippingAddress,
        };
      } else if (prefillClientId) {
        initialInvoice.client = {
          clientId: prefillClientId,
          name: searchParams.get('clientName') || '',
          address: searchParams.get('clientAddress') || '',
          email: searchParams.get('clientEmail') || '',
          phone: searchParams.get('clientPhone') || '',
          companyName: '',
          shippingAddress: '',
        }
      }
    }

    setInvoice(initialInvoice);
    setOriginalInvoice(JSON.parse(JSON.stringify(initialInvoice))); // Deep copy
    setBackgroundColor(initialInvoice.backgroundColor || '#FFFFFF');
    setTextColor(initialInvoice.textColor || '#374151');
    if (initialInvoice.accentColor) {
      setAccentColor(initialInvoice.accentColor);
    } else if (typeof window !== 'undefined' && window.document) {
      const computedColor = getComputedStyle(window.document.documentElement).getPropertyValue('--primary').trim();
      if (computedColor) {
        setAccentColor(`hsl(${computedColor})`);
      }
    }
  }, [draftId, docRef, remoteDraft, isDraftLoading, prefillClientId, clientRef, prefillClient, isClientLoading, user, userProfile, isAuthLoading, companyId, router, firestore, companyData, isCompanyLoading, searchParams]);


  const generateNewId = (doc: Invoice): string => {
    const clientName = doc.client.name.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    const invoiceNumber = doc.invoiceNumber || 'new';
    return `${clientName}-${invoiceNumber}`;
  }

  const handlePrint = () => {
    window.print();
  };



  const handleSaveDraft = async (silent = false): Promise<boolean> => {
    if (!invoice || !firestore || !user || !originalInvoice) return false;
    if (!silent) setIsSavingDraft(true);

    try {
      const isNew = !searchParams.get('draftId');
      const newId = isNew ? generateNewId(invoice) : invoice.id;

      const changes = diff(originalInvoice, invoice);
      const existingLog = normalizeAuditLog(invoice.auditLog);

      let updatedAuditLog: AuditLogEntry[] = [...existingLog];

      if (changes.length > 0) {
        const newVersion = (existingLog[existingLog.length - 1]?.version || 0) + 1;
        const newAuditLogEntry: AuditLogEntry = {
          id: crypto.randomUUID(),
          action: isNew ? 'created' : 'updated',
          timestamp: new Date(),
          user: { name: user.displayName || user.email, email: user.email },
          version: newVersion,
          changes: changes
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
        ...processedInvoice,
        id: newId,
        userId: user.uid,
        companyId: companyId || user.uid,
        client: {
          ...invoice.client,
          clientId: invoice.client.clientId || null, // Ensure clientId is saved cleanly without undefined
        },
        updatedAt: serverTimestamp(),
        auditLog: updatedAuditLog.map(log => ({ ...log, timestamp: safeTimestamp(log.timestamp) })),
        invoiceDate: safeTimestamp(invoice.invoiceDate),
        dueDate: toDateSafe(invoice.dueDate),
        accentColor: invoice.accentColor || accentColor,
        backgroundColor: invoice.backgroundColor || backgroundColor,
        textColor: invoice.textColor || textColor,
        createdAt: safeTimestamp(invoice.createdAt) || Timestamp.now(),
      };

      const dateCategories = ['construction', 'medical', 'photography', 'rental'];
      dateCategories.forEach(cat => {
        if ((invoice as any)[cat]) {
          draftToSave[cat] = { ...(invoice as any)[cat] };
          Object.keys(draftToSave[cat]).forEach(key => {
            if (key.toLowerCase().includes('date')) {
              const dateVal = draftToSave[cat][key];
              draftToSave[cat][key] = safeTimestamp(dateVal);
            }
          });
        }
      });

      // RESOLVE PATH DYNAMICALLY
      const profileForPath = userProfile ? { ...userProfile, uid: user.uid, plan: userProfile.plan || 'free' } : { uid: user.uid, plan: 'free' };
      const collectionPath = getCollectionPath(profileForPath, INVOICES_COLLECTION);
      if (!collectionPath) {
        console.error("Could not resolve collection path");
        return false;
      }

      // Construct full doc path
      const docRef = doc(firestore, collectionPath, newId);
      await setDocumentNonBlocking(docRef, draftToSave, { merge: true });

      if (!silent) {
        toast({
          title: "Draft Saved",
          description: "Your invoice draft has been saved to your Dashboard.",
        });
      }

      const updatedInvoiceState = { ...invoice, id: newId, auditLog: updatedAuditLog };
      setInvoice(updatedInvoiceState);
      setOriginalInvoice(JSON.parse(JSON.stringify(updatedInvoiceState)));

      if (isNew) {
        router.push(`/create-invoice?draftId=${newId}`, { scroll: false });
      }
      return true;
    } finally {
      if (!silent) setIsSavingDraft(false);
    }
  };

  const handleSavePdf = async () => {
    if (!processedInvoice) return;
    setIsSavingPdf(true);
    try {
      await handleSaveDraft(true);
      const fileName = buildPdfFileName(processedInvoice.invoiceNumber, processedInvoice.client?.name, 'Invoice');
      const downloaded = await downloadDocumentPDF(processedInvoice, fileName, processedInvoice.language || 'en', userProfile?.plan || 'free');
      if (downloaded) {
        toast({
          title: "PDF Saved & Downloaded",
          description: `Saved to your Dashboard and downloaded as ${fileName}.`,
        });
      } else {
        toast({
          title: "Saved to Dashboard",
          description: "Your invoice is saved. Opening print dialog to save PDF.",
        });
        window.print();
      }
    } finally {
      setIsSavingPdf(false);
    }
  };

  const handleNew = async () => {
    if (!user) return;

    const effectiveCompanyId = companyId || user.uid;
    const newDocId = firestore ? doc(collection(firestore, 'companies', effectiveCompanyId, INVOICES_COLLECTION)).id : crypto.randomUUID();
    const newAuditLogEntry: AuditLogEntry = {
      id: crypto.randomUUID(),
      action: 'created',
      timestamp: new Date(),
      user: { name: user.displayName || user.email, email: user.email },
      version: 1,
    };
    const baseInvoice = getInitialInvoice();
    const newInvoice: Invoice = {
      ...baseInvoice,
      business: {
        ...baseInvoice.business,
        name: companyData?.name || 'Your Company',
        address: companyData?.address || '123 Main St, Anytown, USA 12345',
        phone: companyData?.phone || '+1 (123) 456-7890',
        email: companyData?.email || user.email || 'contact@yourcompany.com',
        website: companyData?.website || 'www.yourcompany.com',
        logoUrl: companyData?.logoUrl || '',
      },
      id: newDocId,
      invoiceNumber: `INV-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`,
      userId: user.uid,
      companyId: companyId || '',
      auditLog: [newAuditLogEntry]
    };
    setInvoice(newInvoice);
    setOriginalInvoice(JSON.parse(JSON.stringify(newInvoice)));
    if (typeof window !== 'undefined' && window.document) {
      const computedColor = getComputedStyle(window.document.documentElement).getPropertyValue('--primary').trim();
      if (computedColor) {
        setAccentColor(`hsl(${computedColor})`);
      }
    }
    router.push('/create-invoice');
    toast({
      title: "New Invoice",
      description: "A new blank invoice has been created.",
    });
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 4 * 1024 * 1024) { // 4MB limit
        toast({
          title: "Image too large",
          description: "Please upload an image smaller than 4MB.",
          variant: "destructive",
        });
        return;
      }

      setIsUploading(true);
      const formData = new FormData();
      formData.append('file', file);

      try {
        const response = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          throw new Error('Upload failed');
        }

        const { url } = await response.json();
        setInvoice(prev => {
          if (!prev) return null;
          return {
            ...prev,
            business: {
              ...prev.business,
              logoUrl: url
            }
          }
        });
        toast({
          title: "Logo Uploaded",
          description: "Your logo has been successfully uploaded.",
        });
      } catch (error) {
        console.error("Upload error:", error);
        toast({
          title: "Upload Failed",
          description: "Could not upload the logo. Please try again.",
          variant: "destructive",
        });
      } finally {
        setIsUploading(false);
      }
    }
  };


  if (!invoice || (draftId && isDraftLoading) || isAuthLoading || isCompanyLoading) {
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
        featureName="Invoices"
      />
      <BuilderHeader
        title="Create Invoice"
        documentNumber={invoice.invoiceNumber}
        status={invoice.status}
        dashboardHref="/dashboard?tab=invoices"
        isSavingDraft={isSavingDraft}
        isSavingPdf={isSavingPdf}
        isTemplatesOpen={isSidebarOpen}
        onToggleTemplates={() => setIsSidebarOpen(!isSidebarOpen)}
        templateCategories={invoiceTemplateCategories}
        selectedTemplateCategory={selectedTemplateCategory}
        onSelectTemplateCategory={(cat) => {
          setSelectedTemplateCategory(cat);
          setIsSidebarOpen(true);
        }}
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
            <DropdownMenuItem asChild>
              <Link href="/dashboard?tab=invoices">
                <LayoutDashboard className="mr-2 h-4 w-4" /> Dashboard
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleNew}>
              <FilePlus className="mr-2 h-4 w-4" /> New Invoice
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
                  <h2 className="text-sm font-bold tracking-tight text-foreground">Invoice Editor</h2>
                </div>
                <span className="text-[11px] text-muted-foreground">Fill in details below</span>
              </div>
              <InvoiceForm
                invoice={invoice}
                setInvoice={setInvoice as any}
                accentColor={accentColor}
                setAccentColor={setAccentColor}
                backgroundColor={backgroundColor}
                setBackgroundColor={setBackgroundColor}
                textColor={textColor}
                setTextColor={setTextColor}
                toast={toast}
                onLogoUpload={handleLogoUpload}
                isUploading={isUploading}
              />
              <DocumentVersionHistoryPanel
                documentType="invoice"
                documentId={invoice.id}
                companyId={companyId}
                currentVersion={(invoice as any).documentVersion}
                onBeforeCommit={() => handleSaveDraft(true)}
                onVersionRestored={(snap) => {
                  const c = snap.canonicalContent;
                  setInvoice((prev) =>
                    prev
                      ? ({
                          ...prev,
                          client: c.client ?? prev.client,
                          lineItems: c.lineItems ?? prev.lineItems,
                          summary: c.summary ?? prev.summary,
                          termsAndConditions: c.termsAndConditions ?? prev.termsAndConditions,
                          paymentInstructions: c.paymentInstructions ?? prev.paymentInstructions,
                          currency: c.currency ?? prev.currency,
                          documentVersion: snap.versionNumber,
                        } as Invoice)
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
                <ClientInvoicePreview invoice={processedInvoice!} accentColor={accentColor} backgroundColor={backgroundColor} textColor={textColor} />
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
                        selectedTemplate={invoice.template}
                        onSelectTemplate={(templateId: string) => {
                          setInvoice(prev => prev ? ({ ...prev, template: templateId }) : null);
                        }}
                        documentType="invoice"
                        category={invoice.category}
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
      {processedInvoice && <PrintableInvoice invoice={processedInvoice} accentColor={accentColor} backgroundColor={backgroundColor} textColor={textColor} />}
    </>
  );
}

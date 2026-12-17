
'use client';

import { z } from 'zod';

export interface CustomField {
  id: string;
  label: string;
  value: string;
}

export interface LineItem {
  id: string;
  name: string;
  description?: string;
  quantity: number;
  unitPrice: number;
  rate?: number; // Keep for invoice compatibility
  taxable?: boolean;
}

export interface UserProfile {
  uid: string;
  companyId?: string | null;
  plan?: string;
  role?: string;
  name?: string;
  email?: string;
  [key: string]: any;
}

export type DocumentStatus =
  | 'draft'
  | 'sent'
  | 'viewed'
  | 'pending_approval'
  | 'approved'
  | 'paid'
  | 'overdue'
  | 'accepted'
  | 'rejected'
  | 'revision_requested'
  | 'expired'
  | 'active'
  | 'cancelled'
  | 'void'
  | 'archived'
  | 'unpaid'
  | 'partially-paid'
  | 'partially_paid'
  | 'converted';

export type ApprovalStatus =
  | 'pending'
  | 'viewed'
  | 'approved'
  | 'rejected'
  | 'revision_requested'
  | 'expired'
  | 'revoked'
  | 'superseded';

export interface ApprovalRequestRecord {
  tokenHash: string;
  documentType: 'estimate' | 'quote';
  documentId: string;
  documentNumber: string;
  companyId: string;
  documentVersion: number;
  contentHash: string;
  clientEmail: string;
  clientName: string;
  businessName: string;
  currency: string;
  grandTotal: number;
  status: ApprovalStatus;
  revoked: boolean;
  revokedAt?: any;
  revokedBy?: { uid: string; name?: string | null; email?: string | null };
  emailStatus?: 'pending' | 'sent' | 'failed';
  emailError?: string | null;
  idempotencyKey?: string;
  createdBy: { uid: string; name?: string | null; email?: string | null };
  createdAt: any;
  expiresAt: any;
  viewedAt?: any;
  respondedAt?: any;
  respondedBy?: { name?: string | null; email?: string | null };
  responseComment?: string | null;
}

export type PaymentScheduleType = 'deposit' | 'milestones' | 'installments';
export type MilestonePaymentType = 'percentage' | 'fixed';
export type MilestoneStatus = 'pending' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';

export interface PaymentMilestone {
  milestoneId: string;
  title: string;
  description?: string;
  paymentType: MilestonePaymentType;
  percentage?: number;
  amount: number;
  dueDate?: string | null; // ISO date string YYYY-MM-DD
  paidAmount: number;
  status: MilestoneStatus;
  paymentReferences: string[];
}

export interface PaymentSchedule {
  scheduleId: string;
  documentType: 'invoice' | 'estimate' | 'quote';
  documentId?: string;
  companyId?: string;
  currency: string;
  scheduleType: PaymentScheduleType;
  documentTotalSnapshot: number;
  scheduledAmount: number;
  paidAmount: number;
  remainingAmount: number;
  milestones: PaymentMilestone[];
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  scheduleVersion: number;
  status: 'draft' | 'active' | 'partially_paid' | 'paid' | 'cancelled';
}

export interface PaymentTransactionRecord {
  paymentId: string;
  idempotencyKey?: string | null;
  companyId: string;
  documentType: 'invoice' | 'estimate' | 'quote';
  documentId: string;
  documentNumber: string;
  scheduleId?: string | null;
  milestoneId?: string | null;
  amount: number;
  currency: string;
  paymentDate: string;
  paymentMethod: 'Bank Transfer' | 'Card' | 'Cash' | 'Check' | 'Stripe' | 'Other';
  reference?: string | null;
  recordedBy: { uid: string; name?: string | null; email?: string | null };
  verificationStatus: 'manual_recorded' | 'gateway_verified';
  createdAt: any;
  createdAtUtc: string;
}

export interface PublicApprovalDocument {
  id: string;
  documentType: 'estimate' | 'quote';
  estimateNumber: string;
  estimateDate: string | null;
  validUntilDate: string | null;
  status: DocumentStatus;
  projectTitle: string;
  referenceNumber: string;
  termsAndConditions: string;
  currency: string;
  language: string;
  template: string;
  accentColor?: string;
  backgroundColor?: string;
  textColor?: string;
  business: {
    name: string;
    address: string;
    phone: string;
    email: string;
    website: string;
    licenseNumber: string;
    logoUrl?: string;
    taxId?: string;
  };
  client: {
    name: string;
    companyName?: string;
    address: string;
    phone: string;
    email: string;
    taxId?: string;
  };
  lineItems: LineItem[];
  summary: EstimateSummary;
  clientSignature?: SignatureInfo | null;
  paymentSchedule?: PaymentSchedule | null;
}

export type InvoiceCategory =
  | "General Services"
  | "Construction"
  | "Plumbing"
  | "Electrical Services"
  | "HVAC Services"
  | "Roofing"
  | "Landscaping & Lawn Care"
  | "Cleaning Services"
  | "Freelance / Agency"
  | "Consulting"
  | "Legal Services"
  | "Medical / Healthcare"
  | "Auto Repair"
  | "E-commerce / Online Store"
  | "Retail / Wholesale"
  | "Photography"
  | "Real Estate / Property Management"
  | "Transportation / Trucking"
  | "IT Services / Tech Support"
  | "Rental / Property";

export interface BusinessInfo {
  name: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  licenseNumber: string;
  logoUrl?: string;
  taxId?: string; // New field for EIN/Tax ID
  ownerSignature?: {
    image: string;
    signedAt: any; // Firestore Timestamp
    signerName: string;
  }
}

export interface PortalSettings {
  enabled: boolean;
  slug: string;
  title: string;
  description: string;
  logoUrl?: string;
  backgroundColor: string;
  primaryColor: string;
  loginButtonText: string;
  footerText?: string;
  // Modern Options
  glassmorphism: boolean;
  borderRadius: string; // 'none', 'sm', 'md', 'lg', 'xl', 'full'
  shadowDepth: string;   // 'none', 'sm', 'md', 'lg', 'xl'
  backgroundStyle: string; // 'solid', 'gradient', 'mesh'
  gradientColor?: string;
  fontFace: string;      // 'Inter', 'Roboto', 'Playfair Display', 'Montserrat'
  fontColor?: string;    // Custom font color
}

export interface BusinessLocalizationSettings {
  countryCode: string;
  regionCode?: string;
  defaultCurrency: string;
  preferredLanguage: string;
  secondaryLanguage?: string;
  bilingualMode: boolean;
  layoutDirection: 'ltr' | 'rtl' | 'auto';
  pageSize: 'A4' | 'LETTER';
  profileVersion?: string;
  complianceProfileId?: string;
  taxRegistrationType?: string;
  taxRegistrationNumber?: string;
  enabledModules: string[];
}

export interface DocumentLocalizationSnapshot {
  countryCode: string;
  regionCode?: string;
  currency: string;
  locale: string;
  primaryLanguage: string;
  secondaryLanguage?: string;
  direction: 'ltr' | 'rtl';
  bilingual: boolean;
  pageSize: 'A4' | 'LETTER';
  profileVersion: string;
  complianceProfileVersion?: string;
  generatedAt: string;
}

export interface Company {
  id: string;
  name: string;
  address: string;
  phone: string;
  website: string;
  logoUrl: string;
  ownerId: string;
  createdAt: any;
  updatedAt: any;
  portalSettings?: PortalSettings;
  localization?: BusinessLocalizationSettings;
}

export interface ClientInfo {
  clientId?: string; // Unique identifier for the client
  name: string;
  companyName?: string;
  address: string;
  phone: string;
  email: string;
  taxId?: string; // Client VAT / TRN / GSTIN / EIN / NTN
  projectLocation?: string;
  shippingAddress?: string;
}

export interface Client {
  id: string;
  companyId: string;
  name: string;
  companyName?: string;
  email: string;
  phone?: string;
  address: string;
  shippingAddress?: string;
  website?: string;
  taxId?: string;
  notes?: string;
  avatarUrl?: string;
  createdAt: any;
  updatedAt: any;
  auditLog?: AuditLogEntry[];
}


export interface TaxRule {
  id: string;
  name: string; // e.g. 'VAT', 'GST', 'CGST', 'SGST', 'Sales Tax'
  rate: number; // percentage e.g. 5, 8.25, 18
  compound?: boolean; // if true, calculated on (taxableBase + previous taxes)
}

export interface TaxBreakdownItem {
  id: string;
  name: string;
  rate: number;
  amount: number;
  compound?: boolean;
}

export interface EstimateSummary {
  subtotal: number;
  taxPercentage: number;
  taxAmount: number;
  taxLabel?: string; // e.g. 'Tax', 'VAT', 'GST', 'HST', 'Sales Tax'
  taxMode?: 'exclusive' | 'inclusive'; // default 'exclusive'
  taxes?: TaxRule[]; // optional multi/compound taxes
  taxBreakdown?: TaxBreakdownItem[]; // computed breakdown
  discount: number; // always holds computed monetary discount amount (backward-compatible)
  discountType?: 'fixed' | 'percentage'; // default 'fixed'
  discountValue?: number; // raw user input (fixed amount or 0-100 percentage)
  grandTotal: number;
  shippingCost: number;
}

export interface ConstructionInfo {
  jobSiteAddress: string;
  permitNumber: string;
  laborRate?: number | null;
  equipmentRentalFees?: number | null;
  wasteDisposalFee?: number | null;
  projectStartDate?: Date | null;
  projectEndDate?: Date | null;
  squareFootage?: number | null;
}

export interface RoofingInfo {
  roofType: string;
  squareFootage?: number | null;
  pitch: string;
  tearOffRequired: boolean;
  underlaymentType: string;
  dumpsterFee?: number | null;
  roofMaterial?: string;
  shingleBrand?: string;
  roofSize?: string;
  layersToRemove?: number | string; // Updated to allow string if needed ("1 layer")
  roofPitch?: string;
  flashingDetails?: string;
  ventilationSystem?: string;
  gutterRepairNeeded?: boolean;
  warranty?: string;
  estimatedTimeline?: string;
  inspectionRequired?: boolean;
}

export interface PlumbingInfo {
  serviceType: string;
  fixtureType: string;
  pipeMaterial: string;
  floorLevel: string;
  emergencyService: boolean;
  waterPressureIssue: boolean;
  leakLocation: string;
  estimatedRepairTime: string;
  fixtureName?: string;
  emergencyFee?: number | null;
}

export interface ElectricalInfo {
  serviceType: string;
  wiringType?: string;
  panelUpgradeNeeded: boolean;
  panelSize: string;
  outletsFixturesCount?: number | null;
  roomsInvolved: string;
  evChargerNeeded: boolean;
  inspectionRequired: boolean;
  voltage?: string;
  fixtureDevice?: string;
  permitCost?: number | null;
}

export interface HVACInfo {
  serviceType?: string;
  systemType: string;
  unitSize?: number | null;
  seerRating: string;
  furnaceType: string;
  ductworkRequired: boolean;
  thermostatType: string;
  existingSystemCondition: string;
  refrigerantType: string;
  maintenanceFee?: number | null;
  unitType?: string;
  modelNumber?: string;
}

export interface LandscapingInfo {
  serviceType: string;
  propertySize: string;
  grassHeight: string;
  treeCount?: number | null;
  fenceLengthNeeded: string; // Changed to string to match usage
  yardCondition: string;
  lawnSquareFootage?: number | null;
  equipmentFee?: number | null;
  disposalFee?: number | null;
}

export interface CleaningInfo {
  cleaningType: string;
  homeSize?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  kitchenSize: string;
  hasPets: boolean;
  addOns: string[];
  frequency: string;
  numberOfRooms?: number | null;
  squareFootage?: number | null;
  suppliesFee?: number | null;
  recurringSchedule?: string;
}

export interface ITFreelanceInfo {
  projectType: string;
  scopeOfWork: string;
  pagesScreensCount?: number | null;
  designStyle: string;
  featuresNeeded: string;
  integrations: string;
  revisionsIncluded?: number | null;
  deliveryTimeline: string;
  projectName?: string;
  hourlyRate?: number | null;
  fixedRate?: number | null;
  hoursLogged?: number | null;
  milestoneDescription?: string;
}

export interface AuditLogEntry {
  id: string;
  action: 'created' | 'updated' | 'viewed' | 'signed' | 'declined' | 'sent';
  timestamp: any;
  user: any;
  version: number;
  changes?: string[];
}

export interface Invoice {
  id: string;
  userId: string;
  companyId: string;
  clientId?: string;
  business: BusinessInfo;
  client: ClientInfo;
  invoiceNumber: string;
  invoiceDate: Date;
  dueDate: Date;
  lineItems: LineItem[];
  summary: EstimateSummary;
  paymentInstructions: string;
  status: DocumentStatus;
  currency: string;
  language: string;
  template: string;
  documentType: 'invoice';
  category: InvoiceCategory;
  fontFamily?: string;
  fontSize?: number;
  backgroundColor?: string;
  textColor?: string;
  accentColor?: string;
  createdAt?: any;
  updatedAt?: any;
  amountPaid?: number;
  poNumber: string;
  auditLog: AuditLogEntry[];
  customFields?: CustomField[];
  // Source conversion traceability (Estimate / Quote -> Invoice)
  sourceDocumentId?: string;
  sourceDocumentType?: 'estimate' | 'quote';
  sourceDocumentNumber?: string;
  // Immutable localization & compliance profile snapshot
  localization?: DocumentLocalizationSnapshot;
  // Optional Deposits, Installments & Project Milestones schedule
  paymentSchedule?: PaymentSchedule | null;

  // Category specific data
  construction?: ConstructionInfo;
  plumbing?: PlumbingInfo;
  electrical?: ElectricalInfo;
  hvac?: HVACInfo;
  roofing?: RoofingInfo;
  landscaping?: LandscapingInfo;
  cleaning?: CleaningInfo;
  freelance?: ITFreelanceInfo;
  consulting?: ConsultingInfo;
  legal?: LegalInfo;
  medical?: MedicalInfo;
  autoRepair?: AutoRepairInfo;
  ecommerce?: EcommerceInfo;
  rental?: RentalInfo;
  retail?: RetailInfo;
  photography?: PhotographyInfo;
  realEstate?: RealEstateInfo;
  transportation?: TransportationInfo;
  itServices?: ITServiceInfo;
}

export type SignatureMethod = 'drawn' | 'typed';

export type RevisionCategory =
  | 'Pricing'
  | 'Quantity'
  | 'Description'
  | 'Scope of Work'
  | 'Terms & Conditions'
  | 'Client Information'
  | 'Other';

export interface RevisionCommentItem {
  id: string;
  category: RevisionCategory;
  message: string;
}

export interface RevisionRequestRecord {
  revisionId: string;
  documentType: 'estimate' | 'quote';
  documentId: string;
  documentNumber: string;
  companyId: string;
  approvalRequestId: string; // tokenHash
  documentVersion: number;
  documentContentHash: string;
  clientName: string;
  clientEmail?: string | null;
  categories: RevisionCategory[];
  revisionComments: RevisionCommentItem[];
  summaryText: string;
  createdAt: any;
  createdAtUtc: string;
  status: 'open' | 'resolved';
  resolvedAt?: any;
  resolvedAtUtc?: string | null;
  resolvedBy?: { uid: string; name?: string | null; email?: string | null } | null;
  resolutionNotes?: string | null;
}

export interface SignatureInfo {
  image?: string; // Short-lived signed URL for rendering (never raw base64 in Firestore)
  signedAt: any; // Firestore Timestamp or ISO UTC string
  signedAtUtc?: string;
  signerName: string;
  signerIP?: string; // Optional, can be captured server-side
  signatureId?: string;
  method?: SignatureMethod;
  typedText?: string;
  signatureAssetRef?: string; // Private Cloudinary public_id
  signatureAssetHash?: string; // SHA-256 integrity hash
  documentVersion?: number;
  documentContentHash?: string;
  consentVersion?: string;
}

export interface SignatureRecord {
  signatureId: string;
  approvalRequestId: string; // tokenHash
  documentType: 'estimate' | 'quote';
  documentId: string;
  documentNumber: string;
  companyId: string;
  clientLegalName: string;
  clientEmail?: string | null;
  signatureMethod: SignatureMethod;
  typedSignatureText?: string | null;
  signatureAssetRef?: string | null;
  signatureAssetHash: string;
  documentVersion: number;
  documentContentHash: string;
  consentVersion: string;
  consentText: string;
  consentConfirmed: true;
  signedAtUtc: string;
  signedAt: any;
  approvalStatus: 'approved';
  auditMetadata?: {
    ipHash?: string | null;
    userAgent?: string | null;
  };
}

export type EstimateCategory =
  | "Generic"
  | "Home Remodeling / Renovation"
  | "Roofing Estimate"
  | "HVAC (Air Conditioning / Heating)"
  | "Plumbing Estimate"
  | "Electrical Estimate"
  | "Landscaping Estimate"
  | "Cleaning Estimate"
  | "Auto Repair Estimate"
  | "Construction Estimate"
  | "IT / Freelance Estimate";

export interface HomeRemodelingInfo {
  projectType: string;
  propertyType: string;
  squareFootage: number | null;
  roomsIncluded: string;
  materialGrade: 'Basic' | 'Standard' | 'Premium';
  demolitionRequired: boolean;
  permitRequired: boolean;
  specialInstructions: string;
  expectedStartDate: Date | null;
  expectedCompletionDate: Date | null;
}

export interface Estimate {
  id: string;
  userId: string;
  companyId: string;
  clientId?: string;
  estimateNumber: string;
  estimateDate: Date;
  validUntilDate: Date;
  status: DocumentStatus;

  business: BusinessInfo;
  client: ClientInfo;
  lineItems: LineItem[];
  summary: EstimateSummary;

  projectTitle: string;
  referenceNumber: string;

  termsAndConditions: string;

  template: string;
  category: EstimateCategory;
  documentType: 'estimate' | 'quote';
  language: string;
  currency: string;
  isPublic: boolean;

  clientSignature?: SignatureInfo;
  auditLog: AuditLogEntry[];
  customFields?: CustomField[];
  // Conversion traceability (preserved without overwriting original)
  convertedInvoiceId?: string;
  convertedInvoiceNumber?: string;
  convertedAt?: any;
  convertedBy?: {
    uid?: string;
    name?: string | null;
    email?: string | null;
  };
  // Revision request summary metadata (full immutable records in document_revisions)
  revisionCount?: number;
  latestRevisionSummary?: string;
  latestRevisionAt?: any;
  // Immutable localization & compliance profile snapshot
  localization?: DocumentLocalizationSnapshot;
  // Optional Deposits, Installments & Project Milestones schedule
  paymentSchedule?: PaymentSchedule | null;

  fontFamily?: string;
  fontSize?: number;
  backgroundColor?: string;
  textColor?: string;
  accentColor?: string;
  createdAt?: any;
  updatedAt?: any;

  // Category specific data
  // Category specific data
  homeRemodeling?: HomeRemodelingInfo;
  roofing?: RoofingInfo;
  hvac?: HVACInfo;
  plumbing?: PlumbingInfo;
  electrical?: ElectricalInfo;
  landscaping?: LandscapingInfo;
  cleaning?: CleaningInfo;
  autoRepair?: AutoRepairInfo;
  construction?: ConstructionInfo;
  itFreelance?: ITFreelanceInfo;
  photography?: PhotographyInfo;
  transportation?: TransportationInfo;
  medical?: MedicalInfo;
  legal?: LegalInfo;
  consulting?: ConsultingInfo;
  retail?: RetailInfo;
  rental?: RentalInfo;
  realEstate?: RealEstateInfo;
  itServices?: ITServiceInfo;
  ecommerce?: EcommerceInfo;
}

export type Quote = Estimate & { documentType: 'quote' };

export interface ConsultingInfo {
  consultationType: string;
  sessionHours?: number | null;
  retainerFee?: number | null;
}

export interface LegalInfo {
  caseName: string;
  caseNumber: string;
  serviceType: string;
  hourlyRate?: number | null;
  hoursWorked?: number | null;
  retainerAmount?: number | null;
  courtFilingFees?: number | null;
  travelTime?: number | null;
  additionalDisbursements?: string | null;
}

export interface MedicalInfo {
  patientName: string;
  patientId: string;
  serviceType: string;
  cptCode: string;
  icdCode: string;
  visitDate?: Date | null;
  physicianName: string;
  copayAmount?: number | null;
  labFee?: number | null;
  medicationCharges?: number | null;
}

export interface AutoRepairInfo {
  vehicleMake: string;
  vehicleModel: string;
  year?: number | null;
  vehicleYear?: number;
  licensePlate: string;
  vin: string;
  odometer?: number | null;
  mileage?: number;
  laborHours?: number | null;
  laborRate?: number | null;
  diagnosticFee?: number | null;
  shopSupplyFee?: number | null;
  towingFee?: number | null;
  parts: { name: string; partNumber: string; cost: number; }[];
  issueDescription?: string;
  partsRequired?: string;
  diagnosticType?: string;
}

export interface EcommerceInfo {
  orderNumber: string;
  sku: string;
  productCategory: string;
  weight?: number | null;
  quantity?: number | null;
  shippingCost?: number | null;
  shippingCarrier: string;
  trackingId: string;
  salesTax?: number | null;
  packagingFee?: number | null;
}

export interface RetailInfo {
  sku: string;
  productName: string;
  productCategory: string;
  unitOfMeasure: string;
  batchNumber: string;
  stockQuantity?: number | null;
  wholesalePrice?: number | null;
  shippingPalletCost?: number | null;
}

export interface PhotographyInfo {
  eventType: string;
  shootDate?: Date | null;
  hoursOfCoverage?: number | null;
  packageSelected: string;
  editedPhotosCount?: number | null;
  rawFilesCost?: number | null;
  travelFee?: number;
  equipmentRentalFee?: number;
}

export interface RealEstateInfo {
  propertyAddress: string;
  unitNumber: string;
  leaseTerm: string;
  tenantName: string;
  monthlyRent?: number | null;
  cleaningFee?: number | null;
  maintenanceFee?: number | null;
  lateFee?: number | null;
  hoaCharges?: number | null;
  utilityCharges?: number | null;
}

export interface TransportationInfo {
  pickupLocation: string;
  dropoffLocation: string;
  milesDriven?: number | null;
  ratePerMile?: number | null;
  weight?: number | null;
  loadType: string;
  fuelSurcharge?: number | null;
  tollCharges?: number | null;
  detentionFee?: number | null;
}

export interface ITServiceInfo {
  serviceType: string;
  hourlyRate?: number | null;
  hardwareReplacementCost?: number | null;
  monthlyMaintenanceFee?: number | null;
  deviceType: string;
  serialNumber: string;
  hoursWorked?: number | null;
}

export interface RentalInfo {
  rentalItemName: string;
  rentalStartDate?: Date | null;
  rentalEndDate?: Date | null;
  dailyRate?: number | null;
  hourlyRate?: number | null;
  numberOfDays?: number | null;
  numberOfHours?: number | null;
  securityDeposit?: number | null;
  damageCharges?: number | null;
  deliveryFee?: number | null;
  pickupFee?: number | null;
}


export interface PolicyHolderInfo {
  clientId?: string;
  name: string;
  companyName?: string;
  address: string;
  phone: string;
  email: string;
  identificationNumber?: string; // CNIC, Passport, etc.
}

export type InsuranceCategory = 'Health' | 'Vehicle' | 'Property' | 'Life' | 'Business' | 'Travel' | 'Other';

export interface HealthInsuranceInfo {
  insuredPersonName: string;
  dateOfBirth: Date | null;
  gender: 'Male' | 'Female' | 'Other';
}

export interface VehicleInsuranceInfo {
  vehicleMake: string;
  model: string;
  registrationNumber: string;
  engineNumber: string;
  chassisNumber: string;
}

export interface PropertyInsuranceInfo {
  propertyAddress: string;
  propertyType: 'Residential' | 'Commercial';
  estimatedValue: number | null;
}

export interface Attachment {
  name: string;
  url: string;
  type: 'id_proof' | 'property_doc' | 'medical_report' | 'other';
}

export interface InsuranceDocument {
  id: string;
  userId: string;
  companyId: string;
  logoUrl?: string;
  business: BusinessInfo;

  policyHolder: PolicyHolderInfo;

  policyId: string;
  claimNumber: string;
  dateOfLoss: string;
  typeOfClaim: string;

  insuranceCompany: {
    name: string;
    address: string;
    phone: string;
    email: string;
    agentName: string;
    agentLicenseNumber: string;
  }

  policyNumber: string;
  documentType: 'insurance';
  documentDate: Date;
  customFields?: CustomField[];

  items: LineItem[];
  tax: number;
  discount: number;
  shippingCost: number;

  termsAndConditions: string;
  internalNotes?: string;

  currency: string;
  language: string;
  template: string;
  createdAt: any;
  updatedAt: any;
  textColor: string;
  backgroundColor: string;
  fontFamily: string;

  // Insured Entity Details
  insuranceCategory: InsuranceCategory;
  insuredItemDescription: string;
  coveragePurpose: string;
  coverageAmount: number;
  deductibleAmount: number;
  coverageScope: string;
  includedRisks: string;
  excludedRisks: string;

  health?: HealthInsuranceInfo;
  vehicle?: VehicleInsuranceInfo;
  property?: PropertyInsuranceInfo;

  // New Policy Information
  policyType: 'Comprehensive' | 'Third-Party' | 'Basic' | 'Premium';
  policyStartDate: Date;
  policyEndDate: Date;
  renewalOption: boolean;
  status: DocumentStatus;

  // Premium & Payment
  paymentFrequency: 'Monthly' | 'Quarterly' | 'Yearly' | 'One-time';
  paymentMethod: 'Cash' | 'Bank Transfer' | 'Online';
  paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid';

  attachments?: Attachment[];
  auditLog: AuditLogEntry[];
}


// Stripe Checkout Types
export const StripeCheckoutInputSchema = z.object({
  userId: z.string(),
  userEmail: z.string().email(),
  companyId: z.string(),
  plan: z.enum(['monthly', 'yearly']),
});
export type StripeCheckoutInput = z.infer<typeof StripeCheckoutInputSchema>;

export const StripeCheckoutOutputSchema = z.object({
  sessionId: z.string().optional(),
  url: z.string().url().optional(),
  error: z.string().optional(),
});
export type StripeCheckoutOutput = z.infer<typeof StripeCheckoutOutputSchema>;

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface TaskComment {
  id: string;
  text: string;
  userId: string;
  userName?: string;
  createdAt: any;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: 'todo' | 'in-progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  assigneeId?: string;
  assigneeName?: string;
  dueDate?: Date | null;
  createdBy: string;
  companyId: string;
  createdAt: any;
  updatedAt: any;
  subtasks?: Subtask[];
  comments?: TaskComment[];
}

export type TaskStatus = 'todo' | 'in-progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';

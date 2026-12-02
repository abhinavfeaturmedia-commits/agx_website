// 100% Native MySQL & Node.js Express Data Service Layer for AGX CRM & Business Operating System
import { apiClient } from './apiClient';
import {
  Lead, LeadStatus, LeadActivity, LeadActivityType, Client, Project, ProjectMilestone, ProjectStatus,
  Task, TaskStatus, Invoice, InvoiceItem, Payment, Expense, Agreement, DocumentItem,
  CredentialVaultItem, CalendarEvent, NotificationItem, AuditLog, Priority,
  UserProfile, UserRole, ExpenseCategory, AgreementStatus, InvoiceStatus,
  ProjectIssue, IssueStatus, IssueType, IssuePriority,
  Partner, PartnerReferral, PartnerPayout, PartnerEodReport,
  DemoBookingRequest, PartnerGametapeReview,
  Quotation, QuotationItem, QuotationStatus,
  AgreementTemplate, AgreementSigner, AgreementEvent,
  AgreementFieldSchema, AgreementTemplateBody, AgreementRoleConfig
} from '../types/crm';

// --- Database Row Types ---
export interface DbLeadActivity {
  id: string;
  lead_id: string;
  user_name: string;
  activity_type: string;
  notes: string | null;
  created_at: string;
}

export interface DbLead {
  id: string;
  name: string;
  company: string | null;
  phone: string | null;
  email: string | null;
  whatsapp: string | null;
  location: string | null;
  interested_service: string;
  estimated_deal_value: number;
  probability: number;
  source: string | null;
  assigned_to: string | null;
  priority: string;
  status: string;
  next_follow_up: string | null;
  last_contacted: string | null;
  notes: string | null;
  loss_reason?: string | null;
  partner_id?: string | null;
  partner_name?: string | null;
  partner_code?: string | null;
  converted_client_id?: string | null;
  converted_project_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbClient {
  id: string;
  name: string;
  company: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  industry: string | null;
  gst_tax_id: string | null;
  account_manager: string | null;
  partner_id?: string | null;
  partner_name?: string | null;
  partner_code?: string | null;
  total_value: number;
  total_paid: number;
  outstanding_amount: number;
  source: string | null;
  notes: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface DbProject {
  id: string;
  name: string;
  client_id: string | null;
  client_name: string | null;
  service_type: string;
  project_manager: string | null;
  assigned_team: string[] | null;
  start_date: string | null;
  due_date: string | null;
  delivery_date: string | null;
  project_value: number;
  received_amount: number;
  pending_amount: number;
  status: string;
  priority: string;
  progress: number;
  description: string | null;
  portal_token?: string | null;
  portal_enabled?: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbIssue {
  id: string;
  project_id: string;
  project_name: string | null;
  client_id: string | null;
  client_name: string | null;
  ticket_number: string;
  title: string;
  description: string;
  issue_type: string;
  priority: string;
  status: string;
  reporter_name: string;
  reporter_email: string;
  reporter_phone: string | null;
  attachments: string[] | null;
  admin_notes: string | null;
  resolution_notes: string | null;
  assigned_to: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbMilestone {
  id: string;
  project_id: string | null;
  title: string;
  due_date: string | null;
  status: string;
  progress: number;
  amount: number;
  invoice_id?: string | null;
  is_invoiced?: boolean | null;
  created_at: string;
}

export interface DbTask {
  id: string;
  title: string;
  description: string | null;
  client_id: string | null;
  project_id: string | null;
  lead_id: string | null;
  assigned_to: string | null;
  priority: string;
  status: string;
  start_date: string | null;
  due_date: string | null;
  estimated_hours: number;
  actual_hours: number;
  created_at: string;
  updated_at: string;
}

export interface DbQuotation {
  id: string;
  quotation_number: string;
  lead_id: string | null;
  lead_name: string | null;
  client_id: string | null;
  client_name: string;
  project_id: string | null;
  project_name: string | null;
  issue_date: string;
  valid_until: string;
  items: any;
  subtotal: number;
  discount_amount?: number | null;
  is_gst?: boolean | null;
  gst_type?: string | null;
  tax_rate?: number | null;
  tax: number;
  cgst?: number | null;
  sgst?: number | null;
  igst?: number | null;
  total: number;
  status: string;
  converted_invoice_id?: string | null;
  converted_at?: string | null;
  client_gstin?: string | null;
  hsn_sac_code?: string | null;
  notes: string | null;
  terms_conditions?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbInvoice {
  id: string;
  invoice_number: string;
  client_id: string | null;
  client_name: string;
  project_id: string | null;
  quotation_id?: string | null;
  quotation_number?: string | null;
  issue_date: string;
  due_date: string;
  items: any;
  subtotal: number;
  discount_amount?: number | null;
  tax: number;
  total: number;
  paid_amount: number;
  status: string;
  notes: string | null;
  terms_conditions?: string | null;
  is_gst?: boolean | null;
  gst_type?: string | null;
  tax_rate?: number | null;
  cgst?: number | null;
  sgst?: number | null;
  igst?: number | null;
  client_gstin?: string | null;
  hsn_sac_code?: string | null;
  created_at: string;
}

export interface DbPayment {
  id: string;
  invoice_id: string | null;
  client_id: string | null;
  project_id: string | null;
  amount: number;
  payment_date: string;
  payment_method: string | null;
  transaction_id: string | null;
  status: string;
  notes: string | null;
  created_at: string;
}

export interface DbExpense {
  id: string;
  category: string;
  amount: number;
  expense_date: string;
  vendor: string | null;
  description: string;
  payment_method: string | null;
  client_id: string | null;
  project_id: string | null;
  approved_by: string | null;
  status: string;
  created_at: string;
}

export interface DbAgreement {
  id: string;
  name: string;
  agreement_type: string;
  client_id: string | null;
  project_id: string | null;
  lead_id: string | null;
  start_date: string | null;
  expiry_date: string | null;
  commercial_value: number;
  status: string;
  signed_date: string | null;
  file_url: string | null;
  template_id?: string | null;
  signing_mode?: string | null;
  signing_order?: string | null;
  rendered_body?: any;
  fields_json?: any;
  field_values_json?: any;
  signed_file_url?: string | null;
  certificate_hash?: string | null;
  declined_reason?: string | null;
  sent_at?: string | null;
  completed_at?: string | null;
  created_at: string;
}

export interface DbAgreementTemplate {
  id: string;
  name: string;
  description?: string | null;
  category: string;
  source_type: string;
  template_body?: any;
  file_url?: string | null;
  page_count?: number;
  roles_json?: any;
  fields_json?: any;
  is_default?: boolean | number;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface DbAgreementSigner {
  id: string;
  agreement_id: string;
  role_id: string;
  role_name: string;
  signer_order: number;
  name: string;
  email: string;
  phone?: string | null;
  company?: string | null;
  signing_token: string;
  status: string;
  signature_data?: string | null;
  signature_type?: string | null;
  field_values_json?: any;
  viewed_at?: string | null;
  signed_at?: string | null;
  declined_at?: string | null;
  decline_reason?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  created_at: string;
}

export interface DbAgreementEvent {
  id: string;
  agreement_id: string;
  signer_id?: string | null;
  event_type: string;
  actor_name: string;
  actor_email?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  metadata_json?: any;
  created_at: string;
}

export interface DbDocument {
  id: string;
  title: string;
  doc_type: string;
  client_id: string | null;
  project_id: string | null;
  lead_id: string | null;
  file_url: string;
  file_size: string | null;
  uploaded_by: string | null;
  created_at: string;
}

export interface DbCredential {
  id: string;
  platform_name: string;
  service_url: string | null;
  username: string | null;
  password_encrypted: string | null;
  api_key_encrypted: string | null;
  client_id: string | null;
  project_id: string | null;
  notes: string | null;
  access_roles: string[] | null;
  environment?: string | null;
  status?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbCalendarEvent {
  id: string;
  title: string;
  event_type: string;
  start_time: string;
  end_time: string | null;
  location: string | null;
  participants: string[] | null;
  related_client_id: string | null;
  related_project_id: string | null;
  related_lead_id: string | null;
  related_lead_name?: string | null;
  notes: string | null;
  created_at: string;
}

export interface DbNotification {
  id: string;
  user_id: string | null;
  title: string;
  message: string;
  notification_type: string | null;
  is_read: boolean;
  link: string | null;
  created_at: string;
}

export interface DbProfile {
  id: string;
  email: string;
  full_name: string;
  role: string;
  avatar_url: string | null;
  phone: string | null;
  department: string | null;
  password_hash: string | null;
  is_active: boolean | null;
  permissions: any;
  created_at: string;
  updated_at: string;
}

export interface DbAuditLog {
  id: string;
  user_name: string;
  user_role: string;
  action_type: string;
  entity_type: string;
  entity_id: string | null;
  description: string;
  before_state: any;
  after_state: any;
  created_at: string;
}

export interface DbPartner {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  company: string | null;
  phone: string | null;
  referral_code: string;
  commission_rate: number;
  status: string;
  payout_method: string;
  payout_details: any;
  total_earnings: number;
  paid_earnings: number;
  pending_earnings: number;
  notes: string | null;
  last_login_at?: string | null;
  terms_accepted?: number | boolean | null;
  terms_accepted_at?: string | null;
  terms_version?: string | null;
  is_custom_rate?: number | boolean | null;
  custom_commission_rate?: number | null;
  custom_rate_reason?: string | null;
  custom_rate_set_at?: string | null;
  custom_rate_set_by?: string | null;
  password_hash?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbPartnerReferral {
  id: string;
  partner_id: string;
  lead_id: string | null;
  client_id: string | null;
  project_id: string | null;
  client_name: string;
  client_email: string | null;
  client_phone: string | null;
  company: string | null;
  city?: string | null;
  project_type: string;
  product_category?: string | null;
  budget_range?: string | null;
  sop_stage?: string | null;
  problem_identified?: string | null;
  current_process?: string | null;
  cash_collected_amount?: number;
  next_action?: string | null;
  next_follow_up_date?: string | null;
  follow_up_cadence_day?: number;
  decision_maker_confirmed?: boolean | number;
  qualification?: any;
  demo_request_id?: string | null;
  demo_scheduled_at?: string | null;
  utr_submissions?: any;
  deal_value: number;
  total_paid: number;
  pending_payment: number;
  deal_status: string;
  payment_status: string;
  commission_rate: number;
  commission_earned: number;
  commission_paid: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbPartnerPayout {
  id: string;
  partner_id: string;
  amount: number;
  payout_date: string;
  payment_method: string;
  transaction_ref: string | null;
  status: string;
  notes: string | null;
  created_at: string;
}

// Helper to sanitize date-only strings coming back with midnight UTC timestamps from Postgres
function sanitizeDateString(val?: string | null): string | undefined {
  if (!val) return undefined;
  if (val.includes('T00:00:00')) {
    return val.split('T')[0];
  }
  return val;
}

// --- Transformers: DB <-> Frontend ---
export function mapLeadActivityFromDb(row: DbLeadActivity): LeadActivity {
  return {
    id: row.id,
    leadId: row.lead_id,
    userName: row.user_name,
    activityType: row.activity_type as LeadActivityType,
    notes: row.notes || '',
    createdAt: row.created_at
  };
}

export function mapLeadFromDb(row: DbLead, activities: LeadActivity[] = []): Lead {
  let qualification = (row as any).qualification;
  if (typeof qualification === 'string') {
    try { qualification = JSON.parse(qualification); } catch { qualification = undefined; }
  }
  return {
    id: row.id,
    name: row.name,
    company: row.company || '',
    phone: row.phone || '',
    email: row.email || '',
    whatsapp: row.whatsapp || undefined,
    location: row.location || undefined,
    interestedService: row.interested_service,
    estimatedDealValue: Number(row.estimated_deal_value) || 0,
    probability: Number(row.probability) || 50,
    source: row.source || 'Website',
    assignedTo: row.assigned_to || '',
    priority: (row.priority as Priority) || 'Medium',
    status: (row.status as LeadStatus) || 'NEW',
    sopStage: (row as any).sop_stage || undefined,
    productCategory: (row as any).product_category || undefined,
    budgetRange: (row as any).budget_range || undefined,
    qualification,
    problemIdentified: (row as any).problem_identified || undefined,
    currentProcess: (row as any).current_process || undefined,
    nextFollowUp: sanitizeDateString(row.next_follow_up),
    lastContacted: sanitizeDateString(row.last_contacted),
    notes: row.notes || undefined,
    lossReason: row.loss_reason || undefined,
    partnerId: (row as any).partner_id || undefined,
    partnerName: (row as any).partner_name || undefined,
    partnerCode: (row as any).partner_code || undefined,
    convertedClientId: row.converted_client_id || undefined,
    convertedProjectId: row.converted_project_id || undefined,
    activities: activities.filter(a => a.leadId === row.id),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapClientFromDb(row: DbClient | null | undefined): Client {
  if (!row) {
    return {
      id: '',
      name: 'Client',
      company: 'Client Workspace',
      phone: '',
      email: '',
      accountManager: 'AGX Team',
      totalValue: 0,
      totalPaid: 0,
      outstandingAmount: 0,
      source: 'Inbound',
      status: 'Active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }
  return {
    id: row.id,
    name: row.name,
    company: row.company,
    phone: row.phone || '',
    email: row.email || '',
    website: row.website || undefined,
    address: row.address || undefined,
    industry: row.industry || undefined,
    gstTaxId: row.gst_tax_id || undefined,
    accountManager: row.account_manager || '',
    partnerId: (row as any).partner_id || undefined,
    partnerName: (row as any).partner_name || undefined,
    partnerCode: (row as any).partner_code || undefined,
    createdById: (row as any).created_by_id || undefined,
    createdByName: (row as any).created_by_name || undefined,
    totalValue: Number(row.total_value) || 0,
    totalPaid: Number(row.total_paid) || 0,
    outstandingAmount: Number(row.outstanding_amount) || 0,
    source: row.source || 'Inbound',
    notes: row.notes || undefined,
    status: (row.status as any) || 'Active',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapProjectFromDb(row: DbProject, milestones: ProjectMilestone[] = []): Project {
  return {
    id: row.id,
    name: row.name,
    clientId: row.client_id || '',
    clientName: row.client_name || '',
    serviceType: row.service_type,
    projectManager: row.project_manager || '',
    assignedTeam: row.assigned_team || [],
    startDate: sanitizeDateString(row.start_date) || '',
    dueDate: sanitizeDateString(row.due_date) || '',
    deliveryDate: sanitizeDateString(row.delivery_date),
    projectValue: Number(row.project_value) || 0,
    receivedAmount: Number(row.received_amount) || 0,
    pendingAmount: Number(row.pending_amount) || 0,
    status: (row.status as ProjectStatus) || 'PLANNING',
    priority: (row.priority as Priority) || 'Medium',
    progress: Number(row.progress) || 0,
    description: row.description || undefined,
    milestones: milestones.filter(m => m.projectId === row.id),
    portalToken: row.portal_token || undefined,
    portalEnabled: row.portal_enabled !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapIssueFromDb(row: DbIssue): ProjectIssue {
  let attachments: string[] = [];
  if (Array.isArray(row.attachments)) {
    attachments = row.attachments;
  } else if (typeof row.attachments === 'string') {
    try {
      const parsed = JSON.parse(row.attachments);
      if (Array.isArray(parsed)) attachments = parsed;
    } catch {
      attachments = [];
    }
  }
  return {
    id: row.id,
    projectId: row.project_id,
    projectName: row.project_name || '',
    clientId: row.client_id || '',
    clientName: row.client_name || '',
    ticketNumber: row.ticket_number || 'ISSUE-001',
    title: row.title,
    description: row.description || '',
    issueType: (row.issue_type as IssueType) || 'Bug',
    priority: (row.priority as IssuePriority) || 'Medium',
    status: (row.status as IssueStatus) || 'REPORTED',
    reporterName: row.reporter_name || '',
    reporterEmail: row.reporter_email || '',
    reporterPhone: row.reporter_phone || undefined,
    attachments,
    adminNotes: row.admin_notes || undefined,
    resolutionNotes: row.resolution_notes || undefined,
    assignedTo: row.assigned_to || undefined,
    resolvedAt: row.resolved_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapMilestoneFromDb(row: DbMilestone): ProjectMilestone {
  return {
    id: row.id,
    projectId: row.project_id || '',
    title: row.title,
    description: (row as any).description || undefined,
    dueDate: sanitizeDateString(row.due_date) || '',
    status: (row.status as any) || 'Pending',
    progress: Number(row.progress) || 0,
    amount: Number(row.amount) || 0,
    invoiceId: row.invoice_id || undefined,
    isBilled: Boolean(row.is_invoiced || row.invoice_id)
  };
}

function normalizeInvoiceStatus(status?: string): InvoiceStatus {
  const s = String(status || '').trim().toUpperCase();
  if (s === 'PAID') return 'Paid';
  if (s === 'PARTIALLY_PAID' || s === 'PARTIALLY PAID') return 'Partially Paid';
  if (s === 'OVERDUE') return 'Overdue';
  if (s === 'CANCELLED') return 'Cancelled';
  if (s === 'SENT') return 'Sent';
  if (s === 'DRAFT') return 'Draft';
  return (status as InvoiceStatus) || 'Draft';
}

export function mapTaskFromDb(row: DbTask, clients: Client[] = [], projects: Project[] = [], leads: Lead[] = []): Task {
  const client = clients.find(c => c.id === row.client_id);
  const project = projects.find(p => p.id === row.project_id);
  const lead = leads.find(l => l.id === row.lead_id);
  let parsedSubtasks: any[] = [];
  let parsedComments: any[] = [];
  const rawSub = (row as any).subtasks;
  if (Array.isArray(rawSub)) parsedSubtasks = rawSub;
  else if (typeof rawSub === 'string') { try { parsedSubtasks = JSON.parse(rawSub); } catch {} }
  const rawCom = (row as any).comments;
  if (Array.isArray(rawCom)) parsedComments = rawCom;
  else if (typeof rawCom === 'string') { try { parsedComments = JSON.parse(rawCom); } catch {} }

  return {
    id: row.id,
    title: row.title,
    description: row.description || undefined,
    clientId: row.client_id || undefined,
    clientName: client?.company || undefined,
    projectId: row.project_id || undefined,
    projectName: project?.name || undefined,
    leadId: row.lead_id || undefined,
    leadName: lead ? (lead.company || lead.name) : undefined,
    originIssueId: (row as any).origin_issue_id || undefined,
    assignedTo: row.assigned_to || '',
    priority: (row.priority as Priority) || 'Medium',
    status: (row.status as TaskStatus) || 'TO DO',
    startDate: sanitizeDateString(row.start_date),
    dueDate: sanitizeDateString(row.due_date) || '',
    estimatedHours: Number(row.estimated_hours) || 0,
    actualHours: Number(row.actual_hours) || 0,
    subtasks: parsedSubtasks,
    comments: parsedComments,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapQuotationFromDb(row: DbQuotation, leads: Lead[] = [], clients: Client[] = [], projects: Project[] = []): Quotation {
  const lead = leads.find(l => l.id === row.lead_id);
  const client = clients.find(c => c.id === row.client_id);
  const project = projects.find(p => p.id === row.project_id);
  let parsedItems: QuotationItem[] = [];
  if (Array.isArray(row.items)) {
    parsedItems = row.items;
  } else if (typeof row.items === 'string') {
    try { parsedItems = JSON.parse(row.items); } catch (e) { parsedItems = []; }
  }
  const isGst = row.is_gst !== false;
  const rawTarget = String((row as any).target_type || '').trim().toLowerCase();
  const normalizedTarget = rawTarget === 'lead'
    ? 'Lead'
    : rawTarget === 'client'
      ? 'Client'
      : (row.lead_id && !row.client_id ? 'Lead' : 'Client');
  const resolvedRecipient = (row as any).recipient_name || (row as any).contact_person || row.client_name || row.lead_name || (lead ? lead.name : client?.name) || 'Prospective Client';
  return {
    id: row.id,
    quotationNumber: row.quotation_number,
    currency: ((row as any).currency as any) || 'INR',
    leadId: row.lead_id || undefined,
    leadName: row.lead_name || (lead ? (lead.company || lead.name) : undefined),
    clientId: row.client_id || undefined,
    clientName: row.client_name || (client ? client.company : 'Prospective Client'),
    recipientName: resolvedRecipient,
    companyName: (row as any).company_name || (client?.company || lead?.company) || undefined,
    serviceTitle: (row as any).service_title || undefined,
    targetType: normalizedTarget,
    clientEmail: (row as any).client_email || undefined,
    clientAddress: (row as any).client_address || undefined,
    contactPerson: (row as any).contact_person || undefined,
    projectId: row.project_id || undefined,
    projectName: project?.name || row.project_name || undefined,
    issueDate: sanitizeDateString(row.issue_date) || '',
    validUntil: sanitizeDateString(row.valid_until) || '',
    items: parsedItems,
    subtotal: Number(row.subtotal) || 0,
    discountAmount: Number(row.discount_amount) || 0,
    isGst,
    gstType: (row.gst_type as any) || (isGst ? 'IGST' : undefined),
    taxRate: row.tax_rate !== null && row.tax_rate !== undefined ? Number(row.tax_rate) : (isGst ? 18 : 0),
    tax: Number(row.tax) || 0,
    cgst: Number(row.cgst) || 0,
    sgst: Number(row.sgst) || 0,
    igst: Number(row.igst) || 0,
    total: Number(row.total) || 0,
    status: (row.status as QuotationStatus) || 'Draft',
    convertedInvoiceId: row.converted_invoice_id || undefined,
    convertedAt: row.converted_at || undefined,
    clientGstin: row.client_gstin || undefined,
    hsnSacCode: row.hsn_sac_code || (isGst ? '998313' : undefined),
    notes: row.notes || undefined,
    termsConditions: row.terms_conditions || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapInvoiceFromDb(row: DbInvoice, projects: Project[] = []): Invoice {
  const project = projects.find(p => p.id === row.project_id);
  let parsedItems: InvoiceItem[] = [];
  if (Array.isArray(row.items)) {
    parsedItems = row.items;
  } else if (typeof row.items === 'string') {
    try { parsedItems = JSON.parse(row.items); } catch (e) { parsedItems = []; }
  }
  const isGst = row.is_gst !== false;
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    currency: ((row as any).currency as any) || 'INR',
    clientId: row.client_id || '',
    clientName: row.client_name,
    recipientName: (row as any).recipient_name || undefined,
    contactPerson: (row as any).contact_person || undefined,
    clientEmail: (row as any).client_email || undefined,
    clientAddress: (row as any).client_address || undefined,
    projectId: row.project_id || undefined,
    projectName: project?.name || undefined,
    quotationId: row.quotation_id || undefined,
    quotationNumber: row.quotation_number || undefined,
    issueDate: sanitizeDateString(row.issue_date) || '',
    dueDate: sanitizeDateString(row.due_date) || '',
    items: parsedItems,
    subtotal: Number(row.subtotal) || 0,
    discountAmount: Number(row.discount_amount) || 0,
    isGst,
    gstType: (row.gst_type as any) || (isGst ? 'IGST' : undefined),
    taxRate: row.tax_rate !== null && row.tax_rate !== undefined ? Number(row.tax_rate) : (isGst ? 18 : 0),
    tax: Number(row.tax) || 0,
    cgst: Number(row.cgst) || 0,
    sgst: Number(row.sgst) || 0,
    igst: Number(row.igst) || 0,
    clientGstin: row.client_gstin || undefined,
    hsnSacCode: row.hsn_sac_code || (isGst ? '998313' : undefined),
    total: Number(row.total) || 0,
    paidAmount: Number(row.paid_amount) || 0,
    status: normalizeInvoiceStatus(row.status),
    notes: row.notes || undefined,
    termsConditions: row.terms_conditions || undefined,
    isRecurring: Boolean((row as any).is_recurring),
    recurringInterval: ((row as any).recurring_interval as any) || undefined,
    nextRecurringDate: sanitizeDateString((row as any).next_recurrence_date),
    documentKind: (row as any).credit_note_number ? 'Credit Note' : 'Invoice',
    creditNoteForInvoiceId: (row as any).credit_note_number ? ((row as any).parent_invoice_id || undefined) : undefined,
    parentRecurringId: !(row as any).credit_note_number ? ((row as any).parent_invoice_id || undefined) : undefined,
    reminderHistory: (() => {
      const rl = (row as any).reminder_log;
      if (Array.isArray(rl)) return rl;
      if (typeof rl === 'string') { try { return JSON.parse(rl); } catch { return []; } }
      return undefined;
    })(),
    createdAt: row.created_at
  };
}

export function mapPaymentFromDb(row: DbPayment, clients: Client[] = [], projects: Project[] = [], invoices: Invoice[] = []): Payment {
  const client = clients.find(c => c.id === row.client_id);
  const project = projects.find(p => p.id === row.project_id);
  const invoice = invoices.find(i => i.id === row.invoice_id);
  return {
    id: row.id,
    invoiceId: row.invoice_id || undefined,
    invoiceNumber: invoice?.invoiceNumber || undefined,
    clientId: row.client_id || '',
    clientName: client?.company || 'Client',
    projectId: row.project_id || undefined,
    projectName: project?.name || undefined,
    amount: Number(row.amount) || 0,
    paymentDate: sanitizeDateString(row.payment_date) || '',
    paymentMethod: row.payment_method || 'Bank Transfer',
    transactionId: row.transaction_id || undefined,
    status: (row.status as any) || 'Paid',
    notes: row.notes || undefined,
    createdAt: row.created_at
  };
}

export function mapExpenseFromDb(row: DbExpense, clients: Client[] = [], projects: Project[] = []): Expense {
  const client = clients.find(c => c.id === row.client_id);
  const project = projects.find(p => p.id === row.project_id);
  return {
    id: row.id,
    category: (row.category as ExpenseCategory) || 'Other',
    amount: Number(row.amount) || 0,
    expenseDate: sanitizeDateString(row.expense_date) || '',
    vendor: row.vendor || '',
    description: row.description,
    paymentMethod: row.payment_method || undefined,
    clientId: row.client_id || undefined,
    clientName: client?.company || undefined,
    projectId: row.project_id || undefined,
    projectName: project?.name || undefined,
    approvedBy: row.approved_by || undefined,
    status: (row.status as any) || 'Approved',
    createdAt: row.created_at
  };
}

function parseJsonField<T>(val: any, fallback: T): T {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'string') {
    try { return JSON.parse(val) as T; } catch { return fallback; }
  }
  return val as T;
}

export function mapAgreementSignerFromDb(row: DbAgreementSigner): AgreementSigner {
  return {
    id: row.id,
    agreementId: row.agreement_id,
    roleId: row.role_id || 'client',
    roleName: row.role_name || 'Client Signatory',
    signerOrder: Number(row.signer_order) || 1,
    name: row.name,
    email: row.email,
    phone: row.phone || undefined,
    company: row.company || undefined,
    signingToken: row.signing_token,
    status: (row.status as any) || 'Pending',
    signatureData: row.signature_data || undefined,
    signatureType: (row.signature_type as any) || undefined,
    fieldValues: parseJsonField<Record<string, string | boolean>>(row.field_values_json, {}),
    viewedAt: row.viewed_at || undefined,
    signedAt: row.signed_at || undefined,
    declinedAt: row.declined_at || undefined,
    declineReason: row.decline_reason || undefined,
    ipAddress: row.ip_address || undefined,
    userAgent: row.user_agent || undefined,
    createdAt: row.created_at
  };
}

export function mapAgreementEventFromDb(row: DbAgreementEvent): AgreementEvent {
  return {
    id: row.id,
    agreementId: row.agreement_id,
    signerId: row.signer_id || undefined,
    eventType: (row.event_type as any) || 'created',
    actorName: row.actor_name,
    actorEmail: row.actor_email || undefined,
    ipAddress: row.ip_address || undefined,
    userAgent: row.user_agent || undefined,
    metadata: parseJsonField<Record<string, any>>(row.metadata_json, {}),
    createdAt: row.created_at
  };
}

export function mapAgreementTemplateFromDb(row: DbAgreementTemplate): AgreementTemplate {
  return {
    id: row.id,
    name: row.name,
    description: row.description || undefined,
    category: (row.category as any) || 'Master Service Agreement',
    sourceType: (row.source_type === 'pdf' ? 'pdf' : 'smart_html'),
    templateBody: parseJsonField<AgreementTemplateBody | undefined>(row.template_body, undefined),
    fileUrl: row.file_url || undefined,
    pageCount: Number(row.page_count) || 1,
    roles: parseJsonField<AgreementRoleConfig[]>(row.roles_json, [
      { id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1 }
    ]),
    fields: parseJsonField<AgreementFieldSchema[]>(row.fields_json, []),
    isDefault: Boolean(row.is_default),
    createdBy: row.created_by || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapAgreementFromDb(
  row: DbAgreement,
  clients: Client[] = [],
  projects: Project[] = [],
  leads: Lead[] = [],
  signersByAgreement?: Map<string, AgreementSigner[]>
): Agreement {
  const client = clients.find(c => c.id === row.client_id);
  const project = projects.find(p => p.id === row.project_id);
  const lead = leads.find(l => l.id === row.lead_id);
  return {
    id: row.id,
    name: row.name,
    agreementType: row.agreement_type as any,
    clientId: row.client_id || undefined,
    clientName: client?.company || (lead ? (lead.company || lead.name) : 'Client'),
    projectId: row.project_id || undefined,
    projectName: project?.name || undefined,
    leadId: row.lead_id || undefined,
    leadName: lead ? (lead.company || lead.name) : undefined,
    startDate: sanitizeDateString(row.start_date) || '',
    expiryDate: sanitizeDateString(row.expiry_date) || '',
    commercialValue: Number(row.commercial_value) || 0,
    status: (row.status as AgreementStatus) || 'Draft',
    signedDate: sanitizeDateString(row.signed_date),
    fileUrl: row.file_url || undefined,
    templateId: row.template_id || undefined,
    signingMode: (row.signing_mode as any) || 'manual',
    signingOrder: (row.signing_order as any) || 'parallel',
    renderedBody: parseJsonField<AgreementTemplateBody | null>(row.rendered_body, null),
    fields: parseJsonField<AgreementFieldSchema[]>(row.fields_json, []),
    fieldValues: parseJsonField<Record<string, string | boolean>>(row.field_values_json, {}),
    signedFileUrl: row.signed_file_url || undefined,
    certificateHash: row.certificate_hash || undefined,
    declinedReason: row.declined_reason || undefined,
    sentAt: row.sent_at || undefined,
    completedAt: row.completed_at || undefined,
    signers: signersByAgreement?.get(row.id) || undefined,
    createdAt: row.created_at
  };
}

export function mapDocumentFromDb(row: DbDocument, clients: Client[] = [], projects: Project[] = [], leads: Lead[] = []): DocumentItem {
  const client = clients.find(c => c.id === row.client_id);
  const project = projects.find(p => p.id === row.project_id);
  const lead = leads.find(l => l.id === row.lead_id);
  return {
    id: row.id,
    title: row.title,
    docType: (row.doc_type as any) || 'Other',
    clientId: row.client_id || undefined,
    clientName: client?.company || (lead ? (lead.company || lead.name) : undefined),
    projectId: row.project_id || undefined,
    projectName: project?.name || undefined,
    leadId: row.lead_id || undefined,
    leadName: lead ? (lead.company || lead.name) : undefined,
    fileUrl: row.file_url,
    fileSize: row.file_size || '1.0 MB',
    uploadedBy: row.uploaded_by || 'Admin',
    createdAt: row.created_at
  };
}

export function mapCredentialFromDb(row: DbCredential, clients: Client[] = [], projects: Project[] = []): CredentialVaultItem {
  const client = clients.find(c => c.id === row.client_id);
  const project = projects.find(p => p.id === row.project_id);
  let pwd = row.password_encrypted || '';
  if (pwd === '●●●●●●●●●●' || pwd === '●●●●●●●●') {
    pwd = '';
  }
  return {
    id: row.id,
    platformName: row.platform_name,
    serviceUrl: row.service_url || undefined,
    username: row.username || '',
    passwordEncrypted: pwd,
    apiKeyEncrypted: row.api_key_encrypted || undefined,
    clientId: row.client_id || undefined,
    clientName: client?.company || undefined,
    projectId: row.project_id || undefined,
    projectName: project?.name || undefined,
    notes: row.notes || undefined,
    accessRoles: (row.access_roles as UserRole[]) || ['Super Admin', 'Admin'],
    environment: (row.environment as any) || 'Production',
    rotationReminderDays: (row as any).rotation_reminder_days != null ? Number((row as any).rotation_reminder_days) : 90,
    lastRotatedAt: (row as any).last_rotated_at || row.updated_at || row.created_at,
    status: (row.status as any) || 'Active',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapCalendarEventFromDb(row: DbCalendarEvent, leads: Lead[] = []): CalendarEvent {
  const lead = leads.find(l => l.id === row.related_lead_id);
  return {
    id: row.id,
    title: row.title,
    eventType: row.event_type as any,
    startTime: row.start_time,
    endTime: row.end_time || undefined,
    location: row.location || undefined,
    participants: row.participants || [],
    relatedClientId: row.related_client_id || undefined,
    relatedProjectId: row.related_project_id || undefined,
    relatedLeadId: row.related_lead_id || undefined,
    relatedLeadName: row.related_lead_name || (lead ? (lead.company || lead.name) : undefined),
    notes: row.notes || undefined,
    createdAt: row.created_at
  };
}

export function mapNotificationFromDb(row: DbNotification): NotificationItem {
  return {
    id: row.id,
    userId: row.user_id || undefined,
    title: row.title,
    message: row.message,
    type: (row.notification_type as any) || 'info',
    isRead: row.is_read ?? false,
    link: row.link || undefined,
    createdAt: row.created_at
  };
}

export function mapProfileFromDb(row: any): UserProfile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: (row.role as UserRole) || 'Developer',
    department: row.department || undefined,
    avatarUrl: row.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(row.full_name || 'user')}`,
    phone: row.phone || undefined,
    passwordHash: row.password_hash || undefined,
    isActive: row.is_active !== false,
    permissions: row.permissions || {},
    lastActiveAt: row.updated_at || row.created_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapAuditLogFromDb(row: DbAuditLog): AuditLog {
  return {
    id: row.id,
    userName: row.user_name,
    userRole: row.user_role as UserRole,
    actionType: row.action_type as any,
    entityType: row.entity_type as any,
    entityId: row.entity_id || undefined,
    description: row.description,
    beforeState: row.before_state,
    afterState: row.after_state,
    createdAt: row.created_at,
  };
}

export function mapPartnerFromDb(row: DbPartner): Partner {
  return {
    id: row.id,
    userId: row.user_id || undefined,
    name: row.name,
    email: row.email,
    company: row.company || undefined,
    phone: row.phone || undefined,
    referralCode: row.referral_code,
    commissionRate: Number(row.commission_rate) || 0.10,
    status: (row.status as any) || 'Active',
    payoutMethod: (row.payout_method as any) || 'UPI',
    payoutDetails: row.payout_details || {},
    totalEarnings: Number(row.total_earnings) || 0,
    paidEarnings: Number(row.paid_earnings) || 0,
    pendingEarnings: Number(row.pending_earnings) || 0,
    notes: row.notes || undefined,
    lastLoginAt: row.last_login_at || row.updated_at || row.created_at,
    termsAccepted: Boolean(row.terms_accepted || (row.payout_details as any)?.termsAccepted),
    termsAcceptedAt: row.terms_accepted_at || (row.payout_details as any)?.termsAcceptedAt || undefined,
    termsVersion: row.terms_version || (row.payout_details as any)?.termsVersion || undefined,
    isCustomRate: Boolean(row.is_custom_rate || (row.payout_details as any)?.isCustomRate),
    customCommissionRate: row.custom_commission_rate !== null && row.custom_commission_rate !== undefined
      ? Number(row.custom_commission_rate)
      : ((row.payout_details as any)?.customCommissionRate ? Number((row.payout_details as any)?.customCommissionRate) : undefined),
    customRateReason: row.custom_rate_reason || (row.payout_details as any)?.customRateReason || undefined,
    customRateSetAt: row.custom_rate_set_at || (row.payout_details as any)?.customRateSetAt || undefined,
    customRateSetBy: row.custom_rate_set_by || (row.payout_details as any)?.customRateSetBy || undefined,
    primaryProductFocus: (row as any).primary_product_focus || undefined,
    secondaryProductFocus: (row as any).secondary_product_focus || undefined,
    sprintGoal: (row as any).sprint_goal || undefined,
    hasPassword: Boolean((row as any).has_password || row.password_hash || (row.payout_details as any)?.passwordHash),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapPartnerReferralFromDb(row: DbPartnerReferral, partners: Partner[] = []): PartnerReferral {
  const partner = partners.find(p => p.id === row.partner_id);

  let qualification = undefined;
  if (row.qualification) {
    try {
      qualification = typeof row.qualification === 'string' ? JSON.parse(row.qualification) : row.qualification;
    } catch {}
  }

  let utrSubmissions = undefined;
  if (row.utr_submissions) {
    try {
      utrSubmissions = typeof row.utr_submissions === 'string' ? JSON.parse(row.utr_submissions) : row.utr_submissions;
    } catch {}
  }

  return {
    id: row.id,
    partnerId: row.partner_id,
    partnerName: partner?.name,
    leadId: row.lead_id || undefined,
    clientId: row.client_id || undefined,
    projectId: row.project_id || undefined,
    clientName: row.client_name,
    clientEmail: row.client_email || undefined,
    clientPhone: row.client_phone || undefined,
    company: row.company || undefined,
    city: row.city || undefined,
    projectType: row.project_type || 'AI Automation',
    productCategory: (row.product_category as any) || undefined,
    budgetRange: row.budget_range || undefined,
    sopStage: (row.sop_stage as any) || undefined,
    problemIdentified: row.problem_identified || undefined,
    currentProcess: row.current_process || undefined,
    cashCollectedAmount: Number(row.cash_collected_amount) || 0,
    nextAction: row.next_action || undefined,
    nextFollowUpDate: row.next_follow_up_date ? String(row.next_follow_up_date).split('T')[0] : undefined,
    followUpCadenceDay: row.follow_up_cadence_day ? Number(row.follow_up_cadence_day) : 1,
    qualification,
    demoRequestId: row.demo_request_id || undefined,
    demoScheduledAt: row.demo_scheduled_at || undefined,
    utrSubmissions,
    driveFolderId: (row as any).drive_folder_id || undefined,
    driveFolderUrl: (row as any).drive_folder_url || undefined,
    dealValue: Number(row.deal_value) || 0,
    totalPaid: Number(row.total_paid) || 0,
    pendingPayment: Number(row.pending_payment) || 0,
    dealStatus: (row.deal_status as any) || 'NEW',
    paymentStatus: (row.payment_status as any) || 'Pending',
    commissionRate: Number(row.commission_rate) || 0.10,
    commissionEarned: Number(row.commission_earned) || 0,
    commissionPaid: Number(row.commission_paid) || 0,
    notes: row.notes || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapPartnerEodReportFromDb(row: any): PartnerEodReport {
  let metrics = row.metrics;
  if (typeof metrics === 'string') {
    try { metrics = JSON.parse(metrics); } catch { metrics = {}; }
  }
  let observations = row.observations;
  if (typeof observations === 'string') {
    try { observations = JSON.parse(observations); } catch { observations = {}; }
  }

  return {
    id: row.id,
    partnerId: row.partner_id,
    partnerName: row.partner_name,
    date: row.date,
    city: row.city || undefined,
    primaryCategory: row.primary_category,
    secondaryCategory: row.secondary_category || undefined,
    metrics: metrics || {
      researched: 0,
      contactAttempts: 0,
      meaningfulConversations: 0,
      decisionMakersReached: 0,
      qualifiedProspects: 0,
      demosBooked: 0,
      demosCompleted: 0,
      proposalsRequested: 0,
      followUpsCompleted: 0,
      dealsWon: 0,
      cashCollected: 0
    },
    observations: observations || {
      bestIndustry: '',
      commonObjections: '',
      supportNeeded: '',
      blockers: '',
      tomorrowPriority: ''
    },
    submittedAt: row.submitted_at || row.created_at,
    reviewedByAdmin: Boolean(row.reviewed_by_admin),
    adminFeedback: row.admin_feedback || undefined,
    reviewedAt: row.reviewed_at || undefined,
    reviewedBy: row.reviewed_by || undefined
  };
}

export function mapDemoBookingRequestFromDb(row: any): DemoBookingRequest {
  return {
    id: row.id,
    partnerId: row.partner_id,
    partnerName: row.partner_name,
    referralId: row.referral_id || '',
    clientName: row.client_name,
    company: row.company,
    phone: row.phone || undefined,
    city: row.city || undefined,
    product: row.product,
    currentProcess: row.current_process || '',
    identifiedProblem: row.identified_problem || '',
    attendees: row.attendees || '',
    slotPreference1: row.slot_preference_1 || '',
    slotPreference2: row.slot_preference_2 || undefined,
    confirmedSlot: row.confirmed_slot || undefined,
    meetingLink: row.meeting_link || undefined,
    assignedTechLead: row.assigned_tech_lead || undefined,
    status: (row.status as any) || 'Requested',
    demoNotes: row.demo_notes || undefined,
    nextStep: row.next_step || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function mapGametapeReviewFromDb(row: any): PartnerGametapeReview {
  let scores = row.scores;
  if (typeof scores === 'string') {
    try { scores = JSON.parse(scores); } catch { scores = {}; }
  }
  return {
    id: row.id,
    partnerId: row.partner_id,
    partnerName: row.partner_name,
    prospectBusiness: row.prospect_business,
    callDate: row.call_date,
    reviewerName: row.reviewer_name,
    scores: scores || {
      researchedBusiness: 3,
      reachedDecisionMaker: 3,
      relevantQuestions: 3,
      listeningVsInterrupting: 3,
      identifiedRealProblem: 3,
      productClarity: 3,
      definiteNextStep: 3,
      crmHygiene: 3
    },
    overallNotes: row.overall_notes || '',
    oneImprovementFocus: row.one_improvement_focus || '',
    createdAt: row.created_at
  };
}

export function mapPartnerPayoutFromDb(row: DbPartnerPayout, partners: Partner[] = []): PartnerPayout {
  const partner = partners.find(p => p.id === row.partner_id);
  return {
    id: row.id,
    partnerId: row.partner_id,
    partnerName: partner?.name,
    amount: Number(row.amount) || 0,
    payoutDate: sanitizeDateString(row.payout_date) || '',
    paymentMethod: row.payment_method || 'UPI',
    transactionRef: row.transaction_ref || undefined,
    status: (row.status as any) || 'Completed',
    tdsRate: (row as any).tds_rate != null ? Number((row as any).tds_rate) : undefined,
    tdsAmount: (row as any).tds_amount != null ? Number((row as any).tds_amount) : undefined,
    netDisbursed: (row as any).net_disbursed != null ? Number((row as any).net_disbursed) : undefined,
    voucherNumber: (row as any).voucher_number || undefined,
    utrNumber: (row as any).utr_number || undefined,
    panTaxId: (row as any).pan_tax_id || undefined,
    notes: row.notes || undefined,
    createdAt: row.created_at
  };
}

const hasStaffToken = (): boolean => {
  if (typeof window === 'undefined') return false;
  return Boolean(localStorage.getItem('agx_crm_token') || sessionStorage.getItem('agx_crm_token'));
};

const hasPartnerToken = (): boolean => {
  if (typeof window === 'undefined') return false;
  return Boolean(localStorage.getItem('agx_crm_partner_token') || sessionStorage.getItem('agx_crm_partner_token'));
};

const isPartnerRoute = (): boolean => {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname || '';
  const h = window.location.hash || '';
  return p.startsWith('/partner') || h.startsWith('#partner');
};

const isPartnerContext = (): boolean => {
  if (isPartnerRoute()) return hasPartnerToken();
  return !hasStaffToken() && hasPartnerToken();
};

// --- Data Fetching & Sync Services ---
let inFlightFetchPromise: Promise<any> | null = null;
let lastSyncPollAt = 0;

function isWorkspacePollEligible(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (document.visibilityState !== 'visible') return false;
  if (isPartnerContext()) {
    return Boolean(localStorage.getItem('agx_crm_partner_token') || sessionStorage.getItem('agx_crm_partner_token'));
  }
  const path = window.location.pathname || '';
  const hash = window.location.hash || '';
  const isStaffWorkspaceRoute = path.startsWith('/admin') || path.startsWith('/crm') || hash.startsWith('#admin') || hash.startsWith('#crm');
  return isStaffWorkspaceRoute && Boolean(localStorage.getItem('agx_crm_token') || sessionStorage.getItem('agx_crm_token'));
}

export const crmService = {
  async checkConnection(): Promise<{ ok: boolean; message?: string }> {
    try {
      const health = await apiClient.checkHealth();
      if (health.online) {
        return { ok: true, message: `Node.js + MySQL (${(health as any).database?.database || 'connected'})` };
      }
      return { ok: false, message: health.error || 'Server offline' };
    } catch (e: any) {
      return { ok: false, message: e?.message || 'Connection failed' };
    }
  },

  async uploadAttachment(
    bucket: 'crm-documents' | 'crm-agreements' | 'crm-invoices' | 'crm-attachments',
    file: File,
    customPath?: string,
    extraHeaders?: Record<string, string>
  ): Promise<{ publicUrl: string | null; error: Error | null }> {
    return await apiClient.upload(bucket, file, customPath, extraHeaders);
  },

  // Full Initial Fetch — Scoped cleanly by active Staff vs Partner identity (with 15s timeout & dedup)
  async fetchAllData() {
    if (inFlightFetchPromise) {
      return inFlightFetchPromise;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    inFlightFetchPromise = (async () => {
      try {
        lastSyncPollAt = Date.now();
        if (isPartnerContext()) {
          const pRes = await apiClient.get<any>('/partner/dashboard', {}, { signal: controller.signal });
          if (!pRes || !pRes.success || !pRes.data) {
            return { mysqlConnected: false, isOfflineFallback: true };
          }
          const pd = pRes.data;
          const partnerList = pd.partner ? [mapPartnerFromDb({
            ...pd.partner,
            commission_rate: pd.partner.commissionRate,
            referral_code: pd.partner.referralCode,
            payout_method: pd.partner.payoutMethod,
            payout_details: pd.partner.payoutDetails,
            total_earnings: pd.partner.totalEarnings,
            paid_earnings: pd.partner.paidEarnings,
            pending_earnings: pd.partner.pendingEarnings,
            terms_accepted: pd.partner.termsAccepted,
            terms_accepted_at: pd.partner.termsAcceptedAt,
            terms_version: pd.partner.termsVersion,
            is_custom_rate: pd.partner.isCustomRate,
            custom_commission_rate: pd.partner.customCommissionRate,
            custom_rate_reason: pd.partner.customRateReason,
            primary_product_focus: pd.partner.primaryProductFocus,
            secondary_product_focus: pd.partner.secondaryProductFocus,
            sprint_goal: pd.partner.sprintGoal,
            has_password: pd.partner.hasPassword
          } as any)] : [];
          const partnerReferrals = (pd.referrals || []).map((r: any) => mapPartnerReferralFromDb(r, partnerList));
          const partnerPayouts = (pd.payouts || []).map((p: any) => mapPartnerPayoutFromDb(p, partnerList));
          const partnerEodReports = (pd.eodReports || []).map(mapPartnerEodReportFromDb);
          const demoBookingRequests = (pd.demoRequests || []).map(mapDemoBookingRequestFromDb);
          const gametapeReviews = (pd.gametapeReviews || []).map(mapGametapeReviewFromDb);
          const leads = (pd.leads || []).map((l: any) => mapLeadFromDb(l, []));
          const notifications = (pd.notifications || []).map(mapNotificationFromDb);
          return {
            mysqlConnected: true,
            partners: partnerList,
            partnerReferrals,
            partnerPayouts,
            partnerEodReports,
            demoBookingRequests,
            gametapeReviews,
            leads,
            notifications
          };
        }

        const apiRes = await apiClient.get<any>('/crm/all', {}, { signal: controller.signal });
        if (!apiRes || !apiRes.success || !apiRes.data) {
          if (apiRes && apiRes.statusCode === 401) {
            return {
              mysqlConnected: false
            };
          }
          throw new Error(apiRes?.error || 'Failed to fetch data from MySQL backend');
        }
        return this._mapCrmAllPayload(apiRes.data, Boolean(apiRes.mysqlConnected));
      } finally {
        clearTimeout(timeoutId);
        inFlightFetchPromise = null;
      }
    })();

    return inFlightFetchPromise;
  },

  _mapCrmAllPayload(d: any, mysqlConnected: boolean = true) {
    const leadActivities = (d.leadActivities || []).map(mapLeadActivityFromDb);
    const milestones = (d.milestones || []).map(mapMilestoneFromDb);
    const clients = (d.clients || []).filter((r: any) => !r.deleted_at).map(mapClientFromDb);
    const projects = (d.projects || []).filter((r: any) => !r.deleted_at).map((p: any) => mapProjectFromDb(p, milestones));
    const invoices = (d.invoices || []).filter((r: any) => !r.deleted_at).map((i: any) => mapInvoiceFromDb(i, projects));
    const leads = (d.leads || []).filter((r: any) => !r.deleted_at).map((l: any) => mapLeadFromDb(l, leadActivities));
    const tasks = (d.tasks || []).filter((r: any) => !r.deleted_at).map((t: any) => mapTaskFromDb(t, clients, projects, leads));
    const payments = (d.payments || []).filter((r: any) => !r.deleted_at).map((p: any) => mapPaymentFromDb(p, clients, projects, invoices));
    const expenses = (d.expenses || []).filter((r: any) => !r.deleted_at).map((e: any) => mapExpenseFromDb(e, clients, projects));
    const rawSigners = (d.agreementSigners || []).filter((r: any) => !r.deleted_at).map(mapAgreementSignerFromDb);
    const signersByAgreement = new Map<string, AgreementSigner[]>();
    for (const s of rawSigners) {
      const list = signersByAgreement.get(s.agreementId) || [];
      list.push(s);
      signersByAgreement.set(s.agreementId, list);
    }
    for (const list of signersByAgreement.values()) {
      list.sort((a, b) => (a.signerOrder || 1) - (b.signerOrder || 1));
    }
    const agreementTemplates = (d.agreementTemplates || []).filter((r: any) => !r.deleted_at).map(mapAgreementTemplateFromDb);
    const agreements = (d.agreements || []).filter((r: any) => !r.deleted_at).map((a: any) => mapAgreementFromDb(a, clients, projects, leads, signersByAgreement));
    const documents = (d.documents || []).filter((r: any) => !r.deleted_at).map((doc: any) => mapDocumentFromDb(doc, clients, projects, leads));
    const credentials = (d.credentials || []).filter((r: any) => !r.deleted_at).map((c: any) => mapCredentialFromDb(c, clients, projects));
    const events = (d.events || []).filter((r: any) => !r.deleted_at).map((e: any) => mapCalendarEventFromDb(e, leads));
    const notifications = (d.notifications || []).map(mapNotificationFromDb);
    const auditLogs = (d.auditLogs || []).map(mapAuditLogFromDb);
    const partners = (d.partners || []).filter((r: any) => !r.deleted_at).map(mapPartnerFromDb);
    const partnerReferrals = (d.partnerReferrals || []).filter((r: any) => !r.deleted_at).map((r: any) => mapPartnerReferralFromDb(r, partners));
    const partnerPayouts = (d.partnerPayouts || []).filter((r: any) => !r.deleted_at).map((p: any) => mapPartnerPayoutFromDb(p, partners));
    const partnerEodReports = (d.partnerEodReports || []).filter((r: any) => !r.deleted_at).map(mapPartnerEodReportFromDb);
    const demoBookingRequests = (d.demoBookingRequests || []).filter((r: any) => !r.deleted_at).map(mapDemoBookingRequestFromDb);
    const gametapeReviews = (d.gametapeReviews || []).filter((r: any) => !r.deleted_at).map(mapGametapeReviewFromDb);
    const quotations = (d.quotations || []).filter((r: any) => !r.deleted_at).map((q: any) => mapQuotationFromDb(q, leads, clients, projects));
    const issues = (d.issues || []).filter((r: any) => !r.deleted_at).map(mapIssueFromDb);

    return {
      mysqlConnected,
      profiles: (d.profiles || []).map(mapProfileFromDb),
      leads,
      leadActivities,
      clients,
      projects,
      tasks,
      invoices,
      quotations,
      payments,
      expenses,
      agreements,
      agreementTemplates,
      documents,
      credentials,
      events,
      notifications,
      auditLogs,
      issues,
      partners,
      partnerReferrals,
      partnerPayouts,
      partnerEodReports,
      demoBookingRequests,
      gametapeReviews
    };
  },

  async softDelete(tableName: string, id: string): Promise<void> {
    const res = await apiClient.delete(`/crm/${tableName}/${id}`);
    if (!res.success) {
      throw new Error(res.error || `Failed to delete record from ${tableName}`);
    }
  },

  async restore(tableName: string, id: string): Promise<void> {
    const res = await apiClient.post(`/crm/${tableName}/restore/${id}`, {});
    if (!res.success) {
      throw new Error(res.error || `Failed to restore record in ${tableName}`);
    }
  },

  async generateNextInvoiceNumber(): Promise<string> {
    try {
      const res = await apiClient.get<any>('/crm/next-number/invoice');
      const num = (res as any)?.number || res?.data?.number;
      if (res?.success && num) return num;
    } catch (_) {}
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `INV-${year}-${rand}`;
  },

  async generateNextQuotationNumber(): Promise<string> {
    try {
      const res = await apiClient.get<any>('/crm/next-number/quotation');
      const num = (res as any)?.number || res?.data?.number;
      if (res?.success && num) return num;
    } catch (_) {}
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `QT-${year}-${rand}`;
  },

  // --- Leads CRUD ---
  async createLead(lead: Omit<Lead, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Lead> {
    const insertPayload: any = {
      name: lead.name,
      company: lead.company || null,
      phone: lead.phone || null,
      email: lead.email || null,
      whatsapp: lead.whatsapp || null,
      location: lead.location || null,
      interested_service: lead.interestedService,
      estimated_deal_value: lead.estimatedDealValue,
      probability: lead.probability,
      source: lead.source,
      assigned_to: lead.assignedTo,
      priority: lead.priority,
      status: lead.status,
      sop_stage: lead.sopStage || 'Prospect Identified',
      product_category: lead.productCategory || null,
      budget_range: lead.budgetRange || null,
      qualification: lead.qualification || null,
      problem_identified: lead.problemIdentified || null,
      current_process: lead.currentProcess || null,
      next_follow_up: lead.nextFollowUp || null,
      notes: lead.notes || null,
      partner_id: lead.partnerId || null,
      partner_name: lead.partnerName || null,
      partner_code: lead.partnerCode || null,
      loss_reason: lead.lossReason || null,
      converted_client_id: lead.convertedClientId || null,
      converted_project_id: lead.convertedProjectId || null
    };
    if (lead.id) insertPayload.id = lead.id;
    const res = await apiClient.post<any>('/crm/leads', insertPayload);
    if (!res.success) throw new Error(res.error || 'Failed to create lead in MySQL');
    return mapLeadFromDb(res.data || { ...insertPayload, id: res.id, created_at: new Date().toISOString() });
  },

  async updateLead(id: string, updates: Partial<Lead>): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.company !== undefined) payload.company = updates.company;
    if (updates.phone !== undefined) payload.phone = updates.phone;
    if (updates.email !== undefined) payload.email = updates.email;
    if (updates.whatsapp !== undefined) payload.whatsapp = updates.whatsapp;
    if (updates.location !== undefined) payload.location = updates.location;
    if (updates.interestedService !== undefined) payload.interested_service = updates.interestedService;
    if (updates.estimatedDealValue !== undefined) payload.estimated_deal_value = updates.estimatedDealValue;
    if (updates.probability !== undefined) payload.probability = updates.probability;
    if (updates.source !== undefined) payload.source = updates.source;
    if (updates.assignedTo !== undefined) payload.assigned_to = updates.assignedTo;
    if (updates.priority !== undefined) payload.priority = updates.priority;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.sopStage !== undefined) payload.sop_stage = updates.sopStage;
    if (updates.productCategory !== undefined) payload.product_category = updates.productCategory;
    if (updates.budgetRange !== undefined) payload.budget_range = updates.budgetRange;
    if (updates.qualification !== undefined) payload.qualification = updates.qualification;
    if (updates.problemIdentified !== undefined) payload.problem_identified = updates.problemIdentified;
    if (updates.currentProcess !== undefined) payload.current_process = updates.currentProcess;
    if (updates.nextFollowUp !== undefined) payload.next_follow_up = updates.nextFollowUp;
    if (updates.notes !== undefined) payload.notes = updates.notes;
    if (updates.lossReason !== undefined) payload.loss_reason = updates.lossReason;
    if (updates.partnerId !== undefined) payload.partner_id = updates.partnerId || null;
    if (updates.partnerName !== undefined) payload.partner_name = updates.partnerName || null;
    if (updates.partnerCode !== undefined) payload.partner_code = updates.partnerCode || null;
    if (updates.convertedClientId !== undefined) payload.converted_client_id = updates.convertedClientId;
    if (updates.convertedProjectId !== undefined) payload.converted_project_id = updates.convertedProjectId;

    const res = await apiClient.put(`/crm/leads/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update lead');
  },

  async updateLeadStatus(id: string, status: LeadStatus, lossReason?: string): Promise<void> {
    const payload: any = { status, updated_at: new Date().toISOString() };
    if (lossReason !== undefined) payload.loss_reason = lossReason;
    const res = await apiClient.put(`/crm/leads/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update lead status');
  },

  async deleteLead(id: string): Promise<void> {
    await this.softDelete('leads', id);
  },

  async fetchLeadActivities(leadId: string): Promise<LeadActivity[]> {
    const res = await apiClient.get<any>('/crm/lead-activities');
    const items = (res.data || []).filter((r: any) => r.lead_id === leadId);
    return items.map(mapLeadActivityFromDb);
  },

  async createLeadActivity(activity: { id?: string; leadId: string; userName: string; activityType: LeadActivityType; notes: string }): Promise<LeadActivity> {
    const payload: any = {
      lead_id: activity.leadId,
      user_name: activity.userName,
      activity_type: activity.activityType,
      notes: activity.notes
    };
    if (activity.id) payload.id = activity.id;
    const res = await apiClient.post<any>('/crm/lead-activities', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create lead activity');
    return mapLeadActivityFromDb(res.data || { ...payload, id: res.id || activity.id, created_at: new Date().toISOString() });
  },

  async updateLeadActivity(id: string, updates: Partial<{ activityType: LeadActivityType; notes: string }>): Promise<void> {
    const payload: any = {};
    if (updates.activityType !== undefined) payload.activity_type = updates.activityType;
    if (updates.notes !== undefined) payload.notes = updates.notes;
    const res = await apiClient.put(`/crm/lead-activities/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update lead activity');
  },

  async deleteLeadActivity(id: string): Promise<void> {
    await this.softDelete('lead_activities', id);
  },

  // --- Clients CRUD ---
  async createClient(client: Omit<Client, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Client> {
    const insertPayload: any = {
      name: client.name,
      company: client.company,
      phone: client.phone || null,
      email: client.email || null,
      website: client.website || null,
      address: client.address || null,
      industry: client.industry || null,
      gst_tax_id: client.gstTaxId || null,
      account_manager: client.accountManager || null,
      partner_id: client.partnerId || null,
      partner_name: client.partnerName || null,
      partner_code: client.partnerCode || null,
      created_by_id: (client as any).createdById || null,
      created_by_name: (client as any).createdByName || null,
      total_value: client.totalValue,
      total_paid: client.totalPaid,
      outstanding_amount: client.outstandingAmount,
      source: client.source,
      notes: client.notes || null,
      status: client.status
    };
    if (client.id) insertPayload.id = client.id;
    const res = await apiClient.post<any>('/crm/clients', insertPayload);
    if (!res.success) throw new Error(res.error || 'Failed to create client');
    return mapClientFromDb(res.data || { ...insertPayload, id: res.id, created_at: new Date().toISOString() });
  },

  async updateClient(id: string, updates: Partial<Client>): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.company !== undefined) payload.company = updates.company;
    if (updates.phone !== undefined) payload.phone = updates.phone;
    if (updates.email !== undefined) payload.email = updates.email;
    if (updates.website !== undefined) payload.website = updates.website;
    if (updates.address !== undefined) payload.address = updates.address;
    if (updates.industry !== undefined) payload.industry = updates.industry;
    if (updates.gstTaxId !== undefined) payload.gst_tax_id = updates.gstTaxId;
    if (updates.accountManager !== undefined) payload.account_manager = updates.accountManager;
    if (updates.partnerId !== undefined) payload.partner_id = updates.partnerId || null;
    if (updates.partnerName !== undefined) payload.partner_name = updates.partnerName || null;
    if (updates.partnerCode !== undefined) payload.partner_code = updates.partnerCode || null;
    if ((updates as any).createdById !== undefined) payload.created_by_id = (updates as any).createdById;
    if ((updates as any).createdByName !== undefined) payload.created_by_name = (updates as any).createdByName;
    if (updates.totalValue !== undefined) payload.total_value = updates.totalValue;
    if (updates.totalPaid !== undefined) payload.total_paid = updates.totalPaid;
    if (updates.outstandingAmount !== undefined) payload.outstanding_amount = updates.outstandingAmount;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.notes !== undefined) payload.notes = updates.notes;

    const res = await apiClient.put(`/crm/clients/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update client');
  },

  async deleteClient(id: string): Promise<void> {
    await this.softDelete('clients', id);
  },

  // --- Projects & Milestones CRUD ---
  async createProject(project: Omit<Project, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Project> {
    const payload: any = {
      name: project.name,
      client_id: project.clientId || null,
      client_name: project.clientName || null,
      service_type: project.serviceType,
      project_manager: project.projectManager || null,
      assigned_team: project.assignedTeam || [],
      start_date: project.startDate || null,
      due_date: project.dueDate || null,
      delivery_date: project.deliveryDate || null,
      project_value: project.projectValue,
      received_amount: project.receivedAmount,
      pending_amount: project.pendingAmount,
      status: project.status,
      priority: project.priority,
      progress: project.progress,
      description: project.description || null,
      portal_token: project.portalToken || null,
      portal_enabled: project.portalEnabled !== false
    };
    if (project.id) payload.id = project.id;
    const res = await apiClient.post<any>('/crm/projects', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create project');
    return mapProjectFromDb(res.data || { ...payload, id: res.id || project.id, created_at: new Date().toISOString() }, []);
  },

  async updateProject(id: string, updates: Partial<Project>): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.clientId !== undefined) payload.client_id = updates.clientId;
    if (updates.clientName !== undefined) payload.client_name = updates.clientName;
    if (updates.serviceType !== undefined) payload.service_type = updates.serviceType;
    if (updates.projectManager !== undefined) payload.project_manager = updates.projectManager;
    if (updates.assignedTeam !== undefined) payload.assigned_team = updates.assignedTeam;
    if (updates.startDate !== undefined) payload.start_date = updates.startDate;
    if (updates.dueDate !== undefined) payload.due_date = updates.dueDate;
    if (updates.deliveryDate !== undefined) payload.delivery_date = updates.deliveryDate || null;
    if (updates.projectValue !== undefined) payload.project_value = updates.projectValue;
    if (updates.receivedAmount !== undefined) payload.received_amount = updates.receivedAmount;
    if (updates.pendingAmount !== undefined) payload.pending_amount = updates.pendingAmount;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.priority !== undefined) payload.priority = updates.priority;
    if (updates.progress !== undefined) payload.progress = updates.progress;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.portalToken !== undefined) payload.portal_token = updates.portalToken;
    if (updates.portalEnabled !== undefined) payload.portal_enabled = updates.portalEnabled;

    const res = await apiClient.put(`/crm/projects/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update project');
  },

  async updateProjectStatus(id: string, status: ProjectStatus, progress?: number): Promise<void> {
    const payload: any = { status, updated_at: new Date().toISOString() };
    if (progress !== undefined) payload.progress = progress;
    const res = await apiClient.put(`/crm/projects/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update project status');
  },

  async deleteProject(id: string): Promise<void> {
    await this.softDelete('projects', id);
  },

  async createMilestone(milestone: Omit<ProjectMilestone, 'id'> & { id?: string }): Promise<ProjectMilestone> {
    const payload: any = {
      project_id: milestone.projectId,
      title: milestone.title,
      due_date: milestone.dueDate || null,
      status: milestone.status,
      progress: milestone.progress,
      amount: milestone.amount,
      invoice_id: milestone.invoiceId || null,
      is_invoiced: milestone.isBilled || false
    };
    if (milestone.id) payload.id = milestone.id;
    const res = await apiClient.post<any>('/crm/project_milestones', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create milestone');
    return mapMilestoneFromDb(res.data || { ...payload, id: res.id || milestone.id, created_at: new Date().toISOString() });
  },

  async createMilestonesBatch(milestones: Omit<ProjectMilestone, 'id'>[]): Promise<ProjectMilestone[]> {
    if (!milestones.length) return [];
    const rows = milestones.map((m, idx) => ({
      id: (m as any).id || `ms_${Date.now()}_${idx}`,
      project_id: m.projectId,
      title: m.title,
      due_date: m.dueDate || null,
      status: m.status,
      progress: m.progress,
      amount: m.amount,
      invoice_id: m.invoiceId || null,
      is_invoiced: m.isBilled || false
    }));
    const res = await apiClient.post<any>('/crm/milestones/batch', { milestones: rows });
    if (!res.success) throw new Error(res.error || 'Failed to batch create milestones');
    return rows.map(r => mapMilestoneFromDb({ ...r, created_at: new Date().toISOString() }));
  },

  async updateMilestone(id: string, updates: Partial<ProjectMilestone>): Promise<void> {
    const payload: any = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.dueDate !== undefined) payload.due_date = updates.dueDate;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.progress !== undefined) payload.progress = updates.progress;
    if (updates.amount !== undefined) payload.amount = updates.amount;
    if (updates.invoiceId !== undefined) payload.invoice_id = updates.invoiceId;
    if (updates.isBilled !== undefined) payload.is_invoiced = updates.isBilled;

    const res = await apiClient.put(`/crm/project_milestones/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update milestone');
  },

  async deleteMilestone(id: string): Promise<void> {
    await this.softDelete('project_milestones', id);
  },

  // --- Tasks CRUD ---
  async createTask(task: Omit<Task, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Task> {
    const payload: any = {
      title: task.title,
      description: task.description || null,
      client_id: task.clientId || null,
      project_id: task.projectId || null,
      lead_id: task.leadId || null,
      origin_issue_id: task.originIssueId || null,
      assigned_to: task.assignedTo || null,
      priority: task.priority,
      status: task.status,
      start_date: task.startDate || null,
      due_date: task.dueDate || null,
      estimated_hours: task.estimatedHours,
      actual_hours: task.actualHours,
      subtasks: task.subtasks || [],
      comments: task.comments || []
    };
    if (task.id) payload.id = task.id;
    const res = await apiClient.post<any>('/crm/tasks', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create task');
    return mapTaskFromDb(res.data || { ...payload, id: res.id || task.id, created_at: new Date().toISOString() });
  },

  async updateTask(id: string, updates: Partial<Task>): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.clientId !== undefined) payload.client_id = updates.clientId;
    if (updates.projectId !== undefined) payload.project_id = updates.projectId;
    if (updates.leadId !== undefined) payload.lead_id = updates.leadId;
    if (updates.assignedTo !== undefined) payload.assigned_to = updates.assignedTo;
    if (updates.priority !== undefined) payload.priority = updates.priority;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.startDate !== undefined) payload.start_date = updates.startDate;
    if (updates.dueDate !== undefined) payload.due_date = updates.dueDate;
    if (updates.estimatedHours !== undefined) payload.estimated_hours = updates.estimatedHours;
    if (updates.actualHours !== undefined) payload.actual_hours = updates.actualHours;
    if (updates.subtasks !== undefined) payload.subtasks = updates.subtasks;
    if (updates.comments !== undefined) payload.comments = updates.comments;

    const res = await apiClient.put(`/crm/tasks/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update task');
  },

  async updateTaskStatus(id: string, status: TaskStatus): Promise<void> {
    const res = await apiClient.put(`/crm/tasks/${id}`, { status, updated_at: new Date().toISOString() });
    if (!res.success) throw new Error(res.error || 'Failed to update task status');
  },

  async deleteTask(id: string): Promise<void> {
    await this.softDelete('tasks', id);
  },

  // --- Quotations CRUD ---
  async createQuotation(quotation: Omit<Quotation, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Quotation> {
    const isGst = quotation.isGst !== false;
    const payload: any = {
      quotation_number: quotation.quotationNumber,
      currency: quotation.currency || 'INR',
      lead_id: quotation.leadId || null,
      lead_name: quotation.leadName || null,
      client_id: quotation.clientId || null,
      client_name: quotation.clientName,
      recipient_name: quotation.recipientName || quotation.contactPerson || quotation.clientName || quotation.leadName || null,
      company_name: quotation.companyName || null,
      service_title: quotation.serviceTitle || null,
      target_type: quotation.targetType || (quotation.leadId && !quotation.clientId ? 'Lead' : 'Client'),
      client_email: quotation.clientEmail || null,
      client_address: quotation.clientAddress || null,
      contact_person: quotation.contactPerson || null,
      project_id: quotation.projectId || null,
      project_name: quotation.projectName || null,
      issue_date: quotation.issueDate,
      valid_until: quotation.validUntil,
      items: quotation.items,
      subtotal: quotation.subtotal,
      discount_amount: quotation.discountAmount || 0,
      is_gst: isGst,
      gst_type: isGst ? (quotation.gstType || 'IGST') : null,
      tax_rate: isGst ? (quotation.taxRate ?? 18) : 0,
      tax: quotation.tax,
      cgst: quotation.cgst || 0,
      sgst: quotation.sgst || 0,
      igst: quotation.igst || 0,
      total: quotation.total,
      status: quotation.status,
      converted_invoice_id: quotation.convertedInvoiceId || null,
      converted_at: quotation.convertedAt || null,
      client_gstin: quotation.clientGstin || null,
      hsn_sac_code: quotation.hsnSacCode || (isGst ? '998313' : null),
      notes: quotation.notes || null,
      terms_conditions: quotation.termsConditions || null
    };
    if (quotation.id) payload.id = quotation.id;
    const res = await apiClient.post<any>('/crm/quotations', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create quotation');
    return mapQuotationFromDb(res.data || { ...payload, id: res.id || quotation.id, created_at: new Date().toISOString() });
  },

  async updateQuotation(id: string, updates: Partial<Quotation>): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.quotationNumber !== undefined) payload.quotation_number = updates.quotationNumber;
    if (updates.currency !== undefined) payload.currency = updates.currency;
    if (updates.leadId !== undefined) payload.lead_id = updates.leadId || null;
    if (updates.leadName !== undefined) payload.lead_name = updates.leadName || null;
    if (updates.clientId !== undefined) payload.client_id = updates.clientId || null;
    if (updates.clientName !== undefined) payload.client_name = updates.clientName;
    if (updates.recipientName !== undefined) payload.recipient_name = updates.recipientName || null;
    if (updates.companyName !== undefined) payload.company_name = updates.companyName || null;
    if (updates.serviceTitle !== undefined) payload.service_title = updates.serviceTitle || null;
    if (updates.targetType !== undefined) payload.target_type = updates.targetType || null;
    if (updates.clientEmail !== undefined) payload.client_email = updates.clientEmail || null;
    if (updates.clientAddress !== undefined) payload.client_address = updates.clientAddress || null;
    if (updates.contactPerson !== undefined) payload.contact_person = updates.contactPerson || null;
    if (updates.projectId !== undefined) payload.project_id = updates.projectId || null;
    if (updates.projectName !== undefined) payload.project_name = updates.projectName || null;
    if (updates.issueDate !== undefined) payload.issue_date = updates.issueDate;
    if (updates.validUntil !== undefined) payload.valid_until = updates.validUntil;
    if (updates.items !== undefined) payload.items = updates.items;
    if (updates.subtotal !== undefined) payload.subtotal = updates.subtotal;
    if (updates.discountAmount !== undefined) payload.discount_amount = updates.discountAmount;
    if (updates.isGst !== undefined) payload.is_gst = updates.isGst;
    if (updates.gstType !== undefined) payload.gst_type = updates.gstType;
    if (updates.taxRate !== undefined) payload.tax_rate = updates.taxRate;
    if (updates.tax !== undefined) payload.tax = updates.tax;
    if (updates.cgst !== undefined) payload.cgst = updates.cgst;
    if (updates.sgst !== undefined) payload.sgst = updates.sgst;
    if (updates.igst !== undefined) payload.igst = updates.igst;
    if (updates.total !== undefined) payload.total = updates.total;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.convertedInvoiceId !== undefined) payload.converted_invoice_id = updates.convertedInvoiceId || null;
    if (updates.convertedAt !== undefined) payload.converted_at = updates.convertedAt || null;
    if (updates.clientGstin !== undefined) payload.client_gstin = updates.clientGstin || null;
    if (updates.hsnSacCode !== undefined) payload.hsn_sac_code = updates.hsnSacCode || null;
    if (updates.notes !== undefined) payload.notes = updates.notes || null;
    if (updates.termsConditions !== undefined) payload.terms_conditions = updates.termsConditions || null;

    const res = await apiClient.put(`/crm/quotations/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update quotation');
  },

  async deleteQuotation(id: string): Promise<void> {
    await this.softDelete('quotations', id);
  },

  // --- Invoices CRUD ---
  async createInvoice(invoice: Omit<Invoice, 'id' | 'createdAt'> & { id?: string }): Promise<Invoice> {
    const isGst = invoice.isGst !== false;
    const payload: any = {
      invoice_number: invoice.invoiceNumber,
      currency: invoice.currency || 'INR',
      client_id: invoice.clientId || null,
      client_name: invoice.clientName,
      recipient_name: invoice.recipientName || invoice.contactPerson || invoice.clientName || null,
      contact_person: invoice.contactPerson || null,
      client_email: invoice.clientEmail || null,
      client_address: invoice.clientAddress || null,
      project_id: invoice.projectId || null,
      quotation_id: invoice.quotationId || null,
      quotation_number: invoice.quotationNumber || null,
      issue_date: invoice.issueDate,
      due_date: invoice.dueDate,
      items: invoice.items,
      subtotal: invoice.subtotal,
      discount_amount: invoice.discountAmount || 0,
      is_gst: isGst,
      gst_type: isGst ? (invoice.gstType || 'IGST') : null,
      tax_rate: isGst ? (invoice.taxRate ?? 18) : 0,
      tax: invoice.tax,
      cgst: invoice.cgst || 0,
      sgst: invoice.sgst || 0,
      igst: invoice.igst || 0,
      client_gstin: invoice.clientGstin || null,
      hsn_sac_code: invoice.hsnSacCode || (isGst ? '998313' : null),
      total: invoice.total,
      paid_amount: invoice.paidAmount,
      status: invoice.status,
      notes: invoice.notes || null,
      terms_conditions: invoice.termsConditions || null,
      is_recurring: Boolean(invoice.isRecurring),
      recurring_interval: invoice.recurringInterval || null,
      next_recurrence_date: invoice.nextRecurringDate || null,
      credit_note_number: invoice.documentKind === 'Credit Note' ? invoice.invoiceNumber : null,
      refund_amount: invoice.documentKind === 'Credit Note' ? invoice.total : null,
      parent_invoice_id: invoice.creditNoteForInvoiceId || invoice.parentRecurringId || null,
      reminder_log: invoice.reminderHistory || []
    };
    if (invoice.id) payload.id = invoice.id;
    const res = await apiClient.post<any>('/crm/invoices', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create invoice');
    return mapInvoiceFromDb(res.data || { ...payload, id: res.id || invoice.id, created_at: new Date().toISOString() });
  },

  async updateInvoice(id: string, updates: Partial<Invoice>): Promise<void> {
    const payload: any = {};
    if (updates.invoiceNumber !== undefined) payload.invoice_number = updates.invoiceNumber;
    if (updates.currency !== undefined) payload.currency = updates.currency;
    if (updates.clientName !== undefined) payload.client_name = updates.clientName;
    if (updates.recipientName !== undefined) payload.recipient_name = updates.recipientName;
    if (updates.contactPerson !== undefined) payload.contact_person = updates.contactPerson;
    if (updates.clientEmail !== undefined) payload.client_email = updates.clientEmail;
    if (updates.clientAddress !== undefined) payload.client_address = updates.clientAddress;
    if (updates.clientId !== undefined) payload.client_id = updates.clientId;
    if (updates.projectId !== undefined) payload.project_id = updates.projectId;
    if (updates.quotationId !== undefined) payload.quotation_id = updates.quotationId;
    if (updates.quotationNumber !== undefined) payload.quotation_number = updates.quotationNumber;
    if (updates.issueDate !== undefined) payload.issue_date = updates.issueDate;
    if (updates.dueDate !== undefined) payload.due_date = updates.dueDate;
    if (updates.items !== undefined) payload.items = updates.items;
    if (updates.subtotal !== undefined) payload.subtotal = updates.subtotal;
    if (updates.discountAmount !== undefined) payload.discount_amount = updates.discountAmount;
    if (updates.isGst !== undefined) payload.is_gst = updates.isGst;
    if (updates.gstType !== undefined) payload.gst_type = updates.gstType;
    if (updates.taxRate !== undefined) payload.tax_rate = updates.taxRate;
    if (updates.tax !== undefined) payload.tax = updates.tax;
    if (updates.cgst !== undefined) payload.cgst = updates.cgst;
    if (updates.sgst !== undefined) payload.sgst = updates.sgst;
    if (updates.igst !== undefined) payload.igst = updates.igst;
    if (updates.clientGstin !== undefined) payload.client_gstin = updates.clientGstin;
    if (updates.hsnSacCode !== undefined) payload.hsn_sac_code = updates.hsnSacCode;
    if (updates.total !== undefined) payload.total = updates.total;
    if (updates.paidAmount !== undefined) payload.paid_amount = updates.paidAmount;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.notes !== undefined) payload.notes = updates.notes;
    if (updates.termsConditions !== undefined) payload.terms_conditions = updates.termsConditions;
    if (updates.isRecurring !== undefined) payload.is_recurring = updates.isRecurring;
    if (updates.recurringInterval !== undefined) payload.recurring_interval = updates.recurringInterval;
    if (updates.nextRecurringDate !== undefined) payload.next_recurrence_date = updates.nextRecurringDate;
    if (updates.documentKind !== undefined) {
      payload.credit_note_number = updates.documentKind === 'Credit Note' ? (updates.invoiceNumber || 'CN') : null;
    }
    if (updates.creditNoteForInvoiceId !== undefined || updates.parentRecurringId !== undefined) {
      payload.parent_invoice_id = updates.creditNoteForInvoiceId || updates.parentRecurringId || null;
    }
    if (updates.reminderHistory !== undefined) payload.reminder_log = updates.reminderHistory;

    const res = await apiClient.put(`/crm/invoices/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update invoice');
  },

  async deleteInvoice(id: string): Promise<void> {
    await this.softDelete('invoices', id);
  },

  // --- Payments CRUD ---
  async recordPayment(payment: Omit<Payment, 'id' | 'createdAt'> & { id?: string }): Promise<Payment> {
    const payload: any = {
      invoice_id: payment.invoiceId || null,
      client_id: payment.clientId || null,
      project_id: payment.projectId || null,
      amount: payment.amount,
      payment_date: payment.paymentDate,
      payment_method: payment.paymentMethod,
      transaction_id: payment.transactionId || null,
      status: payment.status,
      notes: payment.notes || null
    };
    if (payment.id) payload.id = payment.id;
    const res = await apiClient.post<any>('/crm/payments', payload);
    if (!res.success) throw new Error(res.error || 'Failed to record payment');
    return mapPaymentFromDb(res.data || { ...payload, id: res.id || payment.id, created_at: new Date().toISOString() });
  },

  async updatePayment(id: string, updates: Partial<Payment>): Promise<void> {
    const payload: any = {};
    if (updates.amount !== undefined) payload.amount = updates.amount;
    if (updates.paymentDate !== undefined) payload.payment_date = updates.paymentDate;
    if (updates.paymentMethod !== undefined) payload.payment_method = updates.paymentMethod;
    if (updates.transactionId !== undefined) payload.transaction_id = updates.transactionId;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.notes !== undefined) payload.notes = updates.notes;
    const res = await apiClient.put(`/crm/payments/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update payment');
  },

  async deletePayment(id: string): Promise<void> {
    const res = await apiClient.delete(`/crm/payments/${id}`);
    if (!res.success) throw new Error(res.error || 'Failed to delete payment');
  },

  // --- Expenses CRUD ---
  async createExpense(expense: Omit<Expense, 'id' | 'createdAt'> & { id?: string }): Promise<Expense> {
    const payload: any = {
      category: expense.category,
      amount: expense.amount,
      expense_date: expense.expenseDate,
      vendor: expense.vendor || null,
      description: expense.description,
      payment_method: expense.paymentMethod || null,
      client_id: expense.clientId || null,
      project_id: expense.projectId || null,
      approved_by: expense.approvedBy || null,
      status: expense.status
    };
    if (expense.id) payload.id = expense.id;
    const res = await apiClient.post<any>('/crm/expenses', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create expense');
    return mapExpenseFromDb(res.data || { ...payload, id: res.id || expense.id, created_at: new Date().toISOString() });
  },

  async updateExpense(id: string, updates: Partial<Expense>): Promise<void> {
    const payload: any = {};
    if (updates.category !== undefined) payload.category = updates.category;
    if (updates.amount !== undefined) payload.amount = updates.amount;
    if (updates.expenseDate !== undefined) payload.expense_date = updates.expenseDate;
    if (updates.vendor !== undefined) payload.vendor = updates.vendor;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.paymentMethod !== undefined) payload.payment_method = updates.paymentMethod;
    if (updates.clientId !== undefined) payload.client_id = updates.clientId || null;
    if (updates.projectId !== undefined) payload.project_id = updates.projectId || null;
    if (updates.status !== undefined) payload.status = updates.status;
    const res = await apiClient.put(`/crm/expenses/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update expense');
  },

  async deleteExpense(id: string): Promise<void> {
    await this.softDelete('expenses', id);
  },

  // --- Agreements CRUD ---
  async createAgreement(agreement: Omit<Agreement, 'id' | 'createdAt'> & { id?: string }): Promise<Agreement> {
    const payload: any = {
      name: agreement.name,
      agreement_type: agreement.agreementType,
      client_id: agreement.clientId || null,
      project_id: agreement.projectId || null,
      lead_id: agreement.leadId || null,
      start_date: agreement.startDate || null,
      expiry_date: agreement.expiryDate || null,
      commercial_value: agreement.commercialValue,
      status: agreement.status,
      signed_date: agreement.signedDate || null,
      file_url: agreement.fileUrl || null,
      template_id: agreement.templateId || null,
      signing_mode: agreement.signingMode || 'manual',
      signing_order: agreement.signingOrder || 'parallel',
      rendered_body: agreement.renderedBody ?? null,
      fields_json: agreement.fields ?? null,
      field_values_json: agreement.fieldValues ?? null
    };
    if (agreement.id) payload.id = agreement.id;
    const res = await apiClient.post<any>('/crm/agreements', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create agreement');
    return mapAgreementFromDb(res.data || { ...payload, id: res.id || agreement.id, created_at: new Date().toISOString() });
  },

  async updateAgreement(id: string, updates: Partial<Agreement>): Promise<void> {
    const payload: any = {};
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.agreementType !== undefined) payload.agreement_type = updates.agreementType;
    if (updates.clientId !== undefined) payload.client_id = updates.clientId;
    if (updates.projectId !== undefined) payload.project_id = updates.projectId;
    if (updates.leadId !== undefined) payload.lead_id = updates.leadId;
    if (updates.startDate !== undefined) payload.start_date = updates.startDate || null;
    if (updates.expiryDate !== undefined) payload.expiry_date = updates.expiryDate || null;
    if (updates.commercialValue !== undefined) payload.commercial_value = updates.commercialValue;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.signedDate !== undefined) payload.signed_date = updates.signedDate;
    if (updates.fileUrl !== undefined) payload.file_url = updates.fileUrl;
    if (updates.templateId !== undefined) payload.template_id = updates.templateId;
    if (updates.signingMode !== undefined) payload.signing_mode = updates.signingMode;
    if (updates.signingOrder !== undefined) payload.signing_order = updates.signingOrder;
    if (updates.renderedBody !== undefined) payload.rendered_body = updates.renderedBody;
    if (updates.fields !== undefined) payload.fields_json = updates.fields;
    if (updates.fieldValues !== undefined) payload.field_values_json = updates.fieldValues;

    const res = await apiClient.put(`/crm/agreements/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update agreement');
  },

  async deleteAgreement(id: string): Promise<void> {
    await this.softDelete('agreements', id);
  },

  // --- Agreement Templates & E-Signature Workflow ---
  async createAgreementTemplate(tpl: Omit<AgreementTemplate, 'id' | 'createdAt'> & { id?: string }): Promise<AgreementTemplate> {
    const payload: any = {
      name: tpl.name,
      description: tpl.description || null,
      category: tpl.category,
      source_type: tpl.sourceType || 'smart_html',
      template_body: tpl.templateBody ?? null,
      file_url: tpl.fileUrl || null,
      page_count: tpl.pageCount || 1,
      roles_json: tpl.roles || [],
      fields_json: tpl.fields || [],
      is_default: tpl.isDefault ? 1 : 0,
      created_by: tpl.createdBy || null
    };
    if (tpl.id) payload.id = tpl.id;
    const res = await apiClient.post<any>('/crm/agreement_templates', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create agreement template');
    return mapAgreementTemplateFromDb(res.data || { ...payload, id: res.id || tpl.id, created_at: new Date().toISOString() });
  },

  async updateAgreementTemplate(id: string, updates: Partial<AgreementTemplate>): Promise<AgreementTemplate> {
    const payload: any = {};
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.category !== undefined) payload.category = updates.category;
    if (updates.sourceType !== undefined) payload.source_type = updates.sourceType;
    if (updates.templateBody !== undefined) payload.template_body = updates.templateBody;
    if (updates.fileUrl !== undefined) payload.file_url = updates.fileUrl;
    if (updates.pageCount !== undefined) payload.page_count = updates.pageCount;
    if (updates.roles !== undefined) payload.roles_json = updates.roles;
    if (updates.fields !== undefined) payload.fields_json = updates.fields;
    if (updates.isDefault !== undefined) payload.is_default = updates.isDefault ? 1 : 0;
    const res = await apiClient.put<any>(`/crm/agreement_templates/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update agreement template');
    return mapAgreementTemplateFromDb(res.data);
  },

  async deleteAgreementTemplate(id: string): Promise<void> {
    await this.softDelete('agreement_templates', id);
  },

  async sendAgreementForSigning(
    agreementId: string,
    payload: {
      signingOrder?: 'parallel' | 'sequential';
      autoStampAgx?: boolean;
      agxSignerName?: string;
      agxSignerEmail?: string;
      agxSignatureUrl?: string;
      renderedBody?: AgreementTemplateBody | null;
      fields?: AgreementFieldSchema[];
      fieldValues?: Record<string, string | boolean>;
      signers: Array<{
        roleId: string;
        roleName: string;
        signerOrder?: number;
        name: string;
        email: string;
        phone?: string;
        company?: string;
      }>;
    }
  ): Promise<{ agreement: Agreement; signers: AgreementSigner[]; events: AgreementEvent[] }> {
    const res = await apiClient.post<any>(`/crm/agreements/${encodeURIComponent(agreementId)}/send`, payload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to send agreement for signature');
    }
    const mappedSigners = (res.data.signers || []).map(mapAgreementSignerFromDb);
    const signersMap = new Map<string, AgreementSigner[]>([[agreementId, mappedSigners]]);
    return {
      agreement: mapAgreementFromDb(res.data.agreement, [], [], [], signersMap),
      signers: mappedSigners,
      events: (res.data.events || []).map(mapAgreementEventFromDb)
    };
  },

  async voidAgreementSigning(agreementId: string, reason?: string): Promise<Agreement> {
    const res = await apiClient.post<any>(`/crm/agreements/${encodeURIComponent(agreementId)}/void`, { reason });
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to void agreement');
    }
    const mappedSigners = (res.data.signers || []).map(mapAgreementSignerFromDb);
    const signersMap = new Map<string, AgreementSigner[]>([[agreementId, mappedSigners]]);
    return mapAgreementFromDb(res.data.agreement, [], [], [], signersMap);
  },

  async fetchAgreementCertificate(agreementId: string): Promise<{
    agreement: Agreement;
    signers: AgreementSigner[];
    events: AgreementEvent[];
  }> {
    const res = await apiClient.get<any>(`/crm/agreements/${encodeURIComponent(agreementId)}/certificate`);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to load agreement signing certificate');
    }
    const mappedSigners = (res.data.signers || []).map(mapAgreementSignerFromDb);
    const signersMap = new Map<string, AgreementSigner[]>([[agreementId, mappedSigners]]);
    return {
      agreement: mapAgreementFromDb(res.data.agreement, [], [], [], signersMap),
      signers: mappedSigners,
      events: (res.data.events || []).map(mapAgreementEventFromDb)
    };
  },

  async fetchPublicSigningSession(token: string): Promise<{
    agreement: Agreement;
    signer: AgreementSigner;
    allSigners: Array<{
      id: string;
      roleId: string;
      roleName: string;
      signerOrder: number;
      name: string;
      status: string;
      signedAt?: string;
      signatureData?: string;
      signatureType?: string;
      fieldValues?: Record<string, string | boolean>;
    }>;
    events: AgreementEvent[];
    canSignNow: boolean;
    waitingForPreviousSigner?: string;
  }> {
    const res = await apiClient.get<any>(`/sign/${encodeURIComponent(token.trim())}`);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Invalid or expired signing link');
    }
    const d = res.data;
    const mappedSigner = mapAgreementSignerFromDb(d.signer);
    const mappedAllSigners = (d.allSigners || []).map((s: any) => ({
      id: s.id,
      roleId: s.role_id || s.roleId || 'client',
      roleName: s.role_name || s.roleName || 'Signer',
      signerOrder: Number(s.signer_order ?? s.signerOrder ?? 1),
      name: s.name,
      status: s.status,
      signedAt: s.signed_at || s.signedAt || undefined,
      signatureData: s.signature_data || s.signatureData || undefined,
      signatureType: s.signature_type || s.signatureType || undefined,
      fieldValues: parseJsonField<Record<string, string | boolean>>(s.field_values_json ?? s.fieldValues, {})
    }));
    const signersMap = new Map<string, AgreementSigner[]>([[d.agreement.id, [mappedSigner]]]);
    return {
      agreement: mapAgreementFromDb(d.agreement, [], [], [], signersMap),
      signer: mappedSigner,
      allSigners: mappedAllSigners,
      events: (d.events || []).map(mapAgreementEventFromDb),
      canSignNow: Boolean(d.canSignNow),
      waitingForPreviousSigner: d.waitingForPreviousSigner || undefined
    };
  },

  async submitPublicSignature(
    token: string,
    payload: {
      signatureData: string;
      signatureType: 'draw' | 'type' | 'upload';
      fieldValues: Record<string, string | boolean>;
      signerNameOverride?: string;
    }
  ): Promise<{
    agreement: Agreement;
    signer: AgreementSigner;
    events: AgreementEvent[];
    completed: boolean;
  }> {
    const res = await apiClient.post<any>(`/sign/${encodeURIComponent(token.trim())}/submit`, payload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to record signature');
    }
    const d = res.data;
    const mappedSigner = mapAgreementSignerFromDb(d.signer);
    const signersMap = new Map<string, AgreementSigner[]>([[d.agreement.id, (d.allSigners || [d.signer]).map(mapAgreementSignerFromDb)]]);
    return {
      agreement: mapAgreementFromDb(d.agreement, [], [], [], signersMap),
      signer: mappedSigner,
      events: (d.events || []).map(mapAgreementEventFromDb),
      completed: Boolean(d.completed)
    };
  },

  async declinePublicSignature(token: string, reason: string): Promise<void> {
    const res = await apiClient.post<any>(`/sign/${encodeURIComponent(token.trim())}/decline`, { reason });
    if (!res.success) {
      throw new Error(res.error || 'Failed to decline agreement');
    }
  },

  // --- Documents CRUD ---
  async createDocument(doc: Omit<DocumentItem, 'id' | 'createdAt'> & { id?: string }): Promise<DocumentItem> {
    const payload: any = {
      title: doc.title,
      doc_type: doc.docType,
      client_id: doc.clientId || null,
      project_id: doc.projectId || null,
      lead_id: doc.leadId || null,
      file_url: doc.fileUrl,
      file_size: doc.fileSize,
      uploaded_by: doc.uploadedBy
    };
    if (doc.id) payload.id = doc.id;
    const res = await apiClient.post<any>('/crm/documents', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create document');
    return mapDocumentFromDb(res.data || { ...payload, id: res.id || doc.id, created_at: new Date().toISOString() });
  },

  async deleteDocument(id: string): Promise<void> {
    await this.softDelete('documents', id);
  },

  // --- Credentials Vault CRUD ---
  async createCredential(cred: Omit<CredentialVaultItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<CredentialVaultItem> {
    const payload: any = {
      platform_name: cred.platformName,
      service_url: cred.serviceUrl || null,
      username: cred.username || null,
      password_encrypted: cred.passwordEncrypted || null,
      api_key_encrypted: cred.apiKeyEncrypted || null,
      client_id: cred.clientId || null,
      project_id: cred.projectId || null,
      notes: cred.notes || null,
      access_roles: cred.accessRoles || ['Super Admin', 'Admin', 'Developer'],
      environment: cred.environment || 'Production',
      rotation_reminder_days: cred.rotationReminderDays ?? 90,
      last_rotated_at: cred.lastRotatedAt || new Date().toISOString(),
      status: cred.status || 'Active'
    };
    if (cred.id) payload.id = cred.id;
    const res = await apiClient.post<any>('/crm/credentials_vault', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create credential');
    const mapped = mapCredentialFromDb(res.data || { ...payload, id: res.id || cred.id, created_at: new Date().toISOString() });
    return {
      ...mapped,
      clientName: cred.clientName || mapped.clientName,
      projectName: cred.projectName || mapped.projectName
    };
  },

  async updateCredential(id: string, updates: Partial<CredentialVaultItem>): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.platformName !== undefined) payload.platform_name = updates.platformName;
    if (updates.serviceUrl !== undefined) payload.service_url = updates.serviceUrl || null;
    if (updates.username !== undefined) payload.username = updates.username || null;
    if (updates.passwordEncrypted !== undefined) payload.password_encrypted = updates.passwordEncrypted || null;
    if (updates.apiKeyEncrypted !== undefined) payload.api_key_encrypted = updates.apiKeyEncrypted || null;
    if (updates.clientId !== undefined) payload.client_id = updates.clientId || null;
    if (updates.projectId !== undefined) payload.project_id = updates.projectId || null;
    if (updates.notes !== undefined) payload.notes = updates.notes || null;
    if (updates.accessRoles !== undefined) payload.access_roles = updates.accessRoles;
    if (updates.environment !== undefined) payload.environment = updates.environment;
    if (updates.rotationReminderDays !== undefined) payload.rotation_reminder_days = updates.rotationReminderDays;
    if (updates.lastRotatedAt !== undefined) payload.last_rotated_at = updates.lastRotatedAt;
    if (updates.status !== undefined) payload.status = updates.status;

    const res = await apiClient.put(`/crm/credentials_vault/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update credential');
  },

  async deleteCredential(id: string): Promise<void> {
    await this.softDelete('credentials_vault', id);
  },

  // --- Calendar Events CRUD ---
  async createCalendarEvent(event: Omit<CalendarEvent, 'id' | 'createdAt'> & { id?: string }): Promise<CalendarEvent> {
    const payload: any = {
      title: event.title,
      event_type: event.eventType,
      start_time: event.startTime,
      end_time: event.endTime || null,
      location: event.location || null,
      participants: event.participants,
      related_client_id: event.relatedClientId || null,
      related_project_id: event.relatedProjectId || null,
      related_lead_id: event.relatedLeadId || null,
      notes: event.notes || null
    };
    if (event.id) payload.id = event.id;
    const res = await apiClient.post<any>('/crm/calendar_events', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create calendar event');
    return mapCalendarEventFromDb(res.data || { ...payload, id: res.id || event.id, created_at: new Date().toISOString() });
  },

  async deleteCalendarEvent(id: string): Promise<void> {
    await this.softDelete('calendar_events', id);
  },

  // --- Team Profile CRUD ---
  async createProfile(profile: Omit<UserProfile, 'id'> & { id?: string }): Promise<UserProfile> {
    const payload: any = {
      email: profile.email.trim().toLowerCase(),
      full_name: profile.fullName,
      role: profile.role,
      department: profile.department,
      phone: profile.phone || null,
      password_hash: profile.passwordHash || null,
      is_active: profile.isActive !== false,
      permissions: profile.permissions || {},
      avatar_url: profile.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(profile.fullName)}`
    };
    if (profile.id) payload.id = profile.id;
    const res = await apiClient.post<any>('/crm/profiles', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create profile');
    return mapProfileFromDb(res.data || { ...payload, id: res.id || profile.id, created_at: new Date().toISOString() });
  },

  async updateProfile(id: string, updates: Partial<UserProfile>): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.fullName !== undefined) payload.full_name = updates.fullName;
    if (updates.email !== undefined) payload.email = updates.email.trim().toLowerCase();
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.department !== undefined) payload.department = updates.department;
    if (updates.avatarUrl !== undefined) payload.avatar_url = updates.avatarUrl;
    if (updates.phone !== undefined) payload.phone = updates.phone;
    if (updates.passwordHash !== undefined) payload.password_hash = updates.passwordHash;
    if (updates.isActive !== undefined) payload.is_active = updates.isActive;
    if (updates.permissions !== undefined) payload.permissions = updates.permissions;

    const res = await apiClient.put(`/crm/profiles/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update profile');
  },

  async resetStaffPassword(id: string, newPassword: string): Promise<void> {
    const res = await apiClient.put(`/crm/profiles/${id}`, {
      password_hash: newPassword,
      updated_at: new Date().toISOString()
    });
    if (!res.success) throw new Error(res.error || 'Failed to reset staff password');
  },

  async toggleStaffStatus(id: string, isActive: boolean): Promise<void> {
    const res = await apiClient.put(`/crm/profiles/${id}`, {
      is_active: isActive,
      updated_at: new Date().toISOString()
    });
    if (!res.success) throw new Error(res.error || 'Failed to update staff status');
  },

  async updateProfileRole(id: string, role: UserRole): Promise<void> {
    const res = await apiClient.put(`/crm/profiles/${id}`, {
      role,
      updated_at: new Date().toISOString()
    });
    if (!res.success) throw new Error(res.error || 'Failed to update profile role');
  },

  async deleteProfile(id: string): Promise<void> {
    const res = await apiClient.delete(`/crm/profiles/${id}`);
    if (!res.success) throw new Error(res.error || 'Failed to delete profile');
  },

  // --- Notifications ---
  async markNotificationRead(id: string): Promise<void> {
    const res = await apiClient.put(`/crm/notifications/${id}`, { is_read: true });
    if (!res.success) throw new Error(res.error || 'Failed to mark notification read');
  },

  async markAllNotificationsRead(): Promise<void> {
    const res = await apiClient.put('/crm/notifications/all/read', {});
    if (!res.success) {
      throw new Error(res.error || 'Failed to mark all notifications read');
    }
  },

  async createNotification(notif: { id?: string; title: string; message: string; type?: string; userId?: string; link?: string }): Promise<NotificationItem> {
    const payload: any = {
      title: notif.title,
      message: notif.message,
      notification_type: notif.type || 'info',
      user_id: notif.userId || null,
      link: notif.link || null,
      is_read: false
    };
    if (notif.id) payload.id = notif.id;
    const res = await apiClient.post<any>('/crm/notifications', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create notification');
    return mapNotificationFromDb(res.data || { ...payload, id: res.id || notif.id, created_at: new Date().toISOString() });
  },

  // --- Audit Logs ---
  async createAuditLog(log: Omit<AuditLog, 'id' | 'createdAt'> & { id?: string }): Promise<AuditLog> {
    const payload: any = {
      user_name: log.userName,
      user_role: log.userRole,
      action_type: log.actionType,
      entity_type: log.entityType,
      entity_id: log.entityId || null,
      description: log.description,
      before_state: log.beforeState || null,
      after_state: log.afterState || null
    };
    if (log.id) payload.id = log.id;
    const res = await apiClient.post<any>('/crm/audit_logs', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create audit log');
    return mapAuditLogFromDb(res.data || { ...payload, id: res.id || log.id, created_at: new Date().toISOString() });
  },

  // --- Project Issues / Client Tickets ---
  async fetchAllIssues(): Promise<ProjectIssue[]> {
    try {
      const res = await apiClient.get<any>('/crm/project_issues');
      if (res && res.success && Array.isArray(res.data)) {
        return res.data.map(mapIssueFromDb);
      }
    } catch (_) {}
    return [];
  },

  async createIssue(issue: Omit<ProjectIssue, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<ProjectIssue> {
    const payload: any = {
      project_id: issue.projectId,
      project_name: issue.projectName || null,
      client_id: issue.clientId || null,
      client_name: issue.clientName || null,
      ticket_number: issue.ticketNumber,
      title: issue.title,
      description: issue.description,
      issue_type: issue.issueType,
      priority: issue.priority,
      status: issue.status,
      reporter_name: issue.reporterName,
      reporter_email: issue.reporterEmail,
      reporter_phone: issue.reporterPhone || null,
      attachments: issue.attachments || [],
      admin_notes: issue.adminNotes || null,
      resolution_notes: issue.resolutionNotes || null,
      assigned_to: issue.assignedTo || null,
      resolved_at: issue.resolvedAt || null
    };
    if (issue.id) payload.id = issue.id;
    const res = await apiClient.post<any>('/crm/project_issues', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create issue');
    return mapIssueFromDb(res.data || { ...payload, id: res.id || issue.id, created_at: new Date().toISOString() });
  },

  async updateIssue(id: string, updates: Partial<ProjectIssue>): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.issueType !== undefined) payload.issue_type = updates.issueType;
    if (updates.priority !== undefined) payload.priority = updates.priority;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.adminNotes !== undefined) payload.admin_notes = updates.adminNotes;
    if (updates.resolutionNotes !== undefined) payload.resolution_notes = updates.resolutionNotes;
    if (updates.assignedTo !== undefined) payload.assigned_to = updates.assignedTo;
    if (updates.resolvedAt !== undefined) payload.resolved_at = updates.resolvedAt;
    if (updates.attachments !== undefined) payload.attachments = updates.attachments;

    const res = await apiClient.put(`/crm/project_issues/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update issue');
  },

  async deleteIssue(id: string): Promise<void> {
    await this.softDelete('project_issues', id);
  },

  // --- Partners CRUD ---
  async fetchPartners(): Promise<Partner[]> {
    const res = await apiClient.get<any>('/crm/partners');
    if (!res || !res.success || !Array.isArray(res.data)) {
      throw new Error(res?.error || 'Failed to fetch partners from MySQL');
    }
    return res.data.map(mapPartnerFromDb);
  },

  async createPartner(partner: Omit<Partner, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Partner> {
    const payload: any = {
      user_id: partner.userId || null,
      name: partner.name,
      email: partner.email,
      company: partner.company || null,
      phone: partner.phone || null,
      referral_code: partner.referralCode,
      commission_rate: partner.commissionRate || 0.10,
      status: partner.status || 'Active',
      payout_method: partner.payoutMethod || 'UPI',
      payout_details: partner.payoutDetails || {},
      total_earnings: partner.totalEarnings || 0,
      paid_earnings: partner.paidEarnings || 0,
      pending_earnings: partner.pendingEarnings || 0,
      notes: partner.notes || null,
      last_login_at: partner.lastLoginAt || new Date().toISOString(),
      terms_accepted: partner.termsAccepted ? 1 : 0,
      terms_accepted_at: partner.termsAcceptedAt || null,
      terms_version: partner.termsVersion || '1.0',
      is_custom_rate: partner.isCustomRate ? 1 : 0,
      custom_commission_rate: partner.customCommissionRate || null,
      custom_rate_reason: partner.customRateReason || null,
      custom_rate_set_at: partner.customRateSetAt || null,
      custom_rate_set_by: partner.customRateSetBy || null,
      primary_product_focus: partner.primaryProductFocus || null,
      secondary_product_focus: partner.secondaryProductFocus || null,
      sprint_goal: partner.sprintGoal || null
    };
    if (partner.id) payload.id = partner.id;
    const res = await apiClient.post<any>('/crm/partners', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create partner');
    return mapPartnerFromDb(res.data || { ...payload, id: res.id || partner.id, created_at: new Date().toISOString() });
  },

  async updatePartner(id: string, updates: Partial<Partner>): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.email !== undefined) payload.email = updates.email;
    if (updates.company !== undefined) payload.company = updates.company;
    if (updates.phone !== undefined) payload.phone = updates.phone;
    if (updates.commissionRate !== undefined) payload.commission_rate = updates.commissionRate;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.payoutMethod !== undefined) payload.payout_method = updates.payoutMethod;
    if (updates.payoutDetails !== undefined) payload.payout_details = updates.payoutDetails;
    if (updates.totalEarnings !== undefined) payload.total_earnings = updates.totalEarnings;
    if (updates.paidEarnings !== undefined) payload.paid_earnings = updates.paidEarnings;
    if (updates.pendingEarnings !== undefined) payload.pending_earnings = updates.pendingEarnings;
    if (updates.notes !== undefined) payload.notes = updates.notes;
    if (updates.lastLoginAt !== undefined) payload.last_login_at = updates.lastLoginAt;
    if (updates.termsAccepted !== undefined) payload.terms_accepted = updates.termsAccepted ? 1 : 0;
    if (updates.termsAcceptedAt !== undefined) payload.terms_accepted_at = updates.termsAcceptedAt;
    if (updates.termsVersion !== undefined) payload.terms_version = updates.termsVersion;
    if (updates.isCustomRate !== undefined) payload.is_custom_rate = updates.isCustomRate ? 1 : 0;
    if (updates.customCommissionRate !== undefined) payload.custom_commission_rate = updates.customCommissionRate;
    if (updates.customRateReason !== undefined) payload.custom_rate_reason = updates.customRateReason;
    if (updates.customRateSetAt !== undefined) payload.custom_rate_set_at = updates.customRateSetAt;
    if (updates.customRateSetBy !== undefined) payload.custom_rate_set_by = updates.customRateSetBy;
    if (updates.primaryProductFocus !== undefined) payload.primary_product_focus = updates.primaryProductFocus;
    if (updates.secondaryProductFocus !== undefined) payload.secondary_product_focus = updates.secondaryProductFocus;
    if (updates.sprintGoal !== undefined) payload.sprint_goal = updates.sprintGoal;
    if ((updates as any).passwordHash !== undefined) payload.password_hash = (updates as any).passwordHash;

    const endpoint = (isPartnerContext()) ? '/partner/profile' : `/crm/partners/${id}`;
    const res = await apiClient.put(endpoint, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update partner');
  },

  async deletePartner(id: string): Promise<void> {
    await this.softDelete('partners', id);
  },

  // --- Partner Referrals CRUD ---
  async fetchPartnerReferrals(partnerId?: string): Promise<PartnerReferral[]> {
    const endpoint = (isPartnerContext()) ? '/partner/dashboard' : '/crm/partner_referrals';
    const res = await apiClient.get<any>(endpoint);
    if (!res || !res.success) {
      throw new Error(res?.error || 'Failed to fetch partner referrals from MySQL');
    }
    const list = Array.isArray(res.data) ? res.data : (res.data?.referrals || []);
    const filtered = partnerId ? list.filter((r: any) => r.partner_id === partnerId) : list;
    return filtered.map((r: any) => mapPartnerReferralFromDb(r));
  },

  async createPartnerReferral(referral: Omit<PartnerReferral, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<PartnerReferral> {
    const insertPayload: any = {
      partner_id: referral.partnerId,
      lead_id: referral.leadId || null,
      client_id: referral.clientId || null,
      project_id: referral.projectId || null,
      client_name: referral.clientName,
      client_email: referral.clientEmail || null,
      client_phone: referral.clientPhone || null,
      company: referral.company || null,
      city: referral.city || null,
      project_type: referral.projectType || 'AI Automation',
      product_category: referral.productCategory || null,
      budget_range: referral.budgetRange || null,
      sop_stage: referral.sopStage || 'Prospect Identified',
      problem_identified: referral.problemIdentified || null,
      current_process: referral.currentProcess || null,
      deal_value: referral.dealValue || 0,
      total_paid: referral.totalPaid || 0,
      cash_collected_amount: referral.cashCollectedAmount || referral.totalPaid || 0,
      pending_payment: referral.pendingPayment || 0,
      deal_status: referral.dealStatus || 'NEW',
      payment_status: referral.paymentStatus || 'Pending',
      commission_rate: referral.commissionRate || 0.10,
      commission_earned: referral.commissionEarned || 0,
      commission_paid: referral.commissionPaid || 0,
      next_action: referral.nextAction || null,
      next_follow_up_date: referral.nextFollowUpDate || null,
      follow_up_cadence_day: referral.followUpCadenceDay || 1,
      qualification: referral.qualification || null,
      utr_submissions: referral.utrSubmissions || null,
      notes: referral.notes || null
    };
    if (referral.id) insertPayload.id = referral.id;
    const isPartnerMode = isPartnerContext();
    const res = await apiClient.post<any>(isPartnerMode ? '/partner/referrals' : '/crm/partner_referrals', insertPayload);
    if (!res.success) throw new Error(res.error || 'Failed to create partner referral');
    const savedRow = (res as any).referral || res.data || { ...insertPayload, id: res.id, created_at: new Date().toISOString() };
    return mapPartnerReferralFromDb(savedRow);
  },

  async updatePartnerReferral(id: string, updates: Partial<PartnerReferral> & { utrSubmission?: any }): Promise<void> {
    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.leadId !== undefined) payload.lead_id = updates.leadId;
    if (updates.clientId !== undefined) payload.client_id = updates.clientId;
    if (updates.projectId !== undefined) payload.project_id = updates.projectId;
    if (updates.clientName !== undefined) payload.client_name = updates.clientName;
    if (updates.clientEmail !== undefined) payload.client_email = updates.clientEmail;
    if (updates.clientPhone !== undefined) payload.client_phone = updates.clientPhone;
    if (updates.company !== undefined) payload.company = updates.company;
    if (updates.city !== undefined) payload.city = updates.city;
    if (updates.projectType !== undefined) payload.project_type = updates.projectType;
    if (updates.productCategory !== undefined) payload.product_category = updates.productCategory;
    if (updates.budgetRange !== undefined) payload.budget_range = updates.budgetRange;
    if (updates.sopStage !== undefined) payload.sop_stage = updates.sopStage;
    if (updates.problemIdentified !== undefined) payload.problem_identified = updates.problemIdentified;
    if (updates.currentProcess !== undefined) payload.current_process = updates.currentProcess;
    if (updates.dealValue !== undefined) payload.deal_value = updates.dealValue;
    if (updates.totalPaid !== undefined) payload.total_paid = updates.totalPaid;
    if (updates.cashCollectedAmount !== undefined) payload.cash_collected_amount = updates.cashCollectedAmount;
    if (updates.pendingPayment !== undefined) payload.pending_payment = updates.pendingPayment;
    if (updates.dealStatus !== undefined) payload.deal_status = updates.dealStatus;
    if (updates.paymentStatus !== undefined) payload.payment_status = updates.paymentStatus;
    if (updates.commissionRate !== undefined) payload.commission_rate = updates.commissionRate;
    if (updates.commissionEarned !== undefined) payload.commission_earned = updates.commissionEarned;
    if (updates.commissionPaid !== undefined) payload.commission_paid = updates.commissionPaid;
    if (updates.nextAction !== undefined) payload.next_action = updates.nextAction;
    if (updates.nextFollowUpDate !== undefined) payload.next_follow_up_date = updates.nextFollowUpDate;
    if (updates.followUpCadenceDay !== undefined) payload.follow_up_cadence_day = updates.followUpCadenceDay;
    if (updates.qualification !== undefined) payload.qualification = updates.qualification;
    if (updates.demoRequestId !== undefined) payload.demo_request_id = updates.demoRequestId;
    if (updates.demoScheduledAt !== undefined) payload.demo_scheduled_at = updates.demoScheduledAt;
    if (updates.utrSubmissions !== undefined) payload.utr_submissions = updates.utrSubmissions;
    if (updates.utrSubmission !== undefined) payload.utrSubmission = updates.utrSubmission;
    if (updates.notes !== undefined) payload.notes = updates.notes;

    const endpoint = (isPartnerContext())
      ? `/partner/referrals/${id}`
      : `/crm/partner_referrals/${id}`;
    const res = await apiClient.put(endpoint, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update partner referral');
  },

  async deletePartnerReferral(id: string): Promise<void> {
    if (isPartnerContext()) {
      await apiClient.delete(`/partner/referrals/${id}`);
      return;
    }
    await this.softDelete('partner_referrals', id);
  },

  // --- Partner Payouts CRUD ---
  async fetchPartnerPayouts(partnerId?: string): Promise<PartnerPayout[]> {
    const isPartnerMode = isPartnerContext();
    const res = await apiClient.get<any>(isPartnerMode ? '/partner/dashboard' : '/crm/partner_payouts');
    if (!res || !res.success) {
      throw new Error(res?.error || 'Failed to fetch partner payouts from MySQL');
    }
    const list = Array.isArray(res.data) ? res.data : (res.data?.payouts || []);
    const filtered = partnerId ? list.filter((r: any) => (r.partner_id || r.partnerId) === partnerId) : list;
    return filtered.map((p: any) => mapPartnerPayoutFromDb(p));
  },

  async createPartnerPayout(payout: Omit<PartnerPayout, 'id' | 'createdAt'> & { id?: string }): Promise<PartnerPayout> {
    const gross = Number(payout.amount) || 0;
    const tdsRate = payout.tdsRate ?? 0.05;
    const tdsAmount = payout.tdsAmount ?? Math.round(gross * tdsRate);
    const netDisbursed = payout.netDisbursed ?? Math.max(0, gross - tdsAmount);

    const payload: any = {
      partner_id: payout.partnerId,
      amount: gross,
      payout_date: payout.payoutDate,
      payment_method: payout.paymentMethod || 'UPI',
      transaction_ref: payout.transactionRef || null,
      status: payout.status || 'Pending',
      tds_rate: tdsRate,
      tds_amount: tdsAmount,
      net_disbursed: netDisbursed,
      voucher_number: payout.voucherNumber || `VCH-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`,
      utr_number: payout.utrNumber || payout.transactionRef || null,
      pan_tax_id: payout.panTaxId || null,
      notes: payout.notes || null
    };
    if (payout.id) payload.id = payout.id;
    const isPartnerMode = isPartnerContext();
    const res = await apiClient.post<any>(isPartnerMode ? '/partner/payouts' : '/crm/partner_payouts', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create partner payout');
    return mapPartnerPayoutFromDb(res.data || { ...payload, id: res.id || payout.id, created_at: new Date().toISOString() });
  },

  async updatePartnerPayout(id: string, updates: Partial<PartnerPayout>): Promise<void> {
    const payload: Record<string, any> = {};
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.amount !== undefined) payload.amount = updates.amount;
    if (updates.paymentMethod !== undefined) payload.payment_method = updates.paymentMethod;
    if (updates.transactionRef !== undefined) {
      payload.transaction_ref = updates.transactionRef;
      payload.utr_number = updates.utrNumber || updates.transactionRef;
    }
    if (updates.utrNumber !== undefined) payload.utr_number = updates.utrNumber;
    if (updates.voucherNumber !== undefined) payload.voucher_number = updates.voucherNumber;
    if (updates.notes !== undefined) payload.notes = updates.notes;
    if (updates.payoutDate !== undefined) payload.payout_date = updates.payoutDate;

    const res = await apiClient.put(`/crm/partner_payouts/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update partner payout');
  },

  // --- Demo Booking Requests & Gametape Reviews ---
  async createDemoBookingRequest(reqData: Omit<DemoBookingRequest, 'createdAt'>): Promise<DemoBookingRequest> {
    const payload = {
      id: reqData.id,
      partner_id: reqData.partnerId,
      partner_name: reqData.partnerName,
      referral_id: reqData.referralId || null,
      client_name: reqData.clientName,
      company: reqData.company,
      phone: reqData.phone || null,
      city: reqData.city || null,
      product: reqData.product,
      current_process: reqData.currentProcess || null,
      identified_problem: reqData.identifiedProblem || null,
      attendees: reqData.attendees || null,
      slot_preference_1: reqData.slotPreference1 || null,
      slot_preference_2: reqData.slotPreference2 || null,
      status: reqData.status || 'Requested'
    };
    const isPartnerMode = isPartnerContext();
    const res = await apiClient.post<any>(isPartnerMode ? '/partner/demo-requests' : '/crm/demo-booking-requests', payload);
    if (!res.success) throw new Error(res.error || 'Failed to create demo booking request');
    return mapDemoBookingRequestFromDb(res.data || { ...payload, id: res.id || reqData.id, created_at: new Date().toISOString() });
  },

  async updateDemoBookingRequest(id: string, updates: Partial<DemoBookingRequest>): Promise<void> {
    const payload: Record<string, any> = {};
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.confirmedSlot !== undefined) payload.confirmed_slot = updates.confirmedSlot;
    if (updates.meetingLink !== undefined) payload.meeting_link = updates.meetingLink;
    if (updates.assignedTechLead !== undefined) payload.assigned_tech_lead = updates.assignedTechLead;
    if (updates.demoNotes !== undefined) payload.demo_notes = updates.demoNotes;
    if (updates.nextStep !== undefined) payload.next_step = updates.nextStep;
    const res = await apiClient.put(`/crm/demo-booking-requests/${id}`, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update demo booking request');
  },

  async createGametapeReview(review: Omit<PartnerGametapeReview, 'createdAt'>): Promise<PartnerGametapeReview> {
    const payload = {
      id: review.id,
      partner_id: review.partnerId,
      partner_name: review.partnerName,
      prospect_business: review.prospectBusiness,
      call_date: review.callDate,
      reviewer_name: review.reviewerName,
      scores: review.scores,
      overall_notes: review.overallNotes,
      one_improvement_focus: review.oneImprovementFocus
    };
    const res = await apiClient.post<any>('/crm/partner-gametape-reviews', payload);
    if (!res.success) throw new Error(res.error || 'Failed to save Gametape review');
    return mapGametapeReviewFromDb(res.data || { ...payload, id: res.id || review.id, created_at: new Date().toISOString() });
  },

  async updatePartnerEodReport(id: string, updates: Partial<PartnerEodReport>): Promise<void> {
    const payload: Record<string, any> = {};
    if (updates.date !== undefined) payload.date = updates.date;
    if (updates.city !== undefined) payload.city = updates.city || null;
    if (updates.primaryCategory !== undefined) payload.primary_category = updates.primaryCategory;
    if (updates.secondaryCategory !== undefined) payload.secondary_category = updates.secondaryCategory || null;
    if (updates.metrics !== undefined) payload.metrics = updates.metrics;
    if (updates.observations !== undefined) payload.observations = updates.observations;
    if (updates.submittedAt !== undefined) payload.submitted_at = updates.submittedAt;
    if (updates.reviewedByAdmin !== undefined) payload.reviewed_by_admin = updates.reviewedByAdmin ? 1 : 0;
    if (updates.adminFeedback !== undefined) payload.admin_feedback = updates.adminFeedback;
    if (updates.reviewedAt !== undefined) payload.reviewed_at = updates.reviewedAt;
    if (updates.reviewedBy !== undefined) payload.reviewed_by = updates.reviewedBy;

    const isPartnerMode = isPartnerContext();
    const endpoint = isPartnerMode ? `/partner/eod-reports/${id}` : `/crm/partner-eod-reports/${id}`;
    const res = await apiClient.put(endpoint, payload);
    if (!res.success) throw new Error(res.error || 'Failed to update EOD report');
  },

  // --- Public Website Consultation Submission ---
  async submitPublicConsultation(payload: any): Promise<any> {
    return await apiClient.post('/public/consultation', payload);
  },

  // --- Client Portal Scoped Issue Endpoints ---
  async createPortalIssue(token: string, issue: Omit<ProjectIssue, 'id' | 'createdAt' | 'updatedAt'>): Promise<ProjectIssue> {
    const res = await apiClient.post<any>(`/portal/${encodeURIComponent(token.trim())}/issues`, {
      ticketNumber: issue.ticketNumber,
      title: issue.title,
      description: issue.description,
      issueType: issue.issueType,
      priority: issue.priority,
      reporterName: issue.reporterName,
      reporterEmail: issue.reporterEmail,
      reporterPhone: issue.reporterPhone || null,
      attachments: issue.attachments || []
    });
    if (!res.success) throw new Error(res.error || 'Failed to submit portal issue');
    return mapIssueFromDb(res.data || {
      id: res.id,
      project_id: issue.projectId,
      project_name: issue.projectName,
      client_id: issue.clientId,
      client_name: issue.clientName,
      ticket_number: issue.ticketNumber,
      title: issue.title,
      description: issue.description,
      issue_type: issue.issueType,
      priority: issue.priority,
      status: 'REPORTED',
      reporter_name: issue.reporterName,
      reporter_email: issue.reporterEmail,
      attachments: issue.attachments || [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });
  },

  async updatePortalIssueStatus(token: string, issueId: string, status: 'CLOSED' | 'REPORTED', resolutionNotes?: string): Promise<void> {
    const res = await apiClient.put(`/portal/${encodeURIComponent(token.trim())}/issues/${encodeURIComponent(issueId)}`, {
      status,
      resolutionNotes
    });
    if (!res.success) throw new Error(res.error || 'Failed to update portal ticket');
  },

  // --- Client Portal Data & Interactivity ---
  async fetchClientPortalData(token: string): Promise<{
    project: Project;
    client: Client;
    milestones: ProjectMilestone[];
    invoices: Invoice[];
    issues: ProjectIssue[];
    documents: DocumentItem[];
    agreements: Agreement[];
  } | null> {
    try {
      if (!token || !token.trim()) return null;
      const res = await apiClient.get<any>(`/portal/${encodeURIComponent(token.trim())}`);
      if (!res || !res.success || !res.data) return null;
      const d = res.data;
      const mappedClient = mapClientFromDb(d.client);
      const mappedProject = mapProjectFromDb(d.project);
      const rawSigners = (d.agreementSigners || []).map(mapAgreementSignerFromDb);
      const signersMap = new Map<string, AgreementSigner[]>();
      for (const s of rawSigners) {
        const list = signersMap.get(s.agreementId) || [];
        list.push(s);
        signersMap.set(s.agreementId, list);
      }
      return {
        project: mappedProject,
        client: mappedClient,
        milestones: (d.milestones || []).map((m: any) => mapMilestoneFromDb(m)),
        invoices: (d.invoices || []).map((i: any) => mapInvoiceFromDb(i)),
        issues: (d.issues || []).map((iss: any) => mapIssueFromDb(iss)),
        documents: (d.documents || []).map((doc: any) => mapDocumentFromDb(doc, [mappedClient], [mappedProject], [])),
        agreements: (d.agreements || []).map((agr: any) => mapAgreementFromDb(agr, [mappedClient], [mappedProject], [], signersMap))
      };
    } catch (err) {
      console.error('fetchClientPortalData error:', err);
      return null;
    }
  },

  async updateMilestoneInvoiced(id: string, isInvoiced: boolean, invoiceId?: string): Promise<void> {
    const res = await apiClient.put(`/crm/project_milestones/${id}`, {
      is_invoiced: isInvoiced,
      invoice_id: invoiceId || null
    });
    if (!res.success) {
      throw new Error(res.error || 'Failed to update milestone invoice link in MySQL');
    }
  },

  async convertLeadAtomic(leadId: string, payload: Record<string, any>): Promise<{
    alreadyConverted: boolean;
    lead: Lead;
    client: Client;
    project: Project | null;
    milestones: ProjectMilestone[];
    tasks: Task[];
    partnerReferrals: PartnerReferral[];
    agreement: Agreement | null;
    invoice: Invoice | null;
  }> {
    const res = await apiClient.post<any>(`/crm/leads/${leadId}/convert`, payload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to atomically convert lead in MySQL');
    }
    const d = res.data;
    const mappedClient = mapClientFromDb(d.client);
    const mappedMilestones = (d.milestones || []).map(mapMilestoneFromDb);
    const mappedProject = d.project ? mapProjectFromDb(d.project, mappedMilestones) : null;
    const mappedLead = mapLeadFromDb(d.lead, []);
    const mappedTasks = (d.tasks || []).map((t: any) =>
      mapTaskFromDb(t, [mappedClient], mappedProject ? [mappedProject] : [], [mappedLead])
    );
    const mappedRefs = (d.partnerReferrals || []).map((r: any) => mapPartnerReferralFromDb(r, []));
    const mappedAgreement = d.agreement
      ? mapAgreementFromDb(d.agreement, [mappedClient], mappedProject ? [mappedProject] : [], [mappedLead])
      : null;
    const mappedInvoice = d.invoice
      ? mapInvoiceFromDb(d.invoice, mappedProject ? [mappedProject] : [])
      : null;
    return {
      alreadyConverted: Boolean(d.alreadyConverted),
      lead: mappedLead,
      client: mappedClient,
      project: mappedProject,
      milestones: mappedMilestones,
      tasks: mappedTasks,
      partnerReferrals: mappedRefs,
      agreement: mappedAgreement,
      invoice: mappedInvoice
    };
  },

  async invoiceMilestoneAtomic(
    milestoneId: string,
    payload: { isGst?: boolean; invoiceId?: string; invoiceNumber?: string; issueDate?: string; dueDate?: string; notes?: string }
  ): Promise<{ alreadyInvoiced: boolean; invoice: Invoice; milestone: ProjectMilestone }> {
    const res = await apiClient.post<any>(`/crm/milestones/${milestoneId}/invoice`, payload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to generate milestone invoice in MySQL');
    }
    return {
      alreadyInvoiced: Boolean(res.data.alreadyInvoiced),
      invoice: mapInvoiceFromDb(res.data.invoice),
      milestone: mapMilestoneFromDb(res.data.milestone)
    };
  },

  async markInvoicePaidAtomic(
    invoiceId: string,
    payload: { paymentId?: string; paymentDate?: string; paymentMethod?: string; transactionId?: string; notes?: string; updates?: Partial<Invoice> }
  ): Promise<{ alreadyPaid: boolean; invoice: Invoice; payment: Payment | null }> {
    const res = await apiClient.post<any>(`/crm/invoices/${invoiceId}/mark-paid`, payload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to mark invoice as paid in MySQL');
    }
    const mappedInv = mapInvoiceFromDb(res.data.invoice);
    const mappedPay = res.data.payment ? mapPaymentFromDb(res.data.payment, [], [], [mappedInv]) : null;
    return {
      alreadyPaid: Boolean(res.data.alreadyPaid),
      invoice: mappedInv,
      payment: mappedPay
    };
  },

  async verifyPartnerUtrClaim(
    referralId: string,
    payload: { utrId: string; utrNumber: string; amount: number; paymentDate?: string; approve: boolean; paymentId?: string }
  ): Promise<{ referral: PartnerReferral; payment: Payment | null; alreadyProcessed?: boolean }> {
    const res = await apiClient.post<any>(`/crm/partner_referrals/${referralId}/verify-utr`, payload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to verify UTR claim in MySQL');
    }
    return {
      alreadyProcessed: Boolean(res.data.alreadyProcessed),
      referral: mapPartnerReferralFromDb(res.data.referral, []),
      payment: res.data.payment ? mapPaymentFromDb(res.data.payment) : null
    };
  },

  async trackConsultationIntent(payload: {
    leadId?: string;
    channel: 'Calendly' | 'WhatsApp';
    email?: string;
    name?: string;
    company?: string;
    service?: string;
  }): Promise<void> {
    try {
      const body = JSON.stringify(payload);
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon('/api/public/consultation/intent', blob)) return;
      }
      await apiClient.post('/public/consultation/intent', payload);
    } catch (_) {}
  },

  async getCompanySettings(): Promise<any | null> {
    try {
      const res = await apiClient.get<any>('/crm/company-settings');
      return (res as any)?.settings ?? res?.data?.settings ?? null;
    } catch {
      return null;
    }
  },

  async saveCompanySettings(settings: Record<string, any>): Promise<boolean> {
    const res = await apiClient.put<any>('/crm/company-settings', { settings });
    return Boolean(res?.success);
  },

  async batchMutate(
    moduleName: string,
    payload: { ids: string[]; action: 'update' | 'delete'; patch?: Record<string, any> }
  ): Promise<{ success: boolean; count: number; affectedIds: string[]; error?: string }> {
    const res = await apiClient.post<any>(`/crm/${moduleName}/batch`, payload);
    return {
      success: Boolean(res?.success),
      count: Number((res as any)?.count || 0),
      affectedIds: Array.isArray((res as any)?.affectedIds) ? (res as any).affectedIds : [],
      error: (res as any)?.error
    };
  },

  subscribeToChanges(onUpdate: (table: string, payload: any) => void) {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {};
    }

    let sseHealthy = false;
    let sseSource: EventSource | null = null;
    let debounceTimer: number | null = null;
    const FALLBACK_POLL_MS = 45000;
    const CONNECTED_HEARTBEAT_MS = 120000;

    const triggerPoll = (eventType: string, meta?: any) => {
      if (!isWorkspacePollEligible() || inFlightFetchPromise) return;
      lastSyncPollAt = Date.now();
      onUpdate(meta?.tableName || 'mysql_sync', { eventType, ...meta });
    };

    const scheduleDeltaSync = (meta?: any) => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        triggerPoll('SSE_MUTATION', meta);
      }, 900);
    };

    const isStaffRouteWithSession = () => {
      const path = window.location.pathname || '';
      const hasStaff = Boolean(localStorage.getItem('agx_crm_token') || sessionStorage.getItem('agx_crm_token'));
      return hasStaff && (path.startsWith('/admin') || window.location.hash === '#crm' || window.location.hash === '#admin');
    };

    const connectSse = () => {
      if (typeof EventSource === 'undefined' || !isStaffRouteWithSession() || sseSource) return;
      try {
        sseSource = new EventSource('/api/crm/stream', { withCredentials: true });
        sseSource.addEventListener('connected', () => {
          sseHealthy = true;
        });
        sseSource.addEventListener('mutation', (ev: MessageEvent) => {
          try {
            const parsed = JSON.parse(ev.data || '{}');
            scheduleDeltaSync(parsed);
          } catch {
            scheduleDeltaSync({});
          }
        });
        sseSource.onerror = () => {
          sseHealthy = false;
          if (sseSource) {
            sseSource.close();
            sseSource = null;
          }
        };
      } catch {
        sseHealthy = false;
      }
    };

    connectSse();

    const intervalId = window.setInterval(() => {
      if (!sseSource && isStaffRouteWithSession()) {
        connectSse();
      }
      const minElapsed = sseHealthy ? CONNECTED_HEARTBEAT_MS : FALLBACK_POLL_MS;
      if (Date.now() - lastSyncPollAt >= minElapsed) {
        triggerPoll('POLL');
      }
    }, FALLBACK_POLL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (!sseSource && isStaffRouteWithSession()) connectSse();
        if (Date.now() - lastSyncPollAt >= FALLBACK_POLL_MS) {
          triggerPoll('VISIBILITY_SYNC');
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sseSource) {
        sseSource.close();
        sseSource = null;
      }
    };
  }
};

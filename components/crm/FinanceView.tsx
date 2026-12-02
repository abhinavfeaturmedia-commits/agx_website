import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  IndianRupee, TrendingUp, TrendingDown, Plus, Search, FileText,
  CreditCard, CheckCircle2, ArrowUpRight, ArrowDownRight, X,
  PieChart, Shield, Calculator, Download, Edit3, Trash2, Printer,
  Receipt, Building, Briefcase, Filter, Layers, DollarSign,
  AlertCircle, CheckCircle, Clock, Percent, ArrowRight, RefreshCw, Send, Sparkles, Tag,
  MessageSquare, Copy, Upload, Repeat, FileMinus, PlusCircle
} from 'lucide-react';
import {
  Invoice, InvoiceItem, Payment, Expense, InvoiceStatus, PaymentStatus, ExpenseCategory, GstType,
  Quotation, QuotationItem, QuotationStatus, Currency
} from '../../types/crm';
import { useCrmStore, generateUniqueInvoiceNumber, isSettledPaymentStatus } from '../../lib/crmStore';
import {
  getCurrencySymbol,
  convertToBaseInr,
  computeCurrencyBreakdown,
  formatCurrencyAmount,
  isCollectibleInvoice,
  getTodayLocalKey
} from '../../lib/crmHelpers';
import { exportService } from '../../lib/exportService';
import { toast } from '../../lib/toastStore';
import { InvoicePreviewModal } from './InvoicePreviewModal';
import { QuotationPreviewModal } from './QuotationPreviewModal';
import { QuotationModal } from './QuotationModal';
import { analyzeInvoiceDunning, getDunningRadarMetrics, DunningStage } from '../../lib/dunningService';
import { NativeModal } from '../ui/NativeModal';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { CustomSelect } from '../ui/CustomSelect';
import { BatchActionBar } from './BatchActionBar';
import { CsvImportModal } from './CsvImportModal';

interface FinanceViewProps {
  store: ReturnType<typeof useCrmStore>;
  onNavigate: (route: string, entityId?: string) => void;
  initialSelectedId?: string;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Developer Cost',
  'SaaS Tools',
  'Infrastructure/Cloud',
  'Marketing/Ads',
  'Office',
  'Other'
];

export const FinanceView: React.FC<FinanceViewProps> = ({ store, onNavigate, initialSelectedId }) => {
  const {
    invoices, addInvoice, updateInvoice, deleteInvoice,
    payments, recordPayment, updatePayment, deletePayment,
    expenses, addExpense, updateExpense, deleteExpense,
    partners, partnerPayouts,
    quotations, addQuotation, updateQuotation, deleteQuotation, convertQuotationToInvoice,
    totalQuotedValue, acceptedQuotationsCount, pendingQuotationsCount, quotationConversionRate,
    clients, leads, projects, partnerReferrals, totalRevenue, revenueCurrencyBreakdown, outstandingCurrencyBreakdown,
    companySettings, directExpensesTotal, partnerPayoutsTotal, totalExpenses, netProfit, profitMargin,
    outstandingInvoicesTotal, currentUser, canAccessFinance,
    canPerformAction, batchMutateRecords
  } = store;

  const [activeTab, setActiveTab] = useState<'Overview' | 'Quotations' | 'Invoices' | 'Payments' | 'Expenses' | 'Profit & Loss'>('Overview');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [selectedExpenseIds, setSelectedExpenseIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClientFilter, setSelectedClientFilter] = useState<string>('All');
  const [selectedInvoiceStatus, setSelectedInvoiceStatus] = useState<string>('All');
  const [selectedInvoiceTypeFilter, setSelectedInvoiceTypeFilter] = useState<'All' | 'GST' | 'Non-GST'>('All');
  const [dunningStageFilter, setDunningStageFilter] = useState<'ALL' | 'UPCOMING_3_DAYS' | 'DUE_TODAY' | 'OVERDUE_3_DAYS' | 'CRITICAL_OVERDUE_7_DAYS'>('ALL');
  const dunningRadar = useMemo(() => getDunningRadarMetrics(invoices, clients), [invoices, clients]);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('All');
  const [selectedExpenseCategory, setSelectedExpenseCategory] = useState<string>('All');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('All');

  // Quotation Filter States
  const [selectedQuotationStatus, setSelectedQuotationStatus] = useState<string>('All');
  const [selectedQuotationTarget, setSelectedQuotationTarget] = useState<'All' | 'Client' | 'Lead'>('All');

  // Modals
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  // Quotation Modals & State
  const [isQuotationModalOpen, setIsQuotationModalOpen] = useState(false);
  const [previewQuotation, setPreviewQuotation] = useState<Quotation | null>(null);
  const [editingQuotation, setEditingQuotation] = useState<Quotation | null>(null);
  const [quotationToDelete, setQuotationToDelete] = useState<Quotation | null>(null);

  // Edit & Delete states
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [creditNoteSource, setCreditNoteSource] = useState<Invoice | null>(null);
  const [creditNoteAmount, setCreditNoteAmount] = useState<number>(0);
  const [creditNoteReason, setCreditNoteReason] = useState<string>('Billing Adjustment / Scope Reduction');
  const [isExpenseCsvImportOpen, setIsExpenseCsvImportOpen] = useState(false);
  const [invoiceToDelete, setInvoiceToDelete] = useState<Invoice | null>(null);
  const [paymentToDelete, setPaymentToDelete] = useState<Payment | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);

  // Auto-open invoice or quotation if navigated with ID or quick create
  useEffect(() => {
    if (initialSelectedId === 'new') {
      setActiveTab('Invoices');
      setIsInvoiceModalOpen(true);
      onNavigate('finance', undefined);
    } else if (initialSelectedId === 'new-payment') {
      const firstUnpaid = invoices.find(i => i.status !== 'Paid') || invoices[0];
      const rem = firstUnpaid ? Math.max(0, (firstUnpaid.total || 0) - (firstUnpaid.paidAmount || 0)) : 15000;
      setActiveTab('Payments');
      setNewPayment({
        invoiceId: firstUnpaid?.id || '',
        clientId: firstUnpaid?.clientId || clients[0]?.id || '',
        clientName: firstUnpaid?.clientName || clients[0]?.company || '',
        projectId: firstUnpaid?.projectId || projects[0]?.id || '',
        projectName: firstUnpaid?.projectName || projects[0]?.name || '',
        amount: rem || firstUnpaid?.total || 15000,
        paymentDate: new Date().toISOString().split('T')[0],
        paymentMethod: 'Bank Wire',
        transactionId: `TXN-${Math.floor(100000 + Math.random() * 900000)}`,
        status: 'Paid',
        notes: firstUnpaid ? `Settlement for invoice ${firstUnpaid.invoiceNumber}` : 'Payment received.'
      });
      setIsPaymentModalOpen(true);
      onNavigate('finance', undefined);
    } else if (initialSelectedId === 'new-quotation') {
      setActiveTab('Quotations');
      setIsQuotationModalOpen(true);
      onNavigate('finance', undefined);
    } else if (initialSelectedId?.startsWith('quote:') || initialSelectedId?.startsWith('QT-')) {
      const qTarget = initialSelectedId.replace('quote:', '');
      const qMatch = quotations.find(q => q.id === qTarget || q.quotationNumber === qTarget);
      if (qMatch) {
        setActiveTab('Quotations');
        setPreviewQuotation(qMatch);
        onNavigate('finance', undefined);
      }
    } else if (initialSelectedId) {
      const invMatch = invoices.find(i => i.id === initialSelectedId);
      if (invMatch) {
        setActiveTab('Invoices');
        setEditingInvoice(invMatch);
        onNavigate('finance', undefined);
      }
    }
  }, [initialSelectedId, quotations, invoices, onNavigate]);

  // New Invoice Form State (Supports Multiple Line Items)
  const [newInvoice, setNewInvoice] = useState({
    invoiceNumber: generateUniqueInvoiceNumber(invoices),
    currency: 'INR' as Currency,
    quotationId: undefined as string | undefined,
    quotationNumber: undefined as string | undefined,
    discountAmount: 0,
    clientId: clients[0]?.id || '',
    clientName: clients[0]?.company || '',
    projectId: projects[0]?.id || '',
    projectName: projects[0]?.name || '',
    issueDate: getTodayLocalKey(),
    dueDate: getTodayLocalKey(new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)),
    items: [
      {
        description: 'AI Automation & Core Integration Sprint',
        quantity: 1,
        unitPrice: 15000,
        total: 15000,
        hsnSac: companySettings?.hsnDefault || '998313',
      }
    ] as InvoiceItem[],
    isGst: true,
    gstType: 'IGST' as GstType,
    taxRate: companySettings?.defaultTaxRate ?? 18,
    clientGstin: clients[0]?.gstTaxId || '',
    hsnSacCode: companySettings?.hsnDefault || '998313',
    status: 'Sent' as InvoiceStatus,
    isRecurring: false,
    recurringInterval: 'Monthly' as 'Monthly' | 'Quarterly' | 'Yearly',
    nextRecurringDate: '',
    notes: 'Payment due within 15 days of invoice date.'
  });

  // New Payment Form State
  const [newPayment, setNewPayment] = useState({
    invoiceId: invoices[0]?.id || '',
    clientId: clients[0]?.id || '',
    clientName: clients[0]?.company || '',
    projectId: projects[0]?.id || '',
    projectName: projects[0]?.name || '',
    amount: 15000,
    paymentDate: new Date().toISOString().split('T')[0],
    paymentMethod: 'Bank Wire',
    transactionId: `TXN-${Math.floor(100000 + Math.random() * 900000)}`,
    status: 'Paid' as PaymentStatus,
    notes: 'Received in full.'
  });

  // New Expense Form State
  const [newExpense, setNewExpense] = useState({
    category: 'Developer Cost' as ExpenseCategory,
    amount: 5000,
    expenseDate: new Date().toISOString().split('T')[0],
    vendor: 'Engineering Contractor',
    description: 'Specialized LLM Finetuning & Vector Sync Sprint',
    paymentMethod: 'Bank Transfer',
    projectId: projects[0]?.id || '',
    projectName: projects[0]?.name || '',
    approvedBy: currentUser?.fullName || 'Abhinav',
    status: 'Approved' as const
  });

  // Computed Financial Metrics (Currency-Normalized to Base INR + Accurate Attribution)
  const fxRates = companySettings?.fxRates;
  const grossInvoicedBreakdown = useMemo(() => {
    return computeCurrencyBreakdown(
      invoices.filter(isCollectibleInvoice),
      (inv) => inv.currency || 'INR',
      (inv) => inv.total || 0,
      fxRates
    );
  }, [invoices, fxRates]);
  const grossInvoiced = grossInvoicedBreakdown.baseInrTotal;

  const pendingReceivables = outstandingInvoicesTotal;

  // Category-wise Direct Expense Breakdown (excludes partner commission payouts so ratios sum to 100%)
  const expenseCategoryTotals = useMemo(() => {
    const map: Record<string, number> = {
      'Developer Cost': 0,
      'SaaS Tools': 0,
      'Infrastructure/Cloud': 0,
      'Marketing/Ads': 0,
      'Office': 0,
      'Other': 0
    };
    expenses
      .filter(e => !(e.description || '').startsWith('Partner Commission Payout'))
      .forEach(e => {
        const cat = map[e.category] !== undefined ? e.category : 'Other';
        map[cat] = (map[cat] || 0) + (e.amount || 0);
      });
    return map;
  }, [expenses]);

  // Project-wise Profitability Breakdown
  const projectProfitability = useMemo(() => {
    return projects.map(p => {
      const projInvoices = invoices.filter(i => (i.projectId === p.id || i.projectName === p.name) && isCollectibleInvoice(i));
      const projPayments = payments.filter(pay => (pay.projectId === p.id || pay.projectName === p.name) && isSettledPaymentStatus(pay.status));
      const projExpenses = expenses.filter(e => (e.projectId === p.id || e.projectName === p.name) && !(e.description || '').startsWith('Partner Commission Payout'));
      const projReferrals = (partnerReferrals || []).filter(r => r.projectId === p.id || (r.clientId && r.clientId === p.clientId));

      const billed = projInvoices.reduce((s, i) => s + convertToBaseInr(i.total || 0, i.currency, fxRates), 0) || p.projectValue || 0;
      const revenue = projPayments.reduce((s, pay) => {
        const cur = pay.currency || invoices.find(inv => inv.id === pay.invoiceId)?.currency || 'INR';
        return s + convertToBaseInr(pay.amount || 0, cur, fxRates);
      }, 0) || p.receivedAmount || 0;
      const directExpense = projExpenses.reduce((s, e) => s + (e.amount || 0), 0);
      const partnerCommission = projReferrals.reduce((s, r) => s + (r.commissionEarned || (r.dealValue * (r.commissionRate || 0.10))), 0);
      const totalCost = directExpense + partnerCommission;
      const net = revenue - totalCost;
      const margin = revenue > 0 ? Math.round((net / revenue) * 100) : (billed > 0 ? Math.round(((billed - totalCost) / billed) * 100) : 0);

      return {
        id: p.id,
        name: p.name,
        clientName: p.clientName,
        serviceType: p.serviceType,
        billed,
        revenue,
        directExpense,
        partnerCommission,
        net,
        margin
      };
    });
  }, [projects, invoices, payments, expenses, partnerReferrals, fxRates]);

  // Filtered Invoices
  const filteredInvoices = useMemo(() => {
    return invoices.filter(inv => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        (inv.projectName && inv.projectName.toLowerCase().includes(q));

      const matchesStatus = selectedInvoiceStatus === 'All' || inv.status === selectedInvoiceStatus;
      const matchesClient = selectedClientFilter === 'All' || inv.clientName === selectedClientFilter || inv.clientId === selectedClientFilter;
      const matchesType = selectedInvoiceTypeFilter === 'All' ||
        (selectedInvoiceTypeFilter === 'GST' && inv.isGst !== false) ||
        (selectedInvoiceTypeFilter === 'Non-GST' && inv.isGst === false);

      const matchesDunning = dunningStageFilter === 'ALL' || analyzeInvoiceDunning(inv).stage === dunningStageFilter;

      return matchesSearch && matchesStatus && matchesClient && matchesType && matchesDunning;
    });
  }, [invoices, searchQuery, selectedInvoiceStatus, selectedClientFilter, selectedInvoiceTypeFilter, dunningStageFilter]);

  // Filtered Quotations
  const filteredQuotations = useMemo(() => {
    return quotations.filter(q => {
      const query = searchQuery.toLowerCase().trim();
      const matchesSearch = !query ||
        (q.quotationNumber || '').toLowerCase().includes(query) ||
        (q.recipientName || '').toLowerCase().includes(query) ||
        (q.clientName || '').toLowerCase().includes(query) ||
        (q.companyName && q.companyName.toLowerCase().includes(query)) ||
        (q.serviceTitle && q.serviceTitle.toLowerCase().includes(query));

      const matchesStatus = selectedQuotationStatus === 'All' || q.status === selectedQuotationStatus;
      const targetNorm = (q.targetType || (q.leadId && !q.clientId ? 'Lead' : 'Client')).toLowerCase();
      const matchesTarget = selectedQuotationTarget === 'All' ||
        (selectedQuotationTarget === 'Client' && targetNorm === 'client') ||
        (selectedQuotationTarget === 'Lead' && targetNorm === 'lead');

      return matchesSearch && matchesStatus && matchesTarget;
    });
  }, [quotations, searchQuery, selectedQuotationStatus, selectedQuotationTarget]);

  // Filtered Payments
  const filteredPayments = useMemo(() => {
    return payments.filter(pay => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q ||
        (pay.transactionId && pay.transactionId.toLowerCase().includes(q)) ||
        pay.clientName.toLowerCase().includes(q) ||
        (pay.projectName && pay.projectName.toLowerCase().includes(q)) ||
        pay.paymentMethod.toLowerCase().includes(q);

      const matchesMethod = selectedPaymentMethod === 'All' || pay.paymentMethod === selectedPaymentMethod;
      const matchesClient = selectedClientFilter === 'All' || pay.clientName === selectedClientFilter || pay.clientId === selectedClientFilter;

      return matchesSearch && matchesMethod && matchesClient;
    });
  }, [payments, searchQuery, selectedPaymentMethod, selectedClientFilter]);

  // Filtered Expenses
  const filteredExpenses = useMemo(() => {
    return expenses.filter(exp => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q ||
        exp.description.toLowerCase().includes(q) ||
        (exp.vendor && exp.vendor.toLowerCase().includes(q)) ||
        (exp.projectName && exp.projectName.toLowerCase().includes(q));

      const matchesCategory = selectedExpenseCategory === 'All' || exp.category === selectedExpenseCategory;
      const matchesProject = selectedProjectFilter === 'All' || exp.projectId === selectedProjectFilter;

      return matchesSearch && matchesCategory && matchesProject;
    });
  }, [expenses, searchQuery, selectedExpenseCategory, selectedProjectFilter]);

  if (!canAccessFinance) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20 bg-white rounded-3xl p-8 border border-gray-100 shadow-sm">
        <Shield size={48} className="text-amber-500 mx-auto mb-4" />
        <h3 className="text-xl font-bold text-gray-900">Restricted Access (RBAC)</h3>
        <p className="text-xs text-gray-500 mt-2">
          Your current role (<strong>{currentUser?.role}</strong>) does not have financial visibility permissions. Switch to Super Admin, Admin, or Accountant to view.
        </p>
      </div>
    );
  }

  // Quotation Handlers
  const handleConvertQuotation = async (quotationOrId: Quotation | string) => {
    const qId = typeof quotationOrId === 'string' ? quotationOrId : quotationOrId.id;
    const targetQ = typeof quotationOrId === 'string' ? quotations.find(q => q.id === qId) : quotationOrId;
    try {
      const createdInvoice = await convertQuotationToInvoice(qId);
      toast.success('Quotation Converted', `Quotation ${targetQ?.quotationNumber || ''} successfully converted to Invoice ${createdInvoice.invoiceNumber}`);
      setActiveTab('Invoices');
      setPreviewInvoice(createdInvoice);
    } catch (err: any) {
      toast.error('Conversion Failed', err.message || 'Unable to convert quotation');
    }
  };

  const handleUpdateQuotationStatus = (quotationId: string, status: QuotationStatus) => {
    updateQuotation(quotationId, { status });
    toast.success('Quotation Updated', `Status changed to ${status}`);
    if (previewQuotation && previewQuotation.id === quotationId) {
      setPreviewQuotation({ ...previewQuotation, status });
    }
  };

  const computeNextCycleDate = (baseDateStr: string, interval: 'Monthly' | 'Quarterly' | 'Yearly' = 'Monthly') => {
    const base = baseDateStr ? new Date(`${baseDateStr.slice(0, 10)}T00:00:00`) : new Date();
    const safe = Number.isNaN(base.getTime()) ? new Date() : base;
    const months = interval === 'Yearly' ? 12 : interval === 'Quarterly' ? 3 : 1;
    safe.setMonth(safe.getMonth() + months);
    return getTodayLocalKey(safe);
  };

  // Invoice Handlers
  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    const cl = clients.find(c => c.id === newInvoice.clientId);
    const pr = projects.find(p => p.id === newInvoice.projectId);
    const normalizedItems: InvoiceItem[] = (newInvoice.items || []).map(it => {
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitPrice = Math.max(0, Number(it.unitPrice) || 0);
      return {
        description: it.description || 'Service Deliverable',
        quantity: qty,
        unitPrice,
        total: Math.round(qty * unitPrice),
        hsnSac: newInvoice.isGst ? (it.hsnSac || newInvoice.hsnSacCode || '998313') : undefined,
      };
    });
    const subtotal = normalizedItems.reduce((s, it) => s + it.total, 0);
    const discount = Math.max(0, Number(newInvoice.discountAmount) || 0);
    const taxableAmount = Math.max(0, subtotal - discount);
    const isGst = newInvoice.isGst;
    const taxRate = isGst ? (newInvoice.taxRate ?? 18) : 0;
    const tax = isGst ? Math.round(taxableAmount * (taxRate / 100)) : 0;
    const total = taxableAmount + tax;
    const gstType = newInvoice.gstType || 'IGST';
    const cgst = isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0;
    const sgst = isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0;
    const igst = isGst && gstType === 'IGST' ? tax : 0;
    const nextCycle = newInvoice.isRecurring
      ? (newInvoice.nextRecurringDate || computeNextCycleDate(newInvoice.issueDate, newInvoice.recurringInterval))
      : undefined;

    addInvoice({
      invoiceNumber: newInvoice.invoiceNumber,
      currency: newInvoice.currency || 'INR',
      quotationId: newInvoice.quotationId,
      quotationNumber: newInvoice.quotationNumber,
      clientId: newInvoice.clientId,
      clientName: cl ? cl.company : newInvoice.clientName,
      projectId: newInvoice.projectId,
      projectName: pr ? pr.name : newInvoice.projectName,
      issueDate: newInvoice.issueDate,
      dueDate: newInvoice.dueDate,
      items: normalizedItems,
      subtotal,
      discountAmount: discount,
      isGst,
      gstType: isGst ? gstType : undefined,
      taxRate,
      tax,
      cgst,
      sgst,
      igst,
      clientGstin: newInvoice.clientGstin || cl?.gstTaxId || undefined,
      hsnSacCode: isGst ? (newInvoice.hsnSacCode || '998313') : undefined,
      total,
      paidAmount: 0,
      status: newInvoice.status,
      isRecurring: Boolean(newInvoice.isRecurring),
      recurringInterval: newInvoice.isRecurring ? newInvoice.recurringInterval : undefined,
      nextRecurringDate: nextCycle,
      documentKind: 'Invoice',
      notes: newInvoice.notes
    });
    setIsInvoiceModalOpen(false);
    toast.success('Invoice Created', `${newInvoice.invoiceNumber} issued as ${isGst ? 'GST Tax Invoice' : 'Non-GST Commercial Invoice'}`);
  };

  const handleGenerateNextRecurring = (inv: Invoice) => {
    const issueDate = inv.nextRecurringDate || getTodayLocalKey();
    const issueObj = new Date(`${issueDate}T00:00:00`);
    const dueObj = Number.isNaN(issueObj.getTime()) ? new Date(Date.now() + 15 * 86400000) : new Date(issueObj.getTime() + 15 * 86400000);
    const interval = inv.recurringInterval || 'Monthly';
    const nextInvoiceNumber = generateUniqueInvoiceNumber(invoices);

    addInvoice({
      invoiceNumber: nextInvoiceNumber,
      currency: inv.currency || 'INR',
      clientId: inv.clientId,
      clientName: inv.clientName,
      projectId: inv.projectId,
      projectName: inv.projectName,
      issueDate,
      dueDate: getTodayLocalKey(dueObj),
      items: inv.items || [],
      subtotal: inv.subtotal,
      discountAmount: inv.discountAmount || 0,
      isGst: inv.isGst,
      gstType: inv.gstType,
      taxRate: inv.taxRate,
      tax: inv.tax,
      cgst: inv.cgst,
      sgst: inv.sgst,
      igst: inv.igst,
      clientGstin: inv.clientGstin,
      hsnSacCode: inv.hsnSacCode,
      total: inv.total,
      paidAmount: 0,
      status: 'Sent',
      isRecurring: false,
      parentRecurringId: inv.id,
      documentKind: 'Invoice',
      notes: `Recurring (${interval}) cycle generated from ${inv.invoiceNumber}`
    });
    updateInvoice(inv.id, { nextRecurringDate: computeNextCycleDate(issueDate, interval) });
    toast.success('Next Recurring Invoice Created', `${nextInvoiceNumber} generated for ${inv.clientName}`);
  };

  const handleIssueCreditNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!creditNoteSource) return;
    const creditTotal = Math.max(0, Number(creditNoteAmount) || 0);
    if (creditTotal <= 0) {
      toast.error('Invalid Amount', 'Credit Note amount must be greater than zero.');
      return;
    }
    const isGst = creditNoteSource.isGst !== false;
    const taxRate = isGst ? (creditNoteSource.taxRate ?? 18) : 0;
    const taxable = isGst && taxRate > 0 ? Math.round(creditTotal / (1 + taxRate / 100)) : creditTotal;
    const tax = creditTotal - taxable;
    const gstType = creditNoteSource.gstType || 'IGST';
    const cnNumber = `CN-${creditNoteSource.invoiceNumber.replace(/^INV-?/i, '')}`;

    addInvoice({
      invoiceNumber: cnNumber,
      currency: creditNoteSource.currency || 'INR',
      clientId: creditNoteSource.clientId,
      clientName: creditNoteSource.clientName,
      projectId: creditNoteSource.projectId,
      projectName: creditNoteSource.projectName,
      issueDate: getTodayLocalKey(),
      dueDate: getTodayLocalKey(),
      items: [
        {
          description: `Credit Note / Adjustment against ${creditNoteSource.invoiceNumber}: ${creditNoteReason}`,
          quantity: 1,
          unitPrice: taxable,
          total: taxable,
          hsnSac: creditNoteSource.hsnSacCode
        }
      ],
      subtotal: taxable,
      isGst,
      gstType: isGst ? gstType : undefined,
      taxRate,
      tax,
      cgst: isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0,
      sgst: isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0,
      igst: isGst && gstType === 'IGST' ? tax : 0,
      clientGstin: creditNoteSource.clientGstin,
      hsnSacCode: creditNoteSource.hsnSacCode,
      total: creditTotal,
      paidAmount: creditTotal,
      status: 'Paid',
      documentKind: 'Credit Note',
      creditNoteForInvoiceId: creditNoteSource.id,
      notes: `Credit Note issued against ${creditNoteSource.invoiceNumber}. Reason: ${creditNoteReason}`
    });
    setCreditNoteSource(null);
    toast.success('Credit Note Issued', `${cnNumber} recorded for ${creditNoteSource.clientName}`);
  };

  const handleCopyRemittanceReminder = (inv: Invoice, fallbackMsg: string) => {
    const remAmount = Math.max(0, (inv.total || 0) - (inv.paidAmount || 0)) || inv.total || 0;
    const upi = companySettings?.upiId ? `\nUPI ID: ${companySettings.upiId}` : '';
    const bankParts = [companySettings?.bankName, companySettings?.accountNumber, companySettings?.ifsc].filter(Boolean);
    const bank = bankParts.length > 0 ? `\nBank: ${bankParts.join(' • ')}` : '';
    const msg = `${fallbackMsg}\nInvoice: ${inv.invoiceNumber} | Due: ${inv.dueDate} | Amount Due: ${formatCurrencyAmount(remAmount, inv.currency)}${upi}${bank}`;
    navigator.clipboard?.writeText(msg);
    const nextLog = [
      ...(inv.reminderHistory || []),
      { sentAt: new Date().toISOString(), channel: 'Manual / Copy', note: 'Copied payment & remittance instructions' }
    ];
    updateInvoice(inv.id, { reminderHistory: nextLog });
    toast.success('Remittance Reminder Copied', `Copied reminder for ${inv.invoiceNumber} and logged timestamp.`);
  };

  const handleSaveEditInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvoice) return;
    const hasItems = Array.isArray(editingInvoice.items) && editingInvoice.items.length > 0;
    const normalizedItems: InvoiceItem[] = hasItems
      ? editingInvoice.items.map(it => {
          const qty = Math.max(1, Number(it.quantity) || 1);
          const unitPrice = Math.max(0, Number(it.unitPrice) || 0);
          return { ...it, quantity: qty, unitPrice, total: Math.round(qty * unitPrice) };
        })
      : [{ description: 'Commercial Services', quantity: 1, unitPrice: Number(editingInvoice.subtotal) || 0, total: Number(editingInvoice.subtotal) || 0 }];

    const subtotal = hasItems
      ? normalizedItems.reduce((s, it) => s + it.total, 0)
      : (Number(editingInvoice.subtotal) || 0);
    const discount = Math.max(0, Number(editingInvoice.discountAmount || 0));
    const taxableAmount = Math.max(0, subtotal - discount);
    const isGst = editingInvoice.isGst !== false;
    const taxRate = isGst ? (editingInvoice.taxRate ?? 18) : 0;
    const tax = isGst ? Math.round(taxableAmount * (taxRate / 100)) : 0;
    const total = taxableAmount + tax;
    const gstType = editingInvoice.gstType || 'IGST';
    const cgst = isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0;
    const sgst = isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0;
    const igst = isGst && gstType === 'IGST' ? tax : 0;

    const updated: Invoice = {
      ...editingInvoice,
      items: normalizedItems,
      subtotal,
      isGst,
      gstType: isGst ? gstType : undefined,
      taxRate,
      tax,
      cgst,
      sgst,
      igst,
      total
    };

    updateInvoice(editingInvoice.id, updated);
    setEditingInvoice(null);
    toast.success('Invoice Updated', `${editingInvoice.invoiceNumber} saved successfully`);
  };

  const handleDownloadInvoicePdf = (inv: Invoice) => {
    setPreviewInvoice(inv);
  };

  const handleOpenRecordPaymentForInvoice = (inv: Invoice) => {
    const remaining = Math.max(0, (inv.total || 0) - (inv.paidAmount || 0));
    const proj = projects.find(p => p.id === inv.projectId);
    setNewPayment({
      invoiceId: inv.id,
      clientId: inv.clientId,
      clientName: inv.clientName,
      projectId: inv.projectId || '',
      projectName: inv.projectName || proj?.name || '',
      amount: remaining > 0 ? remaining : inv.total,
      paymentDate: new Date().toISOString().split('T')[0],
      paymentMethod: 'Bank Wire',
      transactionId: `TXN-${Math.floor(100000 + Math.random() * 900000)}`,
      status: 'Paid',
      notes: `Settlement for invoice ${inv.invoiceNumber}`
    });
    setIsPaymentModalOpen(true);
  };

  // Payment Handlers
  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const cl = clients.find(c => c.id === newPayment.clientId);
    const pr = projects.find(p => p.id === newPayment.projectId);

    recordPayment({
      invoiceId: newPayment.invoiceId,
      clientId: newPayment.clientId,
      clientName: cl ? cl.company : newPayment.clientName,
      projectId: newPayment.projectId,
      projectName: pr ? pr.name : newPayment.projectName,
      amount: newPayment.amount,
      paymentDate: newPayment.paymentDate,
      paymentMethod: newPayment.paymentMethod,
      transactionId: newPayment.transactionId,
      status: newPayment.status,
      notes: newPayment.notes
    });
    setIsPaymentModalOpen(false);
    toast.success('Payment Logged', `₹${newPayment.amount.toLocaleString('en-IN')} received from ${cl ? cl.company : newPayment.clientName}`);
  };

  // Expense Handlers
  const handleCreateExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const pr = newExpense.projectId ? projects.find(p => p.id === newExpense.projectId) : undefined;

    addExpense({
      ...newExpense,
      projectName: newExpense.projectId ? (pr ? pr.name : newExpense.projectName) : 'Agency Overhead'
    });
    setIsExpenseModalOpen(false);
    toast.success('Expense Recorded', `₹${newExpense.amount.toLocaleString('en-IN')} added under ${newExpense.category}`);
  };

  const handleSaveEditPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayment) return;
    const cl = clients.find(c => c.id === editingPayment.clientId);
    const pr = projects.find(p => p.id === editingPayment.projectId);
    updatePayment(editingPayment.id, {
      ...editingPayment,
      clientName: cl ? cl.company : editingPayment.clientName,
      projectName: pr ? pr.name : editingPayment.projectName,
      amount: Number(editingPayment.amount) || 0
    });
    setEditingPayment(null);
    toast.success('Payment Updated', `Transaction ${editingPayment.transactionId || editingPayment.id.slice(0, 6)} updated.`);
  };

  const handleSaveEditExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExpense) return;
    const pr = editingExpense.projectId ? projects.find(p => p.id === editingExpense.projectId) : undefined;
    updateExpense(editingExpense.id, {
      ...editingExpense,
      projectName: editingExpense.projectId ? (pr ? pr.name : editingExpense.projectName) : 'Agency Overhead',
      amount: Number(editingExpense.amount) || 0
    });
    setEditingExpense(null);
    toast.success('Expense Updated', `${editingExpense.description} saved.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight flex items-center gap-2">
            Finance, Ledger & Commercials
          </h2>
          <p className="text-xs text-gray-500">
            Real-time revenue attribution, GST compliance, invoice generation, expense tracking, and P&L.
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <button
            onClick={() => setIsExpenseModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus size={14} /> Record Expense
          </button>
          <button
            type="button"
            onClick={() => {
              const firstUnpaid = invoices.find(i => i.status !== 'Paid') || invoices[0];
              const rem = firstUnpaid ? Math.max(0, (firstUnpaid.total || 0) - (firstUnpaid.paidAmount || 0)) : 15000;
              setNewPayment({
                invoiceId: firstUnpaid?.id || '',
                clientId: firstUnpaid?.clientId || clients[0]?.id || '',
                clientName: firstUnpaid?.clientName || clients[0]?.company || '',
                projectId: firstUnpaid?.projectId || projects[0]?.id || '',
                projectName: firstUnpaid?.projectName || projects[0]?.name || '',
                amount: rem || firstUnpaid?.total || 15000,
                paymentDate: new Date().toISOString().split('T')[0],
                paymentMethod: 'Bank Wire',
                transactionId: `TXN-${Math.floor(100000 + Math.random() * 900000)}`,
                status: 'Paid',
                notes: firstUnpaid ? `Settlement for invoice ${firstUnpaid.invoiceNumber}` : 'Received in full.'
              });
              setIsPaymentModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
          >
            <Plus size={14} /> Record Payment
          </button>
          <button
            onClick={() => { setEditingQuotation(null); setIsQuotationModalOpen(true); }}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
          >
            <Plus size={14} /> Create Quotation
          </button>
          <button
            onClick={() => {
              setNewInvoice(prev => ({
                ...prev,
                invoiceNumber: generateUniqueInvoiceNumber(invoices)
              }));
              setIsInvoiceModalOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-bold text-xs flex items-center gap-1.5 shadow-md transition-colors cursor-pointer"
          >
            <Plus size={15} /> Create Invoice
          </button>
        </div>
      </div>

      {/* Row 1: KPI Metrics with Double-Bezel Architecture */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Total Invoiced (Gross INR Eq.)</span>
              <span className="text-2xl font-black text-gray-900 mt-1 block tabular-nums" title={grossInvoicedBreakdown.breakdownLabel}>
                ₹{grossInvoiced.toLocaleString('en-IN')}
              </span>
              <span className="text-xs text-indigo-600 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <FileText size={13} /> {invoices.filter(isCollectibleInvoice).length} Active Invoices
              </span>
              {grossInvoicedBreakdown.hasMixedCurrencies && (
                <span className="text-[10px] text-gray-500 font-medium block mt-0.5 truncate max-w-[200px]" title={grossInvoicedBreakdown.breakdownLabel}>
                  {grossInvoicedBreakdown.breakdownLabel}
                </span>
              )}
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shadow-xs">
              <FileText size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Collected Revenue (Inflow)</span>
              <span className="text-2xl font-black text-emerald-600 mt-1 block tabular-nums" title={revenueCurrencyBreakdown.breakdownLabel}>
                ₹{totalRevenue.toLocaleString('en-IN')}
              </span>
              <span className="text-xs text-emerald-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <TrendingUp size={13} /> {payments.filter(p => isSettledPaymentStatus(p.status)).length} Transactions Settled
              </span>
              {revenueCurrencyBreakdown.hasMixedCurrencies && (
                <span className="text-[10px] text-gray-500 font-medium block mt-0.5 truncate max-w-[200px]" title={revenueCurrencyBreakdown.breakdownLabel}>
                  {revenueCurrencyBreakdown.breakdownLabel}
                </span>
              )}
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-xs">
              <CreditCard size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Operating Expenses (Direct)</span>
              <span className="text-2xl font-black text-rose-600 mt-1 block tabular-nums">
                ₹{directExpensesTotal.toLocaleString('en-IN')}
              </span>
              <span className="text-xs text-rose-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <TrendingDown size={13} /> {expenses.length} Expense Logs{partnerPayoutsTotal > 0 ? ` + ₹${partnerPayoutsTotal.toLocaleString('en-IN')} Partner Payouts` : ''}
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold shadow-xs">
              <TrendingDown size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner bg-gradient-to-br from-[#0E131F] to-[#080B12] text-white p-5 flex items-start justify-between relative overflow-hidden">
            <div className="relative z-10">
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Net Operating Profit</span>
              <span className="text-2xl font-black text-sharp-lime mt-1 block tabular-nums text-[#CCFF00]">
                ₹{netProfit.toLocaleString('en-IN')}
              </span>
              <span className="text-xs text-emerald-400 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <Percent size={13} /> {profitMargin}% Profit Margin
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/10 text-[#CCFF00] flex items-center justify-center relative z-10 font-bold shadow-xs">
              <Calculator size={18} />
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Tabs Navigation */}
      <div className="flex items-center gap-1 bg-white p-1 rounded-2xl border border-gray-100 w-fit text-xs overflow-x-auto max-w-full">
        {(['Overview', 'Quotations', 'Invoices', 'Payments', 'Expenses', 'Profit & Loss'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === tab ? 'bg-black text-white shadow-xs' : 'text-gray-500 hover:text-black'
            }`}
          >
            <span>{tab}</span>
            {tab === 'Quotations' && quotations.length > 0 && (
              <span className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded-full ${
                activeTab === tab ? 'bg-[#CCFF00] text-black' : 'bg-indigo-50 text-indigo-700'
              }`}>
                {quotations.length}
              </span>
            )}
            {tab === 'Invoices' && invoices.length > 0 && (
              <span className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded-full ${
                activeTab === tab ? 'bg-[#CCFF00] text-black' : 'bg-gray-100 text-gray-700'
              }`}>
                {invoices.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Row 3: Tab Contents */}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'Overview' && (
        <div className="space-y-6">
          {/* Dual-Stream Cash Flow Bar */}
          <div className="double-bezel-outer card-tactile">
            <div className="double-bezel-inner p-6 space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 flex items-center gap-2">
                    Operating Cash Flow Ratio
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      Live Attribution
                    </span>
                  </h3>
                  <p className="text-xs text-gray-400">Attributed capital inflow vs total outflows (Operating Expenses + Partner Payouts)</p>
                </div>
                <div className="flex items-center gap-4 text-xs tabular-nums flex-wrap">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    Inflow: ₹{totalRevenue.toLocaleString('en-IN')} ({totalRevenue + totalExpenses > 0 ? Math.round((totalRevenue / (totalRevenue + totalExpenses)) * 100) : 100}%)
                  </div>
                  <div className="flex items-center gap-1.5 font-bold text-rose-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                    Total Outflow: ₹{totalExpenses.toLocaleString('en-IN')} ({totalRevenue + totalExpenses > 0 ? Math.round((totalExpenses / (totalRevenue + totalExpenses)) * 100) : 0}%)
                  </div>
                </div>
              </div>

              {/* Progress split track */}
              <div className="relative h-4 rounded-full bg-gray-100 overflow-hidden flex shadow-inner">
                <div
                  style={{ width: `${totalRevenue + totalExpenses > 0 ? (totalRevenue / (totalRevenue + totalExpenses)) * 100 : 100}%` }}
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                />
                <div
                  style={{ width: `${totalRevenue + totalExpenses > 0 ? (totalExpenses / (totalRevenue + totalExpenses)) * 100 : 0}%` }}
                  className="h-full bg-gradient-to-r from-rose-400 to-rose-600 transition-all duration-500"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1">
                <span>Total Capital Volume: <strong className="text-gray-900 tabular-nums">₹{(totalRevenue + totalExpenses).toLocaleString('en-IN')}</strong></span>
                <span className="font-bold text-gray-900">Net Retained Margin: <span className="text-emerald-600 tabular-nums">₹{netProfit.toLocaleString('en-IN')} ({profitMargin}%)</span></span>
              </div>
            </div>
          </div>

          {/* Automated Receivables Dunning Overview Card */}
          {dunningRadar.hasActionableItems && (
            <div className="double-bezel-outer card-tactile">
              <div className="double-bezel-inner p-5 bg-gradient-to-r from-slate-900 via-gray-900 to-black text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[#CCFF00]/10 border border-[#CCFF00]/30 flex items-center justify-center text-[#CCFF00] shrink-0">
                    <Clock size={20} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-widest text-white/50">Collections & Follow-Up Radar</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#CCFF00]/15 text-[#CCFF00] font-bold text-[9px] font-mono border border-[#CCFF00]/30">
                        {dunningRadar.items.length} Unpaid Receivables
                      </span>
                    </div>
                    <div className="text-sm font-bold text-white mt-1">
                      Overdue at Risk: <strong className="text-rose-400 font-mono text-base">₹{dunningRadar.totalOverdueAmount.toLocaleString('en-IN')}</strong> &bull; Total Outstanding: <strong className="text-[#CCFF00] font-mono">₹{dunningRadar.totalOutstanding.toLocaleString('en-IN')}</strong>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-xs font-mono">
                    <span className="px-2 py-1 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[10px] font-bold">
                      {dunningRadar.upcoming.length} Due Soon
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-orange-500/10 text-orange-400 border border-orange-500/20 text-[10px] font-bold">
                      {dunningRadar.dueToday.length} Due Today
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20 text-[10px] font-bold">
                      {dunningRadar.overdue3.length + dunningRadar.critical7.length} Overdue
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      setActiveTab('Invoices');
                      if (dunningRadar.overdue3.length + dunningRadar.critical7.length > 0) {
                        setDunningStageFilter('OVERDUE_3_DAYS');
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black text-xs font-black uppercase tracking-wider transition-all cursor-pointer shadow-md shadow-[#CCFF00]/10 flex items-center gap-1"
                  >
                    <span>Manage Collections</span>
                    <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Recent Invoices */}
            <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-base text-gray-900">Recent Invoices</h3>
                <button onClick={() => setActiveTab('Invoices')} className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer">
                  View All ({invoices.length})
                </button>
              </div>
              <div className="space-y-3 text-xs">
                {invoices.slice(0, 4).map((inv) => (
                  <div key={inv.id} className="p-3.5 rounded-2xl bg-gray-50 flex items-center justify-between hover:bg-gray-100/80 transition-colors">
                    <div>
                      <div className="font-bold text-gray-900 flex items-center gap-1.5">
                        <span>{inv.invoiceNumber} • {inv.clientName}</span>
                        <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold ${
                          inv.isGst !== false ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'
                        }`}>
                          {inv.isGst !== false ? `GST ${inv.taxRate || 18}%` : 'Non-GST'}
                        </span>
                      </div>
                      <div className="text-[10px] text-gray-400">Due {inv.dueDate} • Total: ₹{inv.total.toLocaleString('en-IN')}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        inv.status === 'Paid' ? 'bg-emerald-100 text-emerald-800' :
                        inv.status === 'Overdue' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {inv.status}
                      </span>
                      {inv.status !== 'Paid' && (
                        <button
                          onClick={() => handleOpenRecordPaymentForInvoice(inv)}
                          className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] rounded-lg cursor-pointer"
                          title="Record Payment"
                        >
                          Collect
                        </button>
                      )}
                      <button
                        onClick={() => handleDownloadInvoicePdf(inv)}
                        className="p-1.5 bg-white hover:bg-gray-100 text-gray-700 rounded-lg border border-gray-200 cursor-pointer"
                        title="Download PDF"
                      >
                        <Printer size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Payments Inflow */}
            <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-base text-gray-900">Recent Payment Inflows</h3>
                <button onClick={() => setActiveTab('Payments')} className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer">
                  View All ({payments.length})
                </button>
              </div>
              <div className="space-y-3 text-xs">
                {payments.slice(0, 4).map((pay) => (
                  <div key={pay.id} className="p-3.5 rounded-2xl bg-emerald-50/50 border border-emerald-100/50 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-emerald-950">₹{pay.amount.toLocaleString('en-IN')} from {pay.clientName}</div>
                      <div className="text-[10px] text-emerald-700">{pay.paymentMethod} • Ref: {pay.transactionId || 'N/A'}</div>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                      {pay.paymentDate}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Expense Category Breakdown Cards */}
          <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base text-gray-900">Direct Operating Expense Allocation</h3>
              <span className="text-xs font-bold text-rose-600">Direct Spend: ₹{directExpensesTotal.toLocaleString('en-IN')}{partnerPayoutsTotal > 0 ? ` • Outflow w/ Payouts: ₹${totalExpenses.toLocaleString('en-IN')}` : ''}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {EXPENSE_CATEGORIES.map(cat => {
                const catTotal = expenseCategoryTotals[cat] || 0;
                const catPct = directExpensesTotal > 0 ? Math.round((catTotal / directExpensesTotal) * 100) : 0;

                return (
                  <div key={cat} className="bg-gray-50 p-4 rounded-2xl border border-gray-100">
                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">{cat}</span>
                    <strong className="text-base font-extrabold text-gray-900 block mt-1">₹{catTotal.toLocaleString('en-IN')}</strong>
                    <span className="text-[10px] text-gray-500 font-semibold block mt-1">{catPct}% of direct spend</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB: QUOTATIONS */}
      {activeTab === 'Quotations' && (
        <div className="space-y-6">
          {/* Row of 4 KPI Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="double-bezel-outer card-tactile">
              <div className="double-bezel-inner p-5 flex items-start justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Total Quoted Pipeline</span>
                  <span className="text-2xl font-black text-gray-900 mt-1 block tabular-nums">
                    ₹{totalQuotedValue.toLocaleString('en-IN')}
                  </span>
                  <span className="text-xs text-indigo-600 font-bold flex items-center gap-1 mt-1 tabular-nums">
                    <FileText size={13} /> {quotations.length} Active Quotes
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shadow-xs">
                  <Tag size={18} />
                </div>
              </div>
            </div>

            <div className="double-bezel-outer card-tactile">
              <div className="double-bezel-inner p-5 flex items-start justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Accepted & Won</span>
                  <span className="text-2xl font-black text-emerald-600 mt-1 block tabular-nums">
                    {acceptedQuotationsCount} Quotes Won
                  </span>
                  <span className="text-xs text-emerald-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                    <CheckCircle2 size={13} /> {quotations.filter(q => q.status === 'Converted').length} Converted to Invoices
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-xs">
                  <CheckCircle size={18} />
                </div>
              </div>
            </div>

            <div className="double-bezel-outer card-tactile">
              <div className="double-bezel-inner p-5 flex items-start justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Pending / Under Review</span>
                  <span className="text-2xl font-black text-amber-600 mt-1 block tabular-nums">
                    {pendingQuotationsCount} In Negotiation
                  </span>
                  <span className="text-xs text-amber-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                    <Clock size={13} /> {quotations.filter(q => q.status === 'Sent').length} Sent to Clients
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold shadow-xs">
                  <Clock size={18} />
                </div>
              </div>
            </div>

            <div className="double-bezel-outer card-tactile">
              <div className="double-bezel-inner bg-gradient-to-br from-[#0E131F] to-[#080B12] text-white p-5 flex items-start justify-between relative overflow-hidden">
                <div className="relative z-10">
                  <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Proposal Win Rate</span>
                  <span className="text-2xl font-black text-[#CCFF00] mt-1 block tabular-nums">
                    {quotationConversionRate}% Conversion
                  </span>
                  <span className="text-xs text-emerald-400 font-bold flex items-center gap-1 mt-1 tabular-nums">
                    <TrendingUp size={13} /> Commercial Conversion
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-white/10 text-[#CCFF00] flex items-center justify-center relative z-10 font-bold shadow-xs">
                  <Sparkles size={18} />
                </div>
              </div>
            </div>
          </div>

          {/* Quotations Main Table Card */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden space-y-3 p-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pb-3 border-b border-gray-100">
              <div className="relative w-full sm:w-80">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search quote #, client, lead, service..."
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-xs outline-none focus:border-black"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                <div className="w-48">
                  <CustomSelect
                    ariaLabel="Filter quotation target"
                    value={selectedQuotationTarget}
                    onChange={(val) => setSelectedQuotationTarget(val as any)}
                    options={[
                      { value: 'All', label: 'All Targets (Clients & Leads)' },
                      { value: 'Client', label: 'Client Accounts Only' },
                      { value: 'Lead', label: 'Pipeline Leads Only' }
                    ]}
                  />
                </div>

                <div className="w-44">
                  <CustomSelect
                    ariaLabel="Filter quotation status"
                    value={selectedQuotationStatus}
                    onChange={(val) => setSelectedQuotationStatus(val)}
                    options={[
                      { value: 'All', label: 'All Statuses' },
                      { value: 'Draft', label: 'Draft' },
                      { value: 'Sent', label: 'Sent' },
                      { value: 'Accepted', label: 'Accepted' },
                      { value: 'Declined', label: 'Declined' },
                      { value: 'Converted', label: 'Converted to Invoice' }
                    ]}
                  />
                </div>

                <button
                  onClick={() => exportService.exportToCsv('agx_quotations', filteredQuotations.map(q => ({
                    QuotationNo: q.quotationNumber,
                    TargetType: q.targetType,
                    Recipient: q.recipientName,
                    Company: q.companyName || 'N/A',
                    Service: q.serviceTitle,
                    IssueDate: q.issueDate,
                    ValidUntil: q.validUntil,
                    SubtotalINR: q.subtotal,
                    DiscountINR: q.discountAmount || 0,
                    TaxINR: q.tax,
                    TotalINR: q.total,
                    Status: q.status
                  })))}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
                >
                  <Download size={13} /> Export CSV
                </button>

                <button
                  onClick={() => { setEditingQuotation(null); setIsQuotationModalOpen(true); }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black text-white hover:bg-gray-800 text-xs font-bold cursor-pointer transition-colors shadow-xs"
                >
                  <Plus size={14} className="text-[#CCFF00]" /> New Quotation
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4">Quotation #</th>
                    <th className="py-3.5 px-3">Target & Counterparty</th>
                    <th className="py-3.5 px-3">Service Scope</th>
                    <th className="py-3.5 px-3">Validity</th>
                    <th className="py-3.5 px-3">Subtotal</th>
                    <th className="py-3.5 px-3">Tax</th>
                    <th className="py-3.5 px-3">Total Value</th>
                    <th className="py-3.5 px-3">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {filteredQuotations.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-gray-400 text-xs">
                        No quotations found matching the search criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredQuotations.map((quote) => {
                      const validityDate = new Date(quote.validUntil);
                      const isExpired = quote.status !== 'Converted' && quote.status !== 'Accepted' && validityDate < new Date();
                      const daysLeft = Math.ceil((validityDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));

                      return (
                        <tr key={quote.id} className="hover:bg-gray-50/80 transition-colors">
                          <td className="py-3.5 px-4">
                            <span
                              onClick={() => setPreviewQuotation(quote)}
                              className="font-extrabold text-gray-900 hover:text-indigo-600 cursor-pointer block"
                            >
                              {quote.quotationNumber}
                            </span>
                            <span className="text-[10px] text-gray-400">Issued: {quote.issueDate}</span>
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-gray-900">{quote.companyName || quote.recipientName}</span>
                              <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-md ${
                                quote.targetType === 'Client' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}>
                                {quote.targetType}
                              </span>
                            </div>
                            <div className="text-[10px] text-gray-400">Attn: {quote.recipientName}</div>
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-semibold text-gray-900 max-w-xs truncate">{quote.serviceTitle}</div>
                            <div className="text-[10px] text-gray-400">{quote.items.length} line {quote.items.length === 1 ? 'item' : 'items'}</div>
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="text-gray-700 font-medium">{quote.validUntil}</div>
                            {isExpired ? (
                              <span className="text-[9px] font-bold text-rose-600 block">Expired</span>
                            ) : quote.status !== 'Converted' ? (
                              <span className="text-[9px] font-medium text-gray-400 block">{daysLeft} days left</span>
                            ) : null}
                          </td>
                          <td className="py-3.5 px-3 text-gray-600">
                            <div>₹{quote.subtotal.toLocaleString('en-IN')}</div>
                            {quote.discountAmount ? (
                              <div className="text-[10px] text-emerald-600">-₹{quote.discountAmount.toLocaleString('en-IN')} disc.</div>
                            ) : null}
                          </td>
                          <td className="py-3.5 px-3 text-gray-600 font-medium">
                            {quote.tax > 0 ? `₹${quote.tax.toLocaleString('en-IN')} (${quote.taxRate}%)` : '0% Tax'}
                          </td>
                          <td className="py-3.5 px-3 font-extrabold text-gray-900">
                            ₹{quote.total.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-3">
                            <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                              quote.status === 'Accepted' ? 'bg-emerald-100 text-emerald-800' :
                              quote.status === 'Converted' ? 'bg-indigo-100 text-indigo-800' :
                              quote.status === 'Declined' ? 'bg-rose-100 text-rose-800' :
                              quote.status === 'Sent' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-700'
                            }`}>
                              {quote.status === 'Converted' ? 'Converted ✓' : quote.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {quote.status !== 'Converted' && (
                                <button
                                  onClick={() => handleConvertQuotation(quote)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                                  title="Convert directly to Invoice"
                                >
                                  <RefreshCw size={11} /> Convert to Invoice
                                </button>
                              )}
                              <button
                                onClick={() => setPreviewQuotation(quote)}
                                className="px-2.5 py-1 rounded-lg bg-black hover:bg-gray-800 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <Printer size={11} /> PDF
                              </button>
                              <button
                                onClick={() => { setEditingQuotation(quote); setIsQuotationModalOpen(true); }}
                                className="p-1 text-gray-400 hover:text-black rounded cursor-pointer"
                                title="Edit Quotation"
                              >
                                <Edit3 size={13} />
                              </button>
                              <button
                                onClick={() => setQuotationToDelete(quote)}
                                className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                                title="Delete Quotation"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INVOICES */}
      {activeTab === 'Invoices' && (
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden space-y-3 p-4">
          {/* Automated Payment Dunning Radar Control Strip */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-gray-900 via-slate-900 to-black text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-md mb-2">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-[#CCFF00] shrink-0">
                <Clock size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-white/50">Receivables Dunning Radar</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#CCFF00]/10 text-[#CCFF00] font-bold text-[9px] border border-[#CCFF00]/20 font-mono">
                    Deterministic Engine
                  </span>
                </div>
                <h4 className="text-xs sm:text-sm font-bold text-white mt-0.5">
                  Outstanding: <strong className="text-[#CCFF00]">₹{dunningRadar.totalOutstanding.toLocaleString('en-IN')}</strong> &bull; Overdue at Risk: <strong className="text-rose-400">₹{dunningRadar.totalOverdueAmount.toLocaleString('en-IN')}</strong>
                </h4>
              </div>
            </div>

            {/* Dunning Stage Quick Filter Buttons */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setDunningStageFilter(dunningStageFilter === 'UPCOMING_3_DAYS' ? 'ALL' : 'UPCOMING_3_DAYS')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                  dunningStageFilter === 'UPCOMING_3_DAYS'
                    ? 'bg-amber-400 text-black border-amber-400'
                    : 'bg-white/5 hover:bg-white/10 text-amber-300 border-amber-400/20'
                }`}
              >
                Due in 3d ({dunningRadar.upcoming.length})
              </button>
              <button
                onClick={() => setDunningStageFilter(dunningStageFilter === 'DUE_TODAY' ? 'ALL' : 'DUE_TODAY')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                  dunningStageFilter === 'DUE_TODAY'
                    ? 'bg-orange-400 text-black border-orange-400'
                    : 'bg-white/5 hover:bg-white/10 text-orange-300 border-orange-400/20'
                }`}
              >
                Due Today ({dunningRadar.dueToday.length})
              </button>
              <button
                onClick={() => setDunningStageFilter(dunningStageFilter === 'OVERDUE_3_DAYS' ? 'ALL' : 'OVERDUE_3_DAYS')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                  dunningStageFilter === 'OVERDUE_3_DAYS'
                    ? 'bg-rose-500 text-white border-rose-500'
                    : 'bg-white/5 hover:bg-white/10 text-rose-300 border-rose-400/20'
                }`}
              >
                Overdue 1-6d ({dunningRadar.overdue3.length})
              </button>
              <button
                onClick={() => setDunningStageFilter(dunningStageFilter === 'CRITICAL_OVERDUE_7_DAYS' ? 'ALL' : 'CRITICAL_OVERDUE_7_DAYS')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                  dunningStageFilter === 'CRITICAL_OVERDUE_7_DAYS'
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white/5 hover:bg-white/10 text-red-400 border-red-500/30'
                }`}
              >
                Critical 7d+ ({dunningRadar.critical7.length})
              </button>
              {dunningStageFilter !== 'ALL' && (
                <button
                  onClick={() => setDunningStageFilter('ALL')}
                  className="px-2 py-1 rounded-lg text-[10px] font-bold bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pb-3 border-b border-gray-100">
            <div className="relative w-full sm:w-80">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoice number, client..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-xs outline-none focus:border-black"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              <CustomSelect
                value={selectedClientFilter}
                onChange={(val) => setSelectedClientFilter(val)}
                ariaLabel="Filter invoices by client"
                className="w-full sm:w-auto min-w-[155px]"
                triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                options={[
                  { value: 'All', label: 'All Clients' },
                  ...clients.map(c => ({ value: c.id, label: c.company || c.name }))
                ]}
              />

              <CustomSelect
                value={selectedInvoiceTypeFilter}
                onChange={(val) => setSelectedInvoiceTypeFilter(val as any)}
                ariaLabel="Filter invoices by tax type"
                className="w-full sm:w-auto min-w-[175px]"
                triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                options={[
                  { value: 'All', label: 'All Types (GST & Non-GST)' },
                  { value: 'GST', label: 'GST Tax Invoices Only' },
                  { value: 'Non-GST', label: 'Non-GST Invoices Only' },
                ]}
              />

              <CustomSelect
                value={selectedInvoiceStatus}
                onChange={(val) => setSelectedInvoiceStatus(val)}
                ariaLabel="Filter invoices by status"
                className="w-full sm:w-auto min-w-[130px]"
                triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                options={[
                  { value: 'All', label: 'All Statuses' },
                  { value: 'Sent', label: 'Sent' },
                  { value: 'Paid', label: 'Paid' },
                  { value: 'Draft', label: 'Draft' },
                  { value: 'Overdue', label: 'Overdue' },
                  { value: 'Cancelled', label: 'Cancelled' },
                ]}
              />

              <button
                onClick={() => exportService.exportToCsv('agx_invoices', filteredInvoices.map(i => ({
                  InvoiceNo: i.invoiceNumber,
                  Type: i.isGst !== false ? `GST (${i.gstType || 'IGST'})` : 'Non-GST',
                  QuotationRef: i.quotationNumber || 'Direct',
                  Client: i.clientName,
                  Project: i.projectName || 'Internal',
                  IssueDate: i.issueDate,
                  DueDate: i.dueDate,
                  SubtotalINR: i.subtotal,
                  DiscountINR: i.discountAmount || 0,
                  TaxINR: i.tax,
                  TotalINR: i.total,
                  Status: i.status
                })))}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <Download size={13} /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  exportService.exportGstr1Csv(filteredInvoices);
                  toast.success('GSTR-1 Exported', 'Sales register CSV downloaded for tax filing.');
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
              >
                <Download size={13} /> GSTR-1 CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  exportService.exportTds194hCsv(
                    partnerPayouts.map(po => {
                      const matchedPartner = partners.find(pr => pr.id === po.partnerId);
                      return {
                        ...po,
                        partnerName: po.partnerName || matchedPartner?.name || 'Partner',
                        payoutMethod: po.paymentMethod || matchedPartner?.payoutMethod || 'UPI',
                        utrNumber: po.transactionRef,
                        panTaxId: matchedPartner?.payoutDetails?.panTaxId
                      };
                    })
                  );
                  toast.success('TDS 194H Exported', 'Commission TDS register downloaded.');
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
              >
                <Download size={13} /> TDS 194H CSV
              </button>
            </div>
          </div>

          <div className="responsive-table overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3.5 pl-4 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all invoices"
                      checked={filteredInvoices.length > 0 && selectedInvoiceIds.length === filteredInvoices.length}
                      onChange={(e) => setSelectedInvoiceIds(e.target.checked ? filteredInvoices.map(i => i.id) : [])}
                      className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                    />
                  </th>
                  <th className="py-3.5 px-4">Invoice #</th>
                  <th className="py-3.5 px-3">Client & Project</th>
                  <th className="py-3.5 px-3">Invoice Type</th>
                  <th className="py-3.5 px-3">Due Date</th>
                  <th className="py-3.5 px-3">Subtotal</th>
                  <th className="py-3.5 px-3">Tax / GST</th>
                  <th className="py-3.5 px-3">Grand Total</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-gray-400 text-xs">
                      No invoices found matching the search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const matchedClient = clients.find(c => c.id === inv.clientId || c.company === inv.clientName);
                    const dunning = analyzeInvoiceDunning(inv, matchedClient?.phone, matchedClient?.email);
                    return (
                      <tr key={inv.id} className="hover:bg-gray-50/80 transition-colors">
                        <td className="py-3.5 pl-4" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Select invoice ${inv.invoiceNumber}`}
                            checked={selectedInvoiceIds.includes(inv.id)}
                            onChange={(e) => setSelectedInvoiceIds(prev => e.target.checked ? [...prev, inv.id] : prev.filter(id => id !== inv.id))}
                            className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                          />
                        </td>
                        <td className="py-3.5 px-4 font-extrabold text-gray-900">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{inv.invoiceNumber}</span>
                            {inv.documentKind === 'Credit Note' && (
                              <span className="text-[9px] font-extrabold text-amber-800 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded">
                                Credit Note
                              </span>
                            )}
                            {inv.isRecurring && (
                              <span
                                className="text-[9px] font-extrabold text-violet-700 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded inline-flex items-center gap-0.5"
                                title={inv.nextRecurringDate ? `Next cycle: ${inv.nextRecurringDate}` : 'Recurring invoice'}
                              >
                                <Repeat size={9} /> {inv.recurringInterval || 'Monthly'}
                              </span>
                            )}
                            {inv.reminderHistory && inv.reminderHistory.length > 0 && (
                              <span
                                className="text-[9px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded"
                                title={`Last logged: ${new Date(inv.reminderHistory[inv.reminderHistory.length - 1].sentAt).toLocaleString()}`}
                              >
                                {inv.reminderHistory.length} Reminder{inv.reminderHistory.length > 1 ? 's' : ''}
                              </span>
                            )}
                            {inv.quotationNumber && (
                              <button
                                type="button"
                                onClick={() => {
                                  const q = quotations.find(quote => quote.id === inv.quotationId || quote.quotationNumber === inv.quotationNumber);
                                  if (q) setPreviewQuotation(q);
                                }}
                                className="text-[9px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded cursor-pointer hover:bg-indigo-100 flex items-center gap-0.5"
                                title="View linked quotation"
                              >
                                <Tag size={9} /> Quote {inv.quotationNumber}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <button
                            type="button"
                            onClick={() => inv.clientId && onNavigate('clients', inv.clientId)}
                            className="font-bold text-gray-900 hover:text-indigo-600 cursor-pointer text-left"
                          >
                            {inv.clientName}
                          </button>
                          <div className="text-[10px] text-gray-400">{inv.projectName || 'Service Engagement'}</div>
                        </td>
                        <td className="py-3.5 px-3">
                          <span className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 ${
                            inv.isGst !== false
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-gray-100 text-gray-700 border border-gray-200'
                          }`}>
                            {inv.isGst !== false ? `GST ${inv.taxRate || 18}% (${inv.gstType || 'IGST'})` : 'Non-GST'}
                          </span>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="text-gray-700 font-medium text-xs">{inv.dueDate}</div>
                          {inv.status !== 'Paid' && isCollectibleInvoice(inv) && (
                            <div className="mt-1">
                              <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold ${dunning.badgeColor}`}>
                                {dunning.stageLabel}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-gray-600 tabular-nums">
                          <div>{formatCurrencyAmount(inv.subtotal || 0, inv.currency)}</div>
                          {inv.discountAmount ? (
                            <div className="text-[10px] text-emerald-600">-{formatCurrencyAmount(inv.discountAmount, inv.currency)} disc.</div>
                          ) : null}
                        </td>
                        <td className="py-3.5 px-3 font-semibold text-gray-700 tabular-nums">
                          {inv.isGst !== false ? formatCurrencyAmount(inv.tax || 0, inv.currency) : `${getCurrencySymbol(inv.currency)}0 (Exempt)`}
                        </td>
                        <td className="py-3.5 px-3 font-extrabold text-gray-900 tabular-nums">{formatCurrencyAmount(inv.total || 0, inv.currency)}</td>
                        <td className="py-3.5 px-3">
                          <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                            inv.status === 'Paid' ? 'bg-emerald-100 text-emerald-800' :
                            inv.status === 'Cancelled' ? 'bg-gray-200 text-gray-700' :
                            inv.status === 'Overdue' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {inv.status !== 'Paid' && isCollectibleInvoice(inv) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenRecordPaymentForInvoice(inv)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] cursor-pointer"
                                >
                                  Collect
                                </button>
                                <a
                                  href={dunning.whatsappUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors shadow-xs"
                                  title={`Send WhatsApp Reminder (${dunning.stageLabel})`}
                                >
                                  <MessageSquare size={11} /> WA
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyRemittanceReminder(inv, dunning.whatsappMessage)}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                                  title={`Copy Payment & Remittance Reminder (${dunning.stageLabel})`}
                                >
                                  <Copy size={11} /> Copy Msg
                                </button>
                              </>
                            )}
                            {inv.isRecurring && inv.documentKind !== 'Credit Note' && (
                              <button
                                type="button"
                                onClick={() => handleGenerateNextRecurring(inv)}
                                className="px-2 py-1 rounded-lg bg-violet-100 hover:bg-violet-200 text-violet-800 font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                                title="Generate next recurring invoice now"
                              >
                                <Repeat size={11} /> Run Next
                              </button>
                            )}
                            {inv.documentKind !== 'Credit Note' && inv.status !== 'Cancelled' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCreditNoteSource(inv);
                                  setCreditNoteAmount(inv.total || 0);
                                  setCreditNoteReason('Billing Adjustment / Scope Reduction');
                                }}
                                className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                                title="Issue Credit Note"
                              >
                                <FileMinus size={11} /> Credit Note
                              </button>
                            )}
                            <button
                              onClick={() => handleDownloadInvoicePdf(inv)}
                              className="px-2.5 py-1 rounded-lg bg-black hover:bg-gray-800 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Printer size={11} /> PDF
                            </button>
                            <button
                              onClick={() => setEditingInvoice(inv)}
                              className="p-1 text-gray-400 hover:text-black rounded cursor-pointer"
                              title="Edit Invoice"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              onClick={() => setInvoiceToDelete(inv)}
                              className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                              title="Delete Invoice"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PAYMENTS */}
      {activeTab === 'Payments' && (
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden space-y-3 p-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pb-3 border-b border-gray-100">
            <div className="relative w-full sm:w-80">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search transaction ref, client..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-xs outline-none focus:border-black"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              <CustomSelect
                value={selectedClientFilter}
                onChange={(val) => setSelectedClientFilter(val)}
                ariaLabel="Filter payments by client"
                className="w-full sm:w-auto min-w-[155px]"
                triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                options={[
                  { value: 'All', label: 'All Clients' },
                  ...clients.map(c => ({ value: c.id, label: c.company || c.name }))
                ]}
              />

              <CustomSelect
                value={selectedPaymentMethod}
                onChange={(val) => setSelectedPaymentMethod(val)}
                ariaLabel="Filter payments by method"
                className="w-full sm:w-auto min-w-[140px]"
                triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                options={[
                  { value: 'All', label: 'All Methods' },
                  { value: 'Bank Wire', label: 'Bank Wire' },
                  { value: 'Stripe', label: 'Stripe' },
                  { value: 'UPI', label: 'UPI' },
                  { value: 'PayPal', label: 'PayPal' },
                ]}
              />

              <button
                onClick={() => exportService.exportToCsv('agx_payments', filteredPayments.map(p => ({
                  TxnID: p.transactionId,
                  Client: p.clientName,
                  Date: p.paymentDate,
                  Method: p.paymentMethod,
                  AmountINR: p.amount,
                  Status: p.status
                })))}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <Download size={13} /> Export CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Transaction Ref</th>
                  <th className="py-3.5 px-3">Client Account</th>
                  <th className="py-3.5 px-3">Payment Date</th>
                  <th className="py-3.5 px-3">Method</th>
                  <th className="py-3.5 px-3">Settled Amount</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-gray-400 text-xs">
                      No payment transactions found.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-gray-900">{p.transactionId || 'N/A'}</td>
                      <td className="py-3.5 px-3 font-semibold text-gray-900">{p.clientName}</td>
                      <td className="py-3.5 px-3 text-gray-500">{p.paymentDate}</td>
                      <td className="py-3.5 px-3">{p.paymentMethod}</td>
                      <td className="py-3.5 px-3 font-black text-emerald-600">₹{p.amount.toLocaleString('en-IN')}</td>
                      <td className="py-3.5 px-3">
                        <span className="px-2.5 py-0.5 rounded-full font-bold text-[10px] bg-emerald-100 text-emerald-800">
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingPayment(p)}
                            className="p-1 text-gray-400 hover:text-black rounded cursor-pointer"
                            title="Edit Payment"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentToDelete(p)}
                            className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                            title="Delete Payment"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: EXPENSES */}
      {activeTab === 'Expenses' && (
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden space-y-3 p-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pb-3 border-b border-gray-100">
            <div className="relative w-full sm:w-80">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search description, vendor..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-xs outline-none focus:border-black"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              <CustomSelect
                value={selectedProjectFilter}
                onChange={(val) => setSelectedProjectFilter(val)}
                ariaLabel="Filter expenses by project"
                className="w-full sm:w-auto min-w-[165px]"
                triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                options={[
                  { value: 'All', label: 'All Projects' },
                  ...projects.map(p => ({ value: p.id, label: p.name }))
                ]}
              />

              <CustomSelect
                value={selectedExpenseCategory}
                onChange={(val) => setSelectedExpenseCategory(val)}
                ariaLabel="Filter expenses by category"
                className="w-full sm:w-auto min-w-[150px]"
                triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                options={[
                  { value: 'All', label: 'All Categories' },
                  ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })),
                ]}
              />

              <button
                type="button"
                onClick={() => setIsExpenseCsvImportOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <Upload size={13} /> Import CSV
              </button>
              <button
                onClick={() => exportService.exportToCsv('agx_expenses', filteredExpenses.map(e => ({
                  Description: e.description,
                  Category: e.category,
                  Vendor: e.vendor || 'N/A',
                  Project: e.projectName || 'Internal',
                  Date: e.expenseDate,
                  AmountINR: e.amount
                })))}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <Download size={13} /> Export CSV
              </button>
            </div>
          </div>

          <div className="responsive-table overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3.5 pl-4 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all expenses"
                      checked={filteredExpenses.length > 0 && selectedExpenseIds.length === filteredExpenses.length}
                      onChange={(e) => setSelectedExpenseIds(e.target.checked ? filteredExpenses.map(exp => exp.id) : [])}
                      className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                    />
                  </th>
                  <th className="py-3.5 px-4">Expense Description</th>
                  <th className="py-3.5 px-3">Category</th>
                  <th className="py-3.5 px-3">Vendor</th>
                  <th className="py-3.5 px-3">Project Allocation</th>
                  <th className="py-3.5 px-3">Date</th>
                  <th className="py-3.5 px-3">Amount</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-gray-400 text-xs">
                      No expenses logged matching criteria.
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((e) => (
                    <tr key={e.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="py-3.5 pl-4" onClick={(ev) => ev.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select expense ${e.description}`}
                          checked={selectedExpenseIds.includes(e.id)}
                          onChange={(ev) => setSelectedExpenseIds(prev => ev.target.checked ? [...prev, e.id] : prev.filter(id => id !== e.id))}
                          className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                        />
                      </td>
                      <td className="py-3.5 px-4 font-bold text-gray-900">{e.description}</td>
                      <td className="py-3.5 px-3">
                        <span className="px-2 py-0.5 rounded-full font-bold text-[10px] bg-gray-100 text-gray-800">
                          {e.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-gray-600">{e.vendor || 'Direct'}</td>
                      <td className="py-3.5 px-3 text-indigo-600 font-semibold">{e.projectName || 'Agency Overhead'}</td>
                      <td className="py-3.5 px-3 text-gray-500">{e.expenseDate}</td>
                      <td className="py-3.5 px-3 font-black text-rose-600">-₹{e.amount.toLocaleString('en-IN')}</td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingExpense(e)}
                            className="p-1 text-gray-400 hover:text-black rounded cursor-pointer"
                            title="Edit Expense"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpenseToDelete(e)}
                            className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                            title="Delete Expense"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: PROFIT & LOSS (P&L) */}
      {activeTab === 'Profit & Loss' && (
        <div className="space-y-6">
          {/* Income Statement */}
          <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div>
                <h3 className="font-extrabold text-lg text-gray-900">Project & Agency Profitability Statement</h3>
                <p className="text-xs text-gray-400">P&L Formula: Net Operating Profit = Gross Inflow (₹) − Total Direct Outflow (₹)</p>
              </div>
              <button
                onClick={() => exportService.exportToCsv('agx_pnl_statement', [
                  { Metric: 'Gross Invoiced Revenue', AmountINR: grossInvoiced },
                  { Metric: 'Collected Revenue Inflow', AmountINR: totalRevenue },
                  { Metric: 'Direct Operating Expenses', AmountINR: directExpensesTotal || 0 },
                  { Metric: 'Partner Referral Commissions', AmountINR: partnerPayoutsTotal || 0 },
                  { Metric: 'Total Consolidated Expenses', AmountINR: totalExpenses },
                  { Metric: 'Net Operating Profit', AmountINR: netProfit },
                  { Metric: 'Profit Margin', AmountINR: `${profitMargin}%` }
                ])}
                className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={14} /> Export P&L CSV
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between py-2 border-b border-gray-100 font-semibold text-gray-700">
                <span>Gross Invoiced Value</span>
                <span className="font-bold text-gray-900">₹{grossInvoiced.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-gray-100 font-semibold text-gray-700">
                <span>Collected Inflow Revenue (Cash Received)</span>
                <span className="font-black text-emerald-600">+₹{totalRevenue.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-gray-100 font-semibold text-gray-700">
                <span>Direct Operating Expenditures (Vendor & Tools)</span>
                <span className="font-black text-rose-600">-₹{(directExpensesTotal || 0).toLocaleString('en-IN')}</span>
              </div>
              {(partnerPayoutsTotal || 0) > 0 && (
                <div className="flex items-center justify-between py-2 border-b border-gray-100 font-semibold text-gray-700">
                  <span className="flex items-center gap-1.5 text-amber-700">
                    <span className="w-2 h-2 rounded-full bg-amber-500 inline-block"></span>
                    Partner Referral Commissions Paid Out
                  </span>
                  <span className="font-black text-amber-600">-₹{(partnerPayoutsTotal || 0).toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex items-center justify-between py-2 border-b border-gray-100 font-semibold text-gray-700 bg-gray-50 px-2 rounded-lg">
                <span className="font-bold text-gray-900">Total Consolidated Outflows</span>
                <span className="font-black text-rose-600">-₹{totalExpenses.toLocaleString('en-IN')}</span>
              </div>

              <div className="flex items-center justify-between p-4 bg-gray-950 text-white rounded-2xl font-bold mt-4">
                <div>
                  <span className="text-sm block">Net Operational Profit</span>
                  <span className="text-[11px] text-gray-400 font-normal">Aggregated across all production client pipelines</span>
                </div>
                <div className="text-right">
                  <span className="text-xl font-black text-[#CCFF00] block">₹{netProfit.toLocaleString('en-IN')}</span>
                  <span className="text-xs text-emerald-400 font-medium">{profitMargin}% Net Margin</span>
                </div>
              </div>
            </div>
          </div>

          {/* Project-by-Project Profitability Breakdown */}
          <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
            <h3 className="font-extrabold text-base text-gray-900">Project-by-Project Profitability Breakdown</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Project Name</th>
                    <th className="py-3 px-3">Client</th>
                    <th className="py-3 px-3">Contract / Billed</th>
                    <th className="py-3 px-3">Realized Revenue</th>
                    <th className="py-3 px-3">Direct Expenses</th>
                    <th className="py-3 px-3">Partner Comm.</th>
                    <th className="py-3 px-3">Net Profit</th>
                    <th className="py-3 px-4 text-right">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {projectProfitability.map((proj) => (
                    <tr key={proj.id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-3 px-4 font-bold text-gray-900">{proj.name}</td>
                      <td className="py-3 px-3 text-gray-600">{proj.clientName}</td>
                      <td className="py-3 px-3 font-semibold">₹{proj.billed.toLocaleString('en-IN')}</td>
                      <td className="py-3 px-3 font-bold text-emerald-600">₹{proj.revenue.toLocaleString('en-IN')}</td>
                      <td className="py-3 px-3 font-bold text-rose-600">₹{proj.directExpense.toLocaleString('en-IN')}</td>
                      <td className="py-3 px-3 font-bold text-purple-600">₹{proj.partnerCommission.toLocaleString('en-IN')}</td>
                      <td className="py-3 px-3 font-extrabold text-gray-900">₹{proj.net.toLocaleString('en-IN')}</td>
                      <td className="py-3 px-4 text-right">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          proj.margin >= 50 ? 'bg-emerald-100 text-emerald-800' :
                          proj.margin >= 20 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {proj.margin}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create Invoice Modal */}
      <NativeModal
        isOpen={isInvoiceModalOpen}
        onClose={() => setIsInvoiceModalOpen(false)}
        titleId="create-invoice-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-xl w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
          <div>
            <h3 id="create-invoice-modal-title" className="font-extrabold text-lg text-gray-900">Generate Client Invoice</h3>
            <span className="text-xs text-gray-400">Issue GST Tax Invoice or Non-GST Commercial Invoice</span>
          </div>
          <button
            type="button"
            onClick={() => setIsInvoiceModalOpen(false)}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleCreateInvoice} className="space-y-4 text-xs">
          {/* Optional Import from Quotation */}
          {quotations.filter(q => q.status !== 'Converted' && q.status !== 'Declined').length > 0 && (
            <div className="p-3 bg-indigo-50/70 rounded-2xl border border-indigo-100 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-indigo-950 flex items-center gap-1.5 text-xs">
                  <Sparkles size={13} className="text-indigo-600" />
                  Import from Quotation
                </span>
                <span className="text-[10px] text-indigo-600 font-semibold">1-Click Auto-Fill</span>
              </div>
              <CustomSelect
                value={newInvoice.quotationId || ''}
                onChange={(val) => {
                  const quote = quotations.find(q => q.id === val);
                  if (quote) {
                    const cl = clients.find(c => c.id === quote.clientId);
                    const firstItem = quote.items[0];
                    const quoteIsGst = quote.isGst !== false && (quote.taxRate === undefined || quote.taxRate > 0);
                    setNewInvoice({
                      ...newInvoice,
                      quotationId: quote.id,
                      quotationNumber: quote.quotationNumber,
                      currency: quote.currency || newInvoice.currency,
                      discountAmount: quote.discountAmount || 0,
                      clientId: quote.clientId || newInvoice.clientId,
                      clientName: cl ? cl.company : (quote.companyName || quote.recipientName || quote.clientName),
                      projectId: quote.projectId || newInvoice.projectId,
                      projectName: quote.projectName || newInvoice.projectName,
                      clientGstin: quote.clientGstin || cl?.gstTaxId || '',
                      hsnSacCode: quote.hsnSacCode || newInvoice.hsnSacCode,
                      items: quote.items && quote.items.length > 0
                        ? quote.items.map(it => ({ ...it }))
                        : [{
                            description: quote.serviceTitle || firstItem?.description || 'Commercial Scope Delivery',
                            quantity: 1,
                            unitPrice: quote.subtotal || quote.total || 0,
                            total: quote.subtotal || quote.total || 0,
                            hsnSac: quote.hsnSacCode || newInvoice.hsnSacCode,
                          }],
                      isGst: quoteIsGst,
                      gstType: quote.gstType || 'IGST',
                      taxRate: quoteIsGst ? (quote.taxRate || 18) : 0,
                      notes: `Converted from Quotation ${quote.quotationNumber}. Scope: ${quote.serviceTitle || quote.notes || ''}`
                    });
                    toast.success('Quotation Imported', `Loaded details from ${quote.quotationNumber}`);
                  }
                }}
                ariaLabel="Import from Quotation"
                placeholder="Select an active quotation to populate invoice..."
                triggerClassName="bg-white border-indigo-200 text-xs font-semibold text-gray-800 p-2"
                options={quotations
                  .filter(q => q.status !== 'Converted' && q.status !== 'Declined')
                  .map(q => ({
                    value: q.id,
                    label: `${q.quotationNumber} — ${q.companyName || q.recipientName || q.clientName} (${getCurrencySymbol(q.currency || newInvoice.currency)}${q.total.toLocaleString('en-IN')}) [${q.status}]`,
                  }))}
              />
              {newInvoice.quotationNumber && (
                <div className="flex items-center justify-between text-[11px] text-indigo-700 font-bold bg-white/70 px-2.5 py-1 rounded-lg border border-indigo-100">
                  <span>Linked Quote: {newInvoice.quotationNumber}</span>
                  <button
                    type="button"
                    onClick={() => setNewInvoice({ ...newInvoice, quotationId: undefined, quotationNumber: undefined })}
                    className="text-gray-400 hover:text-rose-600 text-[10px] cursor-pointer"
                  >
                    Detach
                  </button>
                </div>
              )}
            </div>
          )}

          {/* GST vs Non-GST Selector */}
          <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200/80 space-y-2">
            <label className="block font-bold text-gray-800 text-xs">Invoice Billing Format *</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNewInvoice({ ...newInvoice, isGst: true, taxRate: 18, gstType: 'IGST' })}
                className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  newInvoice.isGst
                    ? 'bg-black text-white shadow-md'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
                }`}
              >
                <Building size={14} className={newInvoice.isGst ? 'text-[#CCFF00]' : 'text-gray-400'} />
                <span>GST Tax Invoice</span>
              </button>
              <button
                type="button"
                onClick={() => setNewInvoice({ ...newInvoice, isGst: false, taxRate: 0 })}
                className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  !newInvoice.isGst
                    ? 'bg-black text-white shadow-md'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
                }`}
              >
                <FileText size={14} className={!newInvoice.isGst ? 'text-[#CCFF00]' : 'text-gray-400'} />
                <span>Non-GST Invoice</span>
              </button>
            </div>

            {newInvoice.isGst ? (
              <div className="pt-2 border-t border-gray-200/60 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="block font-bold text-gray-600 mb-1 text-[11px]">GST Supply Type</label>
                  <CustomSelect
                    value={newInvoice.gstType || 'IGST'}
                    onChange={(val) => setNewInvoice({ ...newInvoice, gstType: val as GstType })}
                    ariaLabel="GST Supply Type"
                    triggerClassName="bg-white border-gray-200 text-xs p-2"
                    options={[
                      { value: 'IGST', label: 'Inter-State (IGST)' },
                      { value: 'CGST_SGST', label: 'Intra-State (CGST+SGST)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 mb-1 text-[11px]">Tax Rate</label>
                  <CustomSelect
                    value={String(newInvoice.taxRate)}
                    onChange={(val) => setNewInvoice({ ...newInvoice, taxRate: Number(val) })}
                    ariaLabel="Tax Rate"
                    triggerClassName="bg-white border-gray-200 text-xs p-2 font-bold"
                    options={[
                      { value: '18', label: '18% GST (Standard)' },
                      { value: '12', label: '12% GST' },
                      { value: '5', label: '5% GST' },
                      { value: '28', label: '28% GST' },
                      { value: '0', label: '0% (Exempt)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 mb-1 text-[11px]">Client GSTIN</label>
                  <input
                    type="text"
                    value={newInvoice.clientGstin}
                    onChange={(e) => setNewInvoice({ ...newInvoice, clientGstin: e.target.value })}
                    placeholder="e.g. 29ABCDE1234F1Z5"
                    className="w-full bg-white border border-gray-200 rounded-xl p-2 text-xs outline-none focus:border-black font-mono uppercase"
                  />
                </div>
              </div>
            ) : (
              <div className="pt-2 border-t border-gray-200/60">
                <span className="text-[11px] text-gray-500 block">
                  ✨ <strong>Non-GST Commercial Invoice:</strong> 0% tax applied. Suitable for international export of services under LUT, unregistered entities, or non-taxable supply.
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Invoice Number *</label>
              <input type="text" required value={newInvoice.invoiceNumber} onChange={(e) => setNewInvoice({ ...newInvoice, invoiceNumber: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black font-mono text-xs" />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Currency</label>
              <CustomSelect
                value={newInvoice.currency || 'INR'}
                onChange={(val) => setNewInvoice({ ...newInvoice, currency: val as Currency })}
                ariaLabel="Invoice Currency"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 font-bold text-xs"
                options={[
                  { value: 'INR', label: '₹ INR (India)' },
                  { value: 'USD', label: '$ USD (Global)' },
                  { value: 'EUR', label: '€ EUR (Europe)' },
                  { value: 'GBP', label: '£ GBP (UK)' },
                  { value: 'AED', label: 'AED (UAE)' },
                ]}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Client Account *</label>
              <CustomSelect
                value={newInvoice.clientId}
                onChange={(val) => {
                  const c = clients.find(cl => cl.id === val);
                  const clientProjects = projects.filter(p => p.clientId === val);
                  setNewInvoice({
                    ...newInvoice,
                    clientId: val,
                    clientName: c ? c.company : '',
                    clientGstin: c?.gstTaxId || '',
                    isGst: c?.gstTaxId ? true : newInvoice.isGst,
                    projectId: clientProjects[0]?.id || '',
                    projectName: clientProjects[0]?.name || ''
                  });
                }}
                ariaLabel="Client Account"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={clients.map(c => ({ value: c.id, label: c.company }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Project Allocation</label>
              <CustomSelect
                value={newInvoice.projectId || ''}
                onChange={(val) => {
                  const p = projects.find(pr => pr.id === val);
                  setNewInvoice({ ...newInvoice, projectId: val, projectName: p ? p.name : '' });
                }}
                ariaLabel="Project Allocation"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: '', label: 'General Retainer / No Project' },
                  ...projects
                    .filter(p => !newInvoice.clientId || p.clientId === newInvoice.clientId)
                    .map(p => ({ value: p.id, label: p.name })),
                ]}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Due Date</label>
              <CustomDatePicker
                ariaLabel="Due Date"
                value={newInvoice.dueDate}
                onChange={(val) => setNewInvoice({ ...newInvoice, dueDate: val })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block font-bold text-gray-700">Invoice Line Items *</label>
              <button
                type="button"
                onClick={() => setNewInvoice(prev => ({
                  ...prev,
                  items: [
                    ...prev.items,
                    { description: 'Additional Sprint / Service', quantity: 1, unitPrice: 5000, total: 5000, hsnSac: prev.hsnSacCode || '998313' }
                  ]
                }))}
                className="px-2.5 py-1 rounded-lg bg-gray-900 text-[#CCFF00] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus size={12} /> Add Line Item
              </button>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {newInvoice.items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 bg-gray-50 rounded-xl border border-gray-200 items-center">
                  <div className="sm:col-span-6">
                    <input
                      type="text"
                      required
                      aria-label={`Line item ${idx + 1} description`}
                      value={item.description}
                      onChange={(e) => setNewInvoice(prev => ({
                        ...prev,
                        items: prev.items.map((row, rIdx) => rIdx === idx ? { ...row, description: e.target.value } : row)
                      }))}
                      placeholder="Deliverable description"
                      className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-black"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      min="1"
                      required
                      aria-label={`Line item ${idx + 1} quantity`}
                      value={item.quantity}
                      onChange={(e) => {
                        const qty = Math.max(1, Number(e.target.value) || 1);
                        setNewInvoice(prev => ({
                          ...prev,
                          items: prev.items.map((row, rIdx) => rIdx === idx ? { ...row, quantity: qty, total: qty * row.unitPrice } : row)
                        }));
                      }}
                      className="w-full bg-white border border-gray-200 rounded-lg px-2 py-1.5 text-center outline-none focus:border-black tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="number"
                      min="0"
                      required
                      aria-label={`Line item ${idx + 1} unit price`}
                      value={item.unitPrice}
                      onChange={(e) => {
                        const price = Math.max(0, Number(e.target.value) || 0);
                        setNewInvoice(prev => ({
                          ...prev,
                          items: prev.items.map((row, rIdx) => rIdx === idx ? { ...row, unitPrice: price, total: row.quantity * price } : row)
                        }));
                      }}
                      className="w-full bg-white border border-gray-200 rounded-lg px-2 py-1.5 text-right outline-none focus:border-black tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={newInvoice.items.length <= 1}
                      aria-label={`Remove item ${idx + 1}`}
                      onClick={() => setNewInvoice(prev => ({
                        ...prev,
                        items: prev.items.length > 1 ? prev.items.filter((_, rIdx) => rIdx !== idx) : prev.items
                      }))}
                      className="p-1 text-gray-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {(() => {
            const sym = getCurrencySymbol(newInvoice.currency);
            const itemsSubtotal = newInvoice.items.reduce((s, it) => s + (Math.max(1, Number(it.quantity) || 1) * Math.max(0, Number(it.unitPrice) || 0)), 0);
            const netSub = Math.max(0, itemsSubtotal - (newInvoice.discountAmount || 0));
            const taxVal = newInvoice.isGst ? Math.round(netSub * ((newInvoice.taxRate || 0) / 100)) : 0;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Subtotal ({sym})</label>
                  <div className="w-full bg-gray-100 border border-gray-200 rounded-xl p-2.5 font-bold text-gray-900 tabular-nums">
                    {sym}{itemsSubtotal.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Discount ({sym})</label>
                  <input type="number" min="0" value={newInvoice.discountAmount} onChange={(e) => setNewInvoice({ ...newInvoice, discountAmount: Number(e.target.value) })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black tabular-nums" />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Grand Total ({sym})</label>
                  <div className="w-full bg-gray-100 border border-gray-200 rounded-xl p-2.5 font-black text-gray-900 flex justify-between items-center gap-1.5">
                    <span className="tabular-nums">{sym}{(netSub + taxVal).toLocaleString('en-IN')}</span>
                    <span className="text-[10px] text-gray-500 font-normal">
                      {newInvoice.isGst ? `incl. ${sym}${taxVal.toLocaleString('en-IN')} GST` : '0% Tax'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Recurring Retainer Option */}
          <div className="p-3 bg-violet-50/60 border border-violet-200/70 rounded-2xl space-y-2.5">
            <label className="flex items-center justify-between cursor-pointer">
              <div>
                <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                  <Repeat size={13} className="text-violet-600" /> Recurring Retainer Billing
                </span>
                <span className="text-[10px] text-gray-500 block">Schedule monthly, quarterly, or yearly invoice cycles</span>
              </div>
              <input
                type="checkbox"
                checked={Boolean(newInvoice.isRecurring)}
                onChange={(e) => setNewInvoice({
                  ...newInvoice,
                  isRecurring: e.target.checked,
                  nextRecurringDate: e.target.checked
                    ? (newInvoice.nextRecurringDate || computeNextCycleDate(newInvoice.issueDate, newInvoice.recurringInterval))
                    : ''
                })}
                className="w-4 h-4 rounded accent-violet-600 cursor-pointer"
              />
            </label>
            {newInvoice.isRecurring && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-violet-200/60">
                <div>
                  <label className="block font-bold text-gray-700 mb-1 text-[11px]">Billing Interval</label>
                  <CustomSelect
                    value={newInvoice.recurringInterval}
                    onChange={(val) => {
                      const nextInt = val as 'Monthly' | 'Quarterly' | 'Yearly';
                      setNewInvoice({
                        ...newInvoice,
                        recurringInterval: nextInt,
                        nextRecurringDate: computeNextCycleDate(newInvoice.issueDate, nextInt)
                      });
                    }}
                    ariaLabel="Recurring Interval"
                    triggerClassName="bg-white border-gray-200 text-xs p-2"
                    options={[
                      { value: 'Monthly', label: 'Monthly' },
                      { value: 'Quarterly', label: 'Quarterly' },
                      { value: 'Yearly', label: 'Yearly' }
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1 text-[11px]">Next Invoice Date</label>
                  <CustomDatePicker
                    ariaLabel="Next Invoice Date"
                    value={newInvoice.nextRecurringDate}
                    onChange={(val) => setNewInvoice({ ...newInvoice, nextRecurringDate: val })}
                    triggerClassName="bg-white"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button type="button" onClick={() => setIsInvoiceModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-bold shadow-md cursor-pointer">Generate & Send Invoice</button>
          </div>
        </form>
      </NativeModal>

      {/* Edit Invoice Modal */}
      <NativeModal
        isOpen={!!editingInvoice}
        onClose={() => setEditingInvoice(null)}
        titleId="edit-invoice-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        {editingInvoice && (
          <>
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <div>
                <h3 id="edit-invoice-modal-title" className="font-extrabold text-lg text-gray-900">Edit Invoice</h3>
                <span className="text-xs text-gray-400">{editingInvoice.invoiceNumber}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditingInvoice(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEditInvoice} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Invoice Number</label>
                  <input type="text" value={editingInvoice.invoiceNumber} onChange={(e) => setEditingInvoice({ ...editingInvoice, invoiceNumber: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Status</label>
                  <CustomSelect
                    value={editingInvoice.status}
                    onChange={(val) => setEditingInvoice({ ...editingInvoice, status: val as InvoiceStatus })}
                    ariaLabel="Invoice Status"
                    triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                    options={[
                      { value: 'Draft', label: 'Draft' },
                      { value: 'Sent', label: 'Sent' },
                      { value: 'Paid', label: 'Paid' },
                      { value: 'Overdue', label: 'Overdue' },
                      { value: 'Cancelled', label: 'Cancelled' },
                    ]}
                  />
                </div>
              </div>

              {/* GST vs Non-GST Switcher in Edit */}
              <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-gray-800">Invoice Classification</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextIsGst = editingInvoice.isGst === false;
                      setEditingInvoice({
                        ...editingInvoice,
                        isGst: nextIsGst,
                        taxRate: nextIsGst ? (editingInvoice.taxRate || 18) : 0,
                        gstType: nextIsGst ? (editingInvoice.gstType || 'IGST') : undefined
                      });
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      editingInvoice.isGst !== false ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-800'
                    }`}
                  >
                    {editingInvoice.isGst !== false ? '🏢 GST Tax Invoice' : '📄 Non-GST Invoice'}
                  </button>
                </div>
              </div>

              {/* Editable Line Items in Edit Invoice Modal */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-gray-700">Line Items</span>
                  <button
                    type="button"
                    onClick={() => setEditingInvoice(prev => prev ? {
                      ...prev,
                      items: [...(prev.items || []), { description: 'Deliverable Item', quantity: 1, unitPrice: 0, total: 0 }]
                    } : null)}
                    className="px-2 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={11} /> Add Item
                  </button>
                </div>
                {(editingInvoice.items || []).map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center bg-gray-50 p-2 rounded-xl border border-gray-200">
                    <input
                      type="text"
                      value={it.description}
                      onChange={(e) => setEditingInvoice(prev => prev ? {
                        ...prev,
                        items: (prev.items || []).map((row, rIdx) => rIdx === idx ? { ...row, description: e.target.value } : row)
                      } : null)}
                      className="col-span-6 bg-white border border-gray-200 rounded-lg px-2 py-1 text-xs"
                    />
                    <input
                      type="number"
                      min="1"
                      value={it.quantity}
                      onChange={(e) => {
                        const qty = Math.max(1, Number(e.target.value) || 1);
                        setEditingInvoice(prev => prev ? {
                          ...prev,
                          items: (prev.items || []).map((row, rIdx) => rIdx === idx ? { ...row, quantity: qty, total: qty * row.unitPrice } : row)
                        } : null);
                      }}
                      className="col-span-2 bg-white border border-gray-200 rounded-lg px-1.5 py-1 text-center text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      min="0"
                      value={it.unitPrice}
                      onChange={(e) => {
                        const unitPrice = Math.max(0, Number(e.target.value) || 0);
                        setEditingInvoice(prev => prev ? {
                          ...prev,
                          items: (prev.items || []).map((row, rIdx) => rIdx === idx ? { ...row, unitPrice, total: row.quantity * unitPrice } : row)
                        } : null);
                      }}
                      className="col-span-3 bg-white border border-gray-200 rounded-lg px-2 py-1 text-right text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      aria-label={`Remove line ${idx + 1}`}
                      disabled={(editingInvoice.items || []).length <= 1}
                      onClick={() => setEditingInvoice(prev => prev && (prev.items || []).length > 1 ? {
                        ...prev,
                        items: (prev.items || []).filter((_, rIdx) => rIdx !== idx)
                      } : prev)}
                      className="col-span-1 text-gray-400 hover:text-rose-600 disabled:opacity-30 flex justify-center cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Calculated Subtotal ({getCurrencySymbol(editingInvoice.currency)})</label>
                  <div className="w-full bg-gray-100 border border-gray-200 rounded-xl p-2.5 font-bold text-gray-900 tabular-nums">
                    {formatCurrencyAmount(
                      (editingInvoice.items && editingInvoice.items.length > 0)
                        ? editingInvoice.items.reduce((s, it) => s + (Math.max(1, Number(it.quantity) || 1) * Math.max(0, Number(it.unitPrice) || 0)), 0)
                        : Number(editingInvoice.subtotal || 0),
                      editingInvoice.currency
                    )}
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Due Date</label>
                  <CustomDatePicker
                    ariaLabel="Due Date"
                    value={editingInvoice.dueDate}
                    onChange={(val) => setEditingInvoice({ ...editingInvoice, dueDate: val })}
                  />
                </div>
              </div>
              {/* Recurring Settings & Reminder Log in Edit Modal */}
              <div className="p-3 bg-violet-50/50 border border-violet-200/60 rounded-2xl space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-bold text-gray-800 flex items-center gap-1.5 text-xs">
                    <Repeat size={13} className="text-violet-600" /> Recurring Retainer Schedule
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(editingInvoice.isRecurring)}
                    onChange={(e) => setEditingInvoice({
                      ...editingInvoice,
                      isRecurring: e.target.checked,
                      recurringInterval: editingInvoice.recurringInterval || 'Monthly',
                      nextRecurringDate: e.target.checked
                        ? (editingInvoice.nextRecurringDate || computeNextCycleDate(editingInvoice.issueDate, editingInvoice.recurringInterval || 'Monthly'))
                        : undefined
                    })}
                    className="w-4 h-4 rounded accent-violet-600 cursor-pointer"
                  />
                </label>
                {editingInvoice.isRecurring && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-violet-200/50">
                    <CustomSelect
                      value={editingInvoice.recurringInterval || 'Monthly'}
                      onChange={(val) => setEditingInvoice({
                        ...editingInvoice,
                        recurringInterval: val as 'Monthly' | 'Quarterly' | 'Yearly'
                      })}
                      ariaLabel="Edit Recurring Interval"
                      triggerClassName="bg-white border-gray-200 text-xs p-2"
                      options={[
                        { value: 'Monthly', label: 'Monthly' },
                        { value: 'Quarterly', label: 'Quarterly' },
                        { value: 'Yearly', label: 'Yearly' }
                      ]}
                    />
                    <CustomDatePicker
                      ariaLabel="Next Recurring Date"
                      value={editingInvoice.nextRecurringDate || ''}
                      onChange={(val) => setEditingInvoice({ ...editingInvoice, nextRecurringDate: val })}
                      triggerClassName="bg-white"
                    />
                  </div>
                )}
              </div>

              {editingInvoice.reminderHistory && editingInvoice.reminderHistory.length > 0 && (
                <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-1.5">
                  <div className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">
                    Remittance Reminder Log ({editingInvoice.reminderHistory.length})
                  </div>
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {editingInvoice.reminderHistory.map((rm, idx) => (
                      <div key={idx} className="text-[11px] text-slate-600 flex items-center justify-between">
                        <span>{rm.note || rm.channel}</span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {new Date(rm.sentAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button type="button" onClick={() => setEditingInvoice(null)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2.5 rounded-xl bg-black text-white font-bold shadow-md cursor-pointer">Save Changes</button>
              </div>
            </form>
          </>
        )}
      </NativeModal>

      {/* Record Payment Modal */}
      <NativeModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        titleId="record-payment-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
          <h3 id="record-payment-modal-title" className="font-extrabold text-lg text-gray-900">Record Incoming Payment</h3>
          <button
            type="button"
            onClick={() => setIsPaymentModalOpen(false)}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleRecordPayment} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Client Account *</label>
              <CustomSelect
                value={newPayment.clientId}
                onChange={(val) => {
                  const c = clients.find(cl => cl.id === val);
                  const clientInvoices = invoices.filter(i => i.clientId === val && i.status !== 'Paid');
                  const firstInv = clientInvoices[0];
                  const rem = firstInv ? Math.max(0, (firstInv.total || 0) - (firstInv.paidAmount || 0)) : 0;
                  const proj = projects.find(p => p.id === (firstInv?.projectId || ''));
                  setNewPayment({
                    ...newPayment,
                    clientId: val,
                    clientName: c ? c.company : '',
                    invoiceId: firstInv?.id || '',
                    projectId: firstInv?.projectId || proj?.id || '',
                    projectName: firstInv?.projectName || proj?.name || '',
                    amount: rem > 0 ? rem : (firstInv?.total || 15000)
                  });
                }}
                ariaLabel="Client Account"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={clients.map(c => ({ value: c.id, label: c.company }))}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Amount (₹) *</label>
              <input type="number" required value={newPayment.amount} onChange={(e) => setNewPayment({ ...newPayment, amount: Number(e.target.value) })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black tabular-nums" />
            </div>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Linked Invoice</label>
            <CustomSelect
              value={newPayment.invoiceId}
              onChange={(val) => {
                const inv = invoices.find(i => i.id === val);
                const rem = inv ? Math.max(0, (inv.total || 0) - (inv.paidAmount || 0)) : 0;
                const proj = projects.find(p => p.id === (inv?.projectId || ''));
                setNewPayment({
                  ...newPayment,
                  invoiceId: val,
                  projectId: inv ? (inv.projectId || '') : newPayment.projectId,
                  projectName: inv ? (inv.projectName || proj?.name || '') : newPayment.projectName,
                  amount: inv ? (rem > 0 ? rem : inv.total) : newPayment.amount
                });
              }}
              ariaLabel="Linked Invoice"
              triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
              options={[
                { value: '', label: 'Direct Client Payment / No Invoice' },
                ...invoices
                  .filter(i => !newPayment.clientId || i.clientId === newPayment.clientId)
                  .map(i => ({
                    value: i.id,
                    label: `${i.invoiceNumber} - ${getCurrencySymbol(i.currency)}${i.total.toLocaleString('en-IN')} (${i.status})`,
                  })),
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Payment Method</label>
              <CustomSelect
                value={newPayment.paymentMethod}
                onChange={(val) => setNewPayment({ ...newPayment, paymentMethod: val })}
                ariaLabel="Payment Method"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: 'Bank Wire', label: 'Bank Wire' },
                  { value: 'Stripe', label: 'Stripe' },
                  { value: 'UPI', label: 'UPI' },
                  { value: 'PayPal', label: 'PayPal' },
                  { value: 'Cash', label: 'Cash' },
                ]}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Transaction Ref ID</label>
              <input type="text" value={newPayment.transactionId} onChange={(e) => setNewPayment({ ...newPayment, transactionId: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Payment Date</label>
              <CustomDatePicker
                ariaLabel="Payment Date"
                required
                value={newPayment.paymentDate}
                onChange={(val) => setNewPayment({ ...newPayment, paymentDate: val })}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Payment Notes / UTR Remark</label>
              <input type="text" value={newPayment.notes} onChange={(e) => setNewPayment({ ...newPayment, notes: e.target.value })} placeholder="e.g. Advance settled via NEFT" className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
            </div>
          </div>

          <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button type="button" onClick={() => setIsPaymentModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md cursor-pointer">Confirm Payment</button>
          </div>
        </form>
      </NativeModal>

      {/* Add Expense Modal */}
      <NativeModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        titleId="record-expense-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
          <h3 id="record-expense-modal-title" className="font-extrabold text-lg text-gray-900">Record Operational Expense</h3>
          <button
            type="button"
            onClick={() => setIsExpenseModalOpen(false)}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleCreateExpense} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Category</label>
              <CustomSelect
                value={newExpense.category}
                onChange={(val) => setNewExpense({ ...newExpense, category: val as ExpenseCategory })}
                ariaLabel="Expense Category"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: 'Developer Cost', label: 'Developer Cost' },
                  { value: 'SaaS Tools', label: 'SaaS Tools / APIs' },
                  { value: 'Infrastructure/Cloud', label: 'Cloud & Database' },
                  { value: 'Marketing/Ads', label: 'Marketing / Ads' },
                  { value: 'Office', label: 'Office / Misc' },
                ]}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Amount (₹) *</label>
              <input type="number" required value={newExpense.amount} onChange={(e) => setNewExpense({ ...newExpense, amount: Number(e.target.value) })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black tabular-nums" />
            </div>
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Expense Description *</label>
            <input type="text" required value={newExpense.description} onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })} placeholder="e.g. OpenAI GPT-4o API Batch Ingest" className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Vendor Name</label>
              <input type="text" value={newExpense.vendor} onChange={(e) => setNewExpense({ ...newExpense, vendor: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Project Allocation</label>
              <CustomSelect
                value={newExpense.projectId}
                onChange={(val) => setNewExpense({ ...newExpense, projectId: val })}
                ariaLabel="Expense Project Allocation"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: '', label: 'Agency Overhead' },
                  ...projects.map(p => ({ value: p.id, label: p.name })),
                ]}
              />
            </div>
          </div>
          <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button type="button" onClick={() => setIsExpenseModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-gray-900 text-white font-bold shadow-md cursor-pointer">Save Expense</button>
          </div>
        </form>
      </NativeModal>

      {/* Delete Invoice Confirmation */}
      <NativeModal
        isOpen={!!invoiceToDelete}
        onClose={() => setInvoiceToDelete(null)}
        ariaLabel="Delete Invoice Confirmation"
        className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
      >
        {invoiceToDelete && (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 className="font-extrabold text-base text-gray-900 mb-1">Delete Invoice?</h3>
            <p className="text-xs text-gray-500 mb-5">
              Are you sure you want to permanently delete <strong>{invoiceToDelete.invoiceNumber}</strong>?
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setInvoiceToDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button type="button" onClick={() => { deleteInvoice(invoiceToDelete.id); setInvoiceToDelete(null); }} className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer">Delete</button>
            </div>
          </>
        )}
      </NativeModal>

      {/* Delete Payment Confirmation */}
      <NativeModal
        isOpen={!!paymentToDelete}
        onClose={() => setPaymentToDelete(null)}
        ariaLabel="Delete Payment Confirmation"
        className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
      >
        {paymentToDelete && (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 className="font-extrabold text-base text-gray-900 mb-1">Delete Payment?</h3>
            <p className="text-xs text-gray-500 mb-5">
              Are you sure you want to delete payment of <strong>₹{paymentToDelete.amount.toLocaleString('en-IN')}</strong>?
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPaymentToDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button type="button" onClick={() => { deletePayment(paymentToDelete.id); setPaymentToDelete(null); }} className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer">Delete</button>
            </div>
          </>
        )}
      </NativeModal>

      {/* Delete Expense Confirmation */}
      <NativeModal
        isOpen={!!expenseToDelete}
        onClose={() => setExpenseToDelete(null)}
        ariaLabel="Delete Expense Confirmation"
        className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
      >
        {expenseToDelete && (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 className="font-extrabold text-base text-gray-900 mb-1">Delete Expense?</h3>
            <p className="text-xs text-gray-500 mb-5">
              Are you sure you want to delete expense <strong>{expenseToDelete.description}</strong>?
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setExpenseToDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button type="button" onClick={() => { deleteExpense(expenseToDelete.id); setExpenseToDelete(null); }} className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer">Delete</button>
            </div>
          </>
        )}
      </NativeModal>

      {/* Delete Quotation Confirmation */}
      <NativeModal
        isOpen={!!quotationToDelete}
        onClose={() => setQuotationToDelete(null)}
        ariaLabel="Delete Quotation Confirmation"
        className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
      >
        {quotationToDelete && (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 className="font-extrabold text-base text-gray-900 mb-1">Delete Quotation?</h3>
            <p className="text-xs text-gray-500 mb-5">
              Are you sure you want to permanently delete quotation <strong>{quotationToDelete.quotationNumber}</strong>?
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setQuotationToDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  deleteQuotation(quotationToDelete.id);
                  setQuotationToDelete(null);
                  toast.success('Quotation Deleted', `${quotationToDelete.quotationNumber} removed`);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer"
              >
                Delete
              </button>
            </div>
          </>
        )}
      </NativeModal>

      {/* In-App Printable Invoice Preview Modal */}
      <InvoicePreviewModal
        invoice={previewInvoice}
        onClose={() => setPreviewInvoice(null)}
      />

      {/* In-App Printable Quotation Preview Modal */}
      <QuotationPreviewModal
        quotation={previewQuotation}
        onClose={() => setPreviewQuotation(null)}
        onConvertToInvoice={handleConvertQuotation}
        onUpdateStatus={handleUpdateQuotationStatus}
      />

      {/* Quotation Create / Edit Modal */}
      <QuotationModal
        isOpen={isQuotationModalOpen || !!editingQuotation}
        onClose={() => { setIsQuotationModalOpen(false); setEditingQuotation(null); }}
        quotation={editingQuotation}
        store={store}
      />

      {activeTab === 'Invoices' && (
        <BatchActionBar
          selectedCount={selectedInvoiceIds.length}
          entityLabel="invoice(s)"
          busy={batchBusy}
          statusOptions={canPerformAction('finance', 'edit') ? [
            { label: 'Sent', value: 'Sent' },
            { label: 'Overdue', value: 'Overdue' },
            { label: 'Cancelled', value: 'Cancelled' }
          ] : undefined}
          onApplyStatus={async (st) => {
            setBatchBusy(true);
            await batchMutateRecords('invoices', selectedInvoiceIds, 'update', { status: st });
            setSelectedInvoiceIds([]);
            setBatchBusy(false);
          }}
          onDeleteSelected={canPerformAction('finance', 'delete') ? async () => {
            setBatchBusy(true);
            await batchMutateRecords('invoices', selectedInvoiceIds, 'delete');
            setSelectedInvoiceIds([]);
            setBatchBusy(false);
          } : undefined}
          onClearSelection={() => setSelectedInvoiceIds([])}
        />
      )}

      {activeTab === 'Expenses' && (
        <BatchActionBar
          selectedCount={selectedExpenseIds.length}
          entityLabel="expense(s)"
          busy={batchBusy}
          onDeleteSelected={canPerformAction('finance', 'delete') ? async () => {
            setBatchBusy(true);
            await batchMutateRecords('expenses', selectedExpenseIds, 'delete');
            setSelectedExpenseIds([]);
            setBatchBusy(false);
          } : undefined}
          onClearSelection={() => setSelectedExpenseIds([])}
        />
      )}

      {/* Edit Payment Modal */}
      <NativeModal
        isOpen={Boolean(editingPayment)}
        onClose={() => setEditingPayment(null)}
        titleId="edit-payment-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        {editingPayment && (
          <>
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h3 id="edit-payment-modal-title" className="font-extrabold text-lg text-gray-900">Edit Payment Record</h3>
              <button type="button" aria-label="Close modal" onClick={() => setEditingPayment(null)} className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEditPayment} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Amount (₹) *</label>
                  <input type="number" required value={editingPayment.amount} onChange={(e) => setEditingPayment({ ...editingPayment, amount: Number(e.target.value) })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black tabular-nums" />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Payment Date</label>
                  <CustomDatePicker
                    ariaLabel="Payment Date"
                    required
                    value={editingPayment.paymentDate}
                    onChange={(val) => setEditingPayment({ ...editingPayment, paymentDate: val })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Method</label>
                  <CustomSelect
                    value={editingPayment.paymentMethod}
                    onChange={(val) => setEditingPayment({ ...editingPayment, paymentMethod: val as Payment['paymentMethod'] })}
                    ariaLabel="Edit Payment Method"
                    triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                    options={[
                      { value: 'Bank Wire', label: 'Bank Wire' },
                      { value: 'Stripe', label: 'Stripe' },
                      { value: 'UPI', label: 'UPI' },
                      { value: 'PayPal', label: 'PayPal' },
                      { value: 'Cash', label: 'Cash' }
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Status</label>
                  <CustomSelect
                    value={editingPayment.status}
                    onChange={(val) => setEditingPayment({ ...editingPayment, status: val as PaymentStatus })}
                    ariaLabel="Edit Payment Status"
                    triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                    options={[
                      { value: 'Paid', label: 'Paid' },
                      { value: 'Partially Paid', label: 'Partially Paid' },
                      { value: 'Pending', label: 'Pending' },
                      { value: 'Refunded', label: 'Refunded' }
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Transaction Ref ID</label>
                <input type="text" value={editingPayment.transactionId || ''} onChange={(e) => setEditingPayment({ ...editingPayment, transactionId: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black font-mono" />
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Notes</label>
                <input type="text" value={editingPayment.notes || ''} onChange={(e) => setEditingPayment({ ...editingPayment, notes: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
              </div>
              <div className="pt-3 border-t border-gray-100 flex justify-end gap-2">
                <button type="button" onClick={() => setEditingPayment(null)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2.5 rounded-xl bg-black text-white font-bold shadow-md cursor-pointer">Save Payment</button>
              </div>
            </form>
          </>
        )}
      </NativeModal>

      {/* Edit Expense Modal */}
      <NativeModal
        isOpen={Boolean(editingExpense)}
        onClose={() => setEditingExpense(null)}
        titleId="edit-expense-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        {editingExpense && (
          <>
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h3 id="edit-expense-modal-title" className="font-extrabold text-lg text-gray-900">Edit Operational Expense</h3>
              <button type="button" aria-label="Close modal" onClick={() => setEditingExpense(null)} className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEditExpense} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Category</label>
                  <CustomSelect
                    value={editingExpense.category}
                    onChange={(val) => setEditingExpense({ ...editingExpense, category: val as ExpenseCategory })}
                    ariaLabel="Edit Expense Category"
                    triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                    options={EXPENSE_CATEGORIES.map(c => ({ value: c, label: c }))}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Amount (₹) *</label>
                  <input type="number" required value={editingExpense.amount} onChange={(e) => setEditingExpense({ ...editingExpense, amount: Number(e.target.value) })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black tabular-nums" />
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Description *</label>
                <input type="text" required value={editingExpense.description} onChange={(e) => setEditingExpense({ ...editingExpense, description: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Vendor</label>
                  <input type="text" value={editingExpense.vendor || ''} onChange={(e) => setEditingExpense({ ...editingExpense, vendor: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Expense Date</label>
                  <CustomDatePicker
                    ariaLabel="Expense Date"
                    required
                    value={editingExpense.expenseDate}
                    onChange={(val) => setEditingExpense({ ...editingExpense, expenseDate: val })}
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Project</label>
                  <CustomSelect
                    value={editingExpense.projectId || ''}
                    onChange={(val) => setEditingExpense({ ...editingExpense, projectId: val })}
                    ariaLabel="Edit Expense Project"
                    triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                    options={[
                      { value: '', label: 'Agency Overhead' },
                      ...projects.map(p => ({ value: p.id, label: p.name }))
                    ]}
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-gray-100 flex justify-end gap-2">
                <button type="button" onClick={() => setEditingExpense(null)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2.5 rounded-xl bg-black text-white font-bold shadow-md cursor-pointer">Save Expense</button>
              </div>
            </form>
          </>
        )}
      </NativeModal>

      {/* Issue Credit Note Modal */}
      <NativeModal
        isOpen={Boolean(creditNoteSource)}
        onClose={() => setCreditNoteSource(null)}
        titleId="credit-note-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl border border-gray-100"
      >
        {creditNoteSource && (
          <>
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <div>
                <h3 id="credit-note-modal-title" className="font-extrabold text-lg text-gray-900">Issue Credit Note</h3>
                <p className="text-xs text-gray-400">Against {creditNoteSource.invoiceNumber} • {creditNoteSource.clientName}</p>
              </div>
              <button type="button" aria-label="Close modal" onClick={() => setCreditNoteSource(null)} className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleIssueCreditNote} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Credit Amount ({getCurrencySymbol(creditNoteSource.currency)}) *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={creditNoteAmount}
                  onChange={(e) => setCreditNoteAmount(Number(e.target.value))}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black tabular-nums font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Reason / Adjustment Note *</label>
                <input
                  type="text"
                  required
                  value={creditNoteReason}
                  onChange={(e) => setCreditNoteReason(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                />
              </div>
              <div className="pt-3 border-t border-gray-100 flex justify-end gap-2">
                <button type="button" onClick={() => setCreditNoteSource(null)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-md cursor-pointer">Issue Credit Note</button>
              </div>
            </form>
          </>
        )}
      </NativeModal>

      <CsvImportModal
        isOpen={isExpenseCsvImportOpen}
        onClose={() => setIsExpenseCsvImportOpen(false)}
        entityType="expenses"
        existingRecords={expenses.map(e => ({ description: e.description, amount: e.amount, expenseDate: e.expenseDate }))}
        onImportRows={async (rows) => {
          for (const r of rows) {
            const cat = (EXPENSE_CATEGORIES.includes(r.category as ExpenseCategory) ? r.category : 'Other') as ExpenseCategory;
            await addExpense({
              category: cat,
              amount: Number(r.amount) || 0,
              expenseDate: r.expenseDate || getTodayLocalKey(),
              vendor: r.vendor || 'Direct Vendor',
              description: r.notes ? `${r.description || 'Imported Expense'} (${r.notes})` : (r.description || 'Imported Expense'),
              paymentMethod: 'Bank Transfer',
              projectId: '',
              projectName: 'Agency Overhead',
              approvedBy: currentUser?.fullName || 'Abhinav',
              status: 'Approved'
            });
          }
          toast.success('Expenses Imported', `${rows.length} expense(s) imported from CSV.`);
        }}
      />
    </div>
  );
};

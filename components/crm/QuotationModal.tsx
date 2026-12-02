import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { X, Plus, Trash2, IndianRupee, Shield, FileText, CheckCircle2, AlertCircle, Building, UserCheck } from 'lucide-react';
import { Quotation, QuotationItem, QuotationStatus, GstType, Client, Lead, Project, Currency } from '../../types/crm';
import { getCurrencySymbol, getTodayLocalKey } from '../../lib/crmHelpers';
import { toast } from '../../lib/toastStore';
import { NativeModal } from '../ui/NativeModal';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';

const DEFAULT_QUOTATION_TERMS =
  `1. Pricing & Scope: Valid for 14 calendar days from the issue date.\n` +
  `2. Payment Schedule: 50% milestone advance upon project kickoff, 50% upon final acceptance & handover.\n` +
  `3. Turnaround Timeline: Work commences within 2 business days following access provisioning.\n` +
  `4. Tax Invoicing: Upon formal quote acceptance, a statutory Tax Invoice will be generated under SAC 998313.`;

export interface QuotationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave?: (quoteData: Omit<Quotation, 'id' | 'createdAt' | 'updatedAt'>) => void;
  store?: any;
  clients?: Client[];
  leads?: Lead[];
  projects?: Project[];
  existingQuotation?: Quotation | null;
  quotation?: Quotation | null;
  initialLeadId?: string;
  initialClientId?: string;
}

export const QuotationModal: React.FC<QuotationModalProps> = ({
  isOpen,
  onClose,
  onSave,
  store,
  clients: propClients,
  leads: propLeads,
  projects: propProjects,
  existingQuotation: propExistingQuotation,
  quotation,
  initialLeadId,
  initialClientId
}) => {
  const clients = propClients || store?.clients || [];
  const leads = propLeads || store?.leads || [];
  const projects = propProjects || store?.projects || [];
  const existingQuotation = quotation || propExistingQuotation || null;

  const [targetType, setTargetType] = useState<'client' | 'lead'>('client');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [selectedLeadId, setSelectedLeadId] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  
  const [quotationNumber, setQuotationNumber] = useState('');
  const [currency, setCurrency] = useState<Currency>('INR');
  const [clientName, setClientName] = useState('');
  const [leadName, setLeadName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [clientGstin, setClientGstin] = useState('');
  const [projectName, setProjectName] = useState('');

  const [issueDate, setIssueDate] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [status, setStatus] = useState<QuotationStatus>('Draft');

  // Items
  const [items, setItems] = useState<QuotationItem[]>([
    { description: 'Architecture, Technical Blueprint & Core AI Integration', quantity: 1, unitPrice: 25000, total: 25000, hsnSac: '998313' }
  ]);

  // Pricing & Tax
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [isGst, setIsGst] = useState<boolean>(true);
  const [gstType, setGstType] = useState<GstType>('IGST');
  const [taxRate, setTaxRate] = useState<number>(18);
  const [hsnSacCode, setHsnSacCode] = useState<string>('998313');

  // Terms & Notes
  const [notes, setNotes] = useState('');
  const [termsConditions, setTermsConditions] = useState(DEFAULT_QUOTATION_TERMS);

  // Initialize form state
  useEffect(() => {
    if (!isOpen) return;

    if (existingQuotation) {
      setQuotationNumber(existingQuotation.quotationNumber);
      setCurrency(existingQuotation.currency || 'INR');
      setSelectedClientId(existingQuotation.clientId || '');
      setSelectedLeadId(existingQuotation.leadId || '');
      setSelectedProjectId(existingQuotation.projectId || '');
      setClientName(existingQuotation.clientName || '');
      setLeadName(existingQuotation.contactPerson || existingQuotation.leadName || '');
      setClientEmail(existingQuotation.clientEmail || '');
      setClientAddress(existingQuotation.clientAddress || '');
      setClientGstin(existingQuotation.clientGstin || '');
      setProjectName(existingQuotation.projectName || '');
      setIssueDate(existingQuotation.issueDate);
      setValidUntil(existingQuotation.validUntil);
      setStatus(existingQuotation.status);
      setItems(existingQuotation.items && existingQuotation.items.length > 0 ? existingQuotation.items : [
        { description: 'Scope Deliverable', quantity: 1, unitPrice: existingQuotation.subtotal, total: existingQuotation.subtotal, hsnSac: '998313' }
      ]);
      setDiscountAmount(existingQuotation.discountAmount || 0);
      setIsGst(existingQuotation.isGst !== false);
      setGstType(existingQuotation.gstType || 'IGST');
      setTaxRate(existingQuotation.taxRate ?? 18);
      setHsnSacCode(existingQuotation.hsnSacCode || '998313');
      setNotes(existingQuotation.notes || '');
      setTermsConditions(existingQuotation.termsConditions || DEFAULT_QUOTATION_TERMS);
      setTargetType(existingQuotation.leadId ? 'lead' : 'client');
    } else {
      // New quotation defaults with sequential QT-YYYY-XXXX numbering
      const now = new Date();
      const year = now.getFullYear();
      const issueIso = getTodayLocalKey(now);
      const validIso = getTodayLocalKey(new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000));

      const existingQuotes: Quotation[] = store?.quotations || [];
      let maxSeq = 0;
      for (const q of existingQuotes) {
        const parts = String(q.quotationNumber || '').split('-');
        const seq = parseInt(parts[parts.length - 1], 10);
        if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
      setQuotationNumber(`QT-${year}-${String(maxSeq + 1).padStart(4, '0')}`);
      setCurrency('INR');
      setSelectedProjectId('');
      setProjectName('');
      setIssueDate(issueIso);
      setValidUntil(validIso);
      setStatus('Draft');
      setDiscountAmount(0);
      setIsGst(true);
      setGstType('IGST');
      setTaxRate(18);
      setHsnSacCode('998313');
      setNotes('');
      setTermsConditions(DEFAULT_QUOTATION_TERMS);
      setClientEmail('');
      setClientAddress('');

      if (initialLeadId) {
        setTargetType('lead');
        setSelectedClientId('');
        setSelectedLeadId(initialLeadId);
        const l = leads.find(lead => lead.id === initialLeadId);
        if (l) {
          setLeadName(l.name);
          setClientName(l.company || l.name);
          setClientEmail(l.email || '');
          setClientAddress(l.location || '');
          const val = l.estimatedDealValue || 25000;
          setItems([{ description: `${l.interestedService || 'AI Automation'} Sprint Delivery`, quantity: 1, unitPrice: val, total: val, hsnSac: '998313' }]);
        }
      } else if (initialClientId) {
        setTargetType('client');
        setSelectedLeadId('');
        setSelectedClientId(initialClientId);
        const c = clients.find(cl => cl.id === initialClientId);
        if (c) {
          setClientName(c.company || c.name);
          setLeadName(c.name);
          setClientEmail(c.email || '');
          setClientAddress(c.address || '');
          setClientGstin(c.gstTaxId || '');
          setItems([{ description: `Bespoke AI Engineering Sprint`, quantity: 1, unitPrice: 30000, total: 30000, hsnSac: '998313' }]);
        }
      } else if (clients.length > 0) {
        setTargetType('client');
        setSelectedLeadId('');
        setSelectedClientId(clients[0].id);
        setClientName(clients[0].company || clients[0].name);
        setLeadName(clients[0].name);
        setClientEmail(clients[0].email || '');
        setClientAddress(clients[0].address || '');
        setClientGstin(clients[0].gstTaxId || '');
        setItems([{ description: `AI Automation & Core Platform Development`, quantity: 1, unitPrice: 25000, total: 25000, hsnSac: '998313' }]);
      }
    }
  }, [isOpen, existingQuotation, initialLeadId, initialClientId]);

  // Handle client selection change
  const handleClientChange = (clientId: string) => {
    setSelectedClientId(clientId);
    setSelectedLeadId('');
    const c = clients.find(cl => cl.id === clientId);
    if (c) {
      setClientName(c.company || c.name);
      setLeadName(c.name);
      setClientEmail(c.email || '');
      setClientAddress(c.address || '');
      setClientGstin(c.gstTaxId || '');
    }
  };

  // Handle lead selection change
  const handleLeadChange = (leadId: string) => {
    setSelectedLeadId(leadId);
    setSelectedClientId('');
    const l = leads.find(ld => ld.id === leadId);
    if (l) {
      setLeadName(l.name);
      setClientName(l.company || l.name);
      setClientEmail(l.email || '');
      setClientAddress(l.location || '');
      if (l.estimatedDealValue && l.estimatedDealValue > 0) {
        setItems(prev => prev.map((it, idx) => idx === 0 ? { ...it, description: `${l.interestedService} Implementation`, unitPrice: l.estimatedDealValue, total: it.quantity * l.estimatedDealValue } : it));
      }
    }
  };

  // Item management
  const handleAddItem = () => {
    setItems(prev => [
      ...prev,
      { description: 'Additional Deliverable / Module', quantity: 1, unitPrice: 10000, total: 10000, hsnSac: '998313' }
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) {
      toast.warning('At least one item required', 'A quotation must contain at least 1 line item.');
      return;
    }
    setItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof QuotationItem, value: any) => {
    setItems(prev => {
      const copy = [...prev];
      const nextVal = (field === 'quantity' || field === 'unitPrice') ? (Number(value) || 0) : value;
      const item = { ...copy[index], [field]: nextVal };
      if (field === 'quantity' || field === 'unitPrice') {
        const qty = Number(item.quantity) || 0;
        const price = Number(item.unitPrice) || 0;
        item.total = Math.round(qty * price);
      }
      copy[index] = item;
      return copy;
    });
  };

  // Calculated totals
  const subtotal = items.reduce((sum, it) => sum + (it.total || 0), 0);
  const netSubtotal = Math.max(0, subtotal - (Number(discountAmount) || 0));
  const effectiveTaxRate = isGst ? (Number(taxRate) || 18) : 0;
  const tax = isGst ? Math.round(netSubtotal * (effectiveTaxRate / 100)) : 0;
  const grandTotal = netSubtotal + tax;

  const cgst = isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0;
  const sgst = isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0;
  const igst = isGst && gstType === 'IGST' ? tax : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!clientName.trim()) {
      toast.error('Recipient Required', 'Please enter or select a recipient company or client.');
      return;
    }

    if (!quotationNumber.trim()) {
      toast.error('Quotation Number Required', 'Please enter a unique quotation reference number.');
      return;
    }

    // Fallback: If targetType is client but selectedClientId was not explicitly picked, attempt matching by clientName
    let resolvedClientId = selectedClientId;
    if (targetType === 'client' && !resolvedClientId && clientName) {
      const match = clients.find(c =>
        c.company.toLowerCase().trim() === clientName.toLowerCase().trim() ||
        c.name.toLowerCase().trim() === clientName.toLowerCase().trim()
      );
      if (match) resolvedClientId = match.id;
    }

    // Fallback for lead
    let resolvedLeadId = selectedLeadId;
    if (targetType === 'lead' && !resolvedLeadId && (leadName || clientName)) {
      const match = leads.find(l =>
        l.name.toLowerCase().trim() === (leadName || clientName).toLowerCase().trim() ||
        (l.company && l.company.toLowerCase().trim() === (clientName || leadName).toLowerCase().trim())
      );
      if (match) resolvedLeadId = match.id;
    }

    const firstItemDesc = items[0]?.description || 'Commercial Scope Delivery';

    const payload: Omit<Quotation, 'id' | 'createdAt' | 'updatedAt'> = {
      quotationNumber: quotationNumber.trim(),
      currency,
      targetType: targetType === 'lead' ? 'Lead' : 'Client',
      leadId: targetType === 'lead' ? (resolvedLeadId || undefined) : undefined,
      leadName: leadName.trim() || undefined,
      contactPerson: leadName.trim() || undefined,
      clientId: targetType === 'client' ? (resolvedClientId || undefined) : undefined,
      clientName: clientName.trim(),
      recipientName: leadName.trim() || clientName.trim(),
      companyName: clientName.trim(),
      company: clientName.trim(),
      clientEmail: clientEmail.trim() || undefined,
      clientAddress: clientAddress.trim() || undefined,
      serviceTitle: firstItemDesc,
      title: firstItemDesc,
      projectId: selectedProjectId || undefined,
      projectName: selectedProjectId ? projects.find(p => p.id === selectedProjectId)?.name : (projectName.trim() || undefined),
      issueDate,
      validUntil,
      items,
      subtotal,
      discountAmount: Number(discountAmount) || 0,
      isGst,
      gstType: isGst ? gstType : undefined,
      taxRate: effectiveTaxRate,
      tax,
      cgst,
      sgst,
      igst,
      total: grandTotal,
      status,
      clientGstin: clientGstin.trim() || undefined,
      hsnSacCode: hsnSacCode.trim() || '998313',
      notes: notes.trim() || undefined,
      termsConditions: termsConditions.trim() || undefined
    };

    if (onSave) {
      onSave(payload);
    } else if (store) {
      if (existingQuotation) {
        store.updateQuotation(existingQuotation.id, payload);
        toast.success('Quotation Updated', `Quotation ${payload.quotationNumber} updated successfully.`);
      } else {
        store.addQuotation(payload);
        toast.success('Quotation Created', `Quotation ${payload.quotationNumber} created successfully.`);
      }
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <NativeModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="quotation-modal-title"
      backdropClassName="backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[94dvh]"
      >
        {/* Modal Header */}
        <div className="p-4 sm:px-6 bg-gray-50 border-b border-gray-100 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white font-black italic flex items-center justify-center text-sm shadow-sm shrink-0">
              Q
            </div>
            <div>
              <h3 id="quotation-modal-title" className="font-extrabold text-sm text-gray-900 leading-none">
                {existingQuotation ? `Edit Quotation ${existingQuotation.quotationNumber}` : 'Create Commercial Quotation'}
              </h3>
              <span className="text-[11px] text-gray-400 block mt-0.5">
                Build itemized deliverables, pricing schedules, discounts &amp; terms
              </span>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close quotation modal"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-black rounded-lg hover:bg-gray-200 transition-colors cursor-pointer btn-press"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Form Content */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 overflow-y-auto crm-scrollbar flex-1 space-y-6 text-xs text-gray-800">
          {/* Target Type Selector */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-2">
              Quotation Recipient Category:
            </label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setTargetType('client');
                  setSelectedLeadId('');
                  const c = clients.find(cl => cl.id === selectedClientId) || clients[0];
                  if (c) {
                    setSelectedClientId(c.id);
                    setClientName(c.company || c.name);
                    setLeadName(c.name);
                    setClientEmail(c.email || '');
                    setClientAddress(c.address || '');
                    setClientGstin(c.gstTaxId || '');
                  }
                }}
                className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                  targetType === 'client'
                    ? 'bg-black text-[#CCFF00] border-black shadow-sm'
                    : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                }`}
              >
                <Building size={14} /> Existing Client Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setTargetType('lead');
                  setSelectedClientId('');
                  setClientGstin('');
                  const l = leads.find(ld => ld.id === selectedLeadId) || leads[0];
                  if (l) {
                    setSelectedLeadId(l.id);
                    setLeadName(l.name);
                    setClientName(l.company || l.name);
                    setClientEmail(l.email || '');
                    setClientAddress(l.location || '');
                  }
                }}
                className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                  targetType === 'lead'
                    ? 'bg-black text-[#CCFF00] border-black shadow-sm'
                    : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                }`}
              >
                <UserCheck size={14} /> Prospective Deal / Lead
              </button>
            </div>
          </div>

          {/* Recipient Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-gray-50 rounded-2xl border border-gray-100">
            {targetType === 'client' ? (
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Select Client Account:</label>
                <CustomSelect
                  ariaLabel="Select Client Account"
                  value={selectedClientId}
                  onChange={(val) => handleClientChange(val)}
                  buttonClassName="bg-white"
                  options={[
                    { value: '', label: '-- Choose Existing Client --' },
                    ...clients.map(c => ({ value: c.id, label: `${c.company} (${c.name})` }))
                  ]}
                />
              </div>
            ) : (
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Select Lead Opportunity:</label>
                <CustomSelect
                  ariaLabel="Select Lead Opportunity"
                  value={selectedLeadId}
                  onChange={(val) => handleLeadChange(val)}
                  buttonClassName="bg-white"
                  options={[
                    { value: '', label: '-- Choose Active Lead --' },
                    ...leads.map(l => ({ value: l.id, label: `${l.name} - ${l.company || 'No Company'} (₹${l.estimatedDealValue?.toLocaleString('en-IN')})` }))
                  ]}
                />
              </div>
            )}

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Client / Company Name *:</label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g. Apex Global Logistics"
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 outline-none focus:border-black"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Contact Person Name:</label>
              <input
                type="text"
                value={leadName}
                onChange={(e) => setLeadName(e.target.value)}
                placeholder="e.g. Rahul Sharma"
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium text-gray-900 outline-none focus:border-black"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Client GSTIN (if registered):</label>
              <input
                type="text"
                value={clientGstin}
                onChange={(e) => setClientGstin(e.target.value)}
                placeholder="e.g. 29ABCDE1234F1Z5"
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-mono font-medium text-gray-900 outline-none focus:border-black uppercase"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Billing / Client Address:</label>
              <input
                type="text"
                value={clientAddress}
                onChange={(e) => setClientAddress(e.target.value)}
                placeholder="City, State, Country"
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium text-gray-900 outline-none focus:border-black"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Client Reference Contact:</label>
              <input
                type="text"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="billing@company.com or WhatsApp handle"
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium text-gray-900 outline-none focus:border-black"
              />
            </div>

            {projects.length > 0 && (
              <div className="sm:col-span-2">
                <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Linked Project (Optional):</label>
                <CustomSelect
                  ariaLabel="Linked Project"
                  value={selectedProjectId}
                  onChange={(val) => {
                    setSelectedProjectId(val);
                    const p = projects.find(pr => pr.id === val);
                    setProjectName(p ? p.name : '');
                  }}
                  buttonClassName="bg-white"
                  options={[
                    { value: '', label: '-- No Linked Project (Standalone Proposal) --' },
                    ...projects.map(p => ({ value: p.id, label: `${p.name} (${p.clientName})` }))
                  ]}
                />
              </div>
            )}
          </div>

          {/* Reference, Currency & Validity Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Quotation Ref #:</label>
              <input
                type="text"
                required
                value={quotationNumber}
                onChange={(e) => setQuotationNumber(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-gray-900 outline-none focus:border-black"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Currency:</label>
              <CustomSelect
                ariaLabel="Quotation Currency"
                value={currency}
                onChange={(val) => setCurrency(val as Currency)}
                buttonClassName="bg-white font-bold"
                options={[
                  { value: 'INR', label: '₹ INR' },
                  { value: 'USD', label: '$ USD' },
                  { value: 'EUR', label: '€ EUR' },
                  { value: 'GBP', label: '£ GBP' },
                  { value: 'AED', label: 'AED' }
                ]}
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Issue Date:</label>
              <CustomDatePicker
                ariaLabel="Issue Date"
                required
                value={issueDate}
                onChange={(val) => setIssueDate(val)}
                triggerClassName="bg-white"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Valid Until (14d):</label>
              <CustomDatePicker
                ariaLabel="Valid Until"
                required
                value={validUntil}
                onChange={(val) => setValidUntil(val)}
                triggerClassName="bg-white"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Quotation Status:</label>
              <CustomSelect
                ariaLabel="Quotation Status"
                value={status}
                onChange={(val) => setStatus(val as QuotationStatus)}
                buttonClassName="bg-white"
                options={[
                  { value: 'Draft', label: 'Draft' },
                  { value: 'Sent', label: 'Sent to Customer' },
                  { value: 'Accepted', label: 'Accepted by Customer' },
                  { value: 'Declined', label: 'Declined' },
                  { value: 'Expired', label: 'Expired' }
                ]}
              />
            </div>
          </div>

          {/* Scope Deliverables (Line Items) Builder */}
          <div>
            <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 block">Deliverables &amp; Scope Breakdown</span>
                <span className="text-[11px] text-gray-400">Add granular sprints, services or custom deliverables</span>
              </div>
              <button
                type="button"
                onClick={handleAddItem}
                className="px-3 py-1.5 bg-black hover:bg-gray-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-press"
              >
                <Plus size={13} className="text-[#CCFF00]" /> Add Item
              </button>
            </div>

            <div className="border border-gray-200 rounded-2xl overflow-hidden">
              <div className="hidden sm:grid bg-gray-50 border-b border-gray-200 px-4 py-2.5 grid-cols-12 gap-2 text-[10px] font-bold uppercase text-gray-600">
                <span className="col-span-6">Scope / Deliverable Description</span>
                <span className="col-span-2 text-center">SAC Code</span>
                <span className="col-span-1 text-center">Qty</span>
                <span className="col-span-2 text-right">Unit Rate ({getCurrencySymbol(currency)})</span>
                <span className="col-span-1 text-center"></span>
              </div>

              <div className="divide-y divide-gray-100 p-2 sm:p-2 space-y-2">
                {items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center pt-2 first:pt-0 sm:pt-0">
                    <div className="sm:col-span-6">
                      <span className="sm:hidden text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Deliverable Description</span>
                      <input
                        type="text"
                        required
                        value={item.description}
                        onChange={(e) => handleItemChange(idx, 'description', e.target.value)}
                        placeholder="Description of sprint or technical deliverable"
                        className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 outline-none focus:border-black"
                      />
                    </div>
                    <div className="grid grid-cols-3 sm:contents gap-2">
                      <div className="sm:col-span-2">
                        <span className="sm:hidden text-[10px] font-bold uppercase text-gray-400 block mb-0.5">SAC Code</span>
                        <input
                          type="text"
                          value={item.hsnSac || hsnSacCode}
                          onChange={(e) => handleItemChange(idx, 'hsnSac', e.target.value)}
                          placeholder="998313"
                          className="w-full bg-white border border-gray-200 rounded-lg px-2 py-1.5 text-xs text-center font-mono text-gray-700 outline-none focus:border-black"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <span className="sm:hidden text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Qty</span>
                        <input
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                          className="w-full bg-white border border-gray-200 rounded-lg px-1.5 py-1.5 text-xs text-center font-semibold text-gray-900 outline-none focus:border-black"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <span className="sm:hidden text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Rate (₹)</span>
                        <input
                          type="number"
                          min="0"
                          step="500"
                          value={item.unitPrice}
                          onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.value)}
                          className="w-full bg-white border border-gray-200 rounded-lg px-2 py-1.5 text-xs text-right font-mono font-semibold text-gray-900 outline-none focus:border-black"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-1 flex items-center justify-end sm:justify-center">
                      <button
                        type="button"
                        aria-label={`Remove line item ${idx + 1}`}
                        onClick={() => handleRemoveItem(idx)}
                        className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer flex items-center gap-1 text-[11px]"
                        title="Delete line item"
                      >
                        <Trash2 size={13} />
                        <span className="sm:hidden font-semibold">Remove</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Pricing, Tax Classification & Calculations */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-gray-100">
            {/* Left: Tax & Discount Config */}
            <div className="space-y-4">
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1.5">Tax Classification Mode:</label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 p-2 bg-gray-50 rounded-xl border border-gray-200 text-xs font-semibold cursor-pointer">
                    <input
                      type="radio"
                      name="taxMode"
                      checked={isGst && gstType === 'IGST'}
                      onChange={() => { setIsGst(true); setGstType('IGST'); if (!taxRate) setTaxRate(18); }}
                    />
                    <span>Inter-State (IGST)</span>
                  </label>
                  <label className="flex items-center gap-1.5 p-2 bg-gray-50 rounded-xl border border-gray-200 text-xs font-semibold cursor-pointer">
                    <input
                      type="radio"
                      name="taxMode"
                      checked={isGst && gstType === 'CGST_SGST'}
                      onChange={() => { setIsGst(true); setGstType('CGST_SGST'); if (!taxRate) setTaxRate(18); }}
                    />
                    <span>Intra-State (CGST + SGST)</span>
                  </label>
                  <label className="flex items-center gap-1.5 p-2 bg-gray-50 rounded-xl border border-gray-200 text-xs font-semibold cursor-pointer">
                    <input
                      type="radio"
                      name="taxMode"
                      checked={!isGst}
                      onChange={() => { setIsGst(false); setTaxRate(0); }}
                    />
                    <span>Non-GST / Export</span>
                  </label>
                </div>
              </div>

              {isGst && (
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">GST Tax Rate:</label>
                  <CustomSelect
                    ariaLabel="Quotation Tax Rate"
                    value={String(taxRate)}
                    onChange={(val) => setTaxRate(Number(val))}
                    buttonClassName="bg-white font-bold"
                    options={[
                      { value: '18', label: '18% GST (Standard IT/SaaS)' },
                      { value: '12', label: '12% GST' },
                      { value: '5', label: '5% GST' },
                      { value: '28', label: '28% GST' },
                      { value: '0', label: '0% Exempt' },
                    ]}
                  />
                </div>
              )}

              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Commercial Discount ({getCurrencySymbol(currency)}):</label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value))}
                  placeholder="0"
                  className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-mono font-semibold text-emerald-700 outline-none focus:border-black"
                />
              </div>
            </div>

            {/* Right: Calculated Summary Box */}
            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100 space-y-2 text-xs">
              <span className="font-extrabold uppercase text-gray-900 block text-[11px] mb-2">Quotation Financial Summary ({currency})</span>
              <div className="flex justify-between text-gray-600">
                <span>Items Subtotal:</span>
                <span className="font-mono font-bold text-gray-900">{getCurrencySymbol(currency)}{subtotal.toLocaleString('en-IN')}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Special Discount:</span>
                  <span className="font-mono">- {getCurrencySymbol(currency)}{discountAmount.toLocaleString('en-IN')}</span>
                </div>
              )}
              {isGst ? (
                gstType === 'CGST_SGST' ? (
                  <>
                    <div className="flex justify-between text-gray-600">
                      <span>CGST ({effectiveTaxRate / 2}%):</span>
                      <span className="font-mono text-gray-900">{getCurrencySymbol(currency)}{cgst.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between text-gray-600">
                      <span>SGST ({effectiveTaxRate / 2}%):</span>
                      <span className="font-mono text-gray-900">{getCurrencySymbol(currency)}{sgst.toLocaleString('en-IN')}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-gray-600">
                    <span>IGST ({effectiveTaxRate}%):</span>
                    <span className="font-mono text-gray-900">{getCurrencySymbol(currency)}{igst.toLocaleString('en-IN')}</span>
                  </div>
                )
              ) : (
                <div className="flex justify-between text-gray-500 text-[11px]">
                  <span>GST:</span>
                  <span>Zero-Rated Export / LUT</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t-2 border-gray-900 text-sm font-extrabold text-gray-900">
                <span>Estimated Grand Total:</span>
                <span className="font-mono text-indigo-700">{getCurrencySymbol(currency)}{grandTotal.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>

          {/* Scope Notes & Terms Editor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gray-100">
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Internal Notes & Scope Clarifications:</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes on client expectations, custom integrations, or architecture requirements..."
                className="w-full bg-white border border-gray-200 rounded-xl p-3 text-xs text-gray-900 outline-none focus:border-black resize-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Commercial Terms & Conditions:</label>
              <textarea
                rows={3}
                value={termsConditions}
                onChange={(e) => setTermsConditions(e.target.value)}
                placeholder="Payment terms, timeline, revision rules..."
                className="w-full bg-white border border-gray-200 rounded-xl p-3 text-xs text-gray-900 outline-none focus:border-black resize-none"
              />
            </div>
          </div>

          {/* Form Action Buttons */}
          <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-black rounded-xl hover:bg-gray-100 cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 bg-black hover:bg-gray-800 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 shadow-md cursor-pointer transition-colors btn-press"
            >
              <CheckCircle2 size={14} className="text-[#CCFF00]" />
              <span>{existingQuotation ? 'Save Changes' : 'Generate Quotation'}</span>
            </button>
          </div>
        </form>
      </motion.div>
    </NativeModal>
  );
};

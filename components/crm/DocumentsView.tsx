import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FileText, Plus, Search, Download, ExternalLink, Filter, CheckCircle2,
  Clock, Shield, X, Sparkles, Folder, Edit3, Trash2, UploadCloud,
  Layers, IndianRupee, Eye, CheckCircle, AlertCircle, ArrowUpRight,
  Briefcase, Users, FileCheck, Calendar, ArrowRight, Printer,
  Send, Copy, Check, ShieldCheck, PenTool, Ban
} from 'lucide-react';
import { Agreement, AgreementTemplate, DocumentItem, AgreementType, AgreementStatus } from '../../types/crm';
import { useCrmStore } from '../../lib/crmStore';
import { sanitizeSafeUrl } from '../../lib/crmHelpers';
import { crmService } from '../../lib/crmService';
import { AGX_BRAND } from '../../lib/pdfTemplates';
import { exportService } from '../../lib/exportService';
import { buildSigningUrl, downloadSignedAgreementPdf } from '../../lib/agreementPdf';
import { toast } from '../../lib/toastStore';
import { NativeModal } from '../ui/NativeModal';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { AgreementTemplateBuilderModal } from '../signing/AgreementTemplateBuilderModal';
import { SendAgreementModal } from '../signing/SendAgreementModal';
import { AgreementCertificateModal } from '../signing/AgreementCertificateModal';
import { AgreementDocumentCanvas } from '../signing/AgreementDocumentCanvas';
import { BatchActionBar } from './BatchActionBar';

interface DocumentsViewProps {
  store: ReturnType<typeof useCrmStore>;
  onNavigate: (route: string, entityId?: string) => void;
  initialSelectedId?: string;
}

const AGREEMENT_TYPES: AgreementType[] = [
  'Master Service Agreement',
  'NDA',
  'Statement of Work',
  'Retainer',
  'Proposal',
  'Client Onboarding Kit'
];

const AGREEMENT_STATUSES: { status: AgreementStatus; label: string; badge: string }[] = [
  { status: 'Draft', label: 'Draft', badge: 'bg-gray-100 text-gray-700' },
  { status: 'Sent', label: 'Sent', badge: 'bg-blue-100 text-blue-700' },
  { status: 'Viewed', label: 'Viewed', badge: 'bg-purple-100 text-purple-700' },
  { status: 'Partially Signed', label: 'Partially Signed', badge: 'bg-indigo-100 text-indigo-700' },
  { status: 'Signed', label: 'Signed', badge: 'bg-emerald-100 text-emerald-700' },
  { status: 'Declined', label: 'Declined', badge: 'bg-rose-100 text-rose-700' },
  { status: 'Voided', label: 'Voided', badge: 'bg-slate-200 text-slate-700' }
];

const statusBadgeClass = (status: string) => {
  switch (status) {
    case 'Signed':
      return 'bg-emerald-100 text-emerald-800';
    case 'Sent':
      return 'bg-blue-100 text-blue-800';
    case 'Viewed':
      return 'bg-purple-100 text-purple-800';
    case 'Partially Signed':
      return 'bg-indigo-100 text-indigo-800';
    case 'Declined':
      return 'bg-rose-100 text-rose-800';
    case 'Voided':
    case 'Cancelled':
      return 'bg-slate-200 text-slate-700';
    default:
      return 'bg-amber-100 text-amber-800';
  }
};

export const DocumentsView: React.FC<DocumentsViewProps> = ({ store, onNavigate, initialSelectedId }) => {
  const {
    agreements, addAgreement, addAgreementAsync, updateAgreement, deleteAgreement,
    agreementTemplates, addAgreementTemplate, updateAgreementTemplate, deleteAgreementTemplate,
    sendAgreementForSigning, voidAgreementSigning,
    documents, addDocument, deleteDocument,
    clients, projects, leads, currentUser,
    canPerformAction, batchMutateRecords
  } = store;

  const [activeTab, setActiveTab] = useState<'Agreements' | 'Templates' | 'Files'>('Agreements');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClientFilter, setSelectedClientFilter] = useState<string>('All');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('All');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('All');
  const [selectedDocTypeFilter, setSelectedDocTypeFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'value' | 'expiry' | 'recent' | 'name'>('value');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);

  // Modals & Drawer State
  const [selectedAgreement, setSelectedAgreement] = useState<Agreement | null>(null);
  const [previewingAgreement, setPreviewingAgreement] = useState<Agreement | null>(null);
  const [isAddAgreementModalOpen, setIsAddAgreementModalOpen] = useState(false);
  const [isAddDocModalOpen, setIsAddDocModalOpen] = useState(false);
  const [editingAgreement, setEditingAgreement] = useState<Agreement | null>(null);
  const [agreementToDelete, setAgreementToDelete] = useState<Agreement | null>(null);
  const [docToDelete, setDocToDelete] = useState<DocumentItem | null>(null);

  // DocuSeal-Inspired Builder, Send & Certificate Modals
  const [isTemplateBuilderOpen, setIsTemplateBuilderOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<AgreementTemplate | null>(null);
  const [templateToDelete, setTemplateToDelete] = useState<AgreementTemplate | null>(null);
  const [sendWizardState, setSendWizardState] = useState<{
    isOpen: boolean;
    existingAgreement?: Agreement | null;
    defaultClientId?: string;
    defaultProjectId?: string;
    defaultLeadId?: string;
  }>({ isOpen: false });
  const [certificateAgreement, setCertificateAgreement] = useState<Agreement | null>(null);
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);
  const [isVoidingId, setIsVoidingId] = useState<string | null>(null);

  // File Upload State
  const [isUploading, setIsUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Auto-select agreement, onboarding send flow, or document if navigated with ID
  useEffect(() => {
    if (initialSelectedId === 'new') {
      setActiveTab('Agreements');
      setSendWizardState({ isOpen: true });
      onNavigate('documents', undefined);
    } else if (initialSelectedId === 'new-blank') {
      setActiveTab('Agreements');
      setIsAddAgreementModalOpen(true);
      onNavigate('documents', undefined);
    } else if (initialSelectedId === 'new-doc') {
      setActiveTab('Files');
      setIsAddDocModalOpen(true);
      onNavigate('documents', undefined);
    } else if (initialSelectedId === 'templates') {
      setActiveTab('Templates');
      onNavigate('documents', undefined);
    } else if (initialSelectedId?.startsWith('onboard-client:')) {
      const cId = initialSelectedId.slice('onboard-client:'.length);
      setActiveTab('Agreements');
      setSendWizardState({ isOpen: true, defaultClientId: cId });
      onNavigate('documents', undefined);
    } else if (initialSelectedId?.startsWith('send:')) {
      const agrId = initialSelectedId.slice('send:'.length);
      const agrMatch = agreements.find(a => a.id === agrId);
      if (agrId && agreements.length === 0) return;
      setActiveTab('Agreements');
      if (agrMatch) {
        setSendWizardState({ isOpen: true, existingAgreement: agrMatch });
      } else {
        setSendWizardState({ isOpen: true });
      }
      onNavigate('documents', undefined);
    } else if (initialSelectedId) {
      const agrMatch = agreements.find(a => a.id === initialSelectedId);
      if (agrMatch) {
        setActiveTab('Agreements');
        setSelectedAgreement(agrMatch);
        onNavigate('documents', undefined);
      } else {
        const docMatch = documents.find(d => d.id === initialSelectedId);
        if (docMatch) {
          setActiveTab('Files');
          setSearchQuery(docMatch.title);
          onNavigate('documents', undefined);
        }
      }
    }
  }, [initialSelectedId, agreements, documents, onNavigate]);

  // Form State for New Agreement
  const [newAgreement, setNewAgreement] = useState({
    name: '',
    agreementType: 'Master Service Agreement' as AgreementType,
    clientId: '',
    clientName: '',
    projectId: '',
    projectName: '',
    leadId: '',
    startDate: new Date().toISOString().split('T')[0],
    expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    commercialValue: 25000,
    status: 'Draft' as AgreementStatus,
    fileUrl: '#'
  });

  // Form State for New Document
  const [newDoc, setNewDoc] = useState({
    title: '',
    docType: 'Specification' as const,
    clientId: clients[0]?.id || '',
    clientName: clients[0]?.company || '',
    fileUrl: '#',
    fileSize: '1.8 MB',
    uploadedBy: currentUser?.fullName || 'Abhinav'
  });

  // Legal & Documents KPI Metrics
  const workspaceMetrics = useMemo(() => {
    const totalAgreements = agreements.length;
    const signedAgreements = agreements.filter(a => a.status === 'Signed').length;
    const pendingSignatures = agreements.filter(a => ['Draft', 'Sent', 'Viewed', 'Partially Signed'].includes(a.status)).length;
    const totalContractedValue = agreements.reduce((sum, a) => sum + (a.commercialValue || 0), 0);
    const totalDocs = documents.length;

    return {
      totalAgreements,
      signedAgreements,
      pendingSignatures,
      totalContractedValue,
      totalDocs
    };
  }, [agreements, documents]);

  // Dynamic filter options
  const dynamicClients = useMemo(() => {
    const set = new Set<string>();
    clients.forEach(c => set.add(c.company));
    agreements.forEach(a => { if (a.clientName) set.add(a.clientName); });
    documents.forEach(d => { if (d.clientName) set.add(d.clientName); });
    return Array.from(set);
  }, [clients, agreements, documents]);

  // Filtered and Sorted Agreements
  const filteredAgreements = useMemo(() => {
    let result = agreements.filter(a => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q ||
        a.name.toLowerCase().includes(q) ||
        a.clientName.toLowerCase().includes(q) ||
        a.agreementType.toLowerCase().includes(q) ||
        (a.projectName && a.projectName.toLowerCase().includes(q));

      const matchesClient = selectedClientFilter === 'All' || a.clientName === selectedClientFilter || a.clientId === selectedClientFilter;
      const matchesType = selectedTypeFilter === 'All' || a.agreementType === selectedTypeFilter;
      const matchesStatus = selectedStatusFilter === 'All' || a.status === selectedStatusFilter;

      return matchesSearch && matchesClient && matchesType && matchesStatus;
    });

    return result.sort((a, b) => {
      if (sortBy === 'value') return (b.commercialValue || 0) - (a.commercialValue || 0);
      if (sortBy === 'expiry') return new Date(a.expiryDate || '').getTime() - new Date(b.expiryDate || '').getTime();
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return new Date(b.createdAt || '').getTime() - new Date(a.createdAt || '').getTime();
    });
  }, [agreements, searchQuery, selectedClientFilter, selectedTypeFilter, selectedStatusFilter, sortBy]);

  // Filtered Documents
  const filteredDocs = useMemo(() => {
    return documents.filter(d => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q ||
        d.title.toLowerCase().includes(q) ||
        (d.clientName && d.clientName.toLowerCase().includes(q)) ||
        d.docType.toLowerCase().includes(q);

      const matchesClient = selectedClientFilter === 'All' || d.clientName === selectedClientFilter || d.clientId === selectedClientFilter;
      const matchesDocType = selectedDocTypeFilter === 'All' || d.docType === selectedDocTypeFilter;

      return matchesSearch && matchesClient && matchesDocType;
    });
  }, [documents, searchQuery, selectedClientFilter, selectedDocTypeFilter]);

  // Agreement Action Handlers
  const handleCreateAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgreement.name.trim()) {
      toast.error('Validation Error', 'Please enter an agreement title.');
      return;
    }
    setIsUploading(true);
    let publicUrl = newAgreement.fileUrl;

    if (selectedFile) {
      const { publicUrl: uploadedUrl, error } = await crmService.uploadAttachment('crm-agreements', selectedFile);
      if (error || !uploadedUrl) {
        setIsUploading(false);
        const errMsg = typeof error === 'string' ? error : (error?.message || 'Could not upload agreement file.');
        toast.error('Upload Failed', errMsg);
        return;
      }
      publicUrl = uploadedUrl;
    }

    const cl = clients.find(c => c.id === newAgreement.clientId);
    const pr = projects.find(p => p.id === newAgreement.projectId);
    const ld = leads.find(l => l.id === newAgreement.leadId);
    addAgreement({
      ...newAgreement,
      fileUrl: publicUrl,
      clientId: cl ? cl.id : undefined,
      clientName: cl ? cl.company : (ld ? (ld.company || ld.name) : newAgreement.clientName || 'Client'),
      projectId: pr ? pr.id : undefined,
      projectName: pr ? pr.name : newAgreement.projectName || undefined,
      leadId: ld ? ld.id : undefined,
      leadName: ld ? (ld.company || ld.name) : undefined
    });
    setIsUploading(false);
    setSelectedFile(null);
    setNewAgreement(prev => ({ ...prev, name: '', fileUrl: '', commercialValue: 0 }));
    setIsAddAgreementModalOpen(false);
    toast.success('Agreement Created', `${newAgreement.name} registered.`);
  };

  const handleSaveEditAgreement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgreement) return;
    updateAgreement(editingAgreement.id, editingAgreement);
    if (selectedAgreement?.id === editingAgreement.id) {
      setSelectedAgreement(editingAgreement);
    }
    setEditingAgreement(null);
    toast.success('Agreement Updated', `${editingAgreement.name} saved.`);
  };

  const handleConfirmDeleteAgreement = () => {
    if (!agreementToDelete) return;
    deleteAgreement(agreementToDelete.id);
    if (selectedAgreement?.id === agreementToDelete.id) {
      setSelectedAgreement(null);
    }
    setAgreementToDelete(null);
    toast.success('Agreement Removed', 'Contract record deleted.');
  };

  const handleUpdateStatus = (agrId: string, status: AgreementStatus) => {
    updateAgreement(agrId, { status });
    if (selectedAgreement?.id === agrId) {
      setSelectedAgreement(prev => prev ? { ...prev, status } : null);
    }
    toast.success('Status Updated', `Agreement moved to ${status}`);
  };

  // Document Upload Handlers
  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDoc.title.trim()) {
      toast.error('Validation Error', 'Please enter a document title.');
      return;
    }
    setIsUploading(true);
    let publicUrl = newDoc.fileUrl;
    let sizeStr = newDoc.fileSize;

    if (selectedFile) {
      sizeStr = `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`;
      const { publicUrl: uploadedUrl, error } = await crmService.uploadAttachment('crm-documents', selectedFile);
      if (error || !uploadedUrl) {
        setIsUploading(false);
        const errMsg = typeof error === 'string' ? error : (error?.message || 'Could not upload document file.');
        toast.error('Upload Failed', errMsg);
        return;
      }
      publicUrl = uploadedUrl;
    }

    const cl = clients.find(c => c.id === newDoc.clientId);
    addDocument({
      ...newDoc,
      fileUrl: publicUrl,
      fileSize: sizeStr,
      clientName: cl ? cl.company : newDoc.clientName
    });
    setIsUploading(false);
    setSelectedFile(null);
    setNewDoc(prev => ({ ...prev, title: '', fileUrl: '', fileSize: '0 MB' }));
    setIsAddDocModalOpen(false);
    toast.success('Document Attached', `${newDoc.title} uploaded.`);
  };

  const handleConfirmDeleteDoc = () => {
    if (!docToDelete) return;
    deleteDocument(docToDelete.id);
    setDocToDelete(null);
    toast.success('Document Removed', 'File deleted.');
  };

  const handleExportCsv = () => {
    if (activeTab === 'Agreements') {
      exportService.exportToCsv('agx_agreements', filteredAgreements.map(a => ({
        ID: a.id,
        Name: a.name,
        Type: a.agreementType,
        Client: a.clientName,
        Project: a.projectName || 'General',
        CommercialINR: a.commercialValue,
        StartDate: a.startDate,
        ExpiryDate: a.expiryDate,
        Status: a.status
      })));
    } else {
      exportService.exportToCsv('agx_documents', filteredDocs.map(d => ({
        ID: d.id,
        Title: d.title,
        DocType: d.docType,
        Client: d.clientName || 'Internal',
        Size: d.fileSize,
        UploadedBy: d.uploadedBy,
        CreatedAt: d.createdAt
      })));
    }
  };

  // Reactive Selected Agreement
  const currentSelectedAgreement = selectedAgreement
    ? (agreements.find(a => a.id === selectedAgreement.id) || selectedAgreement)
    : null;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight flex items-center gap-2">
            Agreements & Document Workspace
          </h2>
          <p className="text-xs text-gray-500">
            Centralized document hub for MSAs, NDAs, technical blueprints, and client deliverables.
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <button
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 font-bold text-xs shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Download size={14} /> Export CSV
          </button>

          <button
            type="button"
            onClick={() => setIsAddDocModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-gray-800 hover:bg-gray-50 font-semibold text-xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <UploadCloud size={14} /> Upload File
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTemplate(null);
              setIsTemplateBuilderOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-gray-900 hover:bg-black text-white font-semibold text-xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <PenTool size={14} className="text-[#CCFF00]" /> Template Builder
          </button>
          <button
            type="button"
            onClick={() => setSendWizardState({ isOpen: true })}
            className="px-4 py-2 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-black text-xs shadow-md transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Send size={14} /> Send for Signing
          </button>
        </div>
      </div>

      {/* Row 1: KPI Metrics Header with Double-Bezel Architecture */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Active Contracts</span>
              <span className="text-2xl font-black text-gray-900 mt-1 block tabular-nums">
                {workspaceMetrics.signedAgreements} Signed
              </span>
              <span className="text-xs text-indigo-600 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <FileCheck size={13} /> {workspaceMetrics.totalAgreements} Total Agreements
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shadow-xs">
              <FileText size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Contracted Value</span>
              <span className="text-2xl font-black text-emerald-600 mt-1 block tabular-nums">
                ₹{workspaceMetrics.totalContractedValue.toLocaleString('en-IN')}
              </span>
              <span className="text-xs text-emerald-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <IndianRupee size={13} /> Portfolio Commitments
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-xs">
              <IndianRupee size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Technical Blueprints</span>
              <span className="text-2xl font-black text-purple-600 mt-1 block tabular-nums">
                {workspaceMetrics.totalDocs} Files
              </span>
              <span className="text-xs text-purple-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <Layers size={13} /> Specs & Deliverables
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold shadow-xs">
              <Folder size={18} />
            </div>
          </div>
        </div>

        <div className="double-bezel-outer card-tactile">
          <div className="double-bezel-inner p-5 flex items-start justify-between">
            <div>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Pending Execution</span>
              <span className="text-2xl font-black text-amber-600 mt-1 block tabular-nums">
                {workspaceMetrics.pendingSignatures} Awaiting
              </span>
              <span className="text-xs text-amber-700 font-bold flex items-center gap-1 mt-1 tabular-nums">
                <Clock size={13} /> Drafts & Out for Signature
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold shadow-xs">
              <Clock size={18} />
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Tabs & View Mode & Dynamic Filter Bar */}
      <div className="bg-white p-4 rounded-3xl border border-gray-100 shadow-sm space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <div
              role="tablist"
              aria-label="Documents workspace sections"
              className="flex items-center border-b border-gray-200 gap-1 overflow-x-auto"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'Agreements'}
                onClick={() => setActiveTab('Agreements')}
                className={`px-4 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap border-b-2 ${
                  activeTab === 'Agreements'
                    ? 'text-black border-black'
                    : 'text-gray-500 hover:text-black border-transparent'
                }`}
              >
                Agreements &amp; Signing ({agreements.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'Templates'}
                onClick={() => setActiveTab('Templates')}
                className={`px-4 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap border-b-2 ${
                  activeTab === 'Templates'
                    ? 'text-black border-black'
                    : 'text-gray-500 hover:text-black border-transparent'
                }`}
              >
                Templates ({agreementTemplates.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'Files'}
                onClick={() => setActiveTab('Files')}
                className={`px-4 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap border-b-2 ${
                  activeTab === 'Files'
                    ? 'text-black border-black'
                    : 'text-gray-500 hover:text-black border-transparent'
                }`}
              >
                Files &amp; Attachments ({documents.length})
              </button>
            </div>

            {activeTab !== 'Templates' && (
              <div className="flex items-center bg-gray-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === 'grid' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'
                  }`}
                >
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === 'table' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'
                  }`}
                >
                  Table
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap flex-1 justify-start xl:justify-end">
            <div className="relative w-full sm:w-56">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search contracts, files..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-xs text-gray-800 outline-none focus:border-black"
              />
            </div>

            {/* Client Filter */}
            <CustomSelect
              value={selectedClientFilter}
              onChange={(val) => setSelectedClientFilter(val)}
              ariaLabel="Filter documents by client"
              className="w-full sm:w-auto min-w-[135px] max-w-full sm:max-w-[180px]"
              triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
              options={[
                { value: 'All', label: `All Clients (${dynamicClients.length})` },
                ...dynamicClients.map(c => ({ value: c, label: c })),
              ]}
            />

            {activeTab === 'Agreements' ? (
              <>
                {/* Agreement Type Filter */}
                <CustomSelect
                  value={selectedTypeFilter}
                  onChange={(val) => setSelectedTypeFilter(val)}
                  ariaLabel="Filter agreements by type"
                  className="w-full sm:w-auto min-w-[130px] max-w-full sm:max-w-[180px]"
                  triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                  options={[
                    { value: 'All', label: 'All Types' },
                    ...AGREEMENT_TYPES.map(t => ({ value: t, label: t })),
                  ]}
                />

                {/* Status Filter */}
                <CustomSelect
                  value={selectedStatusFilter}
                  onChange={(val) => setSelectedStatusFilter(val)}
                  ariaLabel="Filter agreements by status"
                  className="w-full sm:w-auto min-w-[125px]"
                  triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                  options={[
                    { value: 'All', label: 'All Statuses' },
                    { value: 'Draft', label: 'Draft' },
                    { value: 'Sent', label: 'Sent' },
                    { value: 'Viewed', label: 'Viewed' },
                    { value: 'Partially Signed', label: 'Partially Signed' },
                    { value: 'Signed', label: 'Signed' },
                    { value: 'Declined', label: 'Declined' },
                    { value: 'Voided', label: 'Voided' },
                  ]}
                />
              </>
            ) : (
              /* Doc Type Filter */
              <CustomSelect
                value={selectedDocTypeFilter}
                onChange={(val) => setSelectedDocTypeFilter(val)}
                ariaLabel="Filter files by document type"
                className="w-full sm:w-auto min-w-[135px]"
                triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
                options={[
                  { value: 'All', label: 'All Doc Types' },
                  { value: 'Specification', label: 'Specification' },
                  { value: 'Design', label: 'UI/UX Design' },
                  { value: 'Contract', label: 'Contract' },
                  { value: 'Invoice', label: 'Invoice' },
                ]}
              />
            )}

            {/* Sorting */}
            <CustomSelect
              value={sortBy}
              onChange={(val) => setSortBy(val as any)}
              ariaLabel="Sort documents"
              className="w-full sm:w-auto min-w-[145px]"
              triggerClassName="bg-gray-50 border-gray-200 text-xs font-semibold text-gray-700 py-2"
              options={[
                { value: 'value', label: 'Sort: Value' },
                { value: 'expiry', label: 'Sort: Expiry Date' },
                { value: 'recent', label: 'Sort: Recently Added' },
                { value: 'name', label: 'Sort: Name' },
              ]}
            />
          </div>
        </div>

        {/* Active Filter Badges */}
        {(searchQuery || selectedClientFilter !== 'All' || selectedTypeFilter !== 'All' || selectedStatusFilter !== 'All' || selectedDocTypeFilter !== 'All') && (
          <div className="flex items-center gap-2 pt-2 border-t border-gray-100 text-xs text-gray-500 flex-wrap">
            <span className="font-semibold">Active Filters:</span>
            {searchQuery && (
              <span className="px-2 py-0.5 bg-gray-100 text-gray-800 rounded-md font-medium flex items-center gap-1">
                "{searchQuery}" <X size={11} className="cursor-pointer" onClick={() => setSearchQuery('')} />
              </span>
            )}
            {selectedClientFilter !== 'All' && (
              <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md font-medium flex items-center gap-1">
                Client: {selectedClientFilter} <X size={11} className="cursor-pointer" onClick={() => setSelectedClientFilter('All')} />
              </span>
            )}
            {selectedTypeFilter !== 'All' && (
              <span className="px-2 py-0.5 bg-purple-50 text-purple-700 rounded-md font-medium flex items-center gap-1">
                Type: {selectedTypeFilter} <X size={11} className="cursor-pointer" onClick={() => setSelectedTypeFilter('All')} />
              </span>
            )}
            {selectedStatusFilter !== 'All' && (
              <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md font-medium flex items-center gap-1">
                Status: {selectedStatusFilter} <X size={11} className="cursor-pointer" onClick={() => setSelectedStatusFilter('All')} />
              </span>
            )}
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedClientFilter('All');
                setSelectedTypeFilter('All');
                setSelectedStatusFilter('All');
                setSelectedDocTypeFilter('All');
              }}
              className="text-indigo-600 font-bold hover:underline ml-auto cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Row 3: TAB 1 - LEGAL AGREEMENTS */}
      {activeTab === 'Agreements' && (
        <>
          {viewMode === 'grid' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredAgreements.length === 0 ? (
                <div className="col-span-full bg-white rounded-3xl p-12 text-center text-gray-400 border border-dashed border-gray-200">
                  <FileText size={36} className="mx-auto mb-2 opacity-30" />
                  <p className="text-xs">No legal agreements match the specified filters.</p>
                </div>
              ) : (
                filteredAgreements.map((agr) => (
                  <div
                    key={agr.id}
                    onClick={() => setSelectedAgreement(agr)}
                    className={`bg-white rounded-3xl p-6 border transition-all flex flex-col justify-between relative group cursor-pointer ${
                      selectedAgreement?.id === agr.id
                        ? 'border-black shadow-lg ring-2 ring-black/5'
                        : 'border-gray-100 hover:border-gray-300 shadow-sm hover:shadow-md'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[9px] font-extrabold px-2.5 py-0.5 rounded-full ${statusBadgeClass(agr.status)}`}>
                            {agr.status}
                          </span>
                          {agr.signers && agr.signers.length > 0 && (
                            <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                              {agr.signers.filter(s => s.status === 'Signed').length}/{agr.signers.length} signed
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          {agr.status !== 'Signed' && agr.status !== 'Voided' && (
                            <button
                              type="button"
                              onClick={() => setSendWizardState({ isOpen: true, existingAgreement: agr })}
                              className="p-1 text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer"
                              title="Send / Resend for E-Signature"
                            >
                              <Send size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setCertificateAgreement(agr)}
                            className="p-1 text-gray-400 hover:text-emerald-600 rounded cursor-pointer"
                            title="Signing Audit & Certificate"
                          >
                            <ShieldCheck size={13} />
                          </button>
                          <button
                            onClick={() => setPreviewingAgreement(agr)}
                            className="p-1 text-gray-400 hover:text-indigo-600 rounded cursor-pointer"
                            title="Preview Agreement Document"
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            onClick={() => setEditingAgreement(agr)}
                            className="p-1 text-gray-400 hover:text-indigo-600 rounded cursor-pointer"
                            title="Edit Agreement"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            onClick={() => setAgreementToDelete(agr)}
                            className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                            title="Delete Agreement"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <h4 className="font-extrabold text-sm text-gray-900 mb-1 group-hover:text-indigo-600 transition-colors line-clamp-1">
                        {agr.name}
                      </h4>
                      <p className="text-xs text-gray-400 mb-3">
                        Client: <strong className="text-gray-700">{agr.clientName}</strong> {agr.projectName ? `• ${agr.projectName}` : ''}
                      </p>

                      <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100 text-xs space-y-1.5 text-gray-600">
                        <div className="flex justify-between">
                          <span className="text-gray-400">Type:</span>
                          <span className="font-semibold text-gray-800">{agr.agreementType}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-400">Commercial Value:</span>
                          <span className="font-bold text-gray-900">₹{agr.commercialValue?.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-400">Period:</span>
                          <span>{agr.startDate} → {agr.expiryDate}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs">
                      <span className="text-gray-400 text-[10px] font-mono">ID: {agr.id.slice(0, 8)}...</span>
                      <span className="font-bold text-gray-900 flex items-center gap-1 group-hover:text-indigo-600">
                        Inspect <ArrowRight size={12} />
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {viewMode === 'table' && (
            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="agx-responsive-table-wrap">
                <table className="w-full text-left text-xs agx-stack-table">
                  <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider whitespace-nowrap">
                    <tr>
                      <th scope="col" className="py-3.5 px-4">Agreement Name</th>
                      <th scope="col" className="py-3.5 px-3">Client &amp; Project</th>
                      <th scope="col" className="py-3.5 px-3">Agreement Type</th>
                      <th scope="col" className="py-3.5 px-3">Commercial Value</th>
                      <th scope="col" className="py-3.5 px-3">Validity Period</th>
                      <th scope="col" className="py-3.5 px-3">Signing Status</th>
                      <th scope="col" className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-gray-700">
                    {filteredAgreements.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-gray-400 text-xs">
                          No legal agreements found.
                        </td>
                      </tr>
                    ) : (
                      filteredAgreements.map((agr) => {
                        const pendingClientSigner = agr.signers?.find(s => s.roleId !== 'agx' && s.status !== 'Signed' && s.signingToken)
                          || agr.signers?.find(s => s.status !== 'Signed' && s.signingToken);
                        return (
                        <tr
                          key={agr.id}
                          onClick={() => setSelectedAgreement(agr)}
                          className="hover:bg-gray-50/80 transition-colors cursor-pointer group"
                        >
                          <td data-label="Agreement" className="py-3.5 px-4 font-bold text-gray-900 group-hover:text-indigo-600">{agr.name}</td>
                          <td data-label="Client" className="py-3.5 px-3">
                            <div className="font-semibold text-gray-800">{agr.clientName}</div>
                            <div className="text-[10px] text-gray-400">{agr.projectName || 'General Agreement'}</div>
                          </td>
                          <td data-label="Type" className="py-3.5 px-3 text-gray-700">{agr.agreementType}</td>
                          <td data-label="Value" className="py-3.5 px-3 font-bold text-gray-900 tabular-nums">₹{agr.commercialValue?.toLocaleString('en-IN')}</td>
                          <td data-label="Period" className="py-3.5 px-3 text-gray-500">{agr.startDate} → {agr.expiryDate}</td>
                          <td data-label="Status" className="py-3.5 px-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${statusBadgeClass(agr.status)}`}>
                                {agr.status}
                              </span>
                              {agr.signers && agr.signers.length > 0 && (
                                <span className="text-[10px] font-mono text-gray-500">
                                  {agr.signers.filter(s => s.status === 'Signed').length}/{agr.signers.length}
                                </span>
                              )}
                            </div>
                          </td>
                          <td data-label="Actions" className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-1.5">
                              {pendingClientSigner && agr.status !== 'Voided' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(buildSigningUrl(pendingClientSigner.signingToken)).catch(() => {});
                                    setCopiedTokenId(pendingClientSigner.id);
                                    toast.success('Signing Link Copied', `Copied link for ${pendingClientSigner.name}`);
                                    setTimeout(() => setCopiedTokenId(null), 2000);
                                  }}
                                  className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                                  title="Copy Client Signing Link"
                                >
                                  {copiedTokenId === pendingClientSigner.id ? <Check size={11} /> : <Copy size={11} />}
                                  Link
                                </button>
                              )}
                              {agr.status !== 'Signed' && agr.status !== 'Voided' && (
                                <button
                                  type="button"
                                  onClick={() => setSendWizardState({ isOpen: true, existingAgreement: agr })}
                                  className="p-1 text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer"
                                  title="Send / Configure E-Signature"
                                >
                                  <Send size={13} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setCertificateAgreement(agr)}
                                className="p-1 text-gray-400 hover:text-emerald-600 rounded cursor-pointer"
                                title="Signing Audit & Certificate"
                              >
                                <ShieldCheck size={13} />
                              </button>
                              <button
                                onClick={() => setPreviewingAgreement(agr)}
                                className="p-1 text-gray-400 hover:text-indigo-600 rounded cursor-pointer"
                                title="Preview Agreement Document"
                              >
                                <Eye size={13} />
                              </button>
                              <button
                                onClick={() => setEditingAgreement(agr)}
                                className="p-1 text-gray-400 hover:text-black rounded cursor-pointer"
                                title="Edit Agreement"
                              >
                                <Edit3 size={13} />
                              </button>
                              <button
                                onClick={() => setAgreementToDelete(agr)}
                                className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                                title="Delete Agreement"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );})
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: DOCUSEAL-INSPIRED AGREEMENT TEMPLATES */}
      {activeTab === 'Templates' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-extrabold text-sm text-gray-900 flex items-center gap-2">
                <Sparkles size={15} className="text-indigo-600" />
                Reusable Signing Blueprints (Templates)
              </h3>
              <p className="text-xs text-gray-500">
                Design contracts or upload PDFs once, drag-and-drop signature fields, and reuse them in 1 click for every client.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingTemplate(null);
                setIsTemplateBuilderOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-black hover:bg-gray-800 text-[#CCFF00] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus size={14} /> Create New Template
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {agreementTemplates.length === 0 ? (
              <div className="col-span-full bg-white rounded-3xl p-12 text-center text-gray-400 border border-dashed border-gray-200">
                <PenTool size={36} className="mx-auto mb-2 opacity-30" />
                <p className="text-xs">No agreement templates created yet. Click &quot;Create New Template&quot; to build one.</p>
              </div>
            ) : (
              agreementTemplates
                .filter(tpl => {
                  const q = searchQuery.toLowerCase().trim();
                  return !q || tpl.name.toLowerCase().includes(q) || tpl.category.toLowerCase().includes(q);
                })
                .map((tpl) => (
                  <div
                    key={tpl.id}
                    className="bg-white rounded-3xl p-6 border border-gray-100 hover:border-gray-300 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {tpl.category}
                        </span>
                        <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                          tpl.sourceType === 'pdf' ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {tpl.sourceType === 'pdf' ? 'Uploaded PDF' : 'Smart Clauses'} • {tpl.pageCount || 1}p
                        </span>
                      </div>

                      <h4 className="font-extrabold text-sm text-gray-900 mb-1">{tpl.name}</h4>
                      <p className="text-xs text-gray-500 line-clamp-2">
                        {tpl.description || 'Reusable legal blueprint with pre-placed signature fields.'}
                      </p>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {(tpl.roles || []).map((r) => (
                          <span key={r.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-gray-100 text-gray-700 text-[10px] font-bold">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: r.color }} />
                            {r.name}
                          </span>
                        ))}
                        <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 text-[10px] font-mono font-bold">
                          {(tpl.fields || []).length} fields
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTemplate(tpl);
                            setIsTemplateBuilderOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 size={12} /> Edit Fields
                        </button>
                        {!tpl.isDefault && (
                          <button
                            type="button"
                            onClick={() => setTemplateToDelete(tpl)}
                            className="p-1.5 text-gray-400 hover:text-rose-600 rounded-xl cursor-pointer"
                            title="Delete Template"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('Agreements');
                          setSendWizardState({ isOpen: true });
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-black text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Send size={12} /> Use &amp; Send
                      </button>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* Row 4: TAB 2 - FILES & ATTACHMENTS */}
      {activeTab === 'Files' && (
        <>
          {viewMode === 'grid' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredDocs.length === 0 ? (
                <div className="col-span-full bg-white rounded-3xl p-12 text-center text-gray-400 border border-dashed border-gray-200">
                  <Folder size={36} className="mx-auto mb-2 opacity-30" />
                  <p className="text-xs">No files or attachments match the specified filters.</p>
                </div>
              ) : (
                filteredDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm hover:shadow-md transition-all flex flex-col justify-between relative group"
                  >
                    <div>
                      <div className="flex items-start justify-between mb-3">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center font-bold">
                          <FileText size={20} />
                        </div>
                        <button
                          onClick={() => setDocToDelete(doc)}
                          className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                          title="Delete File"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <h4 className="font-extrabold text-sm text-gray-900 mb-1 line-clamp-1">{doc.title}</h4>
                      <p className="text-xs text-gray-400">
                        {doc.docType} • {doc.clientName || 'AGX Internal'}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                      <span>{doc.fileSize} • By {doc.uploadedBy}</span>
                      {doc.fileUrl && doc.fileUrl !== '#' ? (
                        <a
                          href={doc.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-indigo-600 font-bold hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Download size={13} /> Open
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toast.info('Preview Unavailable', `Blueprint metadata for "${doc.title}" has no external file attached yet.`)}
                          className="text-gray-500 font-bold hover:text-gray-800 flex items-center gap-1 cursor-pointer"
                        >
                          <Eye size={13} /> Metadata Only
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {viewMode === 'table' && (
            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="responsive-table overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px] tracking-wider whitespace-nowrap">
                    <tr>
                      <th className="py-3.5 pl-4 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all documents"
                          checked={filteredDocs.length > 0 && selectedDocIds.length === filteredDocs.length}
                          onChange={(e) => setSelectedDocIds(e.target.checked ? filteredDocs.map(d => d.id) : [])}
                          className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                        />
                      </th>
                      <th className="py-3.5 px-4">Document Title</th>
                      <th className="py-3.5 px-3">Type</th>
                      <th className="py-3.5 px-3">Client Allocation</th>
                      <th className="py-3.5 px-3">File Size</th>
                      <th className="py-3.5 px-3">Uploaded By</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-gray-700">
                    {filteredDocs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-gray-400 text-xs">
                          No documents uploaded.
                        </td>
                      </tr>
                    ) : (
                      filteredDocs.map((doc) => (
                        <tr key={doc.id} className="hover:bg-gray-50/80 transition-colors">
                          <td className="py-3.5 pl-4" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Select document ${doc.title}`}
                              checked={selectedDocIds.includes(doc.id)}
                              onChange={(e) => setSelectedDocIds(prev => e.target.checked ? [...prev, doc.id] : prev.filter(id => id !== doc.id))}
                              className="w-3.5 h-3.5 rounded accent-black cursor-pointer"
                            />
                          </td>
                          <td className="py-3.5 px-4 font-bold text-gray-900">{doc.title}</td>
                          <td className="py-3.5 px-3">
                            <span className="px-2 py-0.5 rounded-full font-bold text-[10px] bg-gray-100 text-gray-800">
                              {doc.docType}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-gray-600">{doc.clientName || 'Internal AGX'}</td>
                          <td className="py-3.5 px-3 text-gray-500">{doc.fileSize}</td>
                          <td className="py-3.5 px-3 text-gray-700">{doc.uploadedBy}</td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {doc.fileUrl && doc.fileUrl !== '#' ? (
                                <a
                                  href={doc.fileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-2.5 py-1 bg-black text-white rounded-lg font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                                >
                                  <Download size={11} /> Open
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => toast.info('Preview Unavailable', `Blueprint metadata for "${doc.title}" has no external file attached yet.`)}
                                  className="px-2.5 py-1 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye size={11} /> Preview Unavailable
                                </button>
                              )}
                              <button
                                onClick={() => setDocToDelete(doc)}
                                className="p-1 text-gray-400 hover:text-rose-600 rounded cursor-pointer"
                                title="Delete File"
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
        </>
      )}

      {/* Row 5: 360° Agreement Inspection Drawer */}
      <NativeModal
        isOpen={!!currentSelectedAgreement}
        onClose={() => setSelectedAgreement(null)}
        variant="drawer"
        titleId="agreement-drawer-title"
        className="bg-white w-full max-w-2xl h-full shadow-2xl overflow-y-auto flex flex-col p-6 sm:p-8 justify-between"
      >
        {currentSelectedAgreement && (
          <>
            <div>
              {/* Drawer Header */}
              <div className="flex items-start justify-between pb-5 border-b border-gray-100">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-[9px] font-extrabold px-2.5 py-0.5 rounded-full ${statusBadgeClass(currentSelectedAgreement.status)}`}>
                      {currentSelectedAgreement.status}
                    </span>
                    <span className="text-[10px] font-bold text-gray-400">
                      {currentSelectedAgreement.agreementType}
                    </span>
                  </div>
                  <h2 id="agreement-drawer-title" className="text-xl font-extrabold text-gray-900">{currentSelectedAgreement.name}</h2>
                  <span className="text-xs text-gray-500">
                    Client Account: <strong>{currentSelectedAgreement.clientName}</strong>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingAgreement(currentSelectedAgreement)}
                    className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Edit3 size={14} /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedAgreement(null)}
                    aria-label="Close drawer"
                    className="p-2 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-900 cursor-pointer transition-colors"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* Quick Linkage Shortcuts */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 my-4">
                {currentSelectedAgreement.clientId && (
                  <button
                    type="button"
                    onClick={() => {
                      const cId = currentSelectedAgreement.clientId;
                      setSelectedAgreement(null);
                      onNavigate('clients', cId);
                    }}
                    className="py-2 px-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Users size={13} /> Client 360°
                  </button>
                )}
                {currentSelectedAgreement.projectId && (
                  <button
                    type="button"
                    onClick={() => {
                      const pId = currentSelectedAgreement.projectId;
                      setSelectedAgreement(null);
                      onNavigate('projects', pId);
                    }}
                    className="py-2 px-2 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Briefcase size={13} /> Project Hub
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAgreement(null);
                    onNavigate('finance', 'new');
                  }}
                  className="py-2 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <IndianRupee size={13} /> Issue Invoice
                </button>
              </div>

              {/* DocuSeal-Inspired E-Signature Control Panel */}
              <div className="bg-indigo-50/50 p-4 rounded-2xl border border-indigo-100 space-y-3 mb-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 block">
                      E-Signature &amp; Client Onboarding
                    </span>
                    <span className="text-xs font-bold text-gray-900">
                      {currentSelectedAgreement.signers && currentSelectedAgreement.signers.length > 0
                        ? `${currentSelectedAgreement.signers.filter(s => s.status === 'Signed').length} of ${currentSelectedAgreement.signers.length} party(ies) signed`
                        : 'Ready to send magic signing link'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setCertificateAgreement(currentSelectedAgreement)}
                      className="px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-indigo-800 hover:bg-indigo-50 font-bold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <ShieldCheck size={13} /> Audit &amp; Cert
                    </button>
                    {currentSelectedAgreement.status !== 'Signed' && currentSelectedAgreement.status !== 'Voided' && (
                      <button
                        type="button"
                        onClick={() => setSendWizardState({ isOpen: true, existingAgreement: currentSelectedAgreement })}
                        className="px-3 py-1.5 rounded-xl bg-black hover:bg-gray-800 text-[#CCFF00] font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Send size={12} /> {currentSelectedAgreement.signers?.length ? 'Resend / Edit Signers' : 'Send for Signing'}
                      </button>
                    )}
                  </div>
                </div>

                {currentSelectedAgreement.signers && currentSelectedAgreement.signers.length > 0 && (
                  <div className="space-y-2">
                    {currentSelectedAgreement.signers.map((s) => {
                      const sUrl = buildSigningUrl(s.signingToken);
                      return (
                        <div key={s.id} className="p-2.5 rounded-xl bg-white border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-extrabold text-gray-900 truncate">{s.name}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 font-bold">{s.roleName}</span>
                              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${statusBadgeClass(s.status)}`}>{s.status}</span>
                            </div>
                            <span className="text-[11px] text-gray-400 truncate block">{s.email}</span>
                          </div>
                          {s.status !== 'Signed' && s.status !== 'Declined' && currentSelectedAgreement.status !== 'Voided' && s.signingToken && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(sUrl).catch(() => {});
                                  setCopiedTokenId(s.id);
                                  toast.success('Copied Signing Link', `Link for ${s.name} copied to clipboard.`);
                                  setTimeout(() => setCopiedTokenId(null), 2000);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                              >
                                {copiedTokenId === s.id ? <Check size={12} /> : <Copy size={12} />} Copy Link
                              </button>
                              <a
                                href={sUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 rounded-lg bg-[#CCFF00] hover:bg-[#b8e600] text-black font-extrabold text-[11px] flex items-center gap-1"
                              >
                                <ExternalLink size={11} /> Kiosk Sign
                              </a>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {['Sent', 'Viewed', 'Partially Signed'].includes(currentSelectedAgreement.status) && (
                      <button
                        type="button"
                        disabled={isVoidingId === currentSelectedAgreement.id}
                        onClick={async () => {
                          setIsVoidingId(currentSelectedAgreement.id);
                          try {
                            await voidAgreementSigning(currentSelectedAgreement.id, 'Revoked from Admin CRM');
                          } finally {
                            setIsVoidingId(null);
                          }
                        }}
                        className="text-[11px] font-bold text-rose-600 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Ban size={12} /> {isVoidingId === currentSelectedAgreement.id ? 'Voiding...' : 'Void Pending Signing Links'}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 1-Click Manual Status Override */}
              <div className="bg-gray-50 p-3.5 rounded-2xl border border-gray-100 mb-5">
                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block mb-2">Quick Status Override</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {AGREEMENT_STATUSES.slice(0, 5).map(s => (
                    <button
                      type="button"
                      key={s.status}
                      onClick={() => handleUpdateStatus(currentSelectedAgreement.id, s.status)}
                      className={`px-3 py-1.5 rounded-xl font-bold text-[11px] transition-all cursor-pointer ${
                        currentSelectedAgreement.status === s.status
                          ? 'bg-black text-white shadow-sm'
                          : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Contract Commercials & Validity */}
              <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 space-y-3 mb-5">
                <h4 className="font-bold text-gray-900 text-xs">Commercial Terms & Period</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-xl border border-gray-200">
                    <span className="text-gray-400 block text-[10px]">Total Contract Value</span>
                    <strong className="text-base font-extrabold text-gray-900 tabular-nums">
                      ₹{currentSelectedAgreement.commercialValue?.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-gray-200">
                    <span className="text-gray-400 block text-[10px]">Effective Period</span>
                    <strong className="text-xs font-semibold text-gray-800 block">
                      {currentSelectedAgreement.startDate} → {currentSelectedAgreement.expiryDate}
                    </strong>
                  </div>
                </div>
              </div>

              {/* File Attachment & Download */}
              <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-gray-900 text-xs">Attached Contract Document</h4>
                    <span className="text-[10px] text-gray-400">Formal legal document preview & printable record</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewingAgreement(currentSelectedAgreement)}
                    className="px-3.5 py-1.5 bg-black hover:bg-gray-800 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-sm transition-colors shrink-0"
                  >
                    <Eye size={13} /> View Document
                  </button>
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setAgreementToDelete(currentSelectedAgreement)}
                className="text-rose-600 hover:bg-rose-50 px-3 py-2 rounded-xl font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Trash2 size={14} /> Delete Contract
              </button>
              <button
                type="button"
                onClick={() => setSelectedAgreement(null)}
                className="px-4 py-2 bg-black text-white font-bold text-xs rounded-xl hover:bg-gray-800 cursor-pointer"
              >
                Close Workspace
              </button>
            </div>
          </>
        )}
      </NativeModal>

      {/* Add Agreement Modal */}
      <NativeModal
        isOpen={isAddAgreementModalOpen}
        onClose={() => setIsAddAgreementModalOpen(false)}
        titleId="add-agreement-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
          <h3 id="add-agreement-modal-title" className="font-extrabold text-lg text-gray-900">Create Legal Agreement / SOW</h3>
          <button
            type="button"
            onClick={() => setIsAddAgreementModalOpen(false)}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleCreateAgreement} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Agreement Title *</label>
            <input type="text" required value={newAgreement.name} onChange={(e) => setNewAgreement({ ...newAgreement, name: e.target.value })} placeholder="e.g. Master Services Agreement 2026-2027" className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Agreement Type</label>
              <CustomSelect
                value={newAgreement.agreementType}
                onChange={(val) => setNewAgreement({ ...newAgreement, agreementType: val as AgreementType })}
                ariaLabel="Agreement Type"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={AGREEMENT_TYPES.map(t => ({ value: t, label: t }))}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Status</label>
              <CustomSelect
                value={newAgreement.status}
                onChange={(val) => setNewAgreement({ ...newAgreement, status: val as AgreementStatus })}
                ariaLabel="Agreement Status"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: 'Draft', label: 'Draft' },
                  { value: 'Sent', label: 'Sent' },
                  { value: 'Signed', label: 'Signed' },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Client Account Link</label>
              <CustomSelect
                value={newAgreement.clientId}
                onChange={(val) => {
                  const c = clients.find(cl => cl.id === val);
                  const clientProjects = projects.filter(p => p.clientId === val);
                  setNewAgreement({
                    ...newAgreement,
                    clientId: val,
                    clientName: c ? c.company : '',
                    projectId: clientProjects[0]?.id || '',
                    projectName: clientProjects[0]?.name || '',
                    leadId: ''
                  });
                }}
                ariaLabel="Client Account Link"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: '', label: '-- No Client Account --' },
                  ...clients.map(c => ({ value: c.id, label: c.company })),
                ]}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Or Linked Lead / Opportunity</label>
              <CustomSelect
                value={newAgreement.leadId || ''}
                onChange={(val) => {
                  const l = leads.find(le => le.id === val);
                  setNewAgreement({
                    ...newAgreement,
                    leadId: val,
                    clientName: l ? (l.company || l.name) : '',
                    clientId: '',
                    projectId: '',
                    projectName: ''
                  });
                }}
                ariaLabel="Linked Lead Opportunity"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: '', label: '-- No Lead Opportunity --' },
                  ...leads.map(l => ({ value: l.id, label: `${l.company || l.name} (${l.status})` })),
                ]}
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Commercial Value (₹)</label>
            <input type="number" min="0" value={newAgreement.commercialValue} onChange={(e) => setNewAgreement({ ...newAgreement, commercialValue: Number(e.target.value) })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black tabular-nums" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Start Date</label>
              <CustomDatePicker
                ariaLabel="Start Date"
                value={newAgreement.startDate}
                onChange={(val) => setNewAgreement({ ...newAgreement, startDate: val })}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Expiry Date</label>
              <CustomDatePicker
                ariaLabel="Expiry Date"
                value={newAgreement.expiryDate}
                onChange={(val) => setNewAgreement({ ...newAgreement, expiryDate: val })}
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Attach Contract PDF / Document</label>
            <input
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2 text-xs file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-gray-900 file:text-white cursor-pointer"
            />
          </div>

          <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button type="button" onClick={() => setIsAddAgreementModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
            <button type="submit" disabled={isUploading} className="px-5 py-2.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-bold shadow-md cursor-pointer disabled:opacity-50">
              {isUploading ? 'Uploading...' : 'Save Agreement'}
            </button>
          </div>
        </form>
      </NativeModal>

      {/* Edit Agreement Modal */}
      <NativeModal
        isOpen={!!editingAgreement}
        onClose={() => setEditingAgreement(null)}
        titleId="edit-agreement-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        {editingAgreement && (
          <>
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h3 id="edit-agreement-modal-title" className="font-extrabold text-lg text-gray-900">Edit Agreement</h3>
              <button
                type="button"
                onClick={() => setEditingAgreement(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEditAgreement} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Agreement Title</label>
                <input type="text" value={editingAgreement.name} onChange={(e) => setEditingAgreement({ ...editingAgreement, name: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Commercial Value (₹)</label>
                  <input type="number" min="0" value={editingAgreement.commercialValue} onChange={(e) => setEditingAgreement({ ...editingAgreement, commercialValue: Number(e.target.value) })} className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black tabular-nums" />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Status</label>
                  <CustomSelect
                    value={editingAgreement.status}
                    onChange={(val) => setEditingAgreement({ ...editingAgreement, status: val as AgreementStatus })}
                    ariaLabel="Agreement Status"
                    triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                    options={[
                      { value: 'Draft', label: 'Draft' },
                      { value: 'Sent', label: 'Sent' },
                      { value: 'Signed', label: 'Signed' },
                    ]}
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button type="button" onClick={() => setEditingAgreement(null)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2.5 rounded-xl bg-black text-white font-bold shadow-md cursor-pointer">Save Changes</button>
              </div>
            </form>
          </>
        )}
      </NativeModal>

      {/* Upload Doc Modal */}
      <NativeModal
        isOpen={isAddDocModalOpen}
        onClose={() => setIsAddDocModalOpen(false)}
        titleId="upload-doc-modal-title"
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
          <h3 id="upload-doc-modal-title" className="font-extrabold text-lg text-gray-900">Upload Project / Technical File</h3>
          <button
            type="button"
            onClick={() => setIsAddDocModalOpen(false)}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleCreateDoc} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Document Title *</label>
            <input type="text" required value={newDoc.title} onChange={(e) => setNewDoc({ ...newDoc, title: e.target.value })} placeholder="e.g. n8n_webhook_architecture.pdf" className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Document Type</label>
              <CustomSelect
                value={newDoc.docType}
                onChange={(val) => setNewDoc({ ...newDoc, docType: val as any })}
                ariaLabel="Document Type"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: 'Specification', label: 'Technical Specification' },
                  { value: 'Design', label: 'UI/UX Design Spec' },
                  { value: 'Contract', label: 'Contract' },
                  { value: 'Invoice', label: 'Invoice Receipt' },
                ]}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Client Link</label>
              <CustomSelect
                value={newDoc.clientId}
                onChange={(val) => {
                  const c = clients.find(cl => cl.id === val);
                  setNewDoc({ ...newDoc, clientId: val, clientName: c ? c.company : '' });
                }}
                ariaLabel="Document Client Link"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={[
                  { value: '', label: 'Internal AGX / Agency File' },
                  ...clients.map(c => ({ value: c.id, label: c.company })),
                ]}
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Select File to Upload</label>
            <input
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2 text-xs file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-gray-900 file:text-white cursor-pointer"
            />
          </div>

          <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button type="button" onClick={() => setIsAddDocModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
            <button type="submit" disabled={isUploading} className="px-5 py-2.5 rounded-xl bg-black text-white font-bold shadow-md cursor-pointer disabled:opacity-50">
              {isUploading ? 'Uploading...' : 'Attach Document'}
            </button>
          </div>
        </form>
      </NativeModal>

      {/* Delete Agreement Confirmation */}
      <NativeModal
        isOpen={!!agreementToDelete}
        onClose={() => setAgreementToDelete(null)}
        titleId="delete-agreement-modal-title"
        className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
      >
        {agreementToDelete && (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 id="delete-agreement-modal-title" className="font-extrabold text-base text-gray-900 mb-1">Delete Agreement?</h3>
            <p className="text-xs text-gray-500 mb-5">
              Are you sure you want to delete <strong>{agreementToDelete.name}</strong>?
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setAgreementToDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleConfirmDeleteAgreement} className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer">Delete</button>
            </div>
          </>
        )}
      </NativeModal>

      {/* Delete Document Confirmation */}
      <NativeModal
        isOpen={!!docToDelete}
        onClose={() => setDocToDelete(null)}
        titleId="delete-doc-modal-title"
        className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
      >
        {docToDelete && (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 id="delete-doc-modal-title" className="font-extrabold text-base text-gray-900 mb-1">Delete File?</h3>
            <p className="text-xs text-gray-500 mb-5">
              Are you sure you want to delete <strong>{docToDelete.title}</strong>?
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setDocToDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleConfirmDeleteDoc} className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer">Delete</button>
            </div>
          </>
        )}
      </NativeModal>

      {/* Agreement Document Preview Modal */}
      <NativeModal
        isOpen={!!previewingAgreement}
        onClose={() => setPreviewingAgreement(null)}
        titleId="preview-agreement-modal-title"
        className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[92dvh]"
      >
        {previewingAgreement && (
          <>
            <style>{`
              @media print {
                body * { visibility: hidden; }
                #agreement-print-canvas, #agreement-print-canvas * { visibility: visible; }
                #agreement-print-canvas {
                  position: fixed;
                  inset: 0;
                  width: 100%;
                  padding: 24px !important;
                  background: #ffffff !important;
                  overflow: visible !important;
                }
              }
            `}</style>
            {/* Modal Top Control Bar */}
            <div className="p-4 bg-gray-900 text-white flex flex-wrap items-center justify-between gap-2 border-b border-gray-800 print:hidden">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#CCFF00] text-black font-black flex items-center justify-center text-xs shrink-0">
                  AGX
                </div>
                <div className="min-w-0">
                  <h4 id="preview-agreement-modal-title" className="font-bold text-sm text-white truncate">{previewingAgreement.name}</h4>
                  <span className="text-[10px] text-gray-400">Ref: AGX-AGR-{previewingAgreement.id.slice(0, 8).toUpperCase()}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const cert = await crmService.fetchAgreementCertificate(previewingAgreement.id);
                      await downloadSignedAgreementPdf({
                        agreement: { ...previewingAgreement, ...cert.agreement },
                        signers: cert.signers,
                        events: cert.events
                      });
                    } catch {
                      await downloadSignedAgreementPdf({ agreement: previewingAgreement, signers: previewingAgreement.signers || [], events: [] });
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download size={13} /> Download PDF + Cert
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Print or Save as PDF"
                >
                  <Printer size={13} /> Print
                </button>
                {previewingAgreement.status !== 'Signed' && (
                  <button
                    type="button"
                    onClick={() => {
                      const agr = previewingAgreement;
                      setPreviewingAgreement(null);
                      setSendWizardState({ isOpen: true, existingAgreement: agr });
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-extrabold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Send size={13} /> Send for Signing
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewingAgreement(null)}
                  aria-label="Close document preview"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Document Content (Printable Legal Canvas) */}
            <div id="agreement-print-canvas" className="p-5 sm:p-8 overflow-y-auto space-y-6 text-gray-800 bg-[#EEF1F5]">
              {(previewingAgreement.renderedBody || (previewingAgreement.fields && previewingAgreement.fields.length > 0) || (previewingAgreement.fileUrl && previewingAgreement.fileUrl.toLowerCase().includes('.pdf'))) ? (
                <AgreementDocumentCanvas
                  mode="preview"
                  sourceType={previewingAgreement.fileUrl && previewingAgreement.fileUrl.toLowerCase().includes('.pdf') ? 'pdf' : 'smart_html'}
                  fileUrl={previewingAgreement.fileUrl}
                  renderedBody={previewingAgreement.renderedBody}
                  documentTitle={previewingAgreement.name}
                  agreementType={previewingAgreement.agreementType}
                  clientName={previewingAgreement.clientName}
                  projectName={previewingAgreement.projectName}
                  commercialValue={previewingAgreement.commercialValue}
                  startDate={previewingAgreement.startDate}
                  expiryDate={previewingAgreement.expiryDate}
                  fields={previewingAgreement.fields || []}
                  fieldValues={(() => {
                    const merged: Record<string, string | boolean> = { ...(previewingAgreement.fieldValues || {}) };
                    for (const s of (previewingAgreement.signers || [])) {
                      if (s.fieldValues) Object.assign(merged, s.fieldValues);
                      if (s.signatureData) {
                        for (const f of (previewingAgreement.fields || [])) {
                          if (f.roleId === s.roleId && (f.type === 'signature' || f.type === 'initials') && !merged[f.id]) {
                            merged[f.id] = s.signatureData;
                          }
                        }
                      }
                    }
                    return merged;
                  })()}
                />
              ) : (
              <div className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm border border-gray-200 space-y-6">
              {previewingAgreement.fileUrl && previewingAgreement.fileUrl !== '#' && (
                <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-between gap-3 print:hidden">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileCheck size={18} className="text-indigo-600 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-xs font-extrabold text-indigo-950 block">Signed / Uploaded Contract File Attached</span>
                      <span className="text-[11px] text-indigo-700 truncate block">{previewingAgreement.fileUrl}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={sanitizeSafeUrl(previewingAgreement.fileUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1 transition-colors"
                    >
                      <ExternalLink size={12} /> Open File
                    </a>
                    <a
                      href={sanitizeSafeUrl(previewingAgreement.fileUrl)}
                      download
                      className="px-3 py-1.5 rounded-xl bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-900 font-bold text-xs flex items-center gap-1 transition-colors"
                    >
                      <Download size={12} /> Download
                    </a>
                  </div>
                </div>
              )}
              {/* Formal Document Header */}
              <div className="border-b-2 border-gray-900 pb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1">
                    CONFIDENTIAL LEGAL INSTRUMENT
                  </span>
                  <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
                    {previewingAgreement.name}
                  </h1>
                  <p className="text-xs font-semibold text-gray-500 mt-1">
                    Classification: {previewingAgreement.agreementType.toUpperCase()}
                  </p>
                </div>
                <div className="sm:text-right shrink-0">
                  <span className={`inline-block px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                    previewingAgreement.status === 'Signed' ? 'bg-emerald-100 text-emerald-800' :
                    previewingAgreement.status === 'Sent' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {previewingAgreement.status}
                  </span>
                  <div className="text-[10px] font-mono text-gray-400 mt-1">
                    Dated: {previewingAgreement.startDate}
                  </div>
                </div>
              </div>

              {/* Contracting Parties */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 bg-gray-50 rounded-2xl border border-gray-200 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Party 1 (Service Provider)</span>
                  <strong className="text-sm font-black text-gray-900 block">{AGX_BRAND.enterpriseName}</strong>
                  <p className="text-gray-600 mt-0.5">{AGX_BRAND.legalEntity} &bull; {AGX_BRAND.proprietor}</p>
                  <p className="text-gray-500 text-[11px]">{AGX_BRAND.addressLine1}, {AGX_BRAND.addressLine2} &bull; {AGX_BRAND.email}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Party 2 (Client Entity)</span>
                  <strong className="text-sm font-black text-gray-900 block">{previewingAgreement.clientName}</strong>
                  <p className="text-gray-600 mt-0.5">Project: {previewingAgreement.projectName || 'Enterprise Engagement'}</p>
                  <p className="text-gray-500 text-[11px]">Primary Authorized Signatory on Record</p>
                </div>
              </div>

              {/* Commercial Terms Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-white rounded-xl border border-gray-200">
                  <span className="text-[10px] text-gray-400 block">Total Contract Value</span>
                  <span className="text-base font-black text-gray-900 tabular-nums">
                    ₹{previewingAgreement.commercialValue?.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="p-3 bg-white rounded-xl border border-gray-200">
                  <span className="text-[10px] text-gray-400 block">Commencement Date</span>
                  <span className="text-xs font-bold text-gray-800 block mt-1">
                    {previewingAgreement.startDate}
                  </span>
                </div>
                <div className="p-3 bg-white rounded-xl border border-gray-200">
                  <span className="text-[10px] text-gray-400 block">Valid Until</span>
                  <span className="text-xs font-bold text-gray-800 block mt-1">
                    {previewingAgreement.expiryDate}
                  </span>
                </div>
              </div>

              {/* Standard Operative Clauses */}
              <div className="space-y-4 text-xs text-gray-700 leading-relaxed border-t border-b border-gray-200 py-6">
                <div>
                  <h4 className="font-bold text-gray-900 mb-1">1. Scope of Work & Deliverables</h4>
                  <p>
                    The Service Provider agrees to deliver digital engineering, software architecture, UI/UX design, and AI automation services in accordance with agreed project sprints and milestones. Any scope modifications must be mutually confirmed via formal change requests.
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-gray-900 mb-1">2. Intellectual Property & Ownership</h4>
                  <p>
                    Upon receipt of all due milestone payments, all bespoke software source code, graphics, documentation, and proprietary assets authored specifically for the Client shall vest completely and exclusively in the Client. Pre-existing proprietary agency libraries remain licensed for client execution.
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-gray-900 mb-1">3. Confidentiality & Non-Disclosure</h4>
                  <p>
                    Both parties covenant to hold in strict confidence all proprietary technical, business, commercial, and financial information disclosed during the course of this engagement for a period of two (2) calendar years from the effective date.
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-gray-900 mb-1">4. Invoicing, Remittance & Taxes</h4>
                  <p>
                    Invoices are raised in accordance with agreed milestone completion schedules. Payments are due within fifteen (15) calendar days of invoice presentation. All consideration is net of applicable Goods and Services Tax (GST) and subject to statutory Tax Deducted at Source (TDS).
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-gray-900 mb-1">5. Governing Law & Jurisdiction</h4>
                  <p>
                    This Agreement shall be construed and governed in all respects in accordance with the substantive laws of India. Courts situated within the jurisdiction of the Service Provider&apos;s principal place of business shall possess exclusive jurisdiction over any proceedings or disputes arising hereunder.
                  </p>
                </div>
              </div>

              {/* Execution Signatures */}
              <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
                <div className="p-4 rounded-2xl border border-gray-200 bg-white space-y-2">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">For {AGX_BRAND.enterpriseName}</span>
                  <div className="h-10 flex items-end">
                    <span className="font-mono italic font-bold text-gray-800 text-sm">{AGX_BRAND.proprietor} ({AGX_BRAND.designation})</span>
                  </div>
                  <div className="border-t border-gray-300 pt-2 text-[11px] text-gray-500">
                    Authorized Signatory • Date: {previewingAgreement.startDate}
                  </div>
                </div>

                <div className="p-4 rounded-2xl border border-gray-200 bg-white space-y-2">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">For {previewingAgreement.clientName}</span>
                  <div className="h-10 flex items-end">
                    {previewingAgreement.status === 'Signed' ? (
                      <div className="flex items-center gap-1.5 text-emerald-600 font-bold">
                        <CheckCircle2 size={16} /> Digitally Signed & Verified
                      </div>
                    ) : (
                      <span className="text-gray-400 italic text-xs">Awaiting Execution</span>
                    )}
                  </div>
                  <div className="border-t border-gray-300 pt-2 text-[11px] text-gray-500">
                    Client Signatory • Status: {previewingAgreement.status}
                  </div>
                </div>
              </div>
              </div>
              )}
            </div>

            {/* Modal Bottom Bar */}
            <div className="p-4 bg-gray-50 border-t border-gray-200 flex items-center justify-between text-xs text-gray-500 print:hidden">
              <span>AGX Secure Document Engine • Legally Binding Contract Record</span>
              <button
                type="button"
                onClick={() => setPreviewingAgreement(null)}
                className="px-4 py-2 bg-black text-white font-bold rounded-xl hover:bg-gray-800 cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </>
        )}
      </NativeModal>

      {/* DocuSeal-Inspired Modals */}
      <AgreementTemplateBuilderModal
        isOpen={isTemplateBuilderOpen}
        onClose={() => {
          setIsTemplateBuilderOpen(false);
          setEditingTemplate(null);
        }}
        initialTemplate={editingTemplate}
        createdBy={currentUser?.fullName || 'Admin'}
        onSaveTemplate={async (tpl, existingId) => {
          if (existingId) {
            await updateAgreementTemplate(existingId, tpl);
          } else {
            await addAgreementTemplate(tpl);
          }
        }}
      />

      <SendAgreementModal
        isOpen={sendWizardState.isOpen}
        onClose={() => setSendWizardState({ isOpen: false })}
        templates={agreementTemplates}
        clients={clients}
        projects={projects}
        leads={leads}
        existingAgreement={sendWizardState.existingAgreement}
        defaultClientId={sendWizardState.defaultClientId}
        defaultProjectId={sendWizardState.defaultProjectId}
        defaultLeadId={sendWizardState.defaultLeadId}
        onCreateAgreementAsync={addAgreementAsync}
        onSendAgreementForSigning={sendAgreementForSigning}
      />

      <AgreementCertificateModal
        agreement={certificateAgreement}
        onClose={() => setCertificateAgreement(null)}
      />

      <NativeModal
        isOpen={!!templateToDelete}
        onClose={() => setTemplateToDelete(null)}
        titleId="delete-tpl-modal-title"
        className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-gray-100 text-center"
      >
        {templateToDelete && (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 id="delete-tpl-modal-title" className="font-extrabold text-base text-gray-900 mb-1">Delete Template?</h3>
            <p className="text-xs text-gray-500 mb-5">
              Remove reusable template <strong>{templateToDelete.name}</strong>? Existing sent agreements stay intact.
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setTemplateToDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  deleteAgreementTemplate(templateToDelete.id);
                  setTemplateToDelete(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer"
              >
                Delete
              </button>
            </div>
              </>
            )}
          </NativeModal>

      <BatchActionBar
        selectedCount={selectedDocIds.length}
        entityLabel="document(s)"
        busy={batchBusy}
        onDeleteSelected={canPerformAction('documents', 'delete') ? async () => {
          setBatchBusy(true);
          await batchMutateRecords('documents', selectedDocIds, 'delete');
          setSelectedDocIds([]);
          setBatchBusy(false);
        } : undefined}
        onClearSelection={() => setSelectedDocIds([])}
      />
    </div>
  );
};

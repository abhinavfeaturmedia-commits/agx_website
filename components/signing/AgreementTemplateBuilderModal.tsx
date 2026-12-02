import React, { useEffect, useState } from 'react';
import {
  X, Save, Plus, Trash2, UploadCloud, PenTool, Type, Calendar, CheckSquare,
  User, Mail, Building2, FileText, Layers, Sparkles
} from 'lucide-react';
import {
  AgreementFieldSchema,
  AgreementFieldType,
  AgreementRoleConfig,
  AgreementTemplate,
  AgreementTemplateBody,
  AgreementType
} from '../../types/crm';
import { crmService } from '../../lib/crmService';
import { toast } from '../../lib/toastStore';
import { NativeModal } from '../ui/NativeModal';
import { CustomSelect } from '../ui/CustomSelect';
import { AgreementDocumentCanvas } from './AgreementDocumentCanvas';

interface AgreementTemplateBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTemplate?: AgreementTemplate | null;
  createdBy?: string;
  onSaveTemplate: (tpl: Omit<AgreementTemplate, 'id' | 'createdAt'>, existingId?: string) => Promise<void>;
}

const TEMPLATE_CATEGORIES: AgreementType[] = [
  'Master Service Agreement',
  'NDA',
  'Statement of Work',
  'Retainer',
  'Proposal',
  'Client Onboarding Kit'
];

const FIELD_PALETTE: Array<{
  type: AgreementFieldType;
  label: string;
  defaultW: number;
  defaultH: number;
  icon: React.ComponentType<{ size?: number }>;
}> = [
  { type: 'signature', label: 'Signature', defaultW: 38, defaultH: 14, icon: PenTool },
  { type: 'initials', label: 'Initials', defaultW: 20, defaultH: 10, icon: PenTool },
  { type: 'date', label: 'Date Signed', defaultW: 24, defaultH: 6, icon: Calendar },
  { type: 'name', label: 'Full Name', defaultW: 36, defaultH: 7, icon: User },
  { type: 'company', label: 'Company Name', defaultW: 38, defaultH: 7, icon: Building2 },
  { type: 'email', label: 'Email', defaultW: 36, defaultH: 7, icon: Mail },
  { type: 'text', label: 'Text Box', defaultW: 36, defaultH: 7, icon: Type },
  { type: 'checkbox', label: 'Checkbox', defaultW: 44, defaultH: 6, icon: CheckSquare }
];

const VARIABLE_TOKENS = [
  '{{client_name}}',
  '{{company_name}}',
  '{{project_name}}',
  '{{commercial_value}}',
  '{{start_date}}',
  '{{expiry_date}}'
];

const DEFAULT_BODY: AgreementTemplateBody = {
  subtitle: 'CONFIDENTIAL SERVICE AGREEMENT',
  intro: 'Effective {{start_date}}, AGXPERIENCE and {{company_name}} ({{client_name}}) agree to the delivery of {{project_name}} valued at ₹{{commercial_value}}.',
  sections: [
    {
      id: 'sec-1',
      title: '1. Scope & Deliverables',
      plainSummary: 'Clear sprint deliverables and timeline for your project.',
      body: 'Service Provider will architect, build, and deploy the agreed engineering deliverables for {{project_name}} in structured milestones.'
    },
    {
      id: 'sec-2',
      title: '2. Confidentiality, IP & Governing Law',
      plainSummary: 'You own your custom deliverables upon payment, and all sensitive business data stays private.',
      body: 'All proprietary client code vests in {{company_name}} upon milestone settlement. Both parties agree to strict confidentiality through {{expiry_date}} under Indian law.'
    }
  ],
  footerNote: 'Executed electronically via AGX E-Signature Vault.'
};

export const AgreementTemplateBuilderModal: React.FC<AgreementTemplateBuilderModalProps> = ({
  isOpen,
  onClose,
  initialTemplate,
  createdBy = 'Admin',
  onSaveTemplate
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<AgreementType>('Master Service Agreement');
  const [sourceType, setSourceType] = useState<'smart_html' | 'pdf'>('smart_html');
  const [fileUrl, setFileUrl] = useState('');
  const [pageCount, setPageCount] = useState(1);
  const [activePage, setActivePage] = useState(1);
  const [roles, setRoles] = useState<AgreementRoleConfig[]>([
    { id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1, isCounterSigner: false },
    { id: 'agx', name: 'AGX Authorized Signatory', color: '#059669', order: 2, isCounterSigner: true }
  ]);
  const [activeRoleId, setActiveRoleId] = useState('client');
  const [body, setBody] = useState<AgreementTemplateBody>(DEFAULT_BODY);
  const [fields, setFields] = useState<AgreementFieldSchema[]>([]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialTemplate) {
      setName(initialTemplate.name);
      setDescription(initialTemplate.description || '');
      setCategory(initialTemplate.category || 'Master Service Agreement');
      setSourceType(initialTemplate.sourceType || 'smart_html');
      setFileUrl(initialTemplate.fileUrl || '');
      setPageCount(initialTemplate.pageCount || 1);
      setRoles(
        initialTemplate.roles?.length
          ? initialTemplate.roles
          : [{ id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1 }]
      );
      setActiveRoleId(initialTemplate.roles?.[0]?.id || 'client');
      setBody(initialTemplate.templateBody || DEFAULT_BODY);
      setFields(initialTemplate.fields || []);
      setActivePage(1);
      setSelectedFieldId(null);
    } else {
      setName('');
      setDescription('');
      setCategory('Master Service Agreement');
      setSourceType('smart_html');
      setFileUrl('');
      setPageCount(1);
      setRoles([
        { id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1, isCounterSigner: false },
        { id: 'agx', name: 'AGX Authorized Signatory', color: '#059669', order: 2, isCounterSigner: true }
      ]);
      setActiveRoleId('client');
      setBody(DEFAULT_BODY);
      setFields([
        { id: `fld_${Date.now()}_1`, roleId: 'client', type: 'name', label: 'Client Name', required: true, page: 1, xPct: 8, yPct: 68, wPct: 38, hPct: 7 },
        { id: `fld_${Date.now()}_2`, roleId: 'client', type: 'signature', label: 'Client Signature', required: true, page: 1, xPct: 8, yPct: 78, wPct: 38, hPct: 14 },
        { id: `fld_${Date.now()}_3`, roleId: 'client', type: 'date', label: 'Date Signed', required: true, page: 1, xPct: 52, yPct: 82, wPct: 26, hPct: 6 }
      ]);
      setActivePage(1);
      setSelectedFieldId(null);
    }
  }, [isOpen, initialTemplate]);

  const handleUploadPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('PDF Required', 'Please upload a .pdf file for PDF template mode.');
      return;
    }
    setIsUploadingPdf(true);
    try {
      const { publicUrl, error } = await crmService.uploadAttachment('crm-agreements', file);
      if (error || !publicUrl) {
        toast.error('Upload Failed', typeof error === 'string' ? error : (error?.message || 'Could not upload PDF.'));
        return;
      }
      setFileUrl(publicUrl);
      setSourceType('pdf');
      if (!name.trim()) {
        setName(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '));
      }
      toast.success('PDF Loaded', 'PDF attached. Place signature & form fields on the pages.');
    } finally {
      setIsUploadingPdf(false);
    }
  };

  const handleAddField = (paletteItem: (typeof FIELD_PALETTE)[number]) => {
    const existingOnPage = fields.filter((f) => f.page === activePage).length;
    const offset = (existingOnPage % 5) * 4;
    const newField: AgreementFieldSchema = {
      id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      roleId: activeRoleId,
      type: paletteItem.type,
      label: paletteItem.label,
      required: true,
      page: activePage,
      xPct: Math.min(58, 10 + offset),
      yPct: Math.min(78, 22 + offset * 2),
      wPct: paletteItem.defaultW,
      hPct: paletteItem.defaultH
    };
    setFields((prev) => [...prev, newField]);
    setSelectedFieldId(newField.id);
  };

  const handleUpdateField = (fieldId: string, updates: Partial<AgreementFieldSchema>) => {
    setFields((prev) => prev.map((f) => (f.id === fieldId ? { ...f, ...updates } : f)));
  };

  const handleDeleteField = (fieldId: string) => {
    setFields((prev) => prev.filter((f) => f.id !== fieldId));
    if (selectedFieldId === fieldId) setSelectedFieldId(null);
  };

  const handleAddSection = () => {
    setBody((prev) => ({
      ...prev,
      sections: [
        ...prev.sections,
        {
          id: `sec-${Date.now()}`,
          title: `${prev.sections.length + 1}. Additional Covenant`,
          plainSummary: 'Short plain-English summary of this clause.',
          body: 'Describe terms applicable to {{company_name}}.'
        }
      ]
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Template Name Required', 'Please give your template a clear title.');
      return;
    }
    if (sourceType === 'pdf' && !fileUrl) {
      toast.error('PDF Missing', 'Please upload a PDF document or switch to Smart Document mode.');
      return;
    }
    setIsSaving(true);
    try {
      await onSaveTemplate(
        {
          name: name.trim(),
          description: description.trim() || undefined,
          category,
          sourceType,
          templateBody: sourceType === 'smart_html' ? body : undefined,
          fileUrl: sourceType === 'pdf' ? fileUrl : undefined,
          pageCount: Math.max(1, pageCount),
          roles,
          fields,
          createdBy
        },
        initialTemplate?.id
      );
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const selectedField = fields.find((f) => f.id === selectedFieldId) || null;

  return (
    <NativeModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="template-builder-title"
      className="bg-[#F8FAFC] rounded-3xl w-full max-w-[96vw] xl:max-w-7xl h-[92dvh] shadow-2xl border border-gray-200 overflow-hidden flex flex-col"
    >
      {/* Studio Top Bar */}
      <form onSubmit={handleSave} className="flex flex-col h-full min-h-0">
        <div className="px-5 py-3.5 bg-[#0C0F17] text-white flex flex-wrap items-center justify-between gap-3 shrink-0 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-[#CCFF00] text-black flex items-center justify-center font-black shrink-0">
              <Sparkles size={18} />
            </div>
            <div className="min-w-0 flex-1 max-w-md">
              <h1 id="template-builder-title" className="sr-only">Agreement Template Builder</h1>
              <input
                type="text"
                required
                aria-label="Template Title"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Template Name (e.g. Standard Client MSA)"
                className="w-full bg-white/10 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-extrabold text-white placeholder:text-white/40 outline-none focus:border-[#CCFF00]"
              />
            </div>
            <div className="hidden md:block w-48">
              <CustomSelect
                value={category}
                onChange={(v) => setCategory(v as AgreementType)}
                ariaLabel="Template Category"
                triggerClassName="bg-white/10 border-white/15 text-white text-xs py-1.5"
                options={TEMPLATE_CATEGORIES.map((c) => ({ value: c, label: c }))}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex bg-white/10 p-1 rounded-xl text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setSourceType('smart_html')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                  sourceType === 'smart_html' ? 'bg-[#CCFF00] text-black' : 'text-white/70 hover:text-white'
                }`}
              >
                Smart Clauses
              </button>
              <button
                type="button"
                onClick={() => setSourceType('pdf')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                  sourceType === 'pdf' ? 'bg-[#CCFF00] text-black' : 'text-white/70 hover:text-white'
                }`}
              >
                Uploaded PDF
              </button>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save size={14} /> {isSaving ? 'Saving...' : 'Save Template'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close builder"
              className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* 3-Column DocuSeal Studio Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Panel: Signer Roles + Document Source / Clauses */}
          <aside className="lg:col-span-3 bg-white border-r border-gray-200 p-4 overflow-y-auto crm-scrollbar space-y-5 text-xs">
            {/* Roles */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                  1. Signer Roles (Click to Assign)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const idx = roles.length + 1;
                    const id = `signer_${idx}`;
                    setRoles((prev) => [
                      ...prev,
                      { id, name: `Signatory ${idx}`, color: idx % 2 === 0 ? '#0ea5e9' : '#9333ea', order: idx }
                    ]);
                    setActiveRoleId(id);
                  }}
                  className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                >
                  <Plus size={12} /> Add Role
                </button>
              </div>
              <div className="space-y-1.5">
                {roles.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRoleId(r.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                      activeRoleId === r.id
                        ? 'border-black bg-gray-50 shadow-2xs font-extrabold'
                        : 'border-gray-200 hover:bg-gray-50 text-gray-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: r.color }} />
                      <span className="truncate">{r.name}</span>
                    </span>
                    <span className="text-[10px] font-mono text-gray-400">
                      {fields.filter((f) => f.roleId === r.id).length} flds
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Description */}
            <div>
              <label htmlFor="tpl-desc" className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1">
                Template Summary
              </label>
              <textarea
                id="tpl-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="When should your team pick this template?"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2 text-xs outline-none focus:border-black"
              />
            </div>

            {/* Source Controls */}
            {sourceType === 'pdf' ? (
              <div className="space-y-2 p-3 rounded-2xl bg-indigo-50/50 border border-indigo-100">
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 block">
                  Upload Base PDF Document
                </span>
                <label className="block p-4 rounded-xl border-2 border-dashed border-indigo-300 bg-white text-center cursor-pointer hover:bg-indigo-50/40">
                  <UploadCloud size={22} className="mx-auto text-indigo-500 mb-1" />
                  <span className="font-bold text-gray-800 block">
                    {isUploadingPdf ? 'Uploading PDF...' : (fileUrl ? 'Replace PDF File' : 'Choose PDF File')}
                  </span>
                  <input type="file" accept=".pdf,application/pdf" onChange={handleUploadPdf} className="visually-hidden" />
                </label>
                {fileUrl && (
                  <span className="text-[10px] font-mono text-emerald-700 block truncate">
                    Loaded: {fileUrl.split('/').pop()} ({pageCount} page{pageCount > 1 ? 's' : ''})
                  </span>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                    Smart Document Pages
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2].map((pc) => (
                      <button
                        key={pc}
                        type="button"
                        onClick={() => {
                          setPageCount(pc);
                          if (activePage > pc) setActivePage(pc);
                        }}
                        className={`px-2 py-0.5 rounded-lg font-bold cursor-pointer ${
                          pageCount === pc ? 'bg-black text-white' : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {pc}p
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/70 space-y-1">
                  <span className="text-[10px] font-bold text-amber-800 block">Auto-Fill Tags Available:</span>
                  <div className="flex flex-wrap gap-1">
                    {VARIABLE_TOKENS.map((tok) => (
                      <code key={tok} className="text-[10px] bg-white px-1.5 py-0.5 rounded border border-amber-200 text-amber-900">
                        {tok}
                      </code>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="tpl-intro" className="block font-bold text-gray-700 mb-1">Opening Paragraph</label>
                  <textarea
                    id="tpl-intro"
                    rows={3}
                    value={body.intro || ''}
                    onChange={(e) => setBody({ ...body, intro: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2 text-xs outline-none focus:border-black"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-700">Legal Clauses ({body.sections.length})</span>
                    <button
                      type="button"
                      onClick={handleAddSection}
                      className="text-indigo-600 font-bold hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus size={12} /> Add Clause
                    </button>
                  </div>
                  {body.sections.map((sec, idx) => (
                    <div key={sec.id} className="p-2.5 rounded-xl border border-gray-200 bg-gray-50 space-y-1.5">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={sec.title}
                          onChange={(e) => {
                            const next = [...body.sections];
                            next[idx] = { ...sec, title: e.target.value };
                            setBody({ ...body, sections: next });
                          }}
                          className="flex-1 bg-white border border-gray-200 rounded-lg px-2 py-1 font-bold text-gray-900"
                        />
                        {body.sections.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setBody({ ...body, sections: body.sections.filter((s) => s.id !== sec.id) })}
                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                            aria-label="Remove clause"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        value={sec.body}
                        onChange={(e) => {
                          const next = [...body.sections];
                          next[idx] = { ...sec, body: e.target.value };
                          setBody({ ...body, sections: next });
                        }}
                        className="w-full bg-white border border-gray-200 rounded-lg p-1.5 text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Center Panel: Interactive WYSIWYG Document Canvas */}
          <div className="lg:col-span-6 bg-[#EEF1F5] p-4 sm:p-6 overflow-y-auto crm-scrollbar">
            <div className="max-w-[794px] mx-auto mb-3 flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <Layers size={14} className="text-gray-500" />
                <span className="font-bold text-gray-700">Target Page for New Fields:</span>
                {Array.from({ length: Math.max(1, pageCount) }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setActivePage(p)}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      activePage === p ? 'bg-black text-[#CCFF00]' : 'bg-white text-gray-600 border border-gray-200'
                    }`}
                  >
                    Page {p}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-gray-500 hidden sm:inline">
                Drag handles or use Arrow keys to position boxes
              </span>
            </div>

            <AgreementDocumentCanvas
              mode="builder"
              sourceType={sourceType}
              fileUrl={fileUrl}
              renderedBody={sourceType === 'smart_html' ? body : null}
              documentTitle={name || 'Agreement Preview'}
              agreementType={category}
              pageCount={pageCount}
              roles={roles}
              fields={fields}
              selectedFieldId={selectedFieldId}
              onSelectField={setSelectedFieldId}
              onUpdateField={handleUpdateField}
              onDeleteField={handleDeleteField}
              onPdfPageCountDetected={(p) => setPageCount(p)}
            />
          </div>

          {/* Right Panel: Field Toolbox + Selected Field Properties */}
          <aside className="lg:col-span-3 bg-white border-l border-gray-200 p-4 overflow-y-auto crm-scrollbar space-y-5 text-xs">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-2">
                2. Click to Drop Field on Page {activePage}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {FIELD_PALETTE.map((item) => {
                  const Icon = item.icon;
                  const roleColor = roles.find((r) => r.id === activeRoleId)?.color || '#4f46e5';
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => handleAddField(item)}
                      className="flex items-center gap-2 p-2.5 rounded-xl border border-gray-200 hover:border-black bg-gray-50 hover:bg-white text-left font-bold text-gray-800 transition-all cursor-pointer shadow-2xs"
                    >
                      <span
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: roleColor }}
                      >
                        <Icon size={12} />
                      </span>
                      <span className="truncate text-[11px]">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-gray-100">
              <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-2">
                3. Selected Field Settings
              </span>
              {!selectedField ? (
                <div className="p-4 rounded-2xl bg-gray-50 border border-dashed border-gray-200 text-center text-gray-400">
                  <FileText size={24} className="mx-auto mb-1.5 opacity-40" />
                  Click any placed field on the canvas to edit its label, role, or size.
                </div>
              ) : (
                <div className="space-y-3 p-3.5 rounded-2xl bg-gray-50 border border-gray-200">
                  <div>
                    <label htmlFor="sel-fld-label" className="block font-bold text-gray-700 mb-1">Field Label</label>
                    <input
                      id="sel-fld-label"
                      type="text"
                      value={selectedField.label}
                      onChange={(e) => handleUpdateField(selectedField.id, { label: e.target.value })}
                      className="w-full bg-white border border-gray-200 rounded-xl px-2.5 py-2 text-xs font-semibold outline-none focus:border-black"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Assigned Signer Role</label>
                    <CustomSelect
                      value={selectedField.roleId}
                      onChange={(val) => handleUpdateField(selectedField.id, { roleId: val })}
                      ariaLabel="Assigned Signer Role"
                      triggerClassName="bg-white border-gray-200 text-xs py-2"
                      options={roles.map((r) => ({ value: r.id, label: r.name }))}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="sel-fld-page" className="block font-bold text-gray-700 mb-1">Page</label>
                      <input
                        id="sel-fld-page"
                        type="number"
                        min={1}
                        max={Math.max(1, pageCount)}
                        value={selectedField.page}
                        onChange={(e) => handleUpdateField(selectedField.id, { page: Math.max(1, Number(e.target.value) || 1) })}
                        className="w-full bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <label className="flex items-center gap-2 pt-5 font-bold text-gray-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedField.required}
                        onChange={(e) => handleUpdateField(selectedField.id, { required: e.target.checked })}
                        className="w-4 h-4 accent-black rounded"
                      />
                      <span>Required</span>
                    </label>
                  </div>

                  {selectedField.type !== 'signature' && selectedField.type !== 'initials' && selectedField.type !== 'checkbox' && (
                    <div>
                      <label htmlFor="sel-fld-default" className="block font-bold text-gray-700 mb-1">Default / Prefill Value</label>
                      <input
                        id="sel-fld-default"
                        type="text"
                        value={selectedField.defaultValue || ''}
                        onChange={(e) => handleUpdateField(selectedField.id, { defaultValue: e.target.value })}
                        placeholder="Optional pre-filled text"
                        className="w-full bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteField(selectedField.id)}
                    className="w-full py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={13} /> Delete Field
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      </form>
    </NativeModal>
  );
};

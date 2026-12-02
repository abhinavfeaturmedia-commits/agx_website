import React, { useEffect, useMemo, useState } from 'react';
import {
  Send, Copy, Check, ExternalLink, MessageSquare, Mail, ShieldCheck,
  Sparkles, X, Users, FileCheck2, ArrowRight
} from 'lucide-react';
import {
  Agreement,
  AgreementSigner,
  AgreementTemplate,
  AgreementType,
  Client,
  Lead,
  Project
} from '../../types/crm';
import {
  buildAgreementTemplateVariables,
  buildEmailInviteText,
  buildSigningUrl,
  buildWhatsappInviteText,
  renderSmartBodyWithVars
} from '../../lib/agreementPdf';
import { AGX_BRAND, getActiveBrandConfig } from '../../lib/pdfTemplates';
import { toast } from '../../lib/toastStore';
import { NativeModal } from '../ui/NativeModal';
import { CustomSelect } from '../ui/CustomSelect';

interface SendAgreementModalProps {
  isOpen: boolean;
  onClose: () => void;
  templates: AgreementTemplate[];
  clients: Client[];
  projects: Project[];
  leads: Lead[];
  existingAgreement?: Agreement | null;
  defaultClientId?: string;
  defaultProjectId?: string;
  defaultLeadId?: string;
  onCreateAgreementAsync: (agreement: Omit<Agreement, 'id' | 'createdAt'>) => Promise<Agreement>;
  onSendAgreementForSigning: (
    agreementId: string,
    payload: Parameters<ReturnType<typeof import('../../lib/crmStore').useCrmStore>['sendAgreementForSigning']>[1]
  ) => Promise<{ agreement: Agreement; signers: AgreementSigner[] }>;
}

export const SendAgreementModal: React.FC<SendAgreementModalProps> = ({
  isOpen,
  onClose,
  templates,
  clients,
  projects,
  leads,
  existingAgreement,
  defaultClientId,
  defaultProjectId,
  defaultLeadId,
  onCreateAgreementAsync,
  onSendAgreementForSigning
}) => {
  const brand = getActiveBrandConfig();
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [agreementTitle, setAgreementTitle] = useState('');
  const [agreementType, setAgreementType] = useState<AgreementType>('Master Service Agreement');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [leadId, setLeadId] = useState('');
  const [commercialValue, setCommercialValue] = useState<number>(25000);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [expiryDate, setExpiryDate] = useState(() => new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);

  const [clientSignerName, setClientSignerName] = useState('');
  const [clientSignerEmail, setClientSignerEmail] = useState('');
  const [clientSignerPhone, setClientSignerPhone] = useState('');
  const [clientCompany, setClientCompany] = useState('');

  const [includeAgxCounterSign, setIncludeAgxCounterSign] = useState(true);
  const [autoStampAgx, setAutoStampAgx] = useState(true);
  const [signingOrder, setSigningOrder] = useState<'parallel' | 'sequential'>('parallel');

  const [isSending, setIsSending] = useState(false);
  const [dispatchedSigners, setDispatchedSigners] = useState<AgreementSigner[] | null>(null);
  const [dispatchedAgreement, setDispatchedAgreement] = useState<Agreement | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) || templates[0] || null,
    [templates, selectedTemplateId]
  );

  useEffect(() => {
    if (!isOpen) return;
    setDispatchedSigners(null);
    setDispatchedAgreement(null);
    setCopiedKey(null);

    if (existingAgreement) {
      setSelectedTemplateId(existingAgreement.templateId || templates[0]?.id || '');
      setAgreementTitle(existingAgreement.name);
      setAgreementType(existingAgreement.agreementType);
      setClientId(existingAgreement.clientId || '');
      setProjectId(existingAgreement.projectId || '');
      setLeadId(existingAgreement.leadId || '');
      setCommercialValue(existingAgreement.commercialValue || 0);
      setStartDate(existingAgreement.startDate || new Date().toISOString().split('T')[0]);
      setExpiryDate(existingAgreement.expiryDate || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);

      const cl = clients.find((c) => c.id === existingAgreement.clientId);
      const ld = leads.find((l) => l.id === existingAgreement.leadId);
      setClientSignerName(cl?.name || ld?.name || existingAgreement.clientName || '');
      setClientSignerEmail(cl?.email || ld?.email || '');
      setClientSignerPhone(cl?.phone || ld?.phone || '');
      setClientCompany(cl?.company || ld?.company || existingAgreement.clientName || '');
    } else {
      const defTpl = templates[0];
      setSelectedTemplateId(defTpl?.id || '');
      setAgreementType(defTpl?.category || 'Master Service Agreement');

      const cId = defaultClientId || '';
      const pId = defaultProjectId || '';
      const lId = defaultLeadId || '';
      setClientId(cId);
      setProjectId(pId);
      setLeadId(lId);

      const cl = clients.find((c) => c.id === cId);
      const pr = projects.find((p) => p.id === pId);
      const ld = leads.find((l) => l.id === lId);
      const companyLabel = cl?.company || ld?.company || ld?.name || '';
      setAgreementTitle(
        companyLabel
          ? `${companyLabel} - ${defTpl?.name || 'Master Service Agreement'}`
          : (defTpl?.name || 'Master Service Agreement')
      );
      setCommercialValue(pr?.projectValue || cl?.totalValue || ld?.estimatedDealValue || 25000);
      setClientSignerName(cl?.name || ld?.name || '');
      setClientSignerEmail(cl?.email || ld?.email || '');
      setClientSignerPhone(cl?.phone || ld?.phone || '');
      setClientCompany(companyLabel);
    }
  }, [isOpen, existingAgreement, defaultClientId, defaultProjectId, defaultLeadId, templates]);

  const handleSelectClient = (val: string) => {
    setClientId(val);
    setLeadId('');
    const cl = clients.find((c) => c.id === val);
    const clProjects = projects.filter((p) => p.clientId === val);
    const primaryProj = clProjects[0];
    setProjectId(primaryProj?.id || '');
    if (cl) {
      setClientSignerName(cl.name);
      setClientSignerEmail(cl.email || '');
      setClientSignerPhone(cl.phone || '');
      setClientCompany(cl.company);
      if (primaryProj?.projectValue || cl.totalValue) {
        setCommercialValue(primaryProj?.projectValue || cl.totalValue);
      }
      if (!existingAgreement && activeTemplate) {
        setAgreementTitle(`${cl.company} - ${activeTemplate.name}`);
      }
    }
  };

  const handleSelectLead = (val: string) => {
    setLeadId(val);
    setClientId('');
    setProjectId('');
    const ld = leads.find((l) => l.id === val);
    if (ld) {
      setClientSignerName(ld.name);
      setClientSignerEmail(ld.email || '');
      setClientSignerPhone(ld.phone || '');
      setClientCompany(ld.company || ld.name);
      if (ld.estimatedDealValue) setCommercialValue(ld.estimatedDealValue);
      if (!existingAgreement && activeTemplate) {
        setAgreementTitle(`${ld.company || ld.name} - ${activeTemplate.name}`);
      }
    }
  };

  const handleTemplateChange = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = templates.find((t) => t.id === tplId);
    if (tpl) {
      setAgreementType(tpl.category);
      if (!existingAgreement) {
        setAgreementTitle(clientCompany ? `${clientCompany} - ${tpl.name}` : tpl.name);
      }
    }
  };

  const handleCopy = (key: string, text: string, label: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    toast.success('Copied', label);
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreementTitle.trim() || !clientSignerName.trim() || !clientSignerEmail.trim()) {
      toast.error('Missing Information', 'Please enter agreement title, signer name, and signer email.');
      return;
    }

    setIsSending(true);
    try {
      const pr = projects.find((p) => p.id === projectId);
      const vars = buildAgreementTemplateVariables({
        clientName: clientSignerName.trim(),
        companyName: clientCompany.trim() || clientSignerName.trim(),
        clientEmail: clientSignerEmail.trim(),
        projectName: pr?.name || agreementTitle.trim(),
        commercialValue,
        startDate,
        expiryDate,
        agreementTitle: agreementTitle.trim()
      });

      const tpl = activeTemplate;
      const resolvedBody = existingAgreement?.renderedBody || renderSmartBodyWithVars(tpl?.templateBody, vars);
      const resolvedFields = (existingAgreement?.fields && existingAgreement.fields.length > 0)
        ? existingAgreement.fields
        : (tpl?.fields || [
            { id: 'fld-sig-client', roleId: 'client', type: 'signature', label: 'Client Signature', required: true, page: 1, xPct: 8, yPct: 76, wPct: 40, hPct: 14 },
            { id: 'fld-date-client', roleId: 'client', type: 'date', label: 'Date Signed', required: true, page: 1, xPct: 54, yPct: 80, wPct: 28, hPct: 6 }
          ]);

      // Prefill client name/company/email defaults from CRM record
      const initialFieldValues: Record<string, string | boolean> = { ...(existingAgreement?.fieldValues || {}) };
      for (const f of resolvedFields) {
        if (initialFieldValues[f.id] !== undefined) continue;
        if (f.roleId === 'client') {
          if (f.type === 'name') initialFieldValues[f.id] = clientSignerName.trim();
          else if (f.type === 'company') initialFieldValues[f.id] = clientCompany.trim() || clientSignerName.trim();
          else if (f.type === 'email') initialFieldValues[f.id] = clientSignerEmail.trim();
          else if (f.defaultValue) initialFieldValues[f.id] = f.defaultValue;
        } else if (f.defaultValue) {
          initialFieldValues[f.id] = f.defaultValue;
        }
      }

      let targetAgreement = existingAgreement || null;
      if (!targetAgreement) {
        targetAgreement = await onCreateAgreementAsync({
          name: agreementTitle.trim(),
          agreementType,
          clientId: clientId || undefined,
          clientName: clientCompany.trim() || clientSignerName.trim(),
          projectId: projectId || undefined,
          projectName: pr?.name || undefined,
          leadId: leadId || undefined,
          startDate,
          expiryDate,
          commercialValue,
          status: 'Draft',
          fileUrl: existingAgreement?.fileUrl || tpl?.fileUrl || '#',
          templateId: tpl?.id,
          signingMode: 'esig',
          signingOrder,
          renderedBody: resolvedBody,
          fields: resolvedFields,
          fieldValues: initialFieldValues
        });
      }

      const signersPayload: Array<{
        roleId: string;
        roleName: string;
        signerOrder: number;
        name: string;
        email: string;
        phone?: string;
        company?: string;
      }> = [
        {
          roleId: 'client',
          roleName: 'Client Signatory',
          signerOrder: 1,
          name: clientSignerName.trim(),
          email: clientSignerEmail.trim(),
          phone: clientSignerPhone.trim() || undefined,
          company: clientCompany.trim() || undefined
        }
      ];

      if (includeAgxCounterSign && resolvedFields.some((f) => f.roleId === 'agx')) {
        signersPayload.push({
          roleId: 'agx',
          roleName: 'AGX Authorized Signatory',
          signerOrder: 2,
          name: brand.signatoryName || AGX_BRAND.signatoryName,
          email: brand.email || AGX_BRAND.email,
          company: brand.enterpriseName
        });
      }

      const res = await onSendAgreementForSigning(targetAgreement.id, {
        signingOrder,
        autoStampAgx,
        agxSignerName: brand.signatoryName,
        agxSignerEmail: brand.email,
        agxSignatureUrl: brand.signatureUrl || '/signature.png',
        renderedBody: resolvedBody,
        fields: resolvedFields,
        fieldValues: initialFieldValues,
        signers: signersPayload
      });

      setDispatchedAgreement(res.agreement);
      setDispatchedSigners(res.signers);
    } catch (err: any) {
      toast.error('Could Not Send Agreement', err?.message || 'Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const clientSigner = dispatchedSigners?.find((s) => s.roleId !== 'agx') || dispatchedSigners?.[0];
  const clientSignUrl = clientSigner ? buildSigningUrl(clientSigner.signingToken) : '';

  return (
    <NativeModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="send-agreement-modal-title"
      className="bg-white rounded-3xl p-5 sm:p-7 max-w-2xl w-full shadow-2xl border border-gray-200 max-h-[92dvh] overflow-y-auto crm-scrollbar"
    >
      <div className="flex items-start justify-between pb-4 border-b border-gray-100 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-black text-[#CCFF00] flex items-center justify-center shrink-0">
            <Send size={18} />
          </div>
          <div>
            <h1 id="send-agreement-modal-title" className="text-lg font-black text-gray-900">
              {dispatchedSigners ? 'Signing Links Ready to Share!' : 'Send Agreement for E-Signature'}
            </h1>
            <p className="text-xs text-gray-500">
              {dispatchedSigners
                ? 'Share the magic link via WhatsApp, Email, or Client Portal—no client login needed.'
                : 'Auto-fill from a blueprint and generate a secure DocuSeal-style client signing link.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close send modal"
          className="p-1.5 rounded-xl text-gray-400 hover:text-black hover:bg-gray-100 cursor-pointer"
        >
          <X size={18} />
        </button>
      </div>

      {dispatchedSigners && dispatchedAgreement ? (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
            <FileCheck2 size={22} className="text-emerald-600 shrink-0" />
            <div>
              <strong className="text-emerald-900 text-sm block">{dispatchedAgreement.name}</strong>
              <span className="text-emerald-700">
                Status: <strong>{dispatchedAgreement.status}</strong> • Ready for instant client onboarding
              </span>
            </div>
          </div>

          {dispatchedSigners.map((signer) => {
            const url = buildSigningUrl(signer.signingToken);
            const waText = buildWhatsappInviteText({
              recipientName: signer.name,
              agreementName: dispatchedAgreement.name,
              companyName: signer.company,
              signingUrl: url
            });
            const emailDraft = buildEmailInviteText({
              recipientName: signer.name,
              agreementName: dispatchedAgreement.name,
              commercialValue: dispatchedAgreement.commercialValue,
              signingUrl: url
            });

            return (
              <div key={signer.id} className="p-4 rounded-2xl border border-gray-200 bg-gray-50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">{signer.roleName}</span>
                    <h3 className="font-extrabold text-sm text-gray-900">{signer.name}</h3>
                    <span className="text-[11px] text-gray-500">{signer.email}</span>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full font-bold text-[10px] ${
                    signer.status === 'Signed' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                  }`}>
                    {signer.status === 'Signed' ? 'Auto-Stamped ✓' : 'Awaiting Signature'}
                  </span>
                </div>

                {signer.status !== 'Signed' && (
                  <>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        aria-label={`Signing link for ${signer.name}`}
                        value={url}
                        className="flex-1 bg-white border border-gray-200 rounded-xl px-3 py-2 font-mono text-[11px] text-gray-700"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopy(`link-${signer.id}`, url, `Magic link for ${signer.name} copied!`)}
                        className="px-3.5 py-2 rounded-xl bg-black text-white font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedKey === `link-${signer.id}` ? <Check size={13} className="text-[#CCFF00]" /> : <Copy size={13} />}
                        <span>Copy Link</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(`wa-${signer.id}`, waText, 'WhatsApp invite message copied!')}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquare size={12} />
                        {copiedKey === `wa-${signer.id}` ? 'Copied!' : 'Copy WhatsApp Invite'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(`em-${signer.id}`, `${emailDraft.subject}\n\n${emailDraft.body}`, 'Email draft copied!')}
                        className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Mail size={12} />
                        {copiedKey === `em-${signer.id}` ? 'Copied!' : 'Copy Email Invite'}
                      </button>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-extrabold flex items-center gap-1 ml-auto"
                      >
                        <ExternalLink size={12} /> In-Person / Kiosk Sign
                      </a>
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {clientSignUrl && (
            <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
              <span className="text-[11px] text-gray-500">
                Also visible automatically inside this client&apos;s Project Portal.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-black text-white font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleDispatch} className="space-y-4 text-xs">
          {/* Template Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">1. Agreement Blueprint (Template)</label>
              <CustomSelect
                value={selectedTemplateId}
                onChange={handleTemplateChange}
                ariaLabel="Select Agreement Template"
                triggerClassName="bg-gray-50 border-gray-200 p-2.5 text-xs"
                options={templates.map((t) => ({ value: t.id, label: `${t.name} (${t.sourceType === 'pdf' ? 'PDF' : 'Smart'})` }))}
              />
            </div>
            <div>
              <label htmlFor="send-agr-title" className="block font-bold text-gray-700 mb-1">Agreement Title *</label>
              <input
                id="send-agr-title"
                type="text"
                required
                value={agreementTitle}
                onChange={(e) => setAgreementTitle(e.target.value)}
                className="agx-validated-field w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
              />
            </div>
          </div>

          {/* CRM Client / Lead Linkage */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-gray-50 border border-gray-200">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Link Client Account</label>
              <CustomSelect
                value={clientId}
                onChange={handleSelectClient}
                ariaLabel="Link Client Account"
                triggerClassName="bg-white border-gray-200 p-2 text-xs"
                options={[
                  { value: '', label: '-- Select Client --' },
                  ...clients.map((c) => ({ value: c.id, label: `${c.company} (${c.name})` }))
                ]}
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Or Link Won/Active Lead</label>
              <CustomSelect
                value={leadId}
                onChange={handleSelectLead}
                ariaLabel="Link Lead"
                triggerClassName="bg-white border-gray-200 p-2 text-xs"
                options={[
                  { value: '', label: '-- Select Lead --' },
                  ...leads.map((l) => ({ value: l.id, label: `${l.company || l.name} (${l.status})` }))
                ]}
              />
            </div>
            {clientId && (
              <div className="sm:col-span-2">
                <label className="block font-bold text-gray-700 mb-1">Link Project (Updates Onboarding Readiness Automatically)</label>
                <CustomSelect
                  value={projectId}
                  onChange={(v) => setProjectId(v)}
                  ariaLabel="Link Project"
                  triggerClassName="bg-white border-gray-200 p-2 text-xs"
                  options={[
                    { value: '', label: '-- General Account Agreement --' },
                    ...projects.filter((p) => p.clientId === clientId).map((p) => ({ value: p.id, label: p.name }))
                  ]}
                />
              </div>
            )}
          </div>

          {/* Recipient Signer Details */}
          <div className="p-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 space-y-3">
            <div className="flex items-center gap-2 text-indigo-800 font-extrabold">
              <Users size={14} /> 2. Client Signatory Details
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="signer-name" className="block font-bold text-gray-700 mb-1">Signer Full Name *</label>
                <input
                  id="signer-name"
                  type="text"
                  required
                  value={clientSignerName}
                  onChange={(e) => setClientSignerName(e.target.value)}
                  placeholder="e.g. Rohan Sharma"
                  className="agx-validated-field w-full bg-white border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                />
              </div>
              <div>
                <label htmlFor="signer-email" className="block font-bold text-gray-700 mb-1">Signer Email *</label>
                <input
                  id="signer-email"
                  type="email"
                  required
                  value={clientSignerEmail}
                  onChange={(e) => setClientSignerEmail(e.target.value)}
                  placeholder="rohan@company.com"
                  className="agx-validated-field w-full bg-white border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                />
              </div>
              <div>
                <label htmlFor="signer-company" className="block font-bold text-gray-700 mb-1">Company / Legal Entity</label>
                <input
                  id="signer-company"
                  type="text"
                  value={clientCompany}
                  onChange={(e) => setClientCompany(e.target.value)}
                  placeholder="Sharma Logistics Pvt Ltd"
                  className="w-full bg-white border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black"
                />
              </div>
              <div>
                <label htmlFor="signer-val" className="block font-bold text-gray-700 mb-1">Contract Value (₹)</label>
                <input
                  id="signer-val"
                  type="number"
                  min="0"
                  value={commercialValue}
                  onChange={(e) => setCommercialValue(Number(e.target.value))}
                  className="w-full bg-white border border-gray-200 rounded-xl p-2.5 outline-none focus:border-black tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Signing Options */}
          <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 font-bold text-gray-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAgxCounterSign}
                  onChange={(e) => setIncludeAgxCounterSign(e.target.checked)}
                  className="w-4 h-4 accent-black rounded"
                />
                <span>Include AGX Countersignature ({brand.signatoryName})</span>
              </label>
              <div className="flex items-center gap-1 bg-white p-0.5 rounded-xl border border-gray-200">
                <button
                  type="button"
                  onClick={() => setSigningOrder('parallel')}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${signingOrder === 'parallel' ? 'bg-black text-white' : 'text-gray-500'}`}
                >
                  Parallel
                </button>
                <button
                  type="button"
                  onClick={() => setSigningOrder('sequential')}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${signingOrder === 'sequential' ? 'bg-black text-white' : 'text-gray-500'}`}
                >
                  Client First
                </button>
              </div>
            </div>

            {includeAgxCounterSign && (
              <label className="flex items-center gap-2 text-emerald-800 font-semibold cursor-pointer bg-emerald-50 border border-emerald-200/70 rounded-xl p-2.5">
                <input
                  type="checkbox"
                  checked={autoStampAgx}
                  onChange={(e) => setAutoStampAgx(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600 rounded"
                />
                <Sparkles size={13} className="text-emerald-600 shrink-0" />
                <span>Auto-stamp official AGX signature now so client receives a pre-countersigned contract</span>
              </label>
            )}
          </div>

          <div className="pt-3 border-t border-gray-100 flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSending}
              className="px-5 py-2.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-black shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck size={15} />
              {isSending ? 'Generating Magic Link...' : 'Generate Signing Link'}
              <ArrowRight size={14} />
            </button>
          </div>
        </form>
      )}
    </NativeModal>
  );
};

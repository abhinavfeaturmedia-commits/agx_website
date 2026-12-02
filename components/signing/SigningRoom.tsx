import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck, CheckCircle2, XCircle, ArrowRight, Download, Sparkles,
  FileText, PenTool, AlertCircle, Lock, ArrowLeft, Clock
} from 'lucide-react';
import {
  Agreement,
  AgreementEvent,
  AgreementFieldSchema,
  AgreementSigner
} from '../../types/crm';
import { crmService } from '../../lib/crmService';
import { downloadSignedAgreementPdf } from '../../lib/agreementPdf';
import { toast } from '../../lib/toastStore';
import { AgxPetalyxBrand } from '../ui/CherryBlossomBackdrop';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { AgreementDocumentCanvas } from './AgreementDocumentCanvas';
import { SignatureMakerModal } from './SignatureMakerModal';

interface SigningRoomProps {
  tokenOverride?: string;
  onBackToWebsite?: () => void;
}

export const SigningRoom: React.FC<SigningRoomProps> = ({
  tokenOverride,
  onBackToWebsite
}) => {
  const token = useMemo(() => {
    if (tokenOverride && tokenOverride.trim()) return tokenOverride.trim();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const t = params.get('token');
      if (t) return t.trim();
      const hashMatch = window.location.hash.match(/token=([^&]+)/);
      if (hashMatch?.[1]) return decodeURIComponent(hashMatch[1]).trim();
    }
    return '';
  }, [tokenOverride]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [agreement, setAgreement] = useState<Agreement | null>(null);
  const [signer, setSigner] = useState<AgreementSigner | null>(null);
  const [allSigners, setAllSigners] = useState<any[]>([]);
  const [events, setEvents] = useState<AgreementEvent[]>([]);
  const [canSignNow, setCanSignNow] = useState(false);
  const [waitingForPrev, setWaitingForPrev] = useState<string | undefined>(undefined);

  const [fieldValues, setFieldValues] = useState<Record<string, string | boolean>>({});
  const [signatureData, setSignatureData] = useState<string>('');
  const [signatureType, setSignatureType] = useState<'draw' | 'type' | 'upload'>('draw');
  const [showPlainSummary, setShowPlainSummary] = useState(false);

  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [sigModalField, setSigModalField] = useState<AgreementFieldSchema | null>(null);
  const [isDeclineOpen, setIsDeclineOpen] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState('');

  useEffect(() => {
    if (!token) {
      setIsLoading(false);
      setLoadError('No signing token provided in this link.');
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);

    crmService.fetchPublicSigningSession(token)
      .then((res) => {
        if (cancelled) return;
        setAgreement(res.agreement);
        setSigner(res.signer);
        setAllSigners(res.allSigners);
        setEvents(res.events);
        setCanSignNow(res.canSignNow);
        setWaitingForPrev(res.waitingForPreviousSigner);

        const merged: Record<string, string | boolean> = { ...(res.agreement.fieldValues || {}) };
        for (const s of res.allSigners) {
          if (s.fieldValues) Object.assign(merged, s.fieldValues);
          if (s.signatureData) {
            for (const f of (res.agreement.fields || [])) {
              if (f.roleId === s.roleId && (f.type === 'signature' || f.type === 'initials') && !merged[f.id]) {
                merged[f.id] = s.signatureData;
              }
            }
          }
        }
        const todayStr = new Date().toISOString().split('T')[0];
        for (const f of (res.agreement.fields || [])) {
          if (f.roleId === res.signer.roleId && !merged[f.id]) {
            if (f.type === 'date') merged[f.id] = todayStr;
            else if (f.type === 'name') merged[f.id] = res.signer.name;
            else if (f.type === 'email') merged[f.id] = res.signer.email;
            else if (f.type === 'company' && res.signer.company) merged[f.id] = res.signer.company;
          }
        }
        setFieldValues(merged);
        if (res.signer.signatureData) {
          setSignatureData(res.signer.signatureData);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setLoadError(err?.message || 'Unable to load signing request.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const myFields = useMemo(() => {
    if (!agreement || !signer) return [];
    const list = (agreement.fields || []).filter((f) => f.roleId === signer.roleId);
    return list.sort((a, b) => (a.page - b.page) || (a.yPct - b.yPct) || (a.xPct - b.xPct));
  }, [agreement, signer]);

  const isFieldComplete = (f: AgreementFieldSchema) => {
    const v = fieldValues[f.id];
    if (f.type === 'checkbox') return v === true || v === 'true';
    if (f.type === 'signature' || f.type === 'initials') {
      return Boolean((typeof v === 'string' && v.length > 4) || (f.type === 'signature' && signatureData.length > 4));
    }
    return Boolean(v !== undefined && String(v).trim().length > 0);
  };

  const requiredMyFields = myFields.filter((f) => f.required);
  const completedCount = requiredMyFields.filter(isFieldComplete).length;
  const nextIncompleteField = requiredMyFields.find((f) => !isFieldComplete(f)) || null;
  const needsFallbackSignature = myFields.length === 0 && !signatureData;
  const remainingCount = Math.max(0, requiredMyFields.length - completedCount) + (needsFallbackSignature ? 1 : 0);

  const jumpToField = (field: AgreementFieldSchema) => {
    setActiveFieldId(field.id);
    const el = document.getElementById(`sign-field-${field.id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (field.type === 'signature' || field.type === 'initials') {
      setSigModalField(field);
    } else {
      const inputEl = document.getElementById(`fld-input-${field.id}`);
      inputEl?.focus();
    }
  };

  const handleSaveSignatureFromPad = (res: { dataUrl: string; type: 'draw' | 'type' | 'upload'; applyToAll?: boolean }) => {
    setSignatureData(res.dataUrl);
    setSignatureType(res.type);
    if (sigModalField) {
      setFieldValues((prev) => {
        const next = { ...prev, [sigModalField.id]: res.dataUrl };
        if (res.applyToAll) {
          for (const f of myFields) {
            if (f.type === sigModalField.type || (sigModalField.type === 'signature' && f.type === 'signature')) {
              next[f.id] = res.dataUrl;
            }
          }
        }
        return next;
      });
    }
    setSigModalField(null);
    setStatusAnnouncement('Signature applied to document.');
  };

  const handleSubmitSignature = async () => {
    if (!agreement || !signer || !canSignNow) return;
    if (nextIncompleteField) {
      toast.warning('Field Required', `Please complete "${nextIncompleteField.label}" before finishing.`);
      setStatusAnnouncement(`Please complete ${nextIncompleteField.label}`);
      jumpToField(nextIncompleteField);
      return;
    }
    if (needsFallbackSignature) {
      setSigModalField({
        id: 'fallback-sig',
        roleId: signer.roleId,
        type: 'signature',
        label: 'Your Signature',
        required: true,
        page: 1,
        xPct: 8,
        yPct: 80,
        wPct: 40,
        hPct: 12
      });
      return;
    }

    const sigFieldValue = myFields.find((f) => f.type === 'signature' && typeof fieldValues[f.id] === 'string')
      ? String(fieldValues[myFields.find((f) => f.type === 'signature')!.id])
      : signatureData;

    setIsSubmitting(true);
    try {
      const res = await crmService.submitPublicSignature(token, {
        signatureData: sigFieldValue || signatureData,
        signatureType,
        fieldValues
      });
      setAgreement(res.agreement);
      setSigner(res.signer);
      setEvents(res.events);
      setCanSignNow(false);
      setAllSigners((prev) => prev.map((s) => (s.id === res.signer.id ? { ...s, ...res.signer } : s)));
      toast.success(
        res.completed ? 'Agreement Signed & Sealed! 🎉' : 'Signature Recorded ✓',
        res.completed
          ? 'Your copy and cryptographic certificate are ready to download.'
          : 'Your signature is saved. Waiting for the remaining signatory.'
      );
      setStatusAnnouncement('Agreement signed successfully.');
    } catch (err: any) {
      toast.error('Signing Failed', err?.message || 'Could not record signature.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeclineSubmit = async (reason?: string) => {
    if (!reason || !reason.trim()) return;
    setIsDeclining(true);
    try {
      await crmService.declinePublicSignature(token, reason.trim());
      setAgreement((prev) => (prev ? { ...prev, status: 'Declined', declinedReason: reason.trim() } : prev));
      setSigner((prev) => (prev ? { ...prev, status: 'Declined', declineReason: reason.trim() } : prev));
      setCanSignNow(false);
      setIsDeclineOpen(false);
      toast.warning('Agreement Declined', 'The sender has been notified of your feedback.');
    } catch (err: any) {
      toast.error('Decline Failed', err?.message || 'Unable to decline right now.');
    } finally {
      setIsDeclining(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!agreement) return;
    setIsDownloadingPdf(true);
    try {
      await downloadSignedAgreementPdf({
        agreement: { ...agreement, fieldValues },
        signers: allSigners.map((s) => ({
          ...s,
          agreementId: agreement.id,
          signingToken: '',
          email: s.id === signer?.id ? signer.email : '',
          createdAt: agreement.createdAt
        })),
        events
      });
      toast.success('PDF Downloaded', 'Agreement document & audit certificate saved.');
    } catch (err: any) {
      toast.error('Download Failed', err?.message || 'Could not export PDF.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-dvh bg-[#0C0F17] text-white flex flex-col items-center justify-center p-6 gap-3">
        <div className="w-8 h-8 border-2 border-[#CCFF00] border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-mono text-white/70 uppercase tracking-widest">Opening Secure Signing Room...</p>
      </div>
    );
  }

  if (loadError || !agreement || !signer) {
    return (
      <div className="min-h-dvh bg-[#0C0F17] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-[#131824] border border-white/10 p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center mx-auto">
            <AlertCircle size={24} />
          </div>
          <h1 className="text-xl font-black">Signing Link Unavailable</h1>
          <p className="text-xs text-white/60 leading-relaxed">{loadError || 'This link may have expired or been voided.'}</p>
          {onBackToWebsite && (
            <button
              type="button"
              onClick={onBackToWebsite}
              className="px-5 py-2.5 rounded-xl bg-[#CCFF00] text-black font-black text-xs cursor-pointer"
            >
              Return to AGXPERIENCE
            </button>
          )}
        </div>
      </div>
    );
  }

  const isCompleted = agreement.status === 'Signed' || signer.status === 'Signed';
  const isVoidedOrDeclined = ['Voided', 'Cancelled', 'Declined'].includes(agreement.status) || signer.status === 'Declined';

  return (
    <div className="crm-theme min-h-dvh bg-[#EEF1F5] text-gray-900 flex flex-col">
      <div className="visually-hidden" aria-live="polite">{statusAnnouncement}</div>

      {/* Sticky DocuSeal-Style Top Guided Bar */}
      <header className="sticky top-0 z-30 bg-[#0C0F17] text-white border-b border-white/10 px-4 sm:px-6 py-3 shadow-lg">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBackToWebsite && (
              <button
                type="button"
                onClick={onBackToWebsite}
                aria-label="Back to website"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white cursor-pointer"
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <AgxPetalyxBrand compact />
            <div className="min-w-0 border-l border-white/15 pl-3">
              <h1 className="font-black text-sm sm:text-base text-white truncate">{agreement.name}</h1>
              <span className="text-[11px] text-white/60 block truncate">
                Signing as <strong className="text-[#CCFF00]">{signer.name}</strong> ({signer.roleName})
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {agreement.renderedBody && (
              <button
                type="button"
                onClick={() => setShowPlainSummary((p) => !p)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                  showPlainSummary
                    ? 'bg-emerald-500 text-white border-emerald-400'
                    : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
                }`}
              >
                <Sparkles size={13} /> {showPlainSummary ? 'Full Legal Text' : 'Plain-English Guide'}
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={13} /> {isDownloadingPdf ? 'Preparing...' : 'Download PDF'}
            </button>

            {canSignNow && nextIncompleteField && (
              <button
                type="button"
                onClick={() => jumpToField(nextIncompleteField)}
                className="px-3.5 py-1.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <span>Next Field ({remainingCount} left)</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Guided Field Progress Dots (DocuSeal Pattern) */}
        {canSignNow && requiredMyFields.length > 0 && (
          <div className="max-w-6xl mx-auto mt-2.5 flex items-center gap-2 overflow-x-auto pb-0.5">
            <span className="text-[10px] font-mono uppercase text-white/50 shrink-0">
              Steps ({completedCount}/{requiredMyFields.length}):
            </span>
            <div className="flex items-center gap-1.5">
              {requiredMyFields.map((f, idx) => {
                const done = isFieldComplete(f);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => jumpToField(f)}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1 ${
                      done
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : activeFieldId === f.id
                        ? 'bg-[#CCFF00] text-black'
                        : 'bg-white/10 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    <span>{idx + 1}. {f.label}</span>
                    {done && <CheckCircle2 size={10} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Signing Workspace */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 pb-32 space-y-5">
        {/* Status Banner */}
        {isCompleted && (
          <div className="rounded-3xl bg-emerald-950 text-white p-5 sm:p-6 border border-emerald-700/60 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck size={24} />
              </div>
              <div>
                <h2 className="text-lg font-black">
                  {agreement.status === 'Signed' ? 'Agreement Completed & Cryptographically Sealed' : 'Your Signature Has Been Recorded'}
                </h2>
                <p className="text-xs text-emerald-200/80 mt-0.5">
                  {agreement.certificateHash
                    ? `SHA-256 Certificate Hash: ${agreement.certificateHash.slice(0, 24)}...`
                    : 'Waiting on remaining signatory to finalize the document.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="px-4 py-2.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-black text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Download size={14} /> Download Signed Copy + Certificate
            </button>
          </div>
        )}

        {isVoidedOrDeclined && !isCompleted && (
          <div className="rounded-3xl bg-rose-950 text-white p-5 border border-rose-800 flex items-start gap-3">
            <XCircle size={22} className="text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-black">This Agreement Is {agreement.status}</h2>
              <p className="text-xs text-rose-200/80 mt-0.5">
                {agreement.declinedReason || signer.declineReason || 'This signing link is no longer active.'}
              </p>
            </div>
          </div>
        )}

        {!canSignNow && waitingForPrev && !isCompleted && !isVoidedOrDeclined && (
          <div className="rounded-3xl bg-amber-50 border border-amber-200 p-4 flex items-center gap-3 text-xs text-amber-900">
            <Clock size={18} className="text-amber-600 shrink-0" />
            <span>
              <strong>Sequential Signing Active:</strong> Waiting for <strong>{waitingForPrev}</strong> to sign before your turn unlocks.
            </span>
          </div>
        )}

        {/* Quick Deal Snapshot */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-white p-3.5 rounded-2xl border border-gray-200">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">Agreement Type</span>
            <strong className="font-extrabold text-gray-900 block mt-0.5">{agreement.agreementType}</strong>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-gray-200">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">Contract Value</span>
            <strong className="font-extrabold text-gray-900 block mt-0.5 tabular-nums">
              ₹{Number(agreement.commercialValue || 0).toLocaleString('en-IN')}
            </strong>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-gray-200">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">Validity</span>
            <strong className="font-bold text-gray-800 block mt-0.5">
              {agreement.startDate || 'Effective'} → {agreement.expiryDate || '1 Year'}
            </strong>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-gray-200">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">Signers</span>
            <strong className="font-extrabold text-indigo-700 block mt-0.5">
              {allSigners.filter((s) => s.status === 'Signed').length}/{allSigners.length} Completed
            </strong>
          </div>
        </div>

        {/* Interactive Document Canvas */}
        <AgreementDocumentCanvas
          mode={canSignNow ? 'sign' : 'preview'}
          sourceType={agreement.fileUrl && agreement.fileUrl.toLowerCase().includes('.pdf') ? 'pdf' : 'smart_html'}
          fileUrl={agreement.fileUrl}
          renderedBody={agreement.renderedBody}
          documentTitle={agreement.name}
          agreementType={agreement.agreementType}
          clientName={signer.company || signer.name}
          projectName={agreement.projectName}
          commercialValue={agreement.commercialValue}
          startDate={agreement.startDate}
          expiryDate={agreement.expiryDate}
          fields={agreement.fields || []}
          fieldValues={fieldValues}
          activeRoleId={signer.roleId}
          activeFocusFieldId={activeFieldId}
          showPlainSummary={showPlainSummary}
          onChangeFieldValue={(fId, v) => setFieldValues((prev) => ({ ...prev, [fId]: v }))}
          onRequestSignaturePad={(field) => setSigModalField(field)}
        />

        {/* Fallback Signature Card if document had no pinned signature fields */}
        {canSignNow && myFields.length === 0 && (
          <div className="max-w-[794px] mx-auto bg-white rounded-3xl p-6 border-2 border-indigo-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm text-gray-900">Your Electronic Signature</h3>
                <p className="text-xs text-gray-500">Click below to draw, type, or upload your signature.</p>
              </div>
              <button
                type="button"
                onClick={() => setSigModalField({
                  id: 'fallback-sig',
                  roleId: signer.roleId,
                  type: 'signature',
                  label: 'Authorized Signature',
                  required: true,
                  page: 1,
                  xPct: 8,
                  yPct: 80,
                  wPct: 40,
                  hPct: 12
                })}
                className="px-4 py-2 rounded-xl bg-black text-[#CCFF00] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <PenTool size={13} /> {signatureData ? 'Change Signature' : 'Add Signature'}
              </button>
            </div>
            {signatureData && (
              <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-center h-24">
                <img src={signatureData} alt="Adopted signature" className="max-h-20 object-contain" />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Sticky Bottom Execution Bar */}
      {canSignNow && (
        <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-gray-200 px-4 sm:px-6 py-3 shadow-2xl">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <Lock size={13} className="text-emerald-600" />
              <span className="hidden sm:inline">Protected under Indian IT Act Section 10A • SHA-256 Tamper Seal</span>
              <span className="sm:hidden font-bold text-gray-800">{remainingCount} field(s) left</span>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setIsDeclineOpen(true)}
                className="px-4 py-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 font-bold text-xs cursor-pointer"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={handleSubmitSignature}
                disabled={isSubmitting}
                className="px-6 py-2.5 rounded-xl bg-black hover:bg-gray-800 text-[#CCFF00] font-black text-xs sm:text-sm shadow-lg flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <FileText size={15} />
                {isSubmitting ? 'Sealing Signature...' : (remainingCount > 0 ? `Review (${remainingCount} left)` : 'Sign & Complete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Signature Pad Modal */}
      <SignatureMakerModal
        isOpen={Boolean(sigModalField)}
        onClose={() => setSigModalField(null)}
        title={sigModalField?.type === 'initials' ? 'Create Your Initials' : 'Adopt Your Signature'}
        initialName={signer.name}
        showApplyAllOption={myFields.filter((f) => f.type === 'signature').length > 1}
        onSave={handleSaveSignatureFromPad}
      />

      {/* Decline Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isDeclineOpen}
        onClose={() => setIsDeclineOpen(false)}
        onConfirm={handleDeclineSubmit}
        tone="danger"
        title="Decline to Sign?"
        description="Let AGX know why you are declining or what needs to be changed so they can send an updated agreement."
        confirmLabel="Decline Agreement"
        isSubmitting={isDeclining}
        inputConfig={{
          label: 'Reason for Declining',
          placeholder: 'e.g. Please update commercial value or company legal name...',
          required: true,
          multiline: true
        }}
      />
    </div>
  );
};

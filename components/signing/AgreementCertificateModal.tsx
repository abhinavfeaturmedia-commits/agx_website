import React, { useEffect, useState } from 'react';
import {
  ShieldCheck, Download, Copy, Check, Clock, CheckCircle2, XCircle,
  Eye, Send, X, Lock, Globe
} from 'lucide-react';
import { Agreement, AgreementEvent, AgreementSigner } from '../../types/crm';
import { crmService } from '../../lib/crmService';
import { buildSigningUrl, downloadSignedAgreementPdf } from '../../lib/agreementPdf';
import { toast } from '../../lib/toastStore';
import { NativeModal } from '../ui/NativeModal';

interface AgreementCertificateModalProps {
  agreement: Agreement | null;
  onClose: () => void;
}

export const AgreementCertificateModal: React.FC<AgreementCertificateModalProps> = ({
  agreement,
  onClose
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [liveAgreement, setLiveAgreement] = useState<Agreement | null>(agreement);
  const [signers, setSigners] = useState<AgreementSigner[]>(agreement?.signers || []);
  const [events, setEvents] = useState<AgreementEvent[]>([]);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!agreement) return;
    setLiveAgreement(agreement);
    setSigners(agreement.signers || []);
    setEvents([]);
    setIsLoading(true);
    crmService.fetchAgreementCertificate(agreement.id)
      .then((res) => {
        setLiveAgreement({
          ...agreement,
          ...res.agreement,
          clientName: agreement.clientName,
          projectName: agreement.projectName
        });
        setSigners(res.signers);
        setEvents(res.events);
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [agreement?.id]);

  if (!agreement || !liveAgreement) return null;

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    try {
      await downloadSignedAgreementPdf({ agreement: liveAgreement, signers, events });
      toast.success('Signed PDF Downloaded', 'Contract and Certificate of Electronic Signature saved.');
    } catch (err: any) {
      toast.error('PDF Export Error', err?.message || 'Unable to generate PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <NativeModal
      isOpen={Boolean(agreement)}
      onClose={onClose}
      titleId="certificate-modal-title"
      className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[92dvh]"
    >
      {/* Header */}
      <div className="p-5 bg-[#0C0F17] text-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#CCFF00]/15 border border-[#CCFF00]/40 text-[#CCFF00] flex items-center justify-center shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#CCFF00] block">
              Certificate of Electronic Signature
            </span>
            <h1 id="certificate-modal-title" className="text-base sm:text-lg font-black text-white truncate">
              {liveAgreement.name}
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isExportingPdf}
            className="px-3.5 py-2 rounded-xl bg-[#CCFF00] hover:bg-[#b8e600] text-black font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download size={14} /> {isExportingPdf ? 'Building PDF...' : 'Download PDF + Cert'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close certificate modal"
            className="p-2 rounded-xl text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 sm:p-6 overflow-y-auto crm-scrollbar space-y-5 text-xs">
        {/* Integrity Seal */}
        <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-gray-800 flex items-center gap-1.5">
              <Lock size={13} className="text-emerald-600" /> Cryptographic Verification Seal (SHA-256)
            </span>
            <span className={`px-2.5 py-0.5 rounded-full font-extrabold text-[10px] ${
              liveAgreement.status === 'Signed' ? 'bg-emerald-100 text-emerald-800' :
              liveAgreement.status === 'Declined' ? 'bg-rose-100 text-rose-800' : 'bg-blue-100 text-blue-800'
            }`}>
              {liveAgreement.status}
            </span>
          </div>
          <code className="block bg-white border border-gray-200 rounded-xl px-3 py-2 font-mono text-[11px] text-gray-700 break-all">
            {liveAgreement.certificateHash || 'Pending final signature — SHA-256 fingerprint locks automatically once all signers complete.'}
          </code>
        </div>

        {/* Signers */}
        <div className="space-y-2.5">
          <h2 className="font-black text-gray-900 text-sm">Signing Parties ({signers.length})</h2>
          {isLoading && signers.length === 0 ? (
            <p className="text-gray-400 py-4">Loading signer audit details...</p>
          ) : signers.length === 0 ? (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800">
              No e-signature recipients dispatched yet. Use <strong>Send for Signature</strong> to generate signing links.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {signers.map((s) => {
                const url = buildSigningUrl(s.signingToken);
                return (
                  <div key={s.id} className="p-4 rounded-2xl border border-gray-200 bg-white space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-indigo-600 block">{s.roleName}</span>
                        <strong className="text-sm font-black text-gray-900 block">{s.name}</strong>
                        <span className="text-[11px] text-gray-500">{s.email}</span>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        s.status === 'Signed' ? 'bg-emerald-100 text-emerald-800' :
                        s.status === 'Declined' ? 'bg-rose-100 text-rose-800' :
                        s.status === 'Viewed' ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                      }`}>
                        {s.status}
                      </span>
                    </div>

                    {s.signatureData && (
                      <div className="p-2 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-center h-16">
                        <img src={s.signatureData} alt={`${s.name} signature`} className="max-h-12 object-contain" />
                      </div>
                    )}

                    <div className="text-[10px] font-mono text-gray-500 space-y-0.5">
                      {s.signedAt && <div>Signed: {new Date(s.signedAt).toLocaleString()}</div>}
                      {s.viewedAt && !s.signedAt && <div>Viewed: {new Date(s.viewedAt).toLocaleString()}</div>}
                      {s.ipAddress && (
                        <div className="flex items-center gap-1">
                          <Globe size={10} /> IP: {s.ipAddress}
                        </div>
                      )}
                      {s.declineReason && <div className="text-rose-600 font-bold">Reason: {s.declineReason}</div>}
                    </div>

                    {s.status !== 'Signed' && s.status !== 'Declined' && s.signingToken && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(url).catch(() => {});
                          setCopiedId(s.id);
                          toast.success('Link Copied', `Copied signing link for ${s.name}`);
                          setTimeout(() => setCopiedId(null), 2000);
                        }}
                        className="w-full py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {copiedId === s.id ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                        Copy Signing Link
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Chronological Event Timeline */}
        <div className="space-y-2.5">
          <h2 className="font-black text-gray-900 text-sm">Immutable Audit Timeline</h2>
          {events.length === 0 ? (
            <p className="text-gray-400">No signing audit events recorded yet.</p>
          ) : (
            <div className="space-y-2 border-l-2 border-gray-200 pl-4 ml-2">
              {events.map((ev) => {
                const Icon =
                  ev.eventType === 'completed' || ev.eventType === 'signed' ? CheckCircle2 :
                  ev.eventType === 'declined' || ev.eventType === 'voided' ? XCircle :
                  ev.eventType === 'viewed' ? Eye :
                  ev.eventType === 'sent' ? Send : Clock;
                const badgeColor =
                  ev.eventType === 'completed' || ev.eventType === 'signed' ? 'text-emerald-600' :
                  ev.eventType === 'declined' || ev.eventType === 'voided' ? 'text-rose-600' : 'text-indigo-600';

                return (
                  <div key={ev.id} className="relative p-3 rounded-xl bg-gray-50 border border-gray-100">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-extrabold uppercase text-[10px] flex items-center gap-1 ${badgeColor}`}>
                        <Icon size={12} /> {ev.eventType}
                      </span>
                      <span className="text-[10px] font-mono text-gray-400">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="font-bold text-gray-800 mt-0.5">
                      {ev.actorName} {ev.actorEmail ? `(${ev.actorEmail})` : ''}
                    </div>
                    {ev.ipAddress && (
                      <div className="text-[10px] font-mono text-gray-400 mt-0.5">
                        IP: {ev.ipAddress}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </NativeModal>
  );
};

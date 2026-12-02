import React, { useEffect, useRef, useState } from 'react';
import {
  CheckSquare, PenTool, Calendar, Type, User, Mail, Building2, Move, Trash2
} from 'lucide-react';
import {
  AgreementFieldSchema,
  AgreementRoleConfig,
  AgreementTemplateBody
} from '../../types/crm';
import { AGX_BRAND, getActiveBrandConfig } from '../../lib/pdfTemplates';

interface AgreementDocumentCanvasProps {
  mode: 'builder' | 'sign' | 'preview';
  sourceType: 'smart_html' | 'pdf';
  fileUrl?: string;
  renderedBody?: AgreementTemplateBody | null;
  documentTitle?: string;
  agreementType?: string;
  clientName?: string;
  projectName?: string;
  commercialValue?: number;
  startDate?: string;
  expiryDate?: string;
  pageCount?: number;
  roles?: AgreementRoleConfig[];
  fields: AgreementFieldSchema[];
  fieldValues?: Record<string, string | boolean>;
  activeRoleId?: string;
  selectedFieldId?: string | null;
  activeFocusFieldId?: string | null;
  showPlainSummary?: boolean;
  onSelectField?: (fieldId: string | null) => void;
  onUpdateField?: (fieldId: string, updates: Partial<AgreementFieldSchema>) => void;
  onDeleteField?: (fieldId: string) => void;
  onChangeFieldValue?: (fieldId: string, value: string | boolean) => void;
  onRequestSignaturePad?: (field: AgreementFieldSchema) => void;
  onPdfPageCountDetected?: (pages: number) => void;
}

const DEFAULT_ROLES: AgreementRoleConfig[] = [
  { id: 'client', name: 'Client Signatory', color: '#4f46e5', order: 1 },
  { id: 'agx', name: 'AGX Authorized Signatory', color: '#059669', order: 2, isCounterSigner: true }
];

function fieldTypeIcon(type: AgreementFieldSchema['type']) {
  switch (type) {
    case 'signature':
    case 'initials':
      return PenTool;
    case 'date':
      return Calendar;
    case 'checkbox':
      return CheckSquare;
    case 'name':
      return User;
    case 'email':
      return Mail;
    case 'company':
      return Building2;
    default:
      return Type;
  }
}

export const AgreementDocumentCanvas: React.FC<AgreementDocumentCanvasProps> = ({
  mode,
  sourceType,
  fileUrl,
  renderedBody,
  documentTitle = 'Service Agreement',
  agreementType = 'Master Service Agreement',
  clientName = 'Client Organization',
  projectName = 'Custom Engineering Engagement',
  commercialValue = 0,
  startDate = '',
  expiryDate = '',
  pageCount = 1,
  roles = DEFAULT_ROLES,
  fields,
  fieldValues = {},
  activeRoleId,
  selectedFieldId,
  activeFocusFieldId,
  showPlainSummary = false,
  onSelectField,
  onUpdateField,
  onDeleteField,
  onChangeFieldValue,
  onRequestSignaturePad,
  onPdfPageCountDetected
}) => {
  const [pdfPagesDataUrls, setPdfPagesDataUrls] = useState<string[]>([]);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // Render PDF pages to high-DPI images via pdfjs-dist when sourceType === 'pdf'
  useEffect(() => {
    let cancelled = false;
    const isPdf = sourceType === 'pdf' && Boolean(fileUrl && fileUrl !== '#' && fileUrl.toLowerCase().includes('.pdf'));
    if (!isPdf || !fileUrl) {
      setPdfPagesDataUrls([]);
      setPdfError(null);
      return;
    }

    (async () => {
      setPdfLoading(true);
      setPdfError(null);
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const loadingTask = pdfjs.getDocument({ url: fileUrl });
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        const total = pdf.numPages || 1;
        onPdfPageCountDetected?.(total);

        const urls: string[] = [];
        for (let p = 1; p <= total; p++) {
          const page = await pdf.getPage(p);
          const viewport = page.getViewport({ scale: 1.65 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          await page.render({ canvas, viewport }).promise;
          if (cancelled) return;
          urls.push(canvas.toDataURL('image/png'));
        }
        setPdfPagesDataUrls(urls);
      } catch (err: any) {
        if (!cancelled) {
          setPdfError(err?.message || 'Unable to render uploaded PDF preview');
        }
      } finally {
        if (!cancelled) setPdfLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sourceType, fileUrl]);

  const maxFieldPage = fields.reduce((m, f) => Math.max(m, Number(f.page) || 1), 1);
  const resolvedPageCount = sourceType === 'pdf' && pdfPagesDataUrls.length > 0
    ? pdfPagesDataUrls.length
    : Math.max(pageCount || 1, maxFieldPage);

  const brand = getActiveBrandConfig();
  const sections = renderedBody?.sections || [];
  const page1Sections = resolvedPageCount > 1 ? sections.slice(0, Math.ceil(sections.length * 0.65)) : sections;
  const page2Sections = resolvedPageCount > 1 ? sections.slice(Math.ceil(sections.length * 0.65)) : [];

  const getRoleColor = (roleId: string) =>
    roles.find((r) => r.id === roleId)?.color || '#4f46e5';

  const getRoleName = (roleId: string) =>
    roles.find((r) => r.id === roleId)?.name || 'Signer';

  const clampPct = (val: number, min: number, max: number) => Math.max(min, Math.min(max, Number(val.toFixed(2))));

  const handleFieldDragStart = (e: React.PointerEvent<HTMLElement>, field: AgreementFieldSchema, kind: 'move' | 'resize') => {
    if (mode !== 'builder' || !onUpdateField) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    const pageEl = pageRefs.current[field.page || 1];
    if (!pageEl) return;

    onSelectField?.(field.id);
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const rect = pageEl.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = field.xPct;
    const origY = field.yPct;
    const origW = field.wPct;
    const origH = field.hPct;
    let moved = false;

    const handleMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - startX;
      const dyPx = ev.clientY - startY;
      if (!moved && Math.hypot(dxPx, dyPx) < 4) return;
      moved = true;
      const dxPct = (dxPx / rect.width) * 100;
      const dyPct = (dyPx / rect.height) * 100;
      if (kind === 'move') {
        onUpdateField(field.id, {
          xPct: clampPct(origX + dxPct, 1, 99 - origW),
          yPct: clampPct(origY + dyPct, 1, 99 - origH)
        });
      } else {
        onUpdateField(field.id, {
          wPct: clampPct(origW + dxPct, 12, 96 - origX),
          hPct: clampPct(origH + dyPct, 4, 40 - 0)
        });
      }
    };

    const handleUp = () => {
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.removeEventListener('pointercancel', handleUp);
      if (moved) {
        setLiveAnnouncement(`${field.label} repositioned`);
      }
    };

    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
    target.addEventListener('pointercancel', handleUp);
  };

  const handleFieldKeyNudge = (e: React.KeyboardEvent<HTMLButtonElement>, field: AgreementFieldSchema) => {
    if (mode !== 'builder' || !onUpdateField) return;
    const step = e.shiftKey ? 4 : 1.5;
    let dx = 0;
    let dy = 0;
    let dir = '';
    if (e.key === 'ArrowLeft') { dx = -step; dir = 'left'; }
    else if (e.key === 'ArrowRight') { dx = step; dir = 'right'; }
    else if (e.key === 'ArrowUp') { dy = -step; dir = 'up'; }
    else if (e.key === 'ArrowDown') { dy = step; dir = 'down'; }
    else return;

    e.preventDefault();
    onUpdateField(field.id, {
      xPct: clampPct(field.xPct + dx, 1, 99 - field.wPct),
      yPct: clampPct(field.yPct + dy, 1, 99 - field.hPct)
    });
    setLiveAnnouncement(`${field.label} moved ${dir}`);
  };

  return (
    <div className="space-y-6">
      <div className="visually-hidden" aria-live="polite">{liveAnnouncement}</div>

      {pdfLoading && (
        <div className="p-10 rounded-3xl bg-white border border-gray-200 text-center space-y-2">
          <div className="w-7 h-7 border-2 border-black border-t-[#CCFF00] rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-gray-600">Rendering PDF pages for visual signing...</p>
        </div>
      )}

      {pdfError && (
        <div className="p-6 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          <strong>PDF Render Notice:</strong> {pdfError}. Falling back to structured agreement layout.
        </div>
      )}

      {Array.from({ length: resolvedPageCount }, (_, idx) => idx + 1).map((pageNum) => {
        const pageFields = fields.filter((f) => (Number(f.page) || 1) === pageNum);
        const pdfImg = sourceType === 'pdf' ? pdfPagesDataUrls[pageNum - 1] : undefined;

        return (
          <div
            key={pageNum}
            ref={(el) => { pageRefs.current[pageNum] = el; }}
            onClick={() => mode === 'builder' && onSelectField?.(null)}
            className="builder-canvas-isolation relative w-full max-w-[794px] mx-auto bg-white rounded-2xl shadow-lg border border-gray-200 overflow-hidden select-none"
            style={{ aspectRatio: '210 / 297', minHeight: '760px' }}
          >
            {/* Background Document Layer */}
            {pdfImg ? (
              <img
                src={pdfImg}
                alt={`Document page ${pageNum}`}
                className="w-full h-full object-contain pointer-events-none block"
                draggable={false}
              />
            ) : (
              <div className="p-6 sm:p-10 text-gray-800 h-full flex flex-col justify-between text-xs pointer-events-none">
                <div className="space-y-4">
                  {pageNum === 1 ? (
                    <>
                      {/* Page 1 Header */}
                      <div className="border-b-2 border-gray-900 pb-4 flex items-start justify-between gap-4">
                        <div>
                          <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-gray-400 block">
                            {renderedBody?.subtitle || `${agreementType.toUpperCase()} • LEGAL INSTRUMENT`}
                          </span>
                          <h2 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight mt-0.5">
                            {documentTitle}
                          </h2>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-gray-900 text-[#CCFF00] text-[10px] font-black tracking-wide">
                            {brand.enterpriseName}
                          </span>
                          <span className="block text-[10px] font-mono text-gray-400 mt-1">
                            Page {pageNum} of {resolvedPageCount}
                          </span>
                        </div>
                      </div>

                      {/* Parties & Commercial Strip */}
                      <div className="grid grid-cols-2 gap-3 p-3.5 bg-gray-50 rounded-xl border border-gray-200 text-[11px]">
                        <div>
                          <span className="text-[9px] font-bold uppercase text-gray-400 block">Service Provider</span>
                          <strong className="text-gray-900 block">{brand.enterpriseName}</strong>
                          <span className="text-gray-500">{brand.signatoryName} • {brand.email}</span>
                        </div>
                        <div>
                          <span className="text-[9px] font-bold uppercase text-gray-400 block">Client Party</span>
                          <strong className="text-gray-900 block">{clientName}</strong>
                          <span className="text-gray-500">
                            {projectName} • ₹{Number(commercialValue || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>

                      {renderedBody?.intro && (
                        <p className="text-xs leading-relaxed text-gray-700 bg-indigo-50/40 border border-indigo-100/70 rounded-xl p-3">
                          {renderedBody.intro}
                        </p>
                      )}

                      <div className="space-y-3">
                        {page1Sections.map((sec) => (
                          <div key={sec.id} className="space-y-1">
                            <h3 className="font-extrabold text-xs text-gray-900">{sec.title}</h3>
                            {showPlainSummary && sec.plainSummary ? (
                              <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200/70 rounded-lg px-2.5 py-1.5 font-medium">
                                Plain-English Summary: {sec.plainSummary}
                              </p>
                            ) : (
                              <p className="text-[11px] leading-relaxed text-gray-600">{sec.body}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="border-b border-gray-200 pb-3 flex items-center justify-between">
                        <span className="font-bold text-gray-700 text-xs">{documentTitle}</span>
                        <span className="text-[10px] font-mono text-gray-400">
                          Page {pageNum} of {resolvedPageCount}
                        </span>
                      </div>
                      <div className="space-y-3">
                        {(pageNum === 2 ? page2Sections : []).map((sec) => (
                          <div key={sec.id} className="space-y-1">
                            <h3 className="font-extrabold text-xs text-gray-900">{sec.title}</h3>
                            {showPlainSummary && sec.plainSummary ? (
                              <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200/70 rounded-lg px-2.5 py-1.5 font-medium">
                                Plain-English Summary: {sec.plainSummary}
                              </p>
                            ) : (
                              <p className="text-[11px] leading-relaxed text-gray-600">{sec.body}</p>
                            )}
                          </div>
                        ))}
                      </div>
                      {pageNum === resolvedPageCount && (
                        <div className="pt-2 border-t border-gray-200">
                          <span className="text-[10px] font-mono uppercase font-bold text-gray-400 tracking-wider">
                            Electronic Execution &amp; Signatory Blocks ({startDate || 'Effective Today'} → {expiryDate || '1 Year'})
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[9px] font-mono text-gray-400">
                  <span>{renderedBody?.footerNote || `Secured by ${AGX_BRAND.enterpriseName} E-Signature Vault`}</span>
                  <span>Page {pageNum}/{resolvedPageCount}</span>
                </div>
              </div>
            )}

            {/* Overlay Fields Layer */}
            {pageFields.map((field) => {
              const Icon = fieldTypeIcon(field.type);
              const color = getRoleColor(field.roleId);
              const isSelected = selectedFieldId === field.id;
              const isFocusedStep = activeFocusFieldId === field.id;
              const isAssignedToActiveSigner = !activeRoleId || field.roleId === activeRoleId;
              const val = fieldValues[field.id];
              const isFilled = field.type === 'checkbox'
                ? (val === true || val === 'true')
                : Boolean(val !== undefined && String(val).trim().length > 0);

              if (mode === 'builder') {
                return (
                  <div
                    key={field.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectField?.(field.id);
                    }}
                    style={{
                      left: `${field.xPct}%`,
                      top: `${field.yPct}%`,
                      width: `${field.wPct}%`,
                      height: `${field.hPct}%`,
                      borderColor: color,
                      backgroundColor: isSelected ? `${color}18` : `${color}0D`
                    }}
                    className={`absolute rounded-xl border-2 transition-shadow flex flex-col justify-between p-1.5 ${
                      isSelected ? 'ring-2 ring-black shadow-lg z-20' : 'z-10 hover:shadow-md'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 min-w-0">
                      <button
                        type="button"
                        onPointerDown={(e) => handleFieldDragStart(e, field, 'move')}
                        onKeyDown={(e) => handleFieldKeyNudge(e, field)}
                        aria-label={`${field.label} drag handle for ${getRoleName(field.roleId)}. Use arrow keys to reposition.`}
                        style={{ touchAction: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
                        className="flex items-center gap-1 min-w-0 text-[10px] font-extrabold text-gray-900 cursor-grab active:cursor-grabbing px-1 py-0.5 rounded bg-white/90 border border-gray-200/80"
                      >
                        <Move size={10} style={{ color }} className="shrink-0" />
                        <Icon size={10} style={{ color }} className="shrink-0" />
                        <span className="truncate">{field.label}</span>
                      </button>

                      {onDeleteField && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteField(field.id);
                          }}
                          aria-label={`Remove ${field.label}`}
                          className="p-0.5 rounded bg-white/90 text-gray-400 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[9px] font-mono text-gray-500 px-1">
                      <span className="truncate">{getRoleName(field.roleId)}</span>
                      {field.required && <span className="text-rose-600 font-bold">*Req</span>}
                    </div>

                    {/* Resize Handle */}
                    <button
                      type="button"
                      aria-label={`Resize ${field.label}`}
                      onPointerDown={(e) => handleFieldDragStart(e, field, 'resize')}
                      style={{ touchAction: 'none', backgroundColor: color }}
                      className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full border-2 border-white shadow cursor-nwse-resize"
                    />
                  </div>
                );
              }

              // Sign or Preview Mode
              const canEdit = mode === 'sign' && isAssignedToActiveSigner;
              return (
                <div
                  key={field.id}
                  id={`sign-field-${field.id}`}
                  style={{
                    left: `${field.xPct}%`,
                    top: `${field.yPct}%`,
                    width: `${field.wPct}%`,
                    height: `${field.hPct}%`,
                    borderColor: isFocusedStep ? '#000000' : (isFilled ? '#10b981' : color)
                  }}
                  className={`absolute rounded-xl border-2 p-1.5 flex flex-col justify-center transition-all ${
                    isFocusedStep ? 'ring-4 ring-[#CCFF00] shadow-xl z-20 bg-white' :
                    canEdit ? 'bg-white/95 hover:shadow-md z-10' : 'bg-gray-50/90 z-10 opacity-90'
                  }`}
                >
                  {(field.type === 'signature' || field.type === 'initials') && (
                    canEdit ? (
                      <button
                        type="button"
                        onClick={() => onRequestSignaturePad?.(field)}
                        className="w-full h-full flex flex-col items-center justify-center text-center cursor-pointer rounded-lg hover:bg-[#CCFF00]/15 transition-colors overflow-hidden"
                      >
                        {typeof val === 'string' && val.length > 4 ? (
                          <img src={val} alt={field.label} className="max-h-full max-w-full object-contain p-0.5" />
                        ) : (
                          <>
                            <span className="text-[10px] font-black text-indigo-700 flex items-center gap-1">
                              <PenTool size={11} /> Click to {field.type === 'initials' ? 'Initial' : 'Sign'}
                              {field.required && <span className="text-rose-600">*</span>}
                            </span>
                            <span className="text-[9px] text-gray-400 truncate max-w-full px-1">{field.label}</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center overflow-hidden">
                        {typeof val === 'string' && val.length > 4 ? (
                          <img src={val} alt={field.label} className="max-h-full max-w-full object-contain p-0.5" />
                        ) : (
                          <span className="text-[10px] text-gray-400 font-medium">{field.label} (Pending)</span>
                        )}
                      </div>
                    )
                  )}

                  {field.type === 'checkbox' && (
                    <label className={`flex items-center gap-1.5 text-[10px] font-bold text-gray-800 px-1 h-full ${canEdit ? 'cursor-pointer' : ''}`}>
                      <input
                        type="checkbox"
                        checked={val === true || val === 'true'}
                        disabled={!canEdit}
                        onChange={(e) => onChangeFieldValue?.(field.id, e.target.checked)}
                        className="w-4 h-4 accent-black shrink-0 rounded"
                      />
                      <span className="leading-tight line-clamp-2">{field.label}</span>
                    </label>
                  )}

                  {field.type !== 'signature' && field.type !== 'initials' && field.type !== 'checkbox' && (
                    canEdit ? (
                      <div className="flex flex-col justify-center h-full px-1">
                        <label htmlFor={`fld-input-${field.id}`} className="text-[9px] font-bold text-gray-500 uppercase truncate">
                          {field.label}{field.required ? ' *' : ''}
                        </label>
                        <input
                          id={`fld-input-${field.id}`}
                          type={field.type === 'email' ? 'email' : field.type === 'date' ? 'date' : 'text'}
                          required={field.required}
                          value={typeof val === 'string' ? val : ''}
                          placeholder={field.placeholder || field.label}
                          onChange={(e) => onChangeFieldValue?.(field.id, e.target.value)}
                          className="agx-validated-field w-full bg-transparent text-xs font-bold text-gray-900 outline-none border-b border-gray-300 focus:border-black py-0.5"
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col justify-center h-full px-1">
                        <span className="text-[9px] font-bold text-gray-400 uppercase truncate">{field.label}</span>
                        <span className="text-xs font-bold text-gray-900 truncate">
                          {typeof val === 'string' && val ? val : '—'}
                        </span>
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

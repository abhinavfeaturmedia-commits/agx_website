import React, { useEffect, useRef, useState } from 'react';
import { PenTool, Type, UploadCloud, RotateCcw, Trash2, Check, X } from 'lucide-react';
import { NativeModal } from '../ui/NativeModal';

interface SignatureMakerModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  initialName?: string;
  showApplyAllOption?: boolean;
  onSave: (result: {
    dataUrl: string;
    type: 'draw' | 'type' | 'upload';
    applyToAll?: boolean;
  }) => void;
}

type MakerTab = 'draw' | 'type' | 'upload';

const INK_COLORS = [
  { id: 'black', label: 'Charcoal Ink', hex: '#0f172a' },
  { id: 'blue', label: 'Royal Blue', hex: '#1d4ed8' },
  { id: 'emerald', label: 'Deep Emerald', hex: '#047857' }
];

const TYPE_STYLES = [
  { id: 'editorial', label: 'Editorial Italic', font: 'italic 500 54px "Cormorant Garamond", Georgia, serif' },
  { id: 'classic', label: 'Classic Script', font: 'italic 600 48px "Brush Script MT", "Segoe Script", cursive' },
  { id: 'modern', label: 'Executive Bold', font: 'italic 700 44px "Outfit", sans-serif' }
];

export const SignatureMakerModal: React.FC<SignatureMakerModalProps> = ({
  isOpen,
  onClose,
  title = 'Create Your Signature',
  initialName = '',
  showApplyAllOption = true,
  onSave
}) => {
  const [activeTab, setActiveTab] = useState<MakerTab>('draw');
  const [inkColor, setInkColor] = useState<string>(INK_COLORS[0].hex);
  const [typedName, setTypedName] = useState<string>(initialName);
  const [typeStyleId, setTypeStyleId] = useState<string>(TYPE_STYLES[0].id);
  const [uploadedPreview, setUploadedPreview] = useState<string>('');
  const [applyToAll, setApplyToAll] = useState<boolean>(true);
  const [strokes, setStrokes] = useState<Array<{ points: Array<{ x: number; y: number }>; color: string }>>([]);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const currentStrokeRef = useRef<Array<{ x: number; y: number }> | null>(null);
  const isDrawingRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      if (initialName && !typedName) setTypedName(initialName);
    }
  }, [isOpen, initialName]);

  const redrawCanvas = (allStrokes = strokes) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(300, rect.width || 560);
    const cssH = Math.max(160, rect.height || 200);
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Subtle baseline guide (visual only, not exported cleanly if cleared before export)
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, cssH - 36);
    ctx.lineTo(cssW - 20, cssH - 36);
    ctx.stroke();
    ctx.restore();

    const paintStroke = (pts: Array<{ x: number; y: number }>, color: string) => {
      if (pts.length === 0) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) / 2;
        const midY = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
      ctx.restore();
    };

    for (const s of allStrokes) paintStroke(s.points, s.color);
    if (currentStrokeRef.current) paintStroke(currentStrokeRef.current, inkColor);
  };

  useEffect(() => {
    if (isOpen && activeTab === 'draw') {
      const id = requestAnimationFrame(() => redrawCanvas(strokes));
      return () => cancelAnimationFrame(id);
    }
  }, [isOpen, activeTab, strokes, inkColor]);

  const getLocalCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    setErrorMsg('');
    isDrawingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    currentStrokeRef.current = [getLocalCoords(e)];
    redrawCanvas(strokes);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !currentStrokeRef.current) return;
    currentStrokeRef.current.push(getLocalCoords(e));
    redrawCanvas(strokes);
  };

  const finishStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (currentStrokeRef.current && currentStrokeRef.current.length > 0) {
      const completed = [...strokes, { points: currentStrokeRef.current, color: inkColor }];
      currentStrokeRef.current = null;
      setStrokes(completed);
    }
  };

  const exportDrawnPng = (): string | null => {
    if (strokes.length === 0) return null;
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width || 560));
    const h = Math.max(160, Math.round(rect.height || 200));

    // Render strokes cleanly on a transparent export canvas without the dashed baseline
    const out = document.createElement('canvas');
    out.width = w * 2;
    out.height = h * 2;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.scale(2, 2);
    for (const s of strokes) {
      if (s.points.length === 0) continue;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.points.length === 1) {
        ctx.beginPath();
        ctx.arc(s.points[0].x, s.points[0].y, 1.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length - 1; i++) {
        const midX = (s.points[i].x + s.points[i + 1].x) / 2;
        const midY = (s.points[i].y + s.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, midX, midY);
      }
      const last = s.points[s.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
    return out.toDataURL('image/png');
  };

  const exportTypedPng = (): string | null => {
    const text = typedName.trim();
    if (!text) return null;
    const style = TYPE_STYLES.find((s) => s.id === typeStyleId) || TYPE_STYLES[0];
    const out = document.createElement('canvas');
    out.width = 720;
    out.height = 220;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, out.width, out.height);
    ctx.fillStyle = inkColor;
    ctx.font = style.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, out.width / 2, out.height / 2, out.width - 48);
    return out.toDataURL('image/png');
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 600;
        const maxH = 200;
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = Math.max(40, Math.round(img.width * scale));
        const h = Math.max(20, Math.round(img.height * scale));
        const out = document.createElement('canvas');
        out.width = w;
        out.height = h;
        const ctx = out.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          setUploadedPreview(out.toDataURL('image/png'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const order: MakerTab[] = ['draw', 'type', 'upload'];
    const idx = order.indexOf(activeTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTab(order[(idx + 1) % order.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(order[(idx - 1 + order.length) % order.length]);
    }
  };

  const handleConfirm = () => {
    setErrorMsg('');
    if (activeTab === 'draw') {
      const dataUrl = exportDrawnPng();
      if (!dataUrl) {
        setErrorMsg('Please draw your signature in the box above before saving.');
        return;
      }
      onSave({ dataUrl, type: 'draw', applyToAll });
    } else if (activeTab === 'type') {
      const dataUrl = exportTypedPng();
      if (!dataUrl) {
        setErrorMsg('Please type your full name to generate a signature.');
        return;
      }
      onSave({ dataUrl, type: 'type', applyToAll });
    } else {
      if (!uploadedPreview) {
        setErrorMsg('Please select a PNG or JPG image of your signature.');
        return;
      }
      onSave({ dataUrl: uploadedPreview, type: 'upload', applyToAll });
    }
  };

  return (
    <NativeModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="signature-maker-title"
      className="bg-white rounded-3xl p-5 sm:p-6 max-w-xl w-full shadow-2xl border border-gray-200 max-h-[92dvh] overflow-y-auto"
    >
      <div className="flex items-center justify-between pb-4 border-b border-gray-100">
        <div>
          <h1 id="signature-maker-title" className="text-lg font-black text-gray-900 tracking-tight">
            {title}
          </h1>
          <p className="text-xs text-gray-500">Choose Draw, Type, or Upload. Works smoothly on mouse and touch screens.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close signature pad"
          className="p-2 rounded-xl text-gray-400 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
        >
          <X size={18} />
        </button>
      </div>

      {/* Accessible Single-Row Tabs */}
      <div
        role="tablist"
        aria-label="Signature creation method"
        onKeyDown={handleTabKeyDown}
        className="flex items-center border-b border-gray-200 mt-4 gap-2 overflow-x-auto"
      >
        {[
          { id: 'draw' as const, label: 'Draw', icon: PenTool },
          { id: 'type' as const, label: 'Type', icon: Type },
          { id: 'upload' as const, label: 'Upload Image', icon: UploadCloud }
        ].map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`sig-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setActiveTab(tab.id);
                setErrorMsg('');
              }}
              className={`relative flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                selected
                  ? 'text-black border-b-2 border-black'
                  : 'text-gray-500 hover:text-gray-800 border-b-2 border-transparent'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Ink Color Selector (for Draw & Type) */}
      {activeTab !== 'upload' && (
        <div className="flex items-center justify-between mt-4 mb-2">
          <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Ink Color</span>
          <div className="flex items-center gap-2">
            {INK_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setInkColor(c.hex)}
                aria-label={c.label}
                aria-pressed={inkColor === c.hex}
                className={`w-6 h-6 rounded-full cursor-pointer border-2 transition-transform ${
                  inkColor === c.hex ? 'scale-110 border-black ring-2 ring-[#CCFF00]' : 'border-gray-200'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Draw Panel */}
      <div role="tabpanel" aria-labelledby="sig-tab-draw" hidden={activeTab !== 'draw'} className="mt-2 space-y-2">
        <div className="relative rounded-2xl border-2 border-dashed border-gray-300 bg-[#FAFAFA] overflow-hidden">
          <canvas
            ref={canvasRef}
            aria-label="Signature drawing pad. Draw using mouse, stylus, or finger."
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            style={{ touchAction: 'none' }}
            className="w-full h-48 block cursor-crosshair select-none"
          />
          {strokes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-semibold text-gray-400">
              Sign here with your mouse, trackpad, or finger
            </div>
          )}
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-[11px] text-gray-400">Smooth vector stroke capture</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStrokes((prev) => prev.slice(0, -1))}
              disabled={strokes.length === 0}
              className="px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw size={12} /> Undo
            </button>
            <button
              type="button"
              onClick={() => setStrokes([])}
              disabled={strokes.length === 0}
              className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 size={12} /> Clear
            </button>
          </div>
        </div>
      </div>

      {/* Type Panel */}
      <div role="tabpanel" aria-labelledby="sig-tab-type" hidden={activeTab !== 'type'} className="mt-4 space-y-3">
        <div>
          <label htmlFor="sig-typed-input" className="block text-xs font-bold text-gray-700 mb-1">
            Type Your Full Legal Name
          </label>
          <input
            id="sig-typed-input"
            type="text"
            value={typedName}
            onChange={(e) => {
              setTypedName(e.target.value);
              setErrorMsg('');
            }}
            placeholder="e.g. Rohan Sharma"
            className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-black"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {TYPE_STYLES.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setTypeStyleId(st.id)}
              aria-pressed={typeStyleId === st.id}
              className={`p-3 rounded-2xl border text-center transition-all cursor-pointer ${
                typeStyleId === st.id
                  ? 'border-black bg-[#CCFF00]/15 shadow-xs'
                  : 'border-gray-200 bg-gray-50 hover:bg-gray-100'
              }`}
            >
              <span className="text-[10px] font-bold text-gray-400 uppercase block mb-1">{st.label}</span>
              <span
                className="text-xl block truncate"
                style={{
                  color: inkColor,
                  fontFamily: st.id === 'editorial' ? '"Cormorant Garamond", Georgia, serif' : st.id === 'classic' ? 'cursive' : 'sans-serif',
                  fontStyle: 'italic',
                  fontWeight: st.id === 'modern' ? 700 : 600
                }}
              >
                {typedName.trim() || 'Your Name'}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Upload Panel */}
      <div role="tabpanel" aria-labelledby="sig-tab-upload" hidden={activeTab !== 'upload'} className="mt-4 space-y-3">
        <label className="block rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 hover:bg-gray-100/70 p-6 text-center cursor-pointer transition-colors">
          <UploadCloud size={26} className="mx-auto text-gray-400 mb-2" />
          <span className="text-xs font-bold text-gray-800 block">Click to select signature PNG or JPG</span>
          <span className="text-[11px] text-gray-400 block mt-0.5">Transparent PNG recommended</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleUploadFile} className="visually-hidden" />
        </label>
        {uploadedPreview && (
          <div className="p-4 rounded-2xl border border-gray-200 bg-white flex items-center justify-center">
            <img src={uploadedPreview} alt="Uploaded signature preview" className="max-h-24 object-contain" />
          </div>
        )}
      </div>

      {showApplyAllOption && (
        <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={applyToAll}
            onChange={(e) => setApplyToAll(e.target.checked)}
            className="w-4 h-4 accent-black rounded"
          />
          <span>Apply this signature to all my signature fields in this agreement</span>
        </label>
      )}

      {errorMsg && (
        <p role="alert" className="mt-3 text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
          {errorMsg}
        </p>
      )}

      <div className="mt-5 pt-4 border-t border-gray-100 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="px-5 py-2.5 rounded-xl bg-black hover:bg-gray-800 text-[#CCFF00] text-xs font-extrabold flex items-center gap-1.5 shadow-md cursor-pointer"
        >
          <Check size={14} /> Adopt &amp; Apply Signature
        </button>
      </div>
    </NativeModal>
  );
};

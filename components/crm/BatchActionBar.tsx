import React from 'react';
import { Trash2, X, CheckSquare } from 'lucide-react';

export interface BatchStatusOption {
  label: string;
  value: string;
}

interface BatchActionBarProps {
  selectedCount: number;
  entityLabel: string;
  statusOptions?: BatchStatusOption[];
  onApplyStatus?: (statusValue: string) => void;
  onDeleteSelected?: () => void;
  onClearSelection: () => void;
  busy?: boolean;
}

export const BatchActionBar: React.FC<BatchActionBarProps> = ({
  selectedCount,
  entityLabel,
  statusOptions,
  onApplyStatus,
  onDeleteSelected,
  onClearSelection,
  busy = false
}) => {
  if (selectedCount <= 0) return null;

  return (
    <div
      role="region"
      aria-label={`Batch actions for ${selectedCount} ${entityLabel}`}
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-3xl w-[calc(100%-2rem)] bg-[#0E131F] text-white border border-white/15 rounded-2xl shadow-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2 text-xs font-bold">
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#CCFF00] text-black font-black tabular-nums">
          {selectedCount}
        </span>
        <span>
          {entityLabel} selected
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {statusOptions && onApplyStatus && statusOptions.map((opt) => (
          <button
            key={opt.value}
            type="button"
            disabled={busy}
            onClick={() => onApplyStatus(opt.value)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <CheckSquare size={12} className="text-[#CCFF00]" /> {opt.label}
          </button>
        ))}

        {onDeleteSelected && (
          <button
            type="button"
            disabled={busy}
            onClick={onDeleteSelected}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <Trash2 size={12} /> Move to Trash
          </button>
        )}

        <button
          type="button"
          onClick={onClearSelection}
          aria-label="Clear selected items"
          className="p-1.5 rounded-xl text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};

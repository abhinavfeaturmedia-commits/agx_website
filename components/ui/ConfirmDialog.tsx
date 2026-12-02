import React, { useEffect, useId, useState } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, Info, X } from 'lucide-react';
import { NativeModal } from './NativeModal';

export interface ConfirmDialogInputConfig {
  label: string;
  placeholder?: string;
  initialValue?: string;
  required?: boolean;
  multiline?: boolean;
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (inputValue?: string) => void | Promise<void>;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary' | 'success';
  theme?: 'light' | 'dark';
  inputConfig?: ConfirmDialogInputConfig;
  isSubmitting?: boolean;
}

const TONE_MAP = {
  danger: {
    icon: AlertTriangle,
    iconBgLight: 'bg-rose-50 text-rose-600 border-rose-200',
    iconBgDark: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    btnLight: 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm',
    btnDark: 'bg-rose-600 hover:bg-rose-500 text-white'
  },
  warning: {
    icon: AlertTriangle,
    iconBgLight: 'bg-amber-50 text-amber-600 border-amber-200',
    iconBgDark: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    btnLight: 'bg-amber-600 hover:bg-amber-700 text-white shadow-sm',
    btnDark: 'bg-amber-500 hover:bg-amber-400 text-slate-950'
  },
  success: {
    icon: CheckCircle2,
    iconBgLight: 'bg-emerald-50 text-emerald-600 border-emerald-200',
    iconBgDark: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    btnLight: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm',
    btnDark: 'bg-[#b4cd52] hover:bg-[#c5df63] text-slate-950'
  },
  primary: {
    icon: Info,
    iconBgLight: 'bg-slate-100 text-slate-900 border-slate-200',
    iconBgDark: 'bg-white/10 text-white border-white/15',
    btnLight: 'bg-slate-900 hover:bg-slate-800 text-white shadow-sm',
    btnDark: 'bg-white hover:bg-neutral-200 text-slate-950'
  }
};

/**
 * Accessible confirmation and single-input prompt modal replacing native browser
 * `confirm()` / `prompt()` dialogs across Admin, Partner, and Client portals.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  theme = 'light',
  inputConfig,
  isSubmitting = false
}) => {
  const titleId = useId();
  const inputId = useId();
  const [inputValue, setInputValue] = useState(inputConfig?.initialValue || '');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setInputValue(inputConfig?.initialValue || '');
      setErrorMsg('');
    }
  }, [isOpen, inputConfig?.initialValue]);

  if (!isOpen) return null;

  const isDark = theme === 'dark';
  const styles = TONE_MAP[tone] || TONE_MAP.primary;
  const IconComponent = inputConfig ? HelpCircle : styles.icon;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inputConfig?.required && !inputValue.trim()) {
      setErrorMsg('Please enter a value before continuing.');
      return;
    }
    setErrorMsg('');
    await onConfirm(inputConfig ? inputValue.trim() : undefined);
  };

  return (
    <NativeModal
      isOpen={isOpen}
      onClose={onClose}
      titleId={titleId}
      backdropClassName={isDark ? 'backdrop:bg-black/80 backdrop:backdrop-blur-md' : 'backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm'}
    >
      <form
        onSubmit={handleConfirm}
        className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden ${
          isDark
            ? 'bg-[#0f1014] border-white/15 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isDark ? styles.iconBgDark : styles.iconBgLight
              }`}
            >
              <IconComponent size={20} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-3">
                <h3 id={titleId} className="text-base font-bold leading-snug">
                  {title}
                </h3>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close dialog"
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                    isDark ? 'text-neutral-400 hover:text-white hover:bg-white/10' : 'text-slate-400 hover:text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <X size={16} />
                </button>
              </div>
              {description && (
                <div className={`mt-1.5 text-sm leading-relaxed ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                  {description}
                </div>
              )}
            </div>
          </div>

          {inputConfig && (
            <div className="mt-4">
              <label
                htmlFor={inputId}
                className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}
              >
                {inputConfig.label}
                {inputConfig.required && <span className="text-rose-500 ml-0.5">*</span>}
              </label>
              {inputConfig.multiline ? (
                <textarea
                  id={inputId}
                  rows={3}
                  autoFocus
                  value={inputValue}
                  onChange={e => {
                    setInputValue(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder={inputConfig.placeholder}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none transition-colors resize-none ${
                    isDark
                      ? 'bg-black/40 border-white/15 text-white placeholder:text-neutral-500 focus:border-[#b4cd52]'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white'
                  }`}
                />
              ) : (
                <input
                  id={inputId}
                  type="text"
                  autoFocus
                  value={inputValue}
                  onChange={e => {
                    setInputValue(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder={inputConfig.placeholder}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none transition-colors ${
                    isDark
                      ? 'bg-black/40 border-white/15 text-white placeholder:text-neutral-500 focus:border-[#b4cd52]'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white'
                  }`}
                />
              )}
              {errorMsg && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-rose-500">
                  {errorMsg}
                </p>
              )}
            </div>
          )}
        </div>

        <div
          className={`px-5 py-3.5 sm:px-6 border-t flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 ${
            isDark ? 'bg-white/[0.03] border-white/10' : 'bg-slate-50 border-slate-100'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className={`w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
              isDark
                ? 'border-white/15 text-neutral-300 hover:bg-white/10'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className={`w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
              isDark ? styles.btnDark : styles.btnLight
            }`}
          >
            {isSubmitting ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </form>
    </NativeModal>
  );
};

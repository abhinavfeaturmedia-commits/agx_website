import React, { useState, useRef, useEffect, useLayoutEffect, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, Check } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  badge?: string;
  badgeColor?: string;
  description?: string;
  icon?: React.ReactNode;
}

export interface CustomSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: (string | SelectOption)[];
  placeholder?: string;
  disabled?: boolean;
  theme?: 'light' | 'dark';
  ariaLabel?: string;
  ariaLabelledBy?: string;
  className?: string;
  buttonClassName?: string;
  triggerClassName?: string;
  dropdownClassName?: string;
  align?: 'left' | 'right';
}

interface DropdownCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  openUpwards: boolean;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  id,
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  theme = 'light',
  ariaLabel,
  ariaLabelledBy,
  className = '',
  buttonClassName = '',
  triggerClassName = '',
  dropdownClassName = '',
  align = 'left'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [coords, setCoords] = useState<DropdownCoords>({
    left: 0,
    width: 220,
    openUpwards: false
  });

  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const normalizedOptions: SelectOption[] = options.map(opt =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt
  );

  const matchedIndex = normalizedOptions.findIndex(opt => opt.value === value);
  const selectedOption =
    matchedIndex >= 0
      ? normalizedOptions[matchedIndex]
      : placeholder
        ? undefined
        : normalizedOptions[0];

  const isDark = theme === 'dark';

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();

    if (rect.bottom < -20 || rect.top > window.innerHeight + 20) {
      setIsOpen(false);
      return;
    }

    const dropdownMaxHeight = 270;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpwards = spaceBelow < dropdownMaxHeight && spaceAbove > spaceBelow;

    const maxViewportWidth = Math.max(180, window.innerWidth - 24);
    const dropdownWidth = Math.min(Math.max(rect.width, 200), maxViewportWidth);
    let left = align === 'right' ? rect.right - dropdownWidth : rect.left;

    if (left + dropdownWidth > window.innerWidth - 12) {
      left = window.innerWidth - dropdownWidth - 12;
    }
    if (left < 12) {
      left = 12;
    }

    setCoords({
      top: openUpwards ? undefined : rect.bottom + 6,
      bottom: openUpwards ? window.innerHeight - rect.top + 6 : undefined,
      left,
      width: dropdownWidth,
      openUpwards
    });
  }, [align]);

  useLayoutEffect(() => {
    if (isOpen) {
      updatePosition();
      setActiveIndex(matchedIndex >= 0 ? matchedIndex : 0);
    }
  }, [isOpen, updatePosition, matchedIndex]);

  useEffect(() => {
    if (!isOpen) return;

    const handleScrollOrResize = () => {
      updatePosition();
    };

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      setIsOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!normalizedOptions.length) return;

      if (e.key === 'Escape') {
        // Prevent Escape from simultaneously closing a parent Top-Layer <dialog>
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex(prev => (prev + 1) % normalizedOptions.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex(prev => (prev - 1 + normalizedOptions.length) % normalizedOptions.length);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveIndex(normalizedOptions.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (document.activeElement === triggerRef.current || dropdownRef.current?.contains(document.activeElement)) {
          e.preventDefault();
          const chosen = normalizedOptions[activeIndex >= 0 ? activeIndex : 0];
          if (chosen) {
            onChange(chosen.value);
            setIsOpen(false);
            triggerRef.current?.focus();
          }
        }
      } else if (e.key === 'Tab') {
        setIsOpen(false);
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, activeIndex, normalizedOptions, onChange, updatePosition]);

  // Portal into the nearest open <dialog> so dropdown stays in the Top Layer above modal backdrops
  const portalTarget =
    mounted && typeof document !== 'undefined'
      ? triggerRef.current?.closest('dialog') || document.body
      : null;

  const hasExplicitWidth = /\bw-/.test(className);

  return (
    <div className={`relative inline-block ${hasExplicitWidth ? '' : 'w-full'} ${className}`}>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onClick={e => {
          e.stopPropagation();
          if (!disabled) {
            setIsOpen(prev => !prev);
          }
        }}
        onKeyDown={e => {
          if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            if (!disabled) setIsOpen(true);
          }
        }}
        className={`w-full px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isDark
            ? isOpen
              ? 'bg-[#171921] border-[#b4cd52] text-white shadow-sm ring-2 ring-[#b4cd52]/20'
              : 'bg-white/[0.04] hover:bg-white/[0.07] border-white/15 text-neutral-100'
            : isOpen
              ? 'bg-white border-black text-gray-900 shadow-sm ring-2 ring-black/5'
              : 'bg-gray-50 hover:bg-gray-100/90 border-gray-200 text-gray-900'
        } ${buttonClassName} ${triggerClassName}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          {selectedOption?.icon && <span className="shrink-0">{selectedOption.icon}</span>}
          <span className={`truncate ${!selectedOption && placeholder ? (isDark ? 'text-neutral-400' : 'text-gray-400') : ''}`}>
            {selectedOption?.label || placeholder || 'Select option'}
          </span>
          {selectedOption?.badge && (
            <span
              className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-md border shrink-0 ${
                selectedOption.badgeColor ||
                (isDark ? 'bg-white/10 text-neutral-200 border-white/15' : 'bg-gray-100 text-gray-600 border-gray-200')
              }`}
            >
              {selectedOption.badge}
            </span>
          )}
        </div>
        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform duration-200 ${
            isOpen
              ? `rotate-180 ${isDark ? 'text-[#b4cd52]' : 'text-black'}`
              : isDark
                ? 'text-neutral-400'
                : 'text-gray-400'
          }`}
        />
      </button>

      {portalTarget &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <motion.div
                ref={dropdownRef}
                id={listboxId}
                role="listbox"
                aria-label={ariaLabel || placeholder || 'Options'}
                data-custom-select-dropdown="true"
                initial={{ opacity: 0, y: coords.openUpwards ? 6 : -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: coords.openUpwards ? 6 : -6, scale: 0.98 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  position: 'fixed',
                  top: coords.top !== undefined ? `${coords.top}px` : undefined,
                  bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
                  left: `${coords.left}px`,
                  width: `${coords.width}px`,
                  zIndex: 99999
                }}
                onPointerDown={e => e.stopPropagation()}
                className={`backdrop-blur-md rounded-2xl border p-1.5 max-h-64 overflow-y-auto space-y-0.5 select-none ${
                  isDark
                    ? 'bg-[#12141a]/95 border-white/15 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.7)]'
                    : 'bg-white/95 border-gray-200/90 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.22)]'
                } ${dropdownClassName}`}
              >
                {normalizedOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={e => {
                        e.stopPropagation();
                        onChange(opt.value);
                        setIsOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        isDark
                          ? isSelected
                            ? 'bg-white/15 text-white font-bold'
                            : isActive
                              ? 'bg-white/10 text-neutral-100 font-medium'
                              : 'text-neutral-300 hover:bg-white/10 font-medium'
                          : isSelected
                            ? 'bg-gray-900 text-white font-bold shadow-sm'
                            : isActive
                              ? 'bg-gray-100 text-gray-900 font-medium'
                              : 'text-gray-700 hover:bg-gray-100 font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate">{opt.label}</span>
                            {opt.badge && (
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border shrink-0 ${
                                  isSelected
                                    ? isDark
                                      ? 'bg-white/15 text-white border-white/20'
                                      : 'bg-white/20 text-white border-white/25'
                                    : opt.badgeColor ||
                                      (isDark
                                        ? 'bg-white/10 text-neutral-300 border-white/15'
                                        : 'bg-gray-100 text-gray-600 border-gray-200')
                                }`}
                              >
                                {opt.badge}
                              </span>
                            )}
                          </div>
                          {opt.description && (
                            <p
                              className={`text-[10px] truncate mt-0.5 ${
                                isDark
                                  ? 'text-neutral-400'
                                  : isSelected
                                    ? 'text-gray-300'
                                    : 'text-gray-400'
                              }`}
                            >
                              {opt.description}
                            </p>
                          )}
                        </div>
                      </div>
                      {isSelected && <Check size={13} className="shrink-0" />}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>,
          portalTarget
        )}
    </div>
  );
};

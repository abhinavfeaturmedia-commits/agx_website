import React, { useState, useRef, useEffect, useLayoutEffect, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, ChevronDown, Clock, X } from 'lucide-react';

export interface CustomDatePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  mode?: 'date' | 'datetime';
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  theme?: 'light' | 'dark';
  align?: 'left' | 'right';
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
  onBlur?: () => void;
  className?: string;
  triggerClassName?: string;
  minDate?: string;
  maxDate?: string;
}

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  openUpwards: boolean;
}

interface ParsedDateTime {
  dateStr: string;
  year: number;
  monthIndex: number;
  day: number;
  hour24: number;
  minute: number;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const pad2 = (n: number): string => String(n).padStart(2, '0');

const formatYmd = (year: number, monthIndex: number, day: number): string =>
  `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;

const getTodayParts = () => {
  const now = new Date();
  return {
    year: now.getFullYear(),
    monthIndex: now.getMonth(),
    day: now.getDate(),
    hour24: now.getHours(),
    minute: now.getMinutes(),
    ymd: formatYmd(now.getFullYear(), now.getMonth(), now.getDate())
  };
};

const parseDateTimeValue = (raw: string | undefined): ParsedDateTime | null => {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Match 'YYYY-MM-DD' with optional 'THH:mm' (local or ISO prefix)
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!match) return null;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour24 = match[4] !== undefined ? Math.min(23, Math.max(0, Number(match[4]))) : 10;
  const minute = match[5] !== undefined ? Math.min(59, Math.max(0, Number(match[5]))) : 0;

  // Verify calendar validity without UTC shifts
  const probe = new Date(year, monthIndex, day);
  if (probe.getFullYear() !== year || probe.getMonth() !== monthIndex || probe.getDate() !== day) {
    return null;
  }

  return {
    dateStr: formatYmd(year, monthIndex, day),
    year,
    monthIndex,
    day,
    hour24,
    minute
  };
};

const formatDisplayText = (parsed: ParsedDateTime | null, mode: 'date' | 'datetime'): string => {
  if (!parsed) return '';
  const datePart = `${pad2(parsed.day)} ${MONTH_SHORT[parsed.monthIndex]} ${parsed.year}`;
  if (mode === 'date') return datePart;
  const isPm = parsed.hour24 >= 12;
  const hour12 = parsed.hour24 % 12 === 0 ? 12 : parsed.hour24 % 12;
  return `${datePart} · ${pad2(hour12)}:${pad2(parsed.minute)} ${isPm ? 'PM' : 'AM'}`;
};

const shiftYmd = (year: number, monthIndex: number, day: number, deltaDays: number) => {
  const d = new Date(year, monthIndex, day + deltaDays);
  return {
    year: d.getFullYear(),
    monthIndex: d.getMonth(),
    day: d.getDate(),
    ymd: formatYmd(d.getFullYear(), d.getMonth(), d.getDate())
  };
};

/**
 * Custom AGX-themed Top-Layer date and date-time selector matching `CustomSelect`
 * and `CalendarView` visuals (frosted panel, `#000` + `#CCFF00` selected state).
 */
export const CustomDatePicker: React.FC<CustomDatePickerProps> = ({
  id,
  value,
  onChange,
  mode = 'date',
  placeholder,
  required = false,
  disabled = false,
  theme = 'light',
  align = 'left',
  ariaLabel,
  ariaLabelledBy,
  ariaInvalid,
  ariaDescribedBy,
  onBlur,
  className = '',
  triggerClassName = '',
  minDate,
  maxDate
}) => {
  const parsed = parseDateTimeValue(value);
  const today = getTodayParts();

  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [viewMode, setViewMode] = useState<'days' | 'months'>('days');
  const [viewYear, setViewYear] = useState<number>(parsed?.year ?? today.year);
  const [viewMonth, setViewMonth] = useState<number>(parsed?.monthIndex ?? today.monthIndex);
  const [focusedYmd, setFocusedYmd] = useState<string>(parsed?.dateStr ?? today.ymd);
  const [coords, setCoords] = useState<PopoverCoords>({
    left: 0,
    width: 296,
    openUpwards: false
  });

  const popoverId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;

  const isDark = theme === 'dark';
  const currentHour24 = parsed?.hour24 ?? 10;
  const currentMinute = parsed?.minute ?? 0;

  useEffect(() => {
    setMounted(true);
  }, []);

  // Keep calendar view synced when reopening or when value changes externally
  useEffect(() => {
    if (isOpen) {
      const target = parsed ?? { year: today.year, monthIndex: today.monthIndex, dateStr: today.ymd };
      setViewYear(target.year);
      setViewMonth(target.monthIndex);
      setFocusedYmd(target.dateStr);
      setViewMode('days');
    }
  }, [isOpen]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();

    if (rect.bottom < -20 || rect.top > window.innerHeight + 20) {
      setIsOpen(false);
      return;
    }

    const panelEstimatedHeight = mode === 'datetime' ? 404 : 338;
    const desiredWidth = mode === 'datetime' ? 308 : 292;
    const maxViewportWidth = Math.max(240, window.innerWidth - 24);
    const popoverWidth = Math.min(Math.max(desiredWidth, Math.min(rect.width, 320)), maxViewportWidth);

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpwards = spaceBelow < panelEstimatedHeight && spaceAbove > spaceBelow;

    let left = align === 'right' ? rect.right - popoverWidth : rect.left;
    if (left + popoverWidth > window.innerWidth - 12) {
      left = window.innerWidth - popoverWidth - 12;
    }
    if (left < 12) {
      left = 12;
    }

    setCoords({
      top: openUpwards ? undefined : rect.bottom + 6,
      bottom: openUpwards ? window.innerHeight - rect.top + 6 : undefined,
      left,
      width: popoverWidth,
      openUpwards
    });
  }, [align, mode]);

  useLayoutEffect(() => {
    if (isOpen) {
      updatePosition();
    }
  }, [isOpen, updatePosition]);

  const closePopover = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    onBlurRef.current?.();
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const isDateDisabled = useCallback(
    (ymd: string) => {
      if (minDate && ymd < minDate) return true;
      if (maxDate && ymd > maxDate) return true;
      return false;
    },
    [minDate, maxDate]
  );

  const emitSelection = useCallback(
    (ymd: string, hour = currentHour24, minute = currentMinute, closeAfter = true) => {
      if (isDateDisabled(ymd)) return;
      if (mode === 'datetime') {
        onChange(`${ymd}T${pad2(hour)}:${pad2(minute)}`);
        if (closeAfter) closePopover(true);
      } else {
        onChange(ymd);
        if (closeAfter) closePopover(true);
      }
    },
    [mode, currentHour24, currentMinute, onChange, closePopover, isDateDisabled]
  );

  useEffect(() => {
    if (!isOpen) return;

    const handleScrollOrResize = () => updatePosition();

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      closePopover(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Prevent Escape from simultaneously closing a parent Top-Layer <dialog>
        e.preventDefault();
        e.stopPropagation();
        closePopover(true);
        return;
      }

      if (e.key === 'Tab') {
        closePopover(false);
        return;
      }

      if (viewMode !== 'days') return;

      const deltaMap: Record<string, number> = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -7,
        ArrowDown: 7
      };

      if (e.key in deltaMap) {
        e.preventDefault();
        const cur = parseDateTimeValue(focusedYmd) ?? parsed ?? today;
        const next = shiftYmd(cur.year, cur.monthIndex, cur.day, deltaMap[e.key]);
        setFocusedYmd(next.ymd);
        setViewYear(next.year);
        setViewMonth(next.monthIndex);
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
        const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
        setViewMonth(prevMonth);
        setViewYear(prevYear);
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
        const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
        setViewMonth(nextMonth);
        setViewYear(nextYear);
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
  }, [
    isOpen,
    updatePosition,
    closePopover,
    viewMode,
    viewMonth,
    viewYear,
    focusedYmd,
    parsed,
    today,
    emitSelection,
    currentHour24,
    currentMinute,
    mode
  ]);

  const portalTarget =
    mounted && typeof document !== 'undefined'
      ? triggerRef.current?.closest('dialog') || document.body
      : null;

  // Build stable 42-cell (6x7) matrix so month transitions never cause height jitter
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInViewMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const calendarCells = Array.from({ length: 42 }, (_, idx) => {
    if (idx < firstWeekday) {
      const day = daysInPrevMonth - (firstWeekday - 1 - idx);
      const m = viewMonth === 0 ? 11 : viewMonth - 1;
      const y = viewMonth === 0 ? viewYear - 1 : viewYear;
      return { year: y, monthIndex: m, day, inMonth: false, ymd: formatYmd(y, m, day) };
    }
    const dayOffset = idx - firstWeekday + 1;
    if (dayOffset <= daysInViewMonth) {
      return {
        year: viewYear,
        monthIndex: viewMonth,
        day: dayOffset,
        inMonth: true,
        ymd: formatYmd(viewYear, viewMonth, dayOffset)
      };
    }
    const day = dayOffset - daysInViewMonth;
    const m = viewMonth === 11 ? 0 : viewMonth + 1;
    const y = viewMonth === 11 ? viewYear + 1 : viewYear;
    return { year: y, monthIndex: m, day, inMonth: false, ymd: formatYmd(y, m, day) };
  });

  const handleStepHeader = (dir: -1 | 1) => {
    if (viewMode === 'months') {
      setViewYear(y => y + dir);
      return;
    }
    if (dir === -1) {
      if (viewMonth === 0) {
        setViewMonth(11);
        setViewYear(y => y - 1);
      } else {
        setViewMonth(m => m - 1);
      }
    } else {
      if (viewMonth === 11) {
        setViewMonth(0);
        setViewYear(y => y + 1);
      } else {
        setViewMonth(m => m + 1);
      }
    }
  };

  const updateTimePart = (nextHour24: number, nextMinute: number) => {
    const baseYmd = parsed?.dateStr ?? today.ymd;
    if (isDateDisabled(baseYmd)) return;
    const safeH = ((nextHour24 % 24) + 24) % 24;
    const safeM = ((nextMinute % 60) + 60) % 60;
    onChange(`${baseYmd}T${pad2(safeH)}:${pad2(safeM)}`);
  };

  const isPm = currentHour24 >= 12;
  const displayHour12 = currentHour24 % 12 === 0 ? 12 : currentHour24 % 12;
  const displayText = formatDisplayText(parsed, mode);
  const effectivePlaceholder = placeholder || (mode === 'datetime' ? 'Select date & time...' : 'Select date...');

  return (
    <div className={`relative inline-block w-full ${className}`}>
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value || ''}
          onChange={() => {}}
          className="sr-only pointer-events-none"
        />
      )}

      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        onClick={e => {
          e.stopPropagation();
          if (!disabled) setIsOpen(prev => !prev);
        }}
        className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          !required && Boolean(value) && !disabled ? 'pr-12' : ''
        } ${
          isDark
            ? isOpen
              ? 'bg-[#171921] border-[#b4cd52] text-white shadow-sm ring-2 ring-[#b4cd52]/20'
              : ariaInvalid
                ? 'bg-white/[0.04] border-rose-400 text-neutral-100'
                : 'bg-white/[0.04] hover:bg-white/[0.07] border-white/15 text-neutral-100'
            : isOpen
              ? 'bg-white border-black text-gray-900 shadow-sm ring-2 ring-black/5'
              : ariaInvalid
                ? 'bg-gray-50 border-rose-400 text-gray-900'
                : 'bg-gray-50 hover:bg-gray-100/90 border-gray-200 text-gray-900'
        } ${triggerClassName}`}
      >
        <div className="flex items-center gap-2 min-w-0 truncate">
          <CalendarIcon
            size={14}
            className={`shrink-0 transition-colors ${
              isOpen
                ? isDark
                  ? 'text-[#CCFF00]'
                  : 'text-black'
                : isDark
                  ? 'text-neutral-400'
                  : 'text-gray-400'
            }`}
          />
          <span
            className={`truncate tabular-nums ${
              !displayText ? (isDark ? 'text-neutral-400 font-medium' : 'text-gray-400 font-medium') : ''
            }`}
          >
            {displayText || effectivePlaceholder}
          </span>
        </div>

        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform duration-200 ${
            isOpen
              ? `rotate-180 ${isDark ? 'text-[#CCFF00]' : 'text-black'}`
              : isDark
                ? 'text-neutral-400'
                : 'text-gray-400'
          }`}
        />
      </button>

      {!required && Boolean(value) && !disabled && (
        <button
          type="button"
          aria-label="Clear date"
          onClick={e => {
            e.stopPropagation();
            onChange('');
          }}
          className={`absolute right-8 top-1/2 -translate-y-1/2 p-1 rounded-md transition-colors cursor-pointer ${
            isDark ? 'text-neutral-400 hover:text-white hover:bg-white/10' : 'text-gray-400 hover:text-black hover:bg-gray-200/70'
          }`}
        >
          <X size={12} />
        </button>
      )}

      {portalTarget &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <motion.div
                ref={popoverRef}
                id={popoverId}
                role="dialog"
                aria-label={ariaLabel ? `${ariaLabel} calendar` : 'Date selector'}
                data-custom-datepicker-popover="true"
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
                className={`backdrop-blur-md rounded-2xl border p-3.5 select-none ${
                  isDark
                    ? 'bg-[#12141a]/95 border-white/15 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.75)] text-neutral-100'
                    : 'bg-white/95 border-gray-200/90 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.22)] text-gray-900'
                }`}
              >
                {/* Header: Month/Year Navigation */}
                <div
                  className={`flex items-center justify-between gap-2 pb-2.5 mb-2 border-b ${
                    isDark ? 'border-white/10' : 'border-gray-100'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={viewMode === 'months' ? 'Previous year' : 'Previous month'}
                    onClick={() => handleStepHeader(-1)}
                    className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-white/5 hover:bg-white/15 text-neutral-200'
                        : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                    }`}
                  >
                    <ChevronLeft size={14} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewMode(m => (m === 'days' ? 'months' : 'days'))}
                    className={`px-2.5 py-1 rounded-xl text-xs font-extrabold flex items-center gap-1 transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-white/10 hover:bg-white/15 text-white'
                        : 'bg-gray-100/90 hover:bg-gray-200/80 text-gray-900'
                    }`}
                  >
                    <span>{viewMode === 'months' ? `${viewYear}` : `${MONTH_NAMES[viewMonth]} ${viewYear}`}</span>
                    <ChevronDown
                      size={12}
                      className={`transition-transform duration-150 ${viewMode === 'months' ? 'rotate-180' : ''}`}
                    />
                  </button>

                  <button
                    type="button"
                    aria-label={viewMode === 'months' ? 'Next year' : 'Next month'}
                    onClick={() => handleStepHeader(1)}
                    className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-white/5 hover:bg-white/15 text-neutral-200'
                        : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                    }`}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>

                {viewMode === 'months' ? (
                  <div className="grid grid-cols-3 gap-1.5 py-1">
                    {MONTH_SHORT.map((mName, mIdx) => {
                      const isActiveMonth = viewMonth === mIdx && (!parsed || parsed.year === viewYear);
                      const isCurrentRealMonth = today.year === viewYear && today.monthIndex === mIdx;
                      return (
                        <button
                          key={mName}
                          type="button"
                          onClick={() => {
                            setViewMonth(mIdx);
                            setViewMode('days');
                          }}
                          className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            isActiveMonth
                              ? isDark
                                ? 'bg-[#CCFF00] text-black font-black shadow-sm'
                                : 'bg-black text-[#CCFF00] font-black shadow-sm'
                              : isCurrentRealMonth
                                ? isDark
                                  ? 'bg-white/10 text-white ring-1 ring-[#CCFF00]/50'
                                  : 'bg-gray-100 text-gray-900 ring-1 ring-black/20'
                                : isDark
                                  ? 'text-neutral-300 hover:bg-white/10'
                                  : 'text-gray-700 hover:bg-gray-100'
                          }`}
                        >
                          {mName}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    {/* Weekday Headers */}
                    <div className="grid grid-cols-7 gap-1 mb-1 text-center">
                      {WEEKDAYS.map(wd => (
                        <span
                          key={wd}
                          className={`text-[10px] font-bold uppercase tracking-wider py-1 ${
                            isDark ? 'text-neutral-500' : 'text-gray-400'
                          }`}
                        >
                          {wd}
                        </span>
                      ))}
                    </div>

                    {/* 6x7 Day Matrix */}
                    <div className="grid grid-cols-7 gap-1">
                      {calendarCells.map(cell => {
                        const isSelected = parsed?.dateStr === cell.ymd;
                        const isToday = cell.ymd === today.ymd;
                        const isFocused = focusedYmd === cell.ymd;
                        const isCellDisabled = isDateDisabled(cell.ymd);

                        return (
                          <button
                            key={cell.ymd}
                            type="button"
                            disabled={isCellDisabled}
                            aria-label={cell.ymd}
                            aria-pressed={isSelected}
                            data-calendar-day={cell.ymd}
                            onClick={() => emitSelection(cell.ymd, currentHour24, currentMinute, mode === 'date')}
                            className={`relative h-8 rounded-xl text-[11px] flex items-center justify-center transition-all cursor-pointer tabular-nums disabled:opacity-30 disabled:cursor-not-allowed ${
                              isSelected
                                ? isDark
                                  ? 'bg-[#CCFF00] text-black font-black shadow-sm'
                                  : 'bg-black text-[#CCFF00] font-black shadow-md'
                                : isToday
                                  ? isDark
                                    ? 'bg-white/10 text-white font-extrabold ring-1 ring-[#CCFF00]/50'
                                    : 'bg-gray-100 text-gray-900 font-extrabold ring-1 ring-black/20'
                                  : cell.inMonth
                                    ? isDark
                                      ? 'text-neutral-200 hover:bg-white/10 font-semibold'
                                      : 'text-gray-800 hover:bg-gray-100 hover:text-black font-semibold'
                                    : isDark
                                      ? 'text-neutral-600 hover:bg-white/5 font-medium'
                                      : 'text-gray-300 hover:bg-gray-50 hover:text-gray-500 font-medium'
                            } ${isFocused && !isSelected ? (isDark ? 'ring-1 ring-white/30' : 'ring-1 ring-black/25') : ''}`}
                          >
                            <span>{cell.day}</span>
                            {isToday && !isSelected && (
                              <span
                                className={`absolute bottom-1 w-1 h-1 rounded-full ${
                                  isDark ? 'bg-[#CCFF00]' : 'bg-black'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* Optional Integrated Time Selector for Event / Meeting Pickers */}
                {mode === 'datetime' && (
                  <div
                    className={`mt-2.5 pt-2.5 border-t flex items-center justify-between gap-2 ${
                      isDark ? 'border-white/10' : 'border-gray-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-bold">
                      <Clock size={13} className={isDark ? 'text-[#CCFF00]' : 'text-gray-500'} />
                      <span className={isDark ? 'text-neutral-300' : 'text-gray-600'}>Time</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <div
                        className={`flex items-center rounded-xl border px-1 py-0.5 ${
                          isDark ? 'bg-white/5 border-white/10' : 'bg-gray-50 border-gray-200'
                        }`}
                      >
                        <button
                          type="button"
                          aria-label="Previous hour"
                          onClick={() => updateTimePart(currentHour24 - 1, currentMinute)}
                          className={`px-1 text-[10px] font-bold rounded cursor-pointer ${
                            isDark ? 'text-neutral-400 hover:text-white' : 'text-gray-500 hover:text-black'
                          }`}
                        >
                          -
                        </button>
                        <span className="px-1 text-[11px] font-extrabold tabular-nums">{pad2(displayHour12)}</span>
                        <button
                          type="button"
                          aria-label="Next hour"
                          onClick={() => updateTimePart(currentHour24 + 1, currentMinute)}
                          className={`px-1 text-[10px] font-bold rounded cursor-pointer ${
                            isDark ? 'text-neutral-400 hover:text-white' : 'text-gray-500 hover:text-black'
                          }`}
                        >
                          +
                        </button>
                      </div>

                      <span className="text-xs font-black text-gray-400">:</span>

                      <div
                        className={`flex items-center rounded-xl border px-1 py-0.5 ${
                          isDark ? 'bg-white/5 border-white/10' : 'bg-gray-50 border-gray-200'
                        }`}
                      >
                        <button
                          type="button"
                          aria-label="Decrease 15 minutes"
                          onClick={() => updateTimePart(currentHour24, currentMinute - 15)}
                          className={`px-1 text-[10px] font-bold rounded cursor-pointer ${
                            isDark ? 'text-neutral-400 hover:text-white' : 'text-gray-500 hover:text-black'
                          }`}
                        >
                          -
                        </button>
                        <span className="px-1 text-[11px] font-extrabold tabular-nums">{pad2(currentMinute)}</span>
                        <button
                          type="button"
                          aria-label="Increase 15 minutes"
                          onClick={() => updateTimePart(currentHour24, currentMinute + 15)}
                          className={`px-1 text-[10px] font-bold rounded cursor-pointer ${
                            isDark ? 'text-neutral-400 hover:text-white' : 'text-gray-500 hover:text-black'
                          }`}
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => updateTimePart(isPm ? currentHour24 - 12 : currentHour24 + 12, currentMinute)}
                        className={`px-2 py-1 rounded-xl text-[10px] font-black transition-colors cursor-pointer ${
                          isDark
                            ? 'bg-[#CCFF00] text-black hover:bg-[#b8e600]'
                            : 'bg-black text-[#CCFF00] hover:bg-gray-800'
                        }`}
                      >
                        {isPm ? 'PM' : 'AM'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Footer Quick Actions */}
                <div
                  className={`mt-2.5 pt-2.5 border-t flex items-center justify-between gap-2 ${
                    isDark ? 'border-white/10' : 'border-gray-100'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isDateDisabled(today.ymd)}
                    onClick={() => {
                      setViewYear(today.year);
                      setViewMonth(today.monthIndex);
                      setFocusedYmd(today.ymd);
                      emitSelection(today.ymd, currentHour24, currentMinute, mode === 'date');
                    }}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold transition-colors cursor-pointer disabled:opacity-40 ${
                      isDark
                        ? 'bg-[#CCFF00]/20 hover:bg-[#CCFF00]/30 text-[#CCFF00]'
                        : 'bg-[#CCFF00]/35 hover:bg-[#CCFF00]/60 text-black'
                    }`}
                  >
                    Today
                  </button>

                  <div className="flex items-center gap-1.5">
                    {!required && (
                      <button
                        type="button"
                        onClick={() => {
                          onChange('');
                          closePopover(true);
                        }}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                          isDark
                            ? 'text-neutral-400 hover:text-rose-300 hover:bg-white/5'
                            : 'text-gray-500 hover:text-rose-600 hover:bg-rose-50'
                        }`}
                      >
                        Clear
                      </button>
                    )}

                    {mode === 'datetime' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!parsed && !isDateDisabled(today.ymd)) {
                            emitSelection(today.ymd, currentHour24, currentMinute, true);
                          } else {
                            closePopover(true);
                          }
                        }}
                        className={`px-3 py-1 rounded-xl text-[11px] font-extrabold transition-colors cursor-pointer ${
                          isDark
                            ? 'bg-[#CCFF00] text-black hover:bg-[#b8e600]'
                            : 'bg-black text-[#CCFF00] hover:bg-gray-800'
                        }`}
                      >
                        Done
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          portalTarget
        )}
    </div>
  );
};

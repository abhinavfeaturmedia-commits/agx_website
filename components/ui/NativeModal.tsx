import React, { useEffect, useRef } from 'react';

export interface NativeModalProps {
  isOpen: boolean;
  onClose: () => void;
  titleId?: string;
  ariaLabel?: string;
  variant?: 'center' | 'drawer';
  align?: 'center' | 'top';
  disableDismiss?: boolean;
  className?: string;
  backdropClassName?: string;
  children: React.ReactNode;
}

/**
 * Accessible Top-Layer modal and slide-over drawer built on native `<dialog>`.
 * Provides Escape handling, drag-safe backdrop light-dismiss, overscroll containment,
 * and automatic focus restoration via the browser's Top Layer.
 *
 * Note: `className` styles the inner panel wrapper (not `<dialog>` itself) so
 * layout utilities like `flex` never override `dialog:not([open]) { display: none }`.
 */
export const NativeModal: React.FC<NativeModalProps> = ({
  isOpen,
  onClose,
  titleId,
  ariaLabel,
  variant = 'center',
  align = 'center',
  disableDismiss = false,
  className = '',
  backdropClassName = '',
  children
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const centerWrapperRef = useRef<HTMLDivElement>(null);
  const pressedOutsideRef = useRef(false);

  // Refs avoid listener churn and distinguish programmatic closes (StrictMode/unmount) from native dismissal.
  const isOpenRef = useRef(isOpen);
  const onCloseRef = useRef(onClose);
  const disableDismissRef = useRef(disableDismiss);
  const suppressNativeCloseRef = useRef(false);

  isOpenRef.current = isOpen;
  onCloseRef.current = onClose;
  disableDismissRef.current = disableDismiss;

  const closeDialogProgrammatically = (dialog: HTMLDialogElement) => {
    if (!dialog.open) return;
    suppressNativeCloseRef.current = true;
    dialog.returnValue = '';
    dialog.close();
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        try {
          dialog.returnValue = '';
          dialog.showModal();
        } catch {
          // Ignore if dialog cannot enter modal state during transitions
        }
      }
      return () => {
        closeDialogProgrammatically(dialog);
      };
    }

    closeDialogProgrammatically(dialog);
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      if (disableDismissRef.current) return;
      dialog.returnValue = '';
      onCloseRef.current();
    };

    const handleNativeClose = () => {
      const wasSuppressed = suppressNativeCloseRef.current;
      suppressNativeCloseRef.current = false;

      // Ignore programmatic closes and queued StrictMode 'close' events arriving after showModal().
      if (wasSuppressed || dialog.open) return;

      if (disableDismissRef.current && isOpenRef.current && dialog.isConnected) {
        try {
          dialog.returnValue = '';
          dialog.showModal();
        } catch {
          // Ignore if dialog cannot re-enter modal state
        }
        return;
      }

      if (isOpenRef.current) {
        onCloseRef.current();
      }
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleNativeClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleNativeClose);
    };
  }, []);

  const isBackdropHit = (e: React.PointerEvent<HTMLDialogElement>) => {
    const target = e.target;
    if (target === dialogRef.current || target === centerWrapperRef.current) {
      return true;
    }
    if (target === layoutRef.current && layoutRef.current) {
      const rect = layoutRef.current.getBoundingClientRect();
      return (
        e.clientX >= rect.left &&
        e.clientX <= rect.left + layoutRef.current.clientWidth &&
        e.clientY >= rect.top &&
        e.clientY <= rect.top + layoutRef.current.clientHeight
      );
    }
    return false;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    const hasOpenFloatingOverlay = Boolean(
      dialogRef.current?.querySelector?.(
        '[aria-expanded="true"][aria-haspopup="dialog"], [aria-expanded="true"][aria-haspopup="listbox"]'
      )
    );
    if (disableDismiss || hasOpenFloatingOverlay || (e.pointerType === 'mouse' && e.button !== 0)) {
      pressedOutsideRef.current = false;
      return;
    }
    pressedOutsideRef.current = isBackdropHit(e);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (disableDismiss) {
      pressedOutsideRef.current = false;
      return;
    }
    if (pressedOutsideRef.current && isBackdropHit(e)) {
      pressedOutsideRef.current = false;
      onClose();
    } else {
      pressedOutsideRef.current = false;
    }
  };

  const handlePointerCancel = () => {
    pressedOutsideRef.current = false;
  };

  const trimmedClass = className.trim();
  const layoutAlignment =
    variant === 'drawer'
      ? 'w-full h-full flex items-stretch justify-end p-0 overflow-hidden'
      : 'w-full h-full flex items-start justify-center p-3 sm:p-4 overflow-y-auto crm-scrollbar';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-label={!titleId ? ariaLabel : undefined}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      {...({ closedby: disableDismiss ? 'none' : 'any' } as Record<string, string>)}
      className={`fixed inset-0 m-0 w-screen max-w-[100dvw] h-dvh max-h-[100dvh] p-0 bg-transparent outline-none border-none overscroll-contain ${
        backdropClassName || 'backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm'
      }`}
    >
      <div ref={layoutRef} className={layoutAlignment}>
        {trimmedClass ? (
          <div
            className={`relative text-left ${
              variant === 'center' && align === 'center' ? 'my-auto' : ''
            } ${trimmedClass}`}
          >
            {children}
          </div>
        ) : variant === 'center' && align === 'center' ? (
          <div ref={centerWrapperRef} className="my-auto w-full flex justify-center">
            {children}
          </div>
        ) : (
          children
        )}
      </div>
    </dialog>
  );
};

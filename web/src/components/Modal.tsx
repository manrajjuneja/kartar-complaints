import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A bottom sheet on phones, a centred dialog on wider screens.
 *
 * Closing on Escape and on a backdrop tap are both handled here so every
 * confirmation in the app behaves the same way.
 */
export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Callers pass an inline arrow, so its identity changes on every render of
  // the parent. Reading it through a ref keeps that out of the effect deps —
  // otherwise every keystroke would re-run the effects below and steal focus
  // back to the first field.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);

    // Stop the page behind the sheet from scrolling under the user's thumb.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  // Move focus in so screen readers and keyboards land inside the dialog.
  // Only when it opens, never on a re-render while the user is typing.
  useEffect(() => {
    if (!open) return;
    panelRef.current
      ?.querySelector<HTMLElement>('input, textarea, select, button')
      ?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={panelRef}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal__grip" />
        <h2 className="modal__title">{title}</h2>
        {description && <p className="modal__description">{description}</p>}
        {children}
        {footer && <div style={{ marginTop: 18 }}>{footer}</div>}
      </div>
    </div>
  );
}

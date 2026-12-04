import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  className?: string;
  closeDisabled?: boolean;
}

const dialogs: HTMLElement[] = [];
const dialogDepth = new WeakMap<HTMLElement, number>();
const ModalDepth = createContext(0);
const originalInert = new Map<HTMLElement, boolean>();
let originalOverflow = '';

function isolateTopDialog() {
  const top = dialogs[dialogs.length - 1];
  for (const element of Array.from(document.body.children)) {
    if (!(element instanceof HTMLElement)) continue;
    if (!originalInert.has(element)) originalInert.set(element, element.inert);
    element.inert = top ? element !== top.parentElement : originalInert.get(element) ?? false;
  }
  dialogs.forEach((dialog, index) => {
    if (dialog.parentElement) dialog.parentElement.style.zIndex = String(50 + index);
  });
}

/** DOM lifecycle shared by the React dialog and isolated regression tests. */
export function activateModal(dialog: HTMLElement, onClose: () => void, depth = 0) {
  const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (!dialogs.length) {
    originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  dialogDepth.set(dialog, depth);
  dialogs.push(dialog);
  // Passive effects may run child-first when both dialogs mount together.
  dialogs.sort((a, b) => (dialogDepth.get(a) ?? 0) - (dialogDepth.get(b) ?? 0));
  isolateTopDialog();
  const topmost = () => dialogs[dialogs.length - 1] === dialog;
  const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
    'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]',
  )).filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0 && !element.closest('[inert]'));
  const focusFirst = () => (focusable()[0] ?? dialog).focus();
  const initial = focusable().find((element) => element.hasAttribute('data-modal-autofocus'));
  if (topmost()) (initial ?? focusable()[0] ?? dialog).focus();

  const onKey = (event: KeyboardEvent) => {
    if (!topmost()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const elements = focusable();
    const first = elements[0];
    const last = elements[elements.length - 1];
    const current = document.activeElement;
    if (!first) {
      event.preventDefault();
      dialog.focus();
    } else if (!elements.includes(current as HTMLElement) || (event.shiftKey ? current === first : current === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  };
  const onFocus = () => {
    if (topmost() && !dialog.contains(document.activeElement)) focusFirst();
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('focusin', onFocus);
  return () => {
    const wasTop = topmost();
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('focusin', onFocus);
    const index = dialogs.indexOf(dialog);
    if (index >= 0) dialogs.splice(index, 1);
    isolateTopDialog();
    if (!dialogs.length) {
      document.body.style.overflow = originalOverflow;
      for (const [element, inert] of originalInert) element.inert = inert;
      originalInert.clear();
    }
    if (wasTop) {
      const top = dialogs[dialogs.length - 1];
      if (previouslyFocused?.isConnected && (!top || top.contains(previouslyFocused))) previouslyFocused.focus();
      else top?.focus();
    }
  };
}

/** Only the topmost dialog traps focus/closes; portal avoids transformed ancestors. */
export default function Modal({ title, onClose, children, wide, className = '', closeDisabled }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const depth = useContext(ModalDepth);
  const closeRef = useRef(onClose);
  closeRef.current = () => { if (!closeDisabled) onClose(); };
  useEffect(() => {
    if (dialogRef.current) return activateModal(dialogRef.current, () => closeRef.current(), depth);
  }, [depth]);

  return createPortal(
    <ModalDepth.Provider value={depth + 1}>
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-sm animate-fade-in sm:items-center sm:p-4 ${className}`}
      onMouseDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && !closeDisabled) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`flex max-h-[92dvh] w-full min-w-0 flex-col rounded-t-3xl glass-panel shadow-2xl animate-fade-up sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-6 py-4">
          <h2 id={titleId} className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{title}</h2>
          <button type="button" onClick={onClose} disabled={closeDisabled} aria-label="إغلاق"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-xl leading-none text-muted transition hover:bg-bg hover:text-fg disabled:cursor-not-allowed disabled:opacity-50">×</button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-6 py-5">{children}</div>
      </div>
    </div>
    </ModalDepth.Provider>, document.body,
  );
}

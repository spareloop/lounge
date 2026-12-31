// Focus handling for dialogs: focus the first control, keep Tab inside, close on
// Escape, and give focus back to whatever opened it.
import { useEffect } from '../react';

export const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useDialog(ref: { current: HTMLElement | null }, onClose: () => void) {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    (ref.current?.querySelector(FOCUSABLE) as HTMLElement | null)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const els = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null);
      if (!els.length) return;
      const a = els[0], z = els[els.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useNoScroll() {
  useEffect(() => {
    document.body.classList.add('lg-noscroll');
    return () => document.body.classList.remove('lg-noscroll');
  }, []);
}

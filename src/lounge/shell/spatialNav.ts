// TV mode: arrow keys move focus to the nearest item in that direction.
import { useEffect } from '../react';
import { reduceMotion } from './context';
import { FOCUSABLE } from './dialog';

const DIRS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function useSpatialNav(on: boolean) {
  useEffect(() => {
    if (!on) return undefined;
    const onKey = (e: KeyboardEvent) => {
      const d = DIRS[e.key];
      if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement;
      if (t.matches?.('textarea, select')) return;
      if (t.matches?.('input') && !d[1]) return; // left/right edit text; up/down leave the field
      const scope = document.querySelector('.lg-sheet, .lg-drawer') || document.querySelector('.lounge');
      if (!scope) return;
      const sel = scope.classList.contains('lg-drawer') || scope.querySelector('.lg-setpage') ? FOCUSABLE : '[data-nav]';
      const els = [...scope.querySelectorAll<HTMLElement>(sel)].filter(el => el.offsetParent !== null);
      if (!els.length) return;
      e.preventDefault();
      const cur = scope.contains(document.activeElement) && document.activeElement !== document.body ? document.activeElement as HTMLElement : null;
      if (!cur) { els[0].focus(); return; }
      const a = cur.getBoundingClientRect();
      const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
      let best: HTMLElement | null = null, bestScore = Infinity;
      for (const el of els) {
        if (el === cur || cur.contains(el)) continue;
        const b = el.getBoundingClientRect();
        const dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
        const main = d[0] ? dx * d[0] : dy * d[1];
        if (main <= 4) continue;
        const score = main + (d[0] ? Math.abs(dy) : Math.abs(dx)) * 2.5;
        if (score < bestScore) { bestScore = score; best = el; }
      }
      if (!best) return;
      best.focus({ preventScroll: true });
      best.scrollIntoView({ block: d[1] ? 'center' : 'nearest', inline: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [on]);
}

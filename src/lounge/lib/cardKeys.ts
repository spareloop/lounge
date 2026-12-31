// Keyboard and remote control for performer cards (grid, groups, shelves):
//   arrows move between cards, Enter opens the profile, Space expands the card,
//   F favourites, 1 to 5 rate (0 clears), Escape closes an expanded card.
import { nearest } from '../logic/perfList';
import { useEffect } from '../react';
import { reduceMotion } from '../shell/context';

const OVERLAYS = '.lg-sheet, .lg-drawer, .lg-ambient, .lg-player, .qd-fm, .pis-modal, .pt-ov';
const DIRS: Record<string, 'left' | 'right' | 'up' | 'down'> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));

export function useCardKeys(root: { current: HTMLElement | null }, on: boolean) {
  useEffect(() => {
    if (!on) return undefined;
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector(OVERLAYS)) return;
      const box = root.current;
      if (!box) return;
      const cards = [...box.querySelectorAll<HTMLElement>('a.lg-pcard')];
      if (!cards.length) return;
      const active = document.activeElement as HTMLElement | null;
      const cur = active && active.closest ? active.closest<HTMLElement>('a.lg-pcard') : null;
      const mine = cur && box.contains(cur) ? cur : null;
      const used = () => { e.preventDefault(); e.stopPropagation(); };
      const dir = DIRS[e.key];
      if (dir) {
        used();
        if (!mine) {
          const first = cards.find(c => { const r = c.getBoundingClientRect(); return r.bottom > 60 && r.top < innerHeight; }) || cards[0];
          first.focus();
          return;
        }
        const i = nearest(mine.getBoundingClientRect(), cards.map(c => c.getBoundingClientRect()), dir);
        if (i >= 0) {
          cards[i].focus({ preventScroll: true });
          cards[i].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
        }
        return;
      }
      if (e.key === 'Escape') {
        const open = box.querySelector<HTMLElement>('a.lg-pcard.is-open');
        if (open) { used(); click(open); open.focus({ preventScroll: true }); }
        return;
      }
      if (!mine) return;
      const wrap = mine.closest('.lg-pcard-wrap');
      if (e.key === ' ') { used(); click(mine); }
      else if ((e.key === 'c' || e.key === 'C') && box.querySelector('.is-picking')) { used(); click(mine); }
      else if (e.key === 'f' || e.key === 'F') { used(); wrap?.querySelector<HTMLElement>('.lg-pcard-fav')?.click(); }
      else if (/^[0-5]$/.test(e.key)) {
        used();
        const stars = wrap ? [...wrap.querySelectorAll<HTMLElement>('.lg-star')] : [];
        const k = Number(e.key);
        if (k === 0) stars.find(s => s.getAttribute('aria-checked') === 'true')?.click();
        else if (stars[k - 1] && stars[k - 1].getAttribute('aria-checked') !== 'true') stars[k - 1].click();
      }
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
}

// What's on screen, for the voice companion: pages announce the scene or performer they show.
// The most recently opened thing wins (details over the page, the player over details).
import type { Performer, Scene } from '../api/types';
import { useEffect } from '../react';

export type Focus =
  | { kind: 'scene'; scene: Scene; where: 'details' | 'player' | 'ambient' }
  | { kind: 'performer'; performer: Performer };

const stack: { id: number; f: Focus }[] = [];
let next = 0;
const subs = new Set<() => void>();
const changed = () => subs.forEach(f => f());
export const onFocusChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function pushFocus(f: Focus): () => void {
  const id = ++next;
  stack.push({ id, f });
  changed();
  return () => {
    const i = stack.findIndex(x => x.id === id);
    if (i >= 0) { stack.splice(i, 1); changed(); }
  };
}

export const topFocus = (): Focus | null => (stack.length ? stack[stack.length - 1].f : null);

export function sceneFocus(): Scene | null {
  for (let i = stack.length - 1; i >= 0; i--) {
    const f = stack[i].f;
    if (f.kind === 'scene') return f.scene;
  }
  return null;
}

export function performerFocus(): Performer | null {
  for (let i = stack.length - 1; i >= 0; i--) {
    const f = stack[i].f;
    if (f.kind === 'performer') return f.performer;
  }
  return null;
}

// Call unconditionally (it's a hook); pass null while there's nothing to show.
export function useFocus(f: Focus | null, deps: unknown[]) {
  useEffect(() => (f ? pushFocus(f) : undefined), deps); // eslint-disable-line react-hooks/exhaustive-deps
}

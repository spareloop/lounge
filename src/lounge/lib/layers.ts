// Panels that the Back button closes. Each open layer adds a history entry, so
// Back (browser, phone or remote) closes the top one instead of leaving Lounge.
interface Hist {
  state: any;
  pushState(state: any, title: string, url?: string | null): void;
  back(): void;
}
interface Layer { id: number; close: () => void }

export function createLayers(history: Hist) {
  let n = 0;
  const open: Layer[] = [];
  const idsIn = (): number[] => (history.state && history.state.lgLayers) || [];
  return {
    count: () => open.length,
    push(close: () => void): number {
      const id = ++n;
      open.push({ id, close });
      history.pushState({ ...(history.state || {}), lgLayers: open.map(l => l.id) }, '');
      return id;
    },
    // Closed from the page itself: drop its history entry, if it's still the current one.
    remove(id: number) {
      const i = open.findIndex(l => l.id === id);
      if (i < 0) return;
      const current = idsIn();
      const top = current[current.length - 1] === id;
      open.splice(i, 1);
      if (top) history.back();
    },
    // History moved: close every layer its entry no longer includes.
    sync() {
      const ids = idsIn();
      while (open.length && !ids.includes(open[open.length - 1].id)) open.pop()!.close();
    },
  };
}

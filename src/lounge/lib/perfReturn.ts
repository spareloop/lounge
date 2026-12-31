// Coming back from a performer's profile lands on the Performers page where you left it:
// the same performers loaded, the same scroll, the card you opened in focus.
export interface PerfReturn { key: string; items: unknown[]; count: number; page: number; y: number; id: string }
let saved: PerfReturn | null = null;
let poppedAt = 0;
window.addEventListener('popstate', () => { poppedAt = Date.now(); });

export const saveReturn = (r: PerfReturn) => { saved = r; };
// Only when arriving by Back (a history pop), not by a fresh visit to the page.
export const returnFor = (key: string): PerfReturn | null => (saved && saved.key === key && Date.now() - poppedAt < 3000 ? saved : null);
export const returnId = () => (saved ? saved.id : null);
export const clearReturn = () => { saved = null; };
export const restorePending = () => !!saved && Date.now() - poppedAt < 3000;

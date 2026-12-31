// Remembers the last few things that went wrong in this tab, for Report a problem. Private details are taken
// out before anything is kept, and nothing leaves the browser unless the user sends the report.
import type { Problem } from '../logic/report';
import { placeOf, scrub } from '../logic/scrub';

const KEY = 'lounge.problems';
const KEEP = 25;
let list: Problem[] = [];
try { list = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { /* fresh */ }
if (!Array.isArray(list)) list = [];

export const problems = () => list;

export function note(kind: string, what: unknown, stack?: string | null) {
  const text = scrub(what).slice(0, 400);
  const page = placeOf(window.location.pathname);
  const last = list.find(p => p.kind === kind && p.text === text && p.page === page);
  if (last) {
    last.times++;
    last.at = Date.now();
    list = [...list.filter(p => p !== last), last];
  } else {
    list = [...list, { kind, text, page, at: Date.now(), times: 1, stack: stack ? stack.split('\n').map(scrub).filter(l => l && !l.endsWith(text)).slice(0, 6).join('\n').slice(0, 900) : undefined }].slice(-KEEP);
  }
  try { sessionStorage.setItem(KEY, JSON.stringify(list)); } catch { /* full or private */ }
}

// Requests are cut off when a page is left; that isn't a problem.
let leaving = false;
window.addEventListener('beforeunload', () => { leaving = true; setTimeout(() => { leaving = false; }, 3000); });
window.addEventListener('pagehide', () => { leaving = true; });
window.addEventListener('pageshow', () => { leaving = false; });
export const isLeaving = () => leaving;

const ours = (where?: string | null) => !!where && /\/plugin\/lounge(-tidy)?\//.test(where);
window.addEventListener('error', e => {
  if (ours(e.filename) || ours(e.error?.stack)) note('script error', e.message, e.error?.stack);
});
window.addEventListener('unhandledrejection', e => {
  if (ours(e.reason?.stack)) note('script error', e.reason.message || e.reason, e.reason.stack);
});

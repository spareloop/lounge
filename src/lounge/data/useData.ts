// A small cache for GraphQL results: one visit to a Lounge page shares results,
// so changing a setting re-renders instantly. Each new visit starts fresh
// (Shell clears the cache when it mounts).
import { useEffect, useRef, useState } from '../react';

export interface DataState<T> { data?: T; loading?: boolean; error?: Error }

const cache = new Map<string, DataState<any>>();
const asking = new Map<string, Promise<any>>(); // on their way: a page of cards asking the same thing asks once
export const clearCache = () => { cache.clear(); asking.clear(); };
export const never = <T>() => new Promise<T>(() => {});

export function useData<T>(key: string, fetcher: () => Promise<T>): DataState<T> {
  const [state, setState] = useState<DataState<T>>(() => cache.get(key) || { loading: true });
  useEffect(() => {
    let live = true;
    const hit = cache.get(key);
    if (hit) { setState(hit); return undefined; }
    setState({ loading: true });
    let ask = asking.get(key) as Promise<T> | undefined;
    if (!ask) {
      const mine = fetcher();
      ask = mine;
      asking.set(key, mine);
      const done = () => { if (asking.get(key) === mine) asking.delete(key); };
      mine.then(data => { if (asking.get(key) === mine) cache.set(key, { data }); done(); }, done);
    }
    ask.then(data => { if (live) setState({ data }); }, error => { if (live) setState({ error }); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

// True once the element has come within `margin` of the viewport (stays true).
export function useNear(ref: { current: Element | null }, margin = '900px 0px') {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return undefined;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setNear(true); io.disconnect(); }
    }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [near]); // eslint-disable-line react-hooks/exhaustive-deps
  return near;
}

// Paged list that grows as a sentinel element nears the viewport.
// `initial`: pages already loaded (coming back to a list): shown at once, nothing fetched.
export function usePaged<T>(key: string, fetchPage: (page: number) => Promise<{ count: number; items: T[] }>,
  initial?: { items: T[]; count: number; page: number } | null) {
  const [state, setState] = useState<{ key: string; items: T[]; count: number; page: number; loading: boolean; error?: Error }>(
    { key, items: [], count: 0, page: 0, loading: true });
  const busy = useRef(false);
  const load = (k: string, pageNo: number, previous: T[]) => {
    busy.current = true;
    fetchPage(pageNo).then(
      r => {
        busy.current = false;
        setState(s => (s.key !== k ? s : { key: k, items: [...previous, ...r.items], count: r.count, page: pageNo, loading: false }));
      },
      error => { busy.current = false; setState(s => (s.key !== k ? s : { ...s, loading: false, error })); });
  };
  useEffect(() => {
    if (initial && initial.items.length) { setState({ key, ...initial, loading: false }); return; }
    setState({ key, items: [], count: 0, page: 0, loading: true });
    load(key, 1, []);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const more = () => {
    if (busy.current || state.loading || state.items.length >= state.count) return;
    setState(s => ({ ...s, loading: true }));
    load(key, state.page + 1, state.items);
  };
  return { ...state, done: !state.loading && state.items.length >= state.count, more };
}

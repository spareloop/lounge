// Small copies of pictures for the TV layout. Stash's covers are full size; a
// screen of them is too much memory for a streaming stick, so each is scaled
// down once (decoded off the main thread) and kept as a small data: image.
// (Stash's content policy blocks blob: images but allows data:.)
import { useEffect, useState } from '../react';

const MAX = 160;
const cache = new Map<string, string>();
const waiting = new Map<string, Promise<string>>();
let running = 0;
const queue: (() => void)[] = [];

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 4) await new Promise<void>(r => queue.push(r));
  running++;
  try { return await work(); } finally { running--; queue.shift()?.(); }
}

async function make(url: string, width: number): Promise<string> {
  if (!('createImageBitmap' in window)) return url;
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  if (/svg|gif/.test(blob.type)) return url;
  const bmp = await createImageBitmap(blob, { resizeWidth: width, resizeQuality: 'medium' });
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  bmp.close();
  return c.toDataURL('image/jpeg', 0.82);
}

export function thumb(url: string, width: number): Promise<string> {
  const key = width + '|' + url;
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return Promise.resolve(hit); }
  let p = waiting.get(key);
  if (!p) {
    p = slot(() => make(url, width)).then(u => {
      cache.set(key, u);
      if (cache.size > MAX) cache.delete(cache.keys().next().value!);
      return u;
    }).finally(() => waiting.delete(key));
    waiting.set(key, p);
  }
  return p;
}

export function useThumb(url: string | null | undefined, width: number): string | null {
  const [src, setSrc] = useState<string | null>(() => (url && cache.get(width + '|' + url)) || null);
  useEffect(() => {
    let live = true;
    if (!url) { setSrc(null); return undefined; }
    const hit = cache.get(width + '|' + url);
    if (hit) { setSrc(hit); return undefined; }
    thumb(url, width).then(u => { if (live) setSrc(u); }, () => {});
    return () => { live = false; };
  }, [url, width]);
  return src;
}

// Full-body pictures made with the Performers Toolkit plugin. It keeps, in its plugin
// config, `fullBody`: JSON { v: 1, m: { performerId: { imageId, at, crop?: [x, y, w, h] } } }
// where imageId is a Stash image. Lounge only reads it.
export interface FullBody { src: string; crop?: [number, number, number, number] }

export function parseFullBody(raw: unknown): Record<string, FullBody> {
  let v: any = raw;
  if (typeof raw === 'string') {
    try { v = JSON.parse(raw); } catch { return {}; }
  }
  const out: Record<string, FullBody> = {};
  const m = v && typeof v === 'object' && v.m && typeof v.m === 'object' ? v.m : {};
  for (const [id, r] of Object.entries<any>(m)) {
    if (!r || !/^\d+$/.test(String(r.imageId || ''))) continue; // still being scanned in: nothing yet
    const crop = Array.isArray(r.crop) && r.crop.length === 4 && r.crop.every((n: unknown) => typeof n === 'number') ? r.crop : undefined;
    out[id] = { src: `/image/${r.imageId}/image?t=${encodeURIComponent(String(r.at || 0))}`, crop };
  }
  return out;
}

// The crop as CSS object-view-box (fractions of the picture: x, y, width, height).
export function cropBox(c?: [number, number, number, number]): string | undefined {
  if (!c) return undefined;
  const pct = (n: number) => +(Math.max(0, n) * 100).toFixed(2) + '%';
  const [x, y, w, h] = c;
  return `inset(${pct(y)} ${pct(1 - x - w)} ${pct(1 - y - h)} ${pct(x)})`;
}

// "Take turns": each performer's place in the cycle, the same every time for that performer.
// A scrambling hash, so neighbouring ids (1, 2, 3...) land far apart in the cycle.
export function cycleOffset(id: string, period: number): number {
  let n = 0x811c9dc5;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 0x01000193);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n ^= n >>> 12;
  return Math.round(((n >>> 0) / 0x100000000) * period * 10) / 10;
}

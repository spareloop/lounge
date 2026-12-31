// "Her reel": moments from a performer's best scenes, one after another.
export const MOMENT_SECONDS = 7;

// Round-robin through the lists (best rated, most watched, newest...), no repeats, up to max.
export function reelOrder<T extends { id: string }>(lists: T[][], max: number): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  for (let k = 0; out.length < max && lists.some(l => k < l.length); k++) {
    for (const l of lists) {
      const x = l[k];
      if (x && !seen.has(x.id) && out.length < max) { seen.add(x.id); out.push(x); }
    }
  }
  return out;
}

// Where a moment starts: past the intro and the slow opening, before the end, varied by seed (0..1).
export function momentStart(duration: number, intro: number, seed: number): number {
  if (!duration || duration < 40) return Math.max(0, Math.min(intro, duration / 3)) || 0;
  const lo = Math.max(intro + 2, duration * 0.12);
  const hi = Math.max(lo, duration * 0.82 - MOMENT_SECONDS);
  return Math.floor(lo + (hi - lo) * Math.min(1, Math.max(0, seed)));
}

// Ambient mode's remote and keyboard: what each key does, with the options bar open or not.
export type AmbientAction =
  | 'exit' | 'closeBar' | 'openBar' | 'next' | 'prev' | 'barLeft' | 'barRight'
  | 'activate' | 'play' | 'hold' | 'sound' | 'ignore';

export function ambientKey(key: string, bar: boolean): AmbientAction {
  switch (key) {
    case 'Escape': case 'GoBack': case 'BrowserBack': case 'Backspace':
      return bar ? 'closeBar' : 'exit';
    case 'ArrowLeft': return bar ? 'barLeft' : 'prev';
    case 'ArrowRight': return bar ? 'barRight' : 'next';
    case 'ArrowUp': case 'ArrowDown': case 'ContextMenu':
      return bar ? 'closeBar' : 'openBar';
    case 'Enter': case ' ': return bar ? 'activate' : 'play';
    case 'MediaPlayPause': case 'MediaPlay': case 'MediaPause': return 'hold';
    case 'MediaTrackNext': case 'MediaFastForward': return 'next';
    case 'MediaTrackPrevious': case 'MediaRewind': return 'prev';
    case 's': case 'S': case 'm': case 'M': return 'sound';
    default: return 'ignore'; // a stray key no longer ends Ambient
  }
}

export const withoutHidden = <T extends { id: string }>(list: T[], hidden: readonly string[]) => {
  const out = new Set(hidden);
  return list.filter(s => !out.has(s.id));
};

// Which scene each of the two crossfading slots holds: the one on screen shows
// `at`; the other keeps what it showed until its fade is over, then loads the next.
export function slotScenes(slots: [number, number], at: number, faded: boolean): [number, number] {
  const out: [number, number] = [...slots];
  out[at % 2] = at;
  if (faded) out[1 - (at % 2)] = at + 1;
  return out;
}

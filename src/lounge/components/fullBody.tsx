// The full-body picture laid over a performer's picture: fades in on hover, or
// takes turns with the others, as set in Lounge's settings.
import { darkBody } from '../lib/afterDark';
import { gql } from '../api/gql';
import { useData } from '../data/useData';
export { cropBox } from '../logic/fullBody';
import { cropBox, cycleOffset, FullBody, parseFullBody } from '../logic/fullBody';
import { React } from '../react';
import { useSettings } from '../settings/store';

const PERIOD = 24; // seconds for one performer's turn: about 5 s full body, then back

function useFullBodies(): Record<string, FullBody> {
  const { data } = useData('ptk-fullbody', () =>
    gql('{ configuration { plugins(include: ["PerformersToolkit"]) } }')
      .then(d => parseFullBody(d?.configuration?.plugins?.PerformersToolkit?.fullBody))
      .catch(() => ({})));
  return data || {};
}

// This performer's full-body picture, unless full-body pictures are switched off.
export function useFullBody(id: string): FullBody | undefined {
  const { fullBody } = useSettings();
  const all = useFullBodies();
  const dark = darkBody(id); // After dark's own full-body frame wins
  if (dark && fullBody !== 'off') return { src: dark };
  const fb = all[id];
  return fullBody === 'off' ? undefined : fb;
}

export function FullBodyLayer({ id }: { id: string }) {
  const { fullBody } = useSettings();
  const all = useFullBodies();
  const dark = darkBody(id);
  const fb: FullBody | undefined = dark ? { src: dark } : all[id];
  if (!fb || fullBody === 'off') return null;
  const cycle = fullBody === 'cycle';
  return (
    <img className={'lg-fb' + (cycle ? ' is-cycle' : '')} src={fb.src} alt="" aria-hidden="true" loading="lazy" decoding="async"
      style={{ objectViewBox: cropBox(fb.crop), animationDelay: cycle ? `-${cycleOffset(id, PERIOD)}s` : undefined, animationDuration: cycle ? `${PERIOD}s` : undefined } as React.CSSProperties} />
  );
}

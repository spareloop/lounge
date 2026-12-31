// Turns the chosen accent colour into the variables the styles use, and switches
// the site-wide look on or off. Applied to <html> so Stash's own pages see them.
import type { Settings } from '../settings/schema';

type RGB = [number, number, number];

function parseHex(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as RGB;
}

const toHex = (c: RGB) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t) as RGB;

function luminance([r, g, b]: RGB) {
  const ch = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function palette(accent: string) {
  const c = parseHex(accent) || (parseHex('#c9a36a') as RGB);
  // Text on an accent background: whichever of near-black or white contrasts more.
  const dark = mix(c, [12, 10, 8], 0.88);
  const L = luminance(c);
  const light = (L + 0.05) / (luminance(dark) + 0.05) > 1.05 / (L + 0.05);
  return {
    accent: toHex(c),
    hover: toHex(mix(c, [255, 255, 255], 0.18)),
    on: light ? toHex(dark) : '#ffffff',
    soft: `rgba(${c.join(', ')}, 0.16)`,
    // A version that stays readable as text on the near-black background.
    text: luminance(c) < 0.12 ? toHex(mix(c, [255, 255, 255], 0.35)) : toHex(c),
  };
}

export const AFTER_DARK_ACCENT = '#ff2a6d';
export function applyTheme(s: Pick<Settings, 'accent' | 'siteTheme' | 'afterDark'>) {
  const p = palette(s.afterDark ? AFTER_DARK_ACCENT : s.accent);
  document.body.classList.toggle('lounge-afterdark', !!s.afterDark);
  const root = document.documentElement.style;
  root.setProperty('--lg-accent', p.accent);
  root.setProperty('--lg-accent-hover', p.hover);
  root.setProperty('--lg-on-accent', p.on);
  root.setProperty('--lg-accent-soft', p.soft);
  root.setProperty('--lg-accent-text', p.text);
  document.body.classList.toggle('lounge-site', !!s.siteTheme);
}

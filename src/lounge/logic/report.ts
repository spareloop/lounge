// The text of a problem report. Plain facts in, plain text out; nothing about what's in the library.
export interface Problem { kind: string; text: string; stack?: string; page: string; at: number; times: number }
export interface Facts {
  lounge: string; tidy: string; stash: string; os: string; browser: string; screen: string; https: boolean;
  scenes: number | null; performers: number | null; changed: string[]; family: boolean; plugins: string[]; stashUi: string[];
  ai: string[]; problems: Problem[]; tidyLog: string[]; now: number;
}

// 30,142 → "about 30,000": enough to know if it's a big library.
export function roughly(n: number | null): string {
  if (n == null) return 'unknown';
  if (n < 10) return n ? 'under 10' : 'none';
  const step = 10 ** (String(n).length - 1);
  return 'about ' + (Math.round(n / step) * step).toLocaleString('en');
}

export function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  return s < 90 ? s + ' s ago' : s < 5400 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago';
}

export function writeReport(f: Facts): string {
  const list = (title: string, lines: string[], none: string) => [``, title, ...(lines.length ? lines.map(l => '  ' + l) : ['  ' + none])];
  return [
    `Lounge ${f.lounge}, Lounge Tidy ${f.tidy}, Stash ${f.stash} (${f.os})`,
    `Browser: ${f.browser}`,
    `Screen: ${f.screen}, ${f.https ? 'https' : 'http'}`,
    `Library: ${roughly(f.scenes)} scenes, ${roughly(f.performers)} performers`,
    `Family mode: ${f.family ? 'on' : 'off'}`,
    ...list('Settings changed from the defaults:', f.changed, 'none'),
    ...list('Other plugins switched on:', f.plugins, 'none'),
    ...(f.stashUi.length ? list('Also changing how Stash looks:', f.stashUi, '') : []),
    ...(f.ai.length ? list('Lounge Tidy:', f.ai, '') : []),
    ...list('Problems Lounge noticed in this tab (newest first):', [...f.problems].reverse().slice(0, 12).flatMap(p => [
      `${ago(p.at, f.now)}${p.times > 1 ? `, ${p.times} times` : ''}, on ${p.page}: ${p.kind}: ${p.text}`,
      ...(p.stack ? p.stack.split('\n').slice(0, 5).map(l => '    ' + l.trim()) : []),
    ]), 'none'),
    ...(f.tidyLog.length ? list('Lounge Tidy in Stash’s log (newest first):', f.tidyLog, '') : []),
  ].join('\n');
}

// GitHub refuses addresses much over 8,000 characters: a longer report is pasted in by hand.
const MAX_URL = 7000;
export function issueUrl(repo: string, what: string, steps: string, details: string): { url: string; paste: boolean } {
  const make = (d: string) => `${repo}/issues/new?` + new URLSearchParams({ template: 'problem.yml', what, steps, details: d });
  const full = make(details);
  return full.length <= MAX_URL ? { url: full, paste: false } : { url: make('(Paste the report here. It has been copied for you.)').slice(0, MAX_URL), paste: true };
}

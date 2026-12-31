// Report a problem: gathers technical details, shows them in full, and opens the form on GitHub with them
// filled in. Nothing is sent from here; what's private is taken out in logic/scrub.ts.
import { gql } from '../api/gql';
import { VERSION } from '../extension';
import { problems } from '../lib/diag';
import { type Facts, issueUrl, writeReport } from '../logic/report';
import { scrub } from '../logic/scrub';
import { React, useEffect, useState } from '../react';
import { DEFAULTS, type Settings } from './schema';
import { effective, familyMode, getState } from './store';

export const REPO = 'https://github.com/spareloop/lounge';
export const FORUM = 'https://discourse.stashapp.cc/c/plugins/18';

// Settings that differ from the defaults. Free text and choices about people are left out or only counted.
function changed(): string[] {
  const s = effective(), out: string[] = [];
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const v: any = s[k];
    if (JSON.stringify(v) === JSON.stringify(DEFAULTS[k])) continue;
    if (k === 'sections') out.push(`sections: ${v.map((x: any) => (x.on ? '' : '-') + x.id).join(' ')}`);
    else if (k === 'perfFilter') out.push(`perfFilter: ${Object.keys(v).filter(f => v[f]).join(', ')} in use`);
    else if (k === 'companionName') out.push('companionName: changed');
    else out.push(`${k}: ${String(v)}`);
  }
  const d = getState().data;
  if (d.pins.length) out.push(`${d.pins.length} pinned`);
  if (d.categories.length) out.push(`${d.categories.length} categories chosen`);
  return out;
}

const soon = <T,>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p.catch(() => null), new Promise<null>(r => setTimeout(() => r(null), ms))]);

// Reports twice: at once with what's known here and in Stash, then with Lounge Tidy's AI server.
async function gather(show: (f: Facts) => void) {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const f: Facts = {
    lounge: VERSION, tidy: 'unknown', stash: 'unknown', os: 'unknown', browser: navigator.userAgent, https: location.protocol === 'https:',
    screen: `${window.innerWidth} x ${window.innerHeight} at ${Math.round(window.devicePixelRatio * 100) / 100}x${touch ? ', touch' : ''}`,
    scenes: null, performers: null, changed: changed(), family: familyMode(), plugins: [], stashUi: [], ai: [], problems: problems(), tidyLog: [], now: Date.now(),
  };
  show({ ...f });
  const [base, ui, logs] = await Promise.all([
    soon(gql('{ version { version } systemStatus { os } stats { scene_count performer_count } plugins { id version enabled } }'), 8000),
    soon(gql('{ configuration { interface { language cssEnabled javascriptEnabled customLocalesEnabled } plugins(include: ["lounge-tidy"]) } }'), 8000),
    soon(gql('{ logs { level message } }'), 8000),
  ]);
  let tidyOn = false;
  if (base) {
    f.stash = base.version?.version || 'unknown';
    f.os = base.systemStatus?.os || 'unknown';
    f.scenes = base.stats?.scene_count ?? null;
    f.performers = base.stats?.performer_count ?? null;
    const all: { id: string; version?: string; enabled: boolean }[] = base.plugins || [];
    const tidy = all.find(p => p.id === 'lounge-tidy');
    tidyOn = !!tidy?.enabled;
    f.tidy = !tidy ? 'not installed' : (tidy.version || '?') + (tidy.enabled ? '' : ' (switched off)');
    f.plugins = all.filter(p => p.enabled && !/^lounge(-tidy)?$/.test(p.id)).map(p => `${p.id} ${p.version || ''}`.trim());
  }
  const i = ui?.configuration?.interface;
  if (i) f.stashUi = [i.cssEnabled && 'custom CSS', i.javascriptEnabled && 'custom JavaScript', i.customLocalesEnabled && 'custom localisation', i.language && !/^en/i.test(i.language) && 'language ' + i.language].filter(Boolean) as string[];
  if (tidyOn && logs?.logs) {
    const mine = (logs.logs as { level: string; message: string }[]).filter(l => /^\[Plugin \/ Lounge Tidy\]|lounge[-_]tidy/i.test(l.message));
    f.tidyLog = mine.filter(l => /^(warning|error)$/i.test(l.level)).slice(0, 8).map(l => `${l.level}: ${scrub(l.message.replace(/^\[Plugin \/ Lounge Tidy\]\s*(Lounge Tidy:\s*)?/, '')).slice(0, 300)}`);
  }
  if (tidyOn) f.ai = ['checking the AI server…'];
  show({ ...f });
  if (!tidyOn) return;
  const cfg = (ui?.configuration?.plugins || {})['lounge-tidy'] || {};
  const url = cfg.aiUrl || cfg.ollamaUrl || '';
  const check: any = (await soon(gql('mutation($a: Map) { runPluginOperation(plugin_id: "lounge-tidy", args: $a) }',
    { a: { mode: 'check', server: cfg.aiServer || 'ollama', url, key: cfg.aiKey || '', family: familyMode() } }), 12000))?.runPluginOperation;
  const short = (m?: string | null) => (m ? m.split('/').pop() : 'none found');
  f.ai = [`AI server: ${cfg.aiServer || 'ollama'}, address ${url ? 'entered' : 'found automatically'}`,
    ...(!check ? ['no answer from Lounge Tidy'] : check.ok
      ? [`connected, ${check.models.length} models`, `text model: ${short(cfg.titleModel || check.auto?.text)}`, `vision model: ${short(cfg.visionModel || check.auto?.vision)}`]
      : ['not connected: ' + scrub(check.error)])];
  show({ ...f });
}

export function Report() {
  const [what, setWhat] = useState('');
  const [steps, setSteps] = useState('');
  const [details, setDetails] = useState('');
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const collect = () => {
    setBusy(true);
    setEdited(false);
    gather(f => setDetails(writeReport(f))).catch(e => setMsg('Some details couldn’t be collected: ' + e.message)).finally(() => setBusy(false));
  };
  useEffect(collect, []); // eslint-disable-line react-hooks/exhaustive-deps
  const issue = issueUrl(REPO, what, steps, details);
  const copy = (text: string, done: string) => Promise.resolve(navigator.clipboard?.writeText(text) ?? Promise.reject(new Error()))
    .then(() => setMsg(done), () => setMsg('This browser didn’t allow copying. Select the text and copy it yourself.'));
  const forPost = () => [what && `**What went wrong**\n${what}`, steps && `**How to make it happen**\n${steps}`, '```\n' + details + '\n```'].filter(Boolean).join('\n\n');
  const ready = !!what.trim() && !busy;
  return (
    <section className="lg-set-group lg-report" id="lg-set-report">
      <p className="lg-hint">
        This opens a form on GitHub with your description and the technical details below filled in. Nothing is sent until you submit it there.
        If you can, make the problem happen again in this tab first, so its error is included.
      </p>
      <label className="lg-set-field">
        <span className="lg-field-label">What went wrong?</span>
        <textarea className="lg-input" rows={3} value={what} data-nav="" placeholder="What did you see, and what did you expect instead?" onChange={e => setWhat(e.target.value)} />
      </label>
      <label className="lg-set-field">
        <span className="lg-field-label">How can I make it happen?</span>
        <textarea className="lg-input" rows={3} value={steps} data-nav="" placeholder={'1. Open…\n2. Click…'} onChange={e => setSteps(e.target.value)} />
      </label>
      <label className="lg-set-field">
        <span className="lg-field-label">Technical details</span>
        <span className="lg-hint">
          Versions, your browser, settings and recent errors. Titles, names, file paths and addresses are taken out, but please read it through:
          reports are public. You can change or delete anything here.
        </span>
        <textarea className="lg-input lg-report-text" rows={16} value={details} data-nav="" spellCheck={false} readOnly={busy}
          onChange={e => { setDetails(e.target.value); setEdited(true); }} />
      </label>
      <div className="lg-actions">
        <a className={'lg-btn lg-btn-primary' + (ready ? '' : ' is-disabled')} href={ready ? issue.url : undefined} aria-disabled={!ready} role="button" data-nav=""
          target="_blank" rel="noopener noreferrer" onClick={() => { if (ready && issue.paste) copy(details, 'The details are too long to fill in for you. They’ve been copied: paste them into the form.'); }}>
          {busy ? 'Collecting details…' : 'Open the form on GitHub'}</a>
        <button type="button" className="lg-btn" data-nav="" disabled={busy} onClick={() => copy(forPost(), 'Copied.')}>Copy it all</button>
        {edited ? <button type="button" className="lg-link-btn" data-nav="" onClick={collect}>Collect again</button> : null}
      </div>
      <p className="lg-hint" role="status">{msg || (!busy && !what.trim() ? 'Describe the problem first.' : '')}</p>
      <p className="lg-hint">
        GitHub needs a free account. Without one, use “Copy it all” and post on
        the <a href={FORUM} target="_blank" rel="noopener noreferrer" data-nav="">Stash forum</a>. Please keep any screenshots work-safe.
      </p>
    </section>
  );
}

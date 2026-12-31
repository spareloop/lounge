// The Tidy up page: review AI title suggestions and detected intros.
// Lounge's store, components and shell come from window.Lounge so the add-on
// shares state with Lounge rather than bundling its own copy.
import { React, useEffect, useRef, useState } from '../lounge/react';

const PLUGIN = 'lounge-tidy';
const TASKS = { titles: 'Suggest better titles', untitled: 'Suggest titles for untitled scenes', intros: 'Find intros', dark: 'After dark scan' } as const;
type TaskKey = keyof typeof TASKS;

const L = () => window.Lounge;
const say = (text: string): string => L().say(text); // Lounge's words, adjusted for family mode
const gql = (q: string, v?: any) => L().api.gql(q, v);
const op = (args: Record<string, unknown>) =>
  gql(`mutation($a: Map) { runPluginOperation(plugin_id: "${PLUGIN}", args: $a) }`, { a: args }).then((d: any) => d.runPluginOperation);
const runTask = (key: TaskKey, args?: Record<string, unknown>) =>
  gql(`mutation($a: Map, $d: String) { runPluginTask(plugin_id: "${PLUGIN}", task_name: "${TASKS[key]}", args_map: $a, description: $d) }`,
    { a: args || null, d: 'Lounge: ' + TASKS[key] });

interface Job { id: string; status: string; description: string; progress: number | null }
interface TitleItem { id: string; kind: 'rewrite' | 'untitled'; old: string; new: string; folder?: string; tags: { id: string; name: string }[] }
interface IntroGroup {
  studio_id: string; studio_name: string; shared?: boolean; studios?: string[]; seconds: number; checked: number;
  scenes: { id: string; title: string; has_intro: boolean }[]; sample_id: string;
}
interface State {
  titles: TitleItem[];
  applied: { id: string; old: string; new: string; time: number }[];
  intros: { studios: IntroGroup[]; applied: Record<string, { studio_name: string; seconds: number; scene_ids: string[] }>; none: string[]; single: string[]; checked_at?: number };
  settings: AiSettings;
}
type Note = { kind: 'info' | 'error'; text: string } | null;

export function TidyPage() {
  L().store.useStore(); // family mode may be switched while this is open
  const { Link } = L().nav;
  const { Icon } = L().components;
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [note, setNote] = useState<Note>(null);
  const reload = async () => {
    try { setState(await op({ mode: 'state' })); setError(null); } catch (e: any) { setError(e.message); }
  };
  useEffect(() => { reload(); }, []);
  useEffect(() => {
    let live = true, n = 0, wasRunning = false;
    const tick = async () => {
      try {
        const q: Job[] = (await gql('{ jobQueue { id status description progress } }')).jobQueue || [];
        if (!live) return;
        const mine = q.filter(j => j.description.includes('Lounge: '));
        if ((wasRunning && !mine.length) || (mine.length && n % 3 === 0)) reload();
        wasRunning = mine.length > 0;
        n++;
        setJobs(q);
      } catch { /* keep polling */ }
    };
    tick();
    const t = setInterval(tick, 3000);
    return () => { live = false; clearInterval(t); };
  }, []);
  const jobFor = (key: TaskKey) => jobs.find(j => j.description.endsWith('Lounge: ' + TASKS[key]));
  const start = (key: TaskKey, args?: Record<string, unknown>) => async () => {
    try { await runTask(key, args); setNote({ kind: 'info', text: `${say(TASKS[key])} has started. Suggestions appear here as they’re found.` }); }
    catch (e: any) { setNote({ kind: 'error', text: 'Couldn’t start: ' + e.message }); }
  };
  const generating = jobs.filter(j => /generat/i.test(j.description)).length;
  return (
    <div className="lg-pp lg-tidy">
      <header className="lg-pp-head">
        <h1 className="lg-pp-title">Tidy up</h1>
        <div className="lg-pp-controls">
          <Link to="/lounge/settings/tidy" className="lg-tool" aria-label="Tidy up settings" title="Tidy up settings" data-nav=""><Icon name="gear" /></Link>
        </div>
      </header>
      <p className="lg-tidy-lead">
        {say('Your local AI models suggest clearer titles, and intros are found by comparing scenes. Nothing changes until you save it here, and every change can be undone.')}
      </p>
      {note ? <p className={'lg-tidy-note' + (note.kind === 'error' ? ' is-error' : '')} role="status" onClick={() => setNote(null)}>{note.text}</p> : null}
      {error ? <p className="lg-error">Tidy up couldn’t load: {error}</p> : null}
      {!state && !error ? <div className="lg-pp-loading" aria-busy="true" /> : null}
      {state ? (
        <>
          <TitlesSection state={state} reload={reload} jobFor={jobFor} start={start} setNote={setNote} />
          <IntrosSection state={state} reload={reload} jobFor={jobFor} start={start} setNote={setNote} generating={generating} />
          {L().store.familyMode() ? null : <DarkSection state={state} reload={reload} jobFor={jobFor} start={start} setNote={setNote} />}
        </>
      ) : null}
    </div>
  );
}

function JobLine({ job }: { job?: Job }) {
  if (!job) return null;
  return (
    <p className="lg-job"><span className="lg-job-dot" aria-hidden="true" />
      {job.status === 'READY' ? 'Waiting for other Stash tasks to finish' : 'Working' + (job.progress != null ? `, ${Math.round(job.progress * 100)}% done` : '')}
    </p>
  );
}

interface SectionProps {
  state: State; reload: () => Promise<void>; jobFor: (k: TaskKey) => Job | undefined;
  start: (k: TaskKey, args?: Record<string, unknown>) => () => void; setNote: (n: Note) => void;
}

function TitlesSection({ state, reload, jobFor, start, setNote }: SectionProps) {
  const { Link } = L().nav;
  const items: TitleItem[] = state.titles;
  const ids = items.map(i => i.id);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!ids.length) return;
    L().api.q.scenes({ per_page: ids.length }, null, ids)
      .then((r: any) => setThumbs(Object.fromEntries(r.items.map((x: any) => [x.id, x.paths.screenshot]))))
      .catch(() => {});
  }, [ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [tagsOff, setTagsOff] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const chosen = items.filter(i => !off[i.id]);
  const titleOf = (i: TitleItem) => edits[i.id] ?? i.new;
  const save = async () => {
    setBusy(true);
    try {
      const r = await op({
        mode: 'apply_titles',
        items: chosen.map(i => ({ id: i.id, title: titleOf(i).trim(), tags: (i.tags || []).map(t => t.id).filter(t => !(tagsOff[i.id] || []).includes(t)) })),
      });
      setNote({ kind: 'info', text: `Saved ${r.saved} ${r.saved === 1 ? 'title' : 'titles'}.` });
      setEdits({});
      await reload();
    } catch (e: any) { setNote({ kind: 'error', text: 'Couldn’t save: ' + e.message }); }
    setBusy(false);
  };
  const discard = async () => {
    setBusy(true);
    try { await op({ mode: 'dismiss_titles', ids: chosen.map(i => i.id) }); await reload(); }
    catch (e: any) { setNote({ kind: 'error', text: 'Couldn’t discard: ' + e.message }); }
    setBusy(false);
  };
  const undo = async (id: string) => {
    try { await op({ mode: 'undo_title', id }); await reload(); }
    catch (e: any) { setNote({ kind: 'error', text: 'Couldn’t undo: ' + e.message }); }
  };
  const row = (i: TitleItem) => {
    const ticked = !off[i.id];
    return (
      <li key={i.id} className={'lg-tidy-row' + (ticked ? '' : ' is-off')}>
        <button type="button" role="checkbox" aria-checked={ticked} className={'lg-check' + (ticked ? ' is-on' : '')}
          aria-label={(ticked ? 'Don’t save ' : 'Save ') + 'this title'} data-nav="" onClick={() => setOff({ ...off, [i.id]: ticked })}>
          {ticked ? '✓' : ''}
        </button>
        <Link to={'/scenes/' + i.id} className="lg-tidy-thumb" aria-label={say('Open scene')}>
          {thumbs[i.id] ? <img src={thumbs[i.id]} alt="" loading="lazy" /> : null}
        </Link>
        <div className="lg-tidy-main">
          <p className="lg-tidy-old">{i.kind === 'untitled' ? `File ${i.old}${i.folder ? ' in ' + i.folder : ''}` : 'Was: ' + i.old}</p>
          <input className="lg-input lg-tidy-input" value={titleOf(i)} aria-label="New title" data-nav=""
            onChange={e => setEdits({ ...edits, [i.id]: e.target.value })} />
          {(i.tags || []).length ? (
            <div className="lg-tidy-tags">
              <span className="lg-hint">Add tags:</span>
              {i.tags.map(t => {
                const on = !(tagsOff[i.id] || []).includes(t.id);
                return (
                  <button key={t.id} type="button" className={'lg-chip lg-chip-small' + (on ? ' is-on' : '')} aria-pressed={on}
                    onClick={() => setTagsOff({ ...tagsOff, [i.id]: on ? [...(tagsOff[i.id] || []), t.id] : (tagsOff[i.id] || []).filter(x => x !== t.id) })}>
                    {t.name}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </li>
    );
  };
  const rewrites = items.filter(i => i.kind === 'rewrite');
  const untitled = items.filter(i => i.kind === 'untitled');
  const titleJob = jobFor('titles'), untitledJob = jobFor('untitled');
  return (
    <section className="lg-tidy-section">
      <header className="lg-tidy-head">
        <div>
          <h2 className="lg-row-title">Titles</h2>
          <p className="lg-row-note">Rewrites messy titles with {modelLabel(state.settings.titleModel)}{say(', and titles untitled scenes from their pictures with ')}{modelLabel(state.settings.visionModel)}.</p>
        </div>
        <div className="lg-actions">
          <button type="button" className="lg-btn" disabled={!!titleJob} data-nav="" onClick={start('titles')}>Improve titles</button>
          <button type="button" className="lg-btn" disabled={!!untitledJob} data-nav="" onClick={start('untitled')}>{say('Title untitled scenes')}</button>
        </div>
      </header>
      <JobLine job={titleJob || untitledJob} />
      {items.length ? (
        <>
          {rewrites.length ? <div><h3 className="lg-tidy-sub">Better titles ({rewrites.length})</h3><ul className="lg-tidy-list">{rewrites.map(row)}</ul></div> : null}
          {untitled.length ? <div><h3 className="lg-tidy-sub">{say('Titles for untitled scenes (')}{untitled.length})</h3><ul className="lg-tidy-list">{untitled.map(row)}</ul></div> : null}
          <div className="lg-tidy-bar">
            <button type="button" className="lg-link-btn" onClick={() => setOff({})}>Select all</button>
            <button type="button" className="lg-link-btn" onClick={() => setOff(Object.fromEntries(items.map(i => [i.id, true])))}>Select none</button>
            <span className="lg-tidy-spacer" />
            <button type="button" className="lg-btn" disabled={busy || !chosen.length} data-nav="" onClick={discard}>Discard {chosen.length}</button>
            <button type="button" className="lg-btn lg-btn-primary" disabled={busy || !chosen.length} data-nav="" onClick={save}>
              Save {chosen.length} {chosen.length === 1 ? 'title' : 'titles'}
            </button>
          </div>
        </>
      ) : (
        <p className="lg-tidy-empty">{titleJob || untitledJob ? 'Suggestions will appear here as they’re found.' : 'No suggestions waiting. Start one of the jobs above.'}</p>
      )}
      {state.applied.length ? (
        <details className="lg-tidy-history">
          <summary>Recently changed ({state.applied.length})</summary>
          <ul>
            {state.applied.map(a => (
              <li key={a.id + '-' + a.time}>
                <span className="lg-tidy-change"><span className="lg-tidy-was">{a.old || 'untitled'}</span> became <Link to={'/scenes/' + a.id}>{a.new}</Link></span>
                <span className="lg-hint">{L().format.agoText(a.time)}</span>
                <button type="button" className="lg-link-btn" onClick={() => undo(a.id)}>Undo</button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function IntroCard({ group, onApply, onDismiss }: { group: IntroGroup; onApply: (g: IntroGroup, s: number, ids: string[]) => void; onDismiss: (g: IntroGroup) => void }) {
  const [seconds, setSeconds] = useState(group.seconds);
  const [ticked, setTicked] = useState<Record<string, boolean>>(() => Object.fromEntries(group.scenes.map(x => [x.id, x.has_intro])));
  const video = useRef<HTMLVideoElement>(null);
  const { Icon } = L().components;
  const play = (from: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = from;
    v.play().catch(() => {});
  };
  const ids = group.scenes.filter(x => ticked[x.id]).map(x => x.id);
  return (
    <article className="lg-intro">
      <div className="lg-intro-video"><video ref={video} src={'/scene/' + group.sample_id + '/stream'} controls preload="metadata" playsInline /></div>
      <div className="lg-intro-body">
        <h3 className="lg-intro-name">{group.studio_name}</h3>
        {group.shared
          ? <p className="lg-hint">The same opening appears across studios, like a site’s bumper on every upload. From: {(group.studios || []).join(', ')}.</p>
          : <p className="lg-hint">Found in {group.scenes.filter(x => x.has_intro).length} of {group.checked} scenes.</p>}
        {group.shared ? <p className="lg-hint">{say('Scenes that already skip a longer studio intro keep the longer one.')}</p> : null}
        <label className="lg-intro-len">
          <span>Intro length</span>
          <input className="lg-input" type="number" min={0} max={120} step={0.5} value={seconds}
            onChange={e => setSeconds(Math.max(0, Number(e.target.value) || 0))} />
          <span>seconds</span>
        </label>
        <div className="lg-actions">
          <button type="button" className="lg-btn" onClick={() => play(0)}><Icon name="play" />Watch the intro</button>
          <button type="button" className="lg-btn" onClick={() => play(seconds)}><Icon name="play" />Watch from the new start</button>
        </div>
        <details className="lg-intro-scenes">
          <summary>Scenes ({ids.length} of {group.scenes.length} selected)</summary>
          <ul>
            {group.scenes.map(x => (
              <li key={x.id}>
                <label>
                  <input type="checkbox" checked={!!ticked[x.id]} onChange={e => setTicked({ ...ticked, [x.id]: e.target.checked })} />
                  <span>{x.title}</span>
                  {x.has_intro ? null : <span className="lg-hint"> (no intro found)</span>}
                </label>
              </li>
            ))}
          </ul>
        </details>
        <div className="lg-actions">
          <button type="button" className="lg-btn lg-btn-primary" disabled={!ids.length || !seconds} onClick={() => onApply(group, seconds, ids)}>
            Skip {seconds} s on {ids.length} {ids.length === 1 ? 'scene' : 'scenes'}
          </button>
          <button type="button" className="lg-btn" onClick={() => onDismiss(group)}>Not an intro</button>
        </div>
      </div>
    </article>
  );
}

function IntrosSection({ state, reload, jobFor, start, setNote, generating }: SectionProps & { generating: number }) {
  const store = L().store;
  const intros = state.intros || { studios: [], applied: {}, none: [], single: [] };
  const applied = Object.entries(intros.applied || {});
  const job = jobFor('intros');
  const apply = async (g: IntroGroup, seconds: number, ids: string[]) => {
    try {
      await op({ mode: 'apply_intros', items: [{ studio_id: g.studio_id, studio_name: g.studio_name, seconds, scene_ids: ids, shared: !!g.shared }] });
      // Remember real studios' intros in Lounge so scenes added later skip them too.
      if (!g.shared) store.setData({ introByStudio: { ...store.getState().data.introByStudio, [g.studio_id]: seconds } });
      setNote({ kind: 'info', text: `${g.studio_name}: the intro will be skipped. New previews are being made without it.` });
      await reload();
    } catch (e: any) { setNote({ kind: 'error', text: 'Couldn’t save: ' + e.message }); }
  };
  const dismiss = async (g: IntroGroup) => {
    try { await op({ mode: 'dismiss_intro', studio_id: g.studio_id }); await reload(); }
    catch (e: any) { setNote({ kind: 'error', text: e.message }); }
  };
  const clear = async (id: string, name: string) => {
    try {
      await op({ mode: 'clear_intro', studio_id: id });
      const map = { ...store.getState().data.introByStudio };
      delete map[id];
      store.setData({ introByStudio: map });
      setNote({ kind: 'info', text: `${name}: the intro is no longer skipped. Previews are being made again.` });
      await reload();
    } catch (e: any) { setNote({ kind: 'error', text: e.message }); }
  };
  return (
    <section className="lg-tidy-section">
      <header className="lg-tidy-head">
        <div>
          <h2 className="lg-row-title">Intros</h2>
          <p className="lg-row-note">{say('Compares the opening seconds of each studio’s scenes, and across studios. Approved intros are skipped whenever a scene plays, and previews are remade without them. Files aren’t changed.')}</p>
        </div>
        <div className="lg-actions">
          <button type="button" className="lg-btn" disabled={!!job} data-nav="" onClick={start('intros')}>Find intros</button>
        </div>
      </header>
      <JobLine job={job} />
      {generating ? <p className="lg-job"><span className="lg-job-dot" aria-hidden="true" />Making new previews ({generating} {generating === 1 ? 'job' : 'jobs'} in Stash’s queue)</p> : null}
      {intros.studios.length
        ? <div className="lg-intro-list">{intros.studios.map(g => <IntroCard key={g.studio_id} group={g} onApply={apply} onDismiss={dismiss} />)}</div>
        : <p className="lg-tidy-empty">{job ? 'Results will appear here when the comparison finishes.'
          : intros.checked_at ? `No new intros to review. Last checked ${L().format.agoText(intros.checked_at)}.` : 'Not checked yet. Start “Find intros” above.'}</p>}
      {intros.checked_at && (intros.none.length || intros.single.length) ? (
        <p className="lg-hint">{intros.none.length} studios had no shared intro. {intros.single.length} {say('studios have only one scene, so there was nothing to compare.')}</p>
      ) : null}
      {applied.length ? (
        <details className="lg-tidy-history" open>
          <summary>Skipping now ({applied.length})</summary>
          <ul>
            {applied.map(([id, a]) => (
              <li key={id}>
                <span className="lg-tidy-change">{a.studio_name}: {a.seconds} s on {a.scene_ids.length} {say(a.scene_ids.length === 1 ? 'scene' : 'scenes')}</span>
                <button type="button" className="lg-link-btn" onClick={() => clear(id, a.studio_name)}>Stop skipping</button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

// After dark: hottest frames, full-body frames and explicit titles for Lounge's After dark mode.
// Results are shown here only while After dark is on (they're explicit).
interface DarkCounts { frames: number; titles: number; bodies: number; noBody: number }
function DarkSection({ jobFor, start, setNote }: SectionProps) {
  const job = jobFor('dark');
  const [data, setData] = useState<{ scenes: Record<string, { v?: number; h?: number; t?: string }>; counts: DarkCounts } | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const on = !!L().store.effective().afterDark;
  useEffect(() => {
    op({ mode: 'dark_data' }).then(setData).catch(() => {});
    gql('{ findScenes { count } }').then((d: any) => setTotal(d.findScenes.count)).catch(() => {});
  }, [!!job]);
  const c = data?.counts;
  const latest = data ? Object.entries(data.scenes).filter(([, e]) => e.v).sort((a, b) => (b[1].v || 0) - (a[1].v || 0)).slice(0, 12) : [];
  const redo = () => {
    if (window.confirm('Redo After dark for every scene and performer? This replaces what’s there and takes a while.')) start('dark', { redo: true })();
  };
  return (
    <section className="lg-tidy-section">
      <header className="lg-tidy-head">
        <div>
          <h2 className="lg-row-title">After dark</h2>
          <p className="lg-row-note">{say('Your vision model finds each scene’s standout frame and each performer’s best full-body frame, and your text model writes After dark titles and descriptions. They show only in Lounge’s After dark mode (Shift+D), on devices where it’s on. Nothing in Stash changes. It looks at what’s new each time, so run it again after adding scenes.')}</p>
        </div>
        <div className="lg-actions">
          <button type="button" className="lg-btn lg-btn-primary" disabled={!!job} data-nav="" onClick={start('dark')}>Scan what’s new</button>
          <button type="button" className="lg-btn" disabled={!!job} data-nav="" onClick={redo}>Redo everything</button>
        </div>
      </header>
      <JobLine job={job} />
      {c ? (
        <p className="lg-hint">
          {c.frames}{total != null ? ` of ${total}` : ''} scenes have a standout frame, {c.titles} have After dark titles.{' '}
          {c.bodies} performers have a full-body frame{c.noBody ? `; for ${c.noBody} none was good enough` : ''}.
        </p>
      ) : null}
      {on && latest.length ? (
        <div className="lg-dark-grid">
          {latest.map(([id, e]) => (
            <figure key={id}>
              <img src={`/plugin/lounge-tidy/assets/frames/s${id}.jpg?v=${e.v}`} alt="" loading="lazy" />
              <figcaption>{e.t || 'No title yet'}<small>Heat {e.h ?? '?'}/10</small></figcaption>
            </figure>
          ))}
        </div>
      ) : latest.length ? <p className="lg-hint">Switch After dark on (Shift+D) to see the latest results here.</p> : null}
    </section>
  );
}

// Lounge settings section: where Tidy's models are configured, and a way in.
interface AiSettings { aiServer?: string; aiUrl?: string; aiKey?: string; titleModel?: string; visionModel?: string; ollamaUrl?: string }
interface AiModel { name: string; vision: boolean | null; size: number | null }
type Check = { ok: true; server: string; url: string; models: AiModel[]; auto?: { text?: string | null; vision?: string | null } } | { ok: false; error: string };

const modelLabel = (m?: string) => (m ? m.split('/').pop()! : 'your best installed model');

// Where Tidy finds its AI: Ollama or another OpenAI-compatible server you run, here or on another computer.
// Shown in Lounge's settings, at /lounge/settings/tidy.
export function TidySettings() {
  const { Link } = L().nav;
  const { Choice } = L().components;
  const shell = L().useShell();
  const [cfg, setCfg] = useState<AiSettings | null>(null);
  const [saved, setSaved] = useState<AiSettings>({});
  const [check, setCheck] = useState<Check | null>(null);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    gql(`{ configuration { plugins(include: ["${PLUGIN}"]) } }`).then((d: any) => {
      const c: AiSettings = (d.configuration.plugins || {})[PLUGIN] || {};
      const now = { ...c, aiUrl: c.aiUrl || c.ollamaUrl || '' };
      setCfg(now);
      setSaved(now);
      test(now);
    }).catch(e => setMsg(e.message));
  }, []);
  if (!cfg) return <p className="lg-hint">{msg || 'Loading…'}</p>;
  const set = (patch: AiSettings) => { setCfg({ ...cfg, ...patch }); setMsg(null); };
  const server = cfg.aiServer || 'ollama';
  const family = L().store.familyMode();
  async function test(c = cfg!) {
    setTesting(true);
    try { setCheck(await op({ mode: 'check', server: c.aiServer || 'ollama', url: c.aiUrl || '', key: c.aiKey || '', family: L().store.familyMode() })); }
    catch (e: any) { setCheck({ ok: false, error: e.message }); }
    setTesting(false);
  }
  const save = async () => {
    const d: any = await gql(`{ configuration { plugins(include: ["${PLUGIN}"]) } }`);
    const all = { ...((d.configuration.plugins || {})[PLUGIN] || {}), ...cfg };
    delete all.ollamaUrl;
    await gql('mutation($id: ID!, $m: Map!) { configurePlugin(plugin_id: $id, input: $m) }', { id: PLUGIN, m: all });
    setSaved(cfg);
    setMsg('Saved.');
  };
  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved);
  const models = check && check.ok ? check.models : [];
  const auto = (kind: 'text' | 'vision') => {
    const using = check && check.ok && check.auto ? check.auto[kind] : null;
    return using ? `Automatic (using ${using.split('/').pop()})` : 'Automatic (best installed)';
  };
  const picker = (key: 'titleModel' | 'visionModel', kind: 'text' | 'vision') => {
    const list = kind === 'vision' ? models.filter(m => m.vision !== false) : models;
    const value = cfg[key] || '';
    if (!models.length) {
      return <input className="lg-input" value={value} placeholder="Automatic" spellCheck={false} onChange={e => set({ [key]: e.target.value })} />;
    }
    return (
      <select className="lg-input" value={value} onChange={e => set({ [key]: e.target.value })}>
        <option value="">{auto(kind)}</option>
        {value && !list.some(m => m.name === value) ? <option value={value}>{value} (not found)</option> : null}
        {list.map(m => <option key={m.name} value={m.name}>{m.name}{m.size ? ` · ${m.size} GB` : ''}{kind === 'text' && m.vision ? ' · sees pictures' : ''}</option>)}
      </select>
    );
  };
  return (
    <div className="lg-tidy-settings">
      <p className="lg-hint">Tidy up uses AI models running on your own hardware: on the Stash computer or another one on your network. Nothing is sent anywhere else. <Link to="/lounge/settings/hardware" className="lg-link-btn" onClick={(e: any) => { if (document.querySelector('.lg-drawer')) { e.preventDefault(); shell.openSettings('hardware'); } }}>What hardware do I need?</Link></p>
      <Choice label="AI server" value={server} onChange={(v: string) => { set({ aiServer: v }); setCheck(null); }}
        options={[{ value: 'ollama', label: 'Ollama' }, { value: 'openai', label: 'OpenAI-compatible' }]}
        hint={server === 'ollama' ? 'The easiest way to run models at home: ollama.com.' : 'LM Studio, llama.cpp server, KoboldCpp, vLLM or text-generation-webui, with its OpenAI-compatible API switched on.'} />
      <div className="lg-set-field">
        <div className="lg-field-label">Address</div>
        <div className="lg-tidy-addr">
          <input className="lg-input" value={cfg.aiUrl || ''} spellCheck={false} placeholder="Automatic (looks on this computer and the Docker host)"
            onChange={e => set({ aiUrl: e.target.value })} />
          <button type="button" className="lg-btn" disabled={testing} onClick={() => test()}>{testing ? 'Testing…' : 'Test'}</button>
        </div>
        <p className="lg-hint">{server === 'ollama' ? 'For example http://192.168.1.20:11434 for Ollama on another computer (start it with OLLAMA_HOST=0.0.0.0 so it accepts connections).' : 'For example http://192.168.1.20:1234 (LM Studio) or http://192.168.1.20:8080 (llama.cpp).'}</p>
        {check ? (check.ok
          ? <p className="lg-ok">Connected to {check.url}. {models.length ? `${models.length} models, ${models.filter(m => m.vision).length} of them can see pictures.` : 'No models installed yet.'}</p>
          : <p className="lg-error">{check.error}</p>) : null}
      </div>
      {server === 'openai' ? (
        <div className="lg-set-field">
          <div className="lg-field-label">API key</div>
          <input className="lg-input" type="password" value={cfg.aiKey || ''} autoComplete="off" placeholder="Only if your server asks for one" onChange={e => set({ aiKey: e.target.value })} />
        </div>
      ) : null}
      <div className="lg-set-field">
        <div className="lg-field-label">Text model</div>
        {picker('titleModel', 'text')}
        <p className="lg-hint">{family ? 'Tidies messy titles.' : 'Writes titles, and After dark’s titles and descriptions. Uncensored models work best: ordinary ones often refuse adult content.'}</p>
      </div>
      <div className="lg-set-field">
        <div className="lg-field-label">Vision model</div>
        {picker('visionModel', 'vision')}
        <p className="lg-hint">{family ? 'Looks at pictures, to title untitled videos.' : 'Looks at pictures: titles for untitled scenes, and After dark’s standout frames and full-body pictures.'} Must be a model that can see images.</p>
      </div>
      <div className="lg-actions">
        <button type="button" className="lg-btn lg-btn-primary" disabled={!dirty} onClick={() => save().catch(e => setMsg(e.message))}>Save</button>
        <Link to="/lounge/tidy" className="lg-link-btn">Open Tidy up</Link>
        {msg ? <span className="lg-hint" role="status">{msg}</span> : null}
      </div>
    </div>
  );
}

// Features & hardware: what Lounge can do, what each part needs, and what's ready on this server.
// Checks what's installed (Lounge Tidy, its AI server and models, the After dark scan, other plugins,
// Lounge Voice) so people can see at a glance what they have and what they're missing.
import { say } from '../lib/say';
import { gql } from '../api/gql';
import { hasPhotoSearch } from '../lib/photoSearch';
import { React, useEffect, useState } from '../react';
import { useStore } from './store';

interface AiModel { name: string; vision: boolean | null }
interface Found {
  tidy: 'missing' | 'off' | 'on';
  ai?: { ok: boolean; url?: string; error?: string; text: number; vision: number };
  dark?: { frames: number; titles: number; bodies: number; scenes: number };
  toolkit: boolean;
  photos: boolean;
  voice: boolean;
}

type Level = 'ready' | 'partial' | 'needs' | 'soon' | 'checking';
interface Feature { id: string; name: string; what: string; needs: string; level: Level; state: string; go?: string; howto?: React.ReactNode }

const tidyOp = (args: Record<string, unknown>) =>
  gql('mutation($a: Map) { runPluginOperation(plugin_id: "lounge-tidy", args: $a) }', { a: args }).then((d: any) => d.runPluginOperation);

// Reports twice: what's installed straight away, then the answers that take longer (is the AI server there?).
async function look(report: (f: Found) => void): Promise<void> {
  const plugins: { id: string; enabled: boolean }[] = (await gql('{ plugins { id enabled } }').catch(() => ({ plugins: [] }))).plugins || [];
  const has = (id: string) => plugins.find(p => p.id === id);
  const t = has('lounge-tidy');
  const found: Found = {
    tidy: !t ? 'missing' : t.enabled ? 'on' : 'off',
    toolkit: !!has('PerformersToolkit')?.enabled,
    photos: hasPhotoSearch() || !!plugins.find(p => /image.?search/i.test(p.id) && p.enabled),
    voice: false,
  };
  const voice = fetch('/lounge-voice/health', { credentials: 'same-origin' }).then(r => r.ok && r.json()).then(j => !!(j && j.ok)).catch(() => false);
  report({ ...found });
  if (found.tidy === 'on') {
    const cfg = ((await gql('{ configuration { plugins(include: ["lounge-tidy"]) } }')).configuration.plugins || {})['lounge-tidy'] || {};
    const [check, dark, count] = await Promise.all([
      tidyOp({ mode: 'check', server: cfg.aiServer || 'ollama', url: cfg.aiUrl || cfg.ollamaUrl || '', key: cfg.aiKey || '' }).catch((e: any) => ({ ok: false, error: e.message })),
      tidyOp({ mode: 'dark_data' }).catch(() => null),
      gql('{ findScenes(filter: { per_page: 1 }) { count } }').then((d: any) => d.findScenes.count).catch(() => 0),
    ]);
    const models: AiModel[] = check.models || [];
    found.ai = { ok: !!check.ok, url: check.url, error: check.error, text: models.length, vision: models.filter(m => m.vision !== false).length };
    if (dark) found.dark = { ...dark.counts, scenes: count };
  }
  found.voice = await voice;
  report(found);
}

function features(f: Found): Feature[] {
  const tidyMissing = f.tidy === 'missing' ? 'Install Lounge Tidy from the same plugin source as Lounge.' : f.tidy === 'off' ? 'Switch Lounge Tidy on under Settings, Plugins.' : null;
  const ai = f.ai;
  const aiProblem = tidyMissing || (ai && !ai.ok ? 'Tidy can’t reach an AI server. Set one up and enter its address in Tidy up’s settings.' : null);
  const textOk = !aiProblem && !!ai && ai.text > 0;
  const visionOk = !aiProblem && !!ai && ai.vision > 0;
  const dark = f.dark;
  const waiting = f.tidy === 'on' && !ai; // the AI server hasn't answered yet
  const list: Feature[] = [
    {
      id: 'browse', name: 'Lounge', level: 'ready', state: 'Ready',
      what: 'The home page, Performers and Categories pages, profiles, the full-screen player, Ambient mode, the TV layout and the matching look for all of Stash.',
      needs: 'Nothing extra. Runs in the browser, on any computer that runs Stash.',
    },
    {
      id: 'intros', name: 'Skip studio intros', go: f.tidy === 'on' ? 'tidy' : undefined,
      level: tidyMissing ? 'needs' : 'ready', state: tidyMissing ? 'Needs Lounge Tidy' : 'Ready',
      what: 'Finds the intro each studio puts at the start of its scenes, skips it when you play, and leaves it out of previews.',
      needs: 'Lounge Tidy. No AI: it compares frames with ffmpeg, which Stash already has.', howto: tidyMissing,
    },
    {
      id: 'titles', name: 'Better titles', go: f.tidy === 'on' ? 'tidy' : undefined,
      level: textOk ? 'ready' : 'needs', state: textOk ? 'Ready' : tidyMissing ? 'Needs Lounge Tidy' : aiProblem ? 'Needs an AI server' : 'Needs a text model',
      what: 'Suggests clean titles for scenes with messy ones (shouting, emoji, site names, keyword lists). You approve each one.',
      needs: 'Lounge Tidy and a text model on an AI server you run. A small model on the CPU works overnight; a graphics card makes it quick.',
      howto: tidyMissing || aiProblem || (!textOk ? 'Install a text model on your AI server (see “What hardware do I need?” below).' : null),
    },
    {
      id: 'untitled', name: 'Titles for untitled scenes', go: f.tidy === 'on' ? 'tidy' : undefined,
      level: visionOk ? 'ready' : 'needs', state: visionOk ? 'Ready' : tidyMissing ? 'Needs Lounge Tidy' : aiProblem ? 'Needs an AI server' : 'Needs a vision model',
      what: 'Looks at scenes without a title and suggests one, plus tags, from what’s in them.',
      needs: 'A vision model (one that can see pictures). Best on a graphics card with 8 GB or more.',
      howto: tidyMissing || aiProblem || (!visionOk ? 'Install a vision model on your AI server.' : null),
    },
    {
      id: 'afterdark', name: 'After dark', go: 'look',
      level: dark && dark.frames ? (dark.frames >= dark.scenes * 0.9 ? 'ready' : 'partial') : 'partial',
      state: dark && dark.frames ? `Scanned ${dark.frames} of ${dark.scenes} scenes` : visionOk ? 'Theme ready; scan not run yet' : 'Theme only',
      what: 'An adults-only view of your own library (Shift+D), on this device. Pictures are frames picked from your videos; titles and descriptions are written by your AI model.',
      needs: 'The look works anywhere. The frames, titles and pictures come from Lounge Tidy’s After dark scan, which needs a vision model and a text model; a graphics card with 8 GB or more is strongly recommended.',
      howto: dark && dark.frames ? null : visionOk ? 'Run the After dark scan on the Tidy up page.' : tidyMissing || aiProblem || 'Install a vision model and a text model, then run the After dark scan on the Tidy up page.',
    },
    {
      id: 'fullbody', name: 'Full-body pictures', go: 'pages',
      level: f.toolkit || (dark && dark.bodies) ? 'ready' : 'needs',
      state: f.toolkit ? 'Ready (Performers Toolkit)' : dark && dark.bodies ? 'Ready in After dark' : 'Needs a picture source',
      what: 'A second, full-body picture for performers that fades in on hover or takes turns on the Performers page.',
      needs: 'The Performers Toolkit plugin (you choose the pictures), or Lounge Tidy’s After dark scan (found automatically, shown in After dark).',
      howto: f.toolkit || (dark && dark.bodies) ? null : 'Install Performers Toolkit from the Community plugin source, or run the After dark scan.',
    },
    {
      id: 'photos', name: 'Find performer photos',
      level: f.photos ? 'ready' : 'needs', state: f.photos ? 'Ready' : 'Needs Performer Image Search',
      what: 'A “Find a photo” button on performers without a picture.',
      needs: 'The Performer Image Search plugin.', howto: f.photos ? null : 'Install Performer Image Search from the Community plugin source.',
    },
    {
      id: 'voice', name: 'Voice companion', go: f.voice ? 'companion' : undefined,
      level: f.voice ? 'ready' : 'soon', state: f.voice ? 'Lounge Voice found' : 'Coming in a later release',
      what: 'Someone to talk to while you browse: hold V and talk, she sees what’s on screen, answers out loud and can play things for you.',
      needs: 'Lounge Voice, a small server you run with Docker, plus an AI server. Best with a graphics card (12 GB or more for everything on one card); a CPU-only mode is planned.',
    },
  ];
  return list.map(x => (waiting && ['titles', 'untitled', 'afterdark'].includes(x.id) ? { ...x, level: 'checking', state: 'Checking…', howto: null } : x));
}

const LEVEL_LABEL: Record<Level, string> = { ready: 'Ready', partial: 'Partly ready', needs: 'Needs setup', soon: 'Coming soon', checking: 'Checking' };

const ADULT = ['afterdark', 'fullbody', 'voice']; // not offered in family mode

export function Features({ onGo }: { onGo: (tab: string) => void }) {
  const { family } = useStore();
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const refresh = () => {
    setBusy(true);
    look(setFound).catch(e => setError(e.message)).finally(() => setBusy(false));
  };
  useEffect(refresh, []);
  return (
    <section className="lg-set-group" id="lg-set-features">
      <p className="lg-hint">Lounge itself needs nothing extra. Some features use AI models running on your own hardware; here’s what each needs and what’s ready on this server.</p>
      {error ? <p className="lg-error">{error}</p> : null}
      {found ? (
        <ul className="lg-feats">
          {features(found).filter(x => !family || !ADULT.includes(x.id)).map(x => (
            <li key={x.id} className={'lg-feat is-' + x.level}>
              <div className="lg-feat-head">
                <strong>{say(x.name)}</strong>
                <span className="lg-feat-state" title={LEVEL_LABEL[x.level]}>{say(x.state)}</span>
              </div>
              <p>{say(x.what)}</p>
              {x.level === 'ready' ? null : <p className="lg-feat-needs"><span>Needs:</span> {say(x.needs)}</p>}
              {x.howto ? <p className="lg-feat-howto">{say(x.howto)}{x.go ? <> <button type="button" className="lg-link-btn" data-nav="" onClick={() => onGo(x.go!)}>Open settings</button></> : null}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <button type="button" className="lg-link-btn" data-nav="" disabled={busy} onClick={refresh}>{busy ? 'Checking…' : 'Check again'}</button>
      <Hardware />
    </section>
  );
}

// Plain-language hardware guide. Times are from a mid-range 16 GB graphics card; slower cards and CPUs take longer.
export function Hardware() {
  const { family } = useStore();
  return (
    <details className="lg-hw" id="lg-set-hardware">
      <summary>What hardware do I need?</summary>
      <p>{family ? 'Lounge and intro skipping' : 'Lounge, intro skipping and the After dark look'} run on any Stash computer. Only the AI features need more, and they can run on <em>another</em> computer, such as a gaming PC, while Stash stays where it is.</p>
      <div className="lg-hw-table" role="table" aria-label="Hardware for each feature">
        <div role="row" className="lg-hw-headrow"><span role="columnheader">Feature</span><span role="columnheader">Works with</span><span role="columnheader">Comfortable with</span></div>
        <div role="row"><span role="cell">Better titles</span><span role="cell">Any computer with 8 GB of memory, no graphics card, a small (3 to 4B) text model. Slow; leave it overnight.</span><span role="cell">A graphics card with 8 GB and a 7 to 12B model: a few seconds per batch.</span></div>
        <div role="row"><span role="cell">{family ? 'Untitled videos' : 'Untitled scenes, After dark frames and full-body pictures'}</span><span role="cell">{say('A graphics card with 6 GB and a small (4B) vision model. On the CPU alone it takes minutes per scene.')}</span><span role="cell">{say('8 to 12 GB and a 12B vision model: about 10 seconds a scene (500 scenes in under 1½ hours).')}</span></div>
        {family ? null : (<>
        <div role="row"><span role="cell">After dark titles</span><span role="cell">Same as better titles.</span><span role="cell">12 to 16 GB for a 27 to 31B model: the best writing.</span></div>
        <div role="row"><span role="cell">Voice companion (later release)</span><span role="cell">A graphics card with 6 to 8 GB and a small model; a CPU-only mode is planned.</span><span role="cell">12 to 16 GB: a 12B model and an expressive voice on one card, replies in about 4 seconds.</span></div>
        </>)}
      </div>
      <h4>No graphics card, or not enough?</h4>
      <ul>
        <li><strong>Use another computer.</strong> Install Ollama or LM Studio on a gaming PC or Mac on your network and put its address in Tidy up’s settings. For Ollama, start it with <code>OLLAMA_HOST=0.0.0.0</code> so it accepts connections from the Stash machine.</li>
        <li><strong>Go small and slow.</strong> A 3 to 4B model runs on a normal CPU. Titles are fine this way; scans that look at pictures are best left running overnight.</li>
        <li><strong>Use what you already run.</strong> Besides Ollama, Tidy works with any OpenAI-compatible server: LM Studio, llama.cpp, KoboldCpp, vLLM or text-generation-webui.</li>
        <li><strong>Apple Silicon Macs</strong> run these models well: a Mac with 16 GB handles the 12B models above.</li>
      </ul>
      <h4>Which models?</h4>
      <p>{family ? null : <>Uncensored versions (look for “uncensored”, “abliterated” or “heretic” in the name) work best: ordinary models often refuse to describe adult scenes. </>}For pictures, the model must be able to see images (Gemma 3 or 4, Qwen 2.5 VL, MiniCPM-V, LLaVA). Leave the model on Automatic and Tidy picks the best one installed.</p>
    </details>
  );
}

// The About section: what Lounge is, which versions are running, where to get help, and the keyboard shortcuts.
import { say } from '../lib/say';
import { gql } from '../api/gql';
import { VERSION } from '../extension';
import { React, useEffect, useState } from '../react';
import { FORUM, REPO } from './Report';
import { useSettings, useStore } from './store';

interface Versions { stash?: string; tidy?: string }

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" data-nav="">{children}</a>
);

export function About({ onGo }: { onGo: (part: string) => void }) {
  const s = useSettings();
  const { family } = useStore();
  const [v, setV] = useState<Versions>({});
  useEffect(() => {
    gql('{ version { version } plugins { id version enabled } }').then(d => {
      const tidy = (d.plugins || []).find((p: any) => p.id === 'lounge-tidy');
      setV({ stash: d.version?.version || 'unknown', tidy: !tidy ? 'Not installed' : tidy.version + (tidy.enabled ? '' : ' (switched off)') });
    }).catch(() => setV({ stash: 'unknown', tidy: 'unknown' }));
  }, []);
  const keys: [string, [string, string][]][] = [
    ...(family ? [] : [['Anywhere', [
      ['Shift + D', 'After dark on or off'],
      ...(s.companion ? [['V (hold)', 'Talk to the companion'], ['R', 'Have her say something'], ['Shift + V', 'Let her talk on her own, or not']] as [string, string][] : []),
    ]] as [string, [string, string][]]]),
    ['Player', [
      ['Space', 'Play or pause'], ['← →', 'Back or forward'], ['↑', 'Details'], ['↓', 'Up next'], ['M', 'Sound on or off'], ['F', 'Full screen'], ['Esc', 'Close'],
    ]],
    ['Performers', [
      ['Arrows', 'Move between performers'], ['Enter', 'Open the profile'], ['Space', 'Expand the card'], ['F', 'Favourite'], ['1 to 5', 'Rate (0 clears)'], ['+ −', 'Picture size'],
    ]],
  ];
  return (
    <>
      <section className="lg-set-group lg-about" id="lg-set-about">
        <p className="lg-about-lead">
          {say('Lounge is a cinematic way to browse Stash: a home page with a rotating feature, richer Performers and Categories pages, performer profiles, a full-screen player, Ambient mode and a TV layout.')}
        </p>
        <p>
          {say(family
            ? 'The optional Lounge Tidy add-on uses AI models on your own hardware to clean up titles and finds studio intros so they can be skipped.'
            : 'The optional Lounge Tidy add-on uses AI models on your own hardware to clean up titles, finds studio intros so they can be skipped, and prepares After dark.')}{' '}
          Everything stays between your browser, your Stash and the AI server you choose.
        </p>
        <dl className="lg-about-facts">
          <div><dt>Lounge</dt><dd>{VERSION}</dd></div>
          <div><dt>Lounge Tidy</dt><dd>{v.tidy || '…'}</dd></div>
          <div><dt>Stash</dt><dd>{v.stash || '…'}</dd></div>
          <div><dt>Licence</dt><dd><Out href={REPO + '/blob/main/LICENSE'}>AGPL-3.0</Out></dd></div>
        </dl>
      </section>

      <section className="lg-set-group" id="lg-set-support">
        <h3>Support</h3>
        <ul className="lg-about-links">
          <li><Out href={FORUM}>Ask on the Stash forum</Out><span>Questions and ideas, in the Plugins section.</span></li>
          <li><Out href={REPO + '#readme'}>Guide and source code</Out><span>How to set things up, and what’s new.</span></li>
        </ul>
        <div className="lg-actions">
          <button type="button" className="lg-btn" data-nav="" onClick={() => onGo('report')}>Report a problem</button>
          <span className="lg-hint">Collects the details I need to fix it, and leaves out anything private.</span>
        </div>
        <p className="lg-hint">Built by a software developer using AI tools, with AI-generated code. Lounge is a community plugin and isn’t part of the Stash project.</p>
      </section>

      <section className="lg-set-group" id="lg-set-keys">
        <h3>Keyboard shortcuts</h3>
        <div className="lg-about-keys">
          {keys.map(([where, list]) => (
            <div key={where}>
              <h4>{say(where)}</h4>
              <dl>{list.map(([k, what]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{say(what)}</dd></div>)}</dl>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

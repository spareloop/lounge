// The first time Lounge opens: a card with the two settings that make it feel like part of Stash. Once per
// server, and only while one of them is off. Works live, so people see what each does.
import { settingsUrl } from '../logic/settingsNav';
import { Link } from '../lib/nav';
import { React, useEffect, useState } from '../react';
import { OtherThemes } from '../settings/SettingsEditor';
import { setData, setForAll, useSettings, useStore } from '../settings/store';
import { Switch } from './controls';
import { Icon } from './Icon';

export function Welcome() {
  const st = useStore();
  const s = useSettings();
  const [shown, setShown] = useState(false); // stays once shown, also when both are on
  const wanted = st.ready && !st.saveError && !st.data.welcomed && !s.tv && !(s.home && s.siteTheme);
  useEffect(() => { if (wanted) setShown(true); }, [wanted]);
  if (!shown || st.data.welcomed) return null;
  const done = () => setData({ welcomed: true });
  return (
    <aside className="lg-welcome" aria-label="Welcome to Lounge">
      <header>
        <h2>Welcome to Lounge</h2>
        <button type="button" className="lg-icon-btn" aria-label="Close" onClick={done}><Icon name="close" size={18} /></button>
      </header>
      <p>Two settings make all of Stash feel like one place.</p>
      <div className="lg-welcome-row">
        <div><strong>Open on Lounge</strong><span>Stash starts here. Its own front page stays one click away.</span></div>
        <Switch label="Open Lounge as Stash’s home page" checked={s.home} onChange={v => setForAll({ home: v })} />
      </div>
      <div className="lg-welcome-row">
        <div><strong>Match everything</strong><span>Every other Stash page gets the Lounge look.</span></div>
        <Switch label="Use the Lounge look across all of Stash" checked={s.siteTheme} onChange={v => setForAll({ siteTheme: v })} />
      </div>
      {s.siteTheme ? <OtherThemes /> : null}
      <footer>
        <button type="button" className="lg-btn lg-btn-primary" data-nav="" onClick={done}>Done</button>
        <Link to={settingsUrl('look')} className="lg-link-btn" data-nav="" onClick={done}>More settings</Link>
      </footer>
    </aside>
  );
}

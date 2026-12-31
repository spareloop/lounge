// The Settings page: /lounge/settings, with an address for each part (/lounge/settings/home).
import { settingsUrl, whereOf } from '../logic/settingsNav';
import { React, RR } from '../react';
import { SettingsEditor } from '../settings/SettingsEditor';

export function SettingsPage() {
  const { pathname } = RR.useLocation();
  // Moving between parts replaces the address, so Back leaves the settings in one step.
  const show = (part: string) => {
    window.history.replaceState(window.history.state, '', settingsUrl(part));
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0 });
  };
  return (
    <div className="lg-pp lg-setpage">
      <header className="lg-pp-head"><h1 className="lg-pp-title">Settings</h1></header>
      <SettingsEditor where={whereOf(pathname)} onWhere={show} />
    </div>
  );
}

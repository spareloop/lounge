// Lounge Tidy: registers the Tidy up page and a settings section with Lounge.
import './tidy.css';
import { TidyPage, TidySettings } from './TidyPage';

function register(L: any) {
  L.registerPage({ path: '/lounge/tidy', title: 'Tidy up', toolbar: true, Component: TidyPage });
  L.registerSettings({ id: 'tidy', title: 'Tidy up', Component: TidySettings });
}

if (window.Lounge) register(window.Lounge);
else window.addEventListener('lounge:ready', (e: any) => register(e.detail), { once: true });

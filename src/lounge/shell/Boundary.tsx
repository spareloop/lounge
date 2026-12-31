// If something in Lounge breaks while drawing, say so and offer to report it, rather than take Stash's page down.
import { note } from '../lib/diag';
import { Link } from '../lib/nav';
import { settingsUrl } from '../logic/settingsNav';
import { React } from '../react';

// The lines that say where in Lounge it was: often only React's list of components has them.
const lines = (s?: string | null) => (s || '').split('\n').map(l => l.trim()).filter(Boolean);
const inLounge = (l: string) => /\/plugin\/lounge/.test(l);
function loungeFirst(stack?: string | null, components?: string | null) {
  const own = lines(stack).filter(inLounge).slice(0, 3), parts = lines(components).filter(inLounge).slice(0, 3);
  const out = [...own, ...parts.map(l => 'in: ' + l)];
  return (out.length ? out : lines(stack).slice(1, 5)).join('\n');
}

interface Props { path: string; children?: React.ReactNode }
interface State { broken: boolean; path: string }

export class Boundary extends React.Component<Props, State> {
  state: State = { broken: false, path: this.props.path };
  static getDerivedStateFromError() { return { broken: true }; }
  // Another page is another try.
  static getDerivedStateFromProps(p: Props, s: State) { return p.path === s.path ? null : { broken: false, path: p.path }; }
  componentDidCatch(e: any, info?: { componentStack?: string | null }) { note('page crashed', (e && e.message) || e, loungeFirst(e && e.stack, info?.componentStack)); }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="lg-broken" role="alert">
        <h1 className="lg-row-title">Something went wrong on this page</h1>
        <p className="lg-row-note">Reloading often helps. If it keeps happening, please report it: the error has been noted and will be included.</p>
        <div className="lg-actions">
          <button type="button" className="lg-btn lg-btn-primary" data-nav="" onClick={() => window.location.reload()}>Reload</button>
          <Link to={settingsUrl('report')} className="lg-btn" data-nav="">Report a problem</Link>
        </div>
      </div>
    );
  }
}

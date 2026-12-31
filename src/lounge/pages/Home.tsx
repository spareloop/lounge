import { say } from '../lib/say';
import { extensionPages } from '../extension';
import { Link, ROUTES } from '../lib/nav';
import { React } from '../react';
import { AmbientButton, GearButton } from '../shell/Shell';
import { useSettings } from '../settings/store';
import { Welcome } from '../components/Welcome';
import { Feature, Hero } from './home/hero';
import { SECTION_COMPONENTS } from './home/sections';

export function Home({ asHome }: { asHome?: boolean }) {
  const s = useSettings();
  return (
    <>
      <div className="lg-toolbar">
        <Link to={ROUTES.performers} className="lg-tool-link" data-nav="">{say('Performers')}</Link>
        <Link to={ROUTES.categories} className="lg-tool-link" data-nav="">Categories</Link>
        {extensionPages().filter(p => p.toolbar).map(p => <Link key={p.path} to={p.path} className="lg-tool-link" data-nav="">{p.title}</Link>)}
        {asHome ? <a className="lg-tool-link" href="/?stash-home=1">Stash home</a> : null}
        <AmbientButton />
        <GearButton />
      </div>
      {s.layout === 'editorial' ? <Feature /> : <Hero />}
      <div className="lg-sections">
        {s.sections.filter(x => x.on).map(x => {
          const C = SECTION_COMPONENTS[x.id];
          return C ? <C key={x.id} /> : null;
        })}
      </div>
      <Welcome />
    </>
  );
}

// Performer of the week, at the top of the Performers page.
import { say } from '../../lib/say';
import type { Performer } from '../../api/types';
import { PerformerStage } from '../../components/stage';
import { useData } from '../../data/useData';
import { pickWeekly, weekKey } from '../../logic/perfList';
import { React } from '../../react';
import { performerOfWeek } from './data';

const untilMonday = () => {
  const d = new Date();
  const left = (8 - d.getDay()) % 7 || 7;
  return left === 1 ? 'Someone new tomorrow' : `Someone new in ${left} days`;
};

export function PerformerOfWeek() {
  const week = weekKey();
  const { data: p } = useData<Performer | null>('perf-week-' + week, () => performerOfWeek(week, pickWeekly));
  if (!p) return null;
  return (
    <section className="lg-row lg-spotlight lg-pweek" aria-label={say('Performer of the week')}>
      <header className="lg-row-head">
        <div className="lg-row-heading">
          <h2 className="lg-row-title">{say('Performer of the week')}</h2>
          <p className="lg-row-note">{p.favorite ? 'A favourite you haven’t watched in a while' : 'Someone worth another look'} · {untilMonday()}</p>
        </div>
      </header>
      <PerformerStage p={p} withStrip />
    </section>
  );
}

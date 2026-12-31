// Small interactive controls: stars, favourite heart, pin, form widgets.
import { say } from '../lib/say';
import { mut } from '../api/gql';
import type { Performer, Scene } from '../api/types';
import { React, useEffect, useState } from '../react';
import { togglePin, useStore } from '../settings/store';
import { Icon } from './Icon';

export function Stars({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const stars = Math.round((value || 0) / 20);
  const shown = hover ?? stars;
  return (
    <div className="lg-stars" role="radiogroup" aria-label={label} onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5].map(k => (
        <button key={k} type="button" role="radio" aria-checked={stars === k} data-nav=""
          aria-label={`${k} star${k === 1 ? '' : 's'}${stars === k ? ', click again to clear' : ''}`}
          className={'lg-star' + (k <= shown ? ' is-on' : '')}
          onMouseEnter={() => setHover(k)} onClick={() => onChange(stars === k ? null : k * 20)}>
          <Icon name="star" size={22} />
        </button>
      ))}
    </div>
  );
}

// Saves straight to Stash, optimistically; puts the old value back if Stash refuses.
export function useSaved<T>(initial: T, save: (v: T) => Promise<unknown>, resetKey: string): [T, (v: T) => void, string | null] {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setValue(initial); }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = async (v: T) => {
    const was = value;
    setValue(v);
    try { await save(v); setError(null); } catch (e: any) { setValue(was); setError('Couldn’t save: ' + e.message); }
  };
  return [value, update, error];
}

export function PerformerControls({ p }: { p: Performer }) {
  const [fav, setFav, favErr] = useSaved(!!p.favorite, v => mut.performer(p.id, { favorite: v }).then(() => { p.favorite = v; }), p.id);
  const [rating, setRating, rateErr] = useSaved(p.rating100 ?? null, v => mut.performer(p.id, { rating100: v }).then(() => { p.rating100 = v; }), p.id);
  const label = fav ? `Remove ${p.name} from favourites` : `Add ${p.name} to favourites`;
  return (
    <div className="lg-controls">
      <button type="button" className={'lg-fav' + (fav ? ' is-on' : '')} aria-pressed={fav} aria-label={label} title={label} data-nav=""
        onClick={() => setFav(!fav)}>
        <Icon name={fav ? 'heart' : 'heartOutline'} size={24} />
      </button>
      <Stars value={rating} label={'Rate ' + p.name} onChange={setRating} />
      {favErr || rateErr ? <span className="lg-error-inline" role="alert">{favErr || rateErr}</span> : null}
    </div>
  );
}

export function SceneRating({ s }: { s: Scene }) {
  const [rating, setRating, err] = useSaved(s.rating100 ?? null, v => mut.scene(s.id, { rating100: v }).then(() => { s.rating100 = v; }), s.id);
  return (
    <div className="lg-controls">
      <Stars value={rating} label={say('Rate this scene')} onChange={setRating} />
      {err ? <span className="lg-error-inline" role="alert">{err}</span> : null}
    </div>
  );
}

export function PinButton({ id, compact }: { id: string; compact?: boolean }) {
  const st = useStore();
  const pinned = st.data.pins.includes(id);
  const label = pinned ? 'Unpin from the top of Lounge' : 'Pin to the top of Lounge';
  return (
    <button type="button" data-nav={compact ? undefined : ''}
      className={'lg-pin' + (pinned ? ' is-on' : '') + (compact ? ' lg-pin-compact' : ' lg-btn')}
      aria-pressed={pinned} aria-label={label} title={label}
      onClick={e => { e.preventDefault(); e.stopPropagation(); togglePin(id); }}>
      <Icon name="pin" size={compact ? 16 : 18} />
      {compact ? null : <span>{pinned ? 'Pinned' : 'Pin'}</span>}
    </button>
  );
}

export function Choice<T extends string>({ label, name, value, options, onChange, hint, small }: {
  label?: string; name?: string; value: T; options: { value: T; label: string; title?: string }[]; onChange: (v: T) => void; hint?: React.ReactNode; small?: boolean;
}) {
  // `name` labels the group for screen readers without showing a heading (toolbars).
  const group = (
    <div className={'lg-seg' + (small ? ' lg-seg-small' : '')} role="radiogroup" aria-label={say(label || name)}>
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} data-nav="" title={say(o.title)} aria-label={say(o.title)}
          className={'lg-seg-opt' + (value === o.value ? ' is-on' : '')} onClick={() => onChange(o.value)}>{say(o.label)}</button>
      ))}
    </div>
  );
  if (!label) return group;
  return (
    <div className="lg-field">
      <div className="lg-field-label" aria-hidden="true">{say(label)}</div>
      {group}
      {hint ? <p className="lg-hint">{say(hint)}</p> : null}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label}
      className={'lg-switch' + (checked ? ' is-on' : '')} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

export function Chip({ label, on, onClick, title }: { label: string; on?: boolean; onClick: () => void; title?: string }) {
  return (
    <button type="button" className={'lg-chip' + (on ? ' is-on' : '')} aria-pressed={on ?? undefined} data-nav="" onClick={onClick} title={say(title)}>
      {say(label)}
    </button>
  );
}

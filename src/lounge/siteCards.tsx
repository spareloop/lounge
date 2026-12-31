// With the Lounge look on, Stash's own tag cards get a still from one of the
// tag's scenes instead of the default white tag icon (like Lounge's Categories).
import { items, q, tagFilter } from './api/gql';
import { useData, useNear } from './data/useData';
import { daySeed, hash, isDefaultImage } from './lib/format';
import { React, useRef } from './react';
import { effective } from './settings/store';

function TagCover({ tag }: { tag: { id: string; name: string; image_path?: string | null } }) {
  const ref = useRef<HTMLImageElement>(null);
  const near = useNear(ref, '300px 0px');
  const { data } = useData<string | null>(near ? 'stash-tagcover-' + tag.id : 'stash-tagcover-wait', near
    ? () => items(q.scenes({ per_page: 1, sort: 'random_' + ((daySeed() + hash(tag.id)) % 100000000) }, tagFilter(tag.id))).then(s => (s[0] && s[0].paths.screenshot) || null)
    : () => Promise.resolve(null));
  return (
    <img ref={ref} loading="lazy" alt={tag.name}
      className={'tag-card-image' + (data ? ' lounge-tag-cover' : '')}
      src={data || tag.image_path || ''} />
  );
}

export function tagCardImage(props: { tag: { id: string; name: string; image_path?: string | null } }) {
  if (!effective().siteTheme || !props.tag || !isDefaultImage(props.tag.image_path)) return null;
  return <TagCover tag={props.tag} />;
}

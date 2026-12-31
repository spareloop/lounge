import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeCol, activeRow, moveGrid, moveNav, start, stripShift } from '../src/lounge/logic/tvNav.ts';
import { clampTime, cueAt, parseThumbs, resumeToSave, seekStep, sources, startTime, watched, withStart } from '../src/lounge/logic/player.ts';
import { createLayers } from '../src/lounge/lib/layers.ts';

const rows = [{ id: 'a', length: 3 }, { id: 'b', length: 5 }, { id: 'c', length: 2 }];
const go = (nav: any, keys: string, r = rows, f = moveNav) => [...keys].reduce((n, k) => f(n, ({ u: 'up', d: 'down', l: 'left', r: 'right' } as any)[k], r, 4), nav);

test('rows remember their place; edges stop', () => {
  let n = go(start('a'), 'rrrrr');
  assert.equal(activeCol(n, rows[0]), 2);
  n = go(n, 'drrrruu');
  assert.equal(n.row, 'a');
  assert.equal(activeCol(n, rows[0]), 2);
  assert.equal(activeCol(n, rows[1]), 4);
  assert.equal(go(n, 'ddddd').row, 'c');
});
test('left from the first card opens the menu; right returns', () => {
  let n = go(start('b'), 'l');
  assert.equal(n.zone, 'menu');
  n = go(n, 'ddddddl');
  assert.equal(n.menu, 3);
  n = go(n, 'r');
  assert.deepEqual([n.zone, n.row], ['rows', 'b']);
  assert.equal(go(start(), 'l', []).zone, 'menu');
});
test('a row loading in above keeps the focus; a vanished row falls back', () => {
  const n = go(start('a'), 'd');
  assert.equal(activeRow(n, [{ id: 'new', length: 1 }, ...rows]), 2);
  assert.equal(activeRow(n, [rows[0]]), 0);
  assert.equal(activeCol({ ...n, cols: { b: 9 } }, rows[1]), 4);
});
test('grids keep the column going down, clamped on a short last row', () => {
  const g = [{ id: '0', length: 4 }, { id: '1', length: 4 }, { id: '2', length: 2 }];
  const n = go(start('0'), 'rrrdd', g, moveGrid);
  assert.deepEqual([n.row, activeCol(n, g[2])], ['2', 1]);
});
test('strips slide but stop at the end', () => {
  assert.deepEqual([stripShift(0, 10, 4), stripShift(3, 10, 4), stripShift(9, 10, 4), stripShift(2, 3, 4)], [0, 3, 6, 0]);
});
test('direct where possible, converted otherwise', () => {
  const st = [{ url: 'https://x/scene/1/stream', label: 'Direct stream' }, { url: 'https://x/scene/1/stream.mp4?resolution=LOW' }, { url: 'https://x/scene/1/stream.mp4?resolution=ORIGINAL' }, { url: 'https://x/scene/1/stream.webm?resolution=ORIGINAL' }];
  const f = (o: any) => ({ id: '1', files: [{ duration: 9, width: 1, height: 1, basename: '', format: 'mp4', video_codec: 'h264', ...o }] });
  assert.deepEqual(sources(f({}), st).map(s => s.url), ['/scene/1/stream', '/scene/1/stream.mp4?resolution=ORIGINAL', '/scene/1/stream.webm?resolution=ORIGINAL']);
  const wmv = sources(f({ format: 'wmv', video_codec: 'wmv3' }), st);
  assert.equal(wmv[0].converted, true);
  assert.equal(withStart(wmv[0], 61.7), '/scene/1/stream.mp4?resolution=ORIGINAL&start=61');
  assert.equal(withStart({ url: '/scene/1/stream', converted: false }, 60), '/scene/1/stream');
  assert.equal(sources(f({ video_codec: 'hevc' }), st, () => true)[0].converted, false);
  assert.equal(sources(f({ video_codec: 'hevc' }), st)[0].converted, true);
  assert.equal(sources(f({ video_codec: 'wmv3', format: 'wmv' }), []).length, 1);
});
test('seeking speeds up when held, gently on short videos', () => {
  assert.deepEqual([seekStep(0, 3600), seekStep(5, 3600), seekStep(20, 3600), seekStep(20, 100)], [10, 30, 60, 5]);
  assert.deepEqual([clampTime(-5, 60), clampTime(99, 60)], [0, 59]);
});
test('resume, intro and watched time', () => {
  assert.deepEqual([resumeToSave(99, 100), resumeToSave(50, 100), resumeToSave(5, 0)], [0, 50, 5]);
  assert.deepEqual([startTime(50, 8, 100), startTime(3, 8, 100), startTime(50, 8, 100, true), startTime(99, 8, 100), startTime(null, 100, 100)], [50, 8, 8, 8, 0]);
  assert.deepEqual([watched(1, 1.5), watched(1, 60), watched(60, 1)], [0.5, 0, 0]);
});
test('seek thumbnails', () => {
  const c = parseThumbs('WEBVTT\n\n00:00:00.000 --> 00:00:10.000\na.jpg#xywh=0,0,160,90\n\n00:01:00.000 --> 01:00:10.500\na.jpg#xywh=160,90,160,90\n');
  assert.equal(c.length, 2);
  assert.equal(c[1].end, 3610.5);
  assert.deepEqual([cueAt(c, 5)!.x, cueAt(c, 70)!.x, cueAt(c, 99999)!.x, cueAt([], 1)], [0, 160, 160, null]);
});

function fakeHistory() {
  const list: any[] = [{ key: 'stash' }];
  let at = 0;
  const h: any = {
    get state() { return list[at]; }, size: () => at,
    pushState(s: any) { list.splice(++at, list.length, s); },
    back() { if (at) at--; h.onpop?.(); },
  };
  return h;
}
test('Back closes one layer at a time, then leaves', () => {
  const h = fakeHistory(), l = createLayers(h), log: string[] = [];
  h.onpop = () => l.sync();
  l.push(() => log.push('details'));
  l.push(() => log.push('player'));
  assert.equal(h.state.key, 'stash');
  h.back(); assert.deepEqual(log, ['player']);
  h.back(); assert.deepEqual(log, ['player', 'details']);
  assert.deepEqual([l.count(), h.size()], [0, 0]);
});
test('closing from the page removes its history entry; navigating away does not go back', () => {
  const h = fakeHistory(), l = createLayers(h), log: string[] = [];
  h.onpop = () => l.sync();
  const a = l.push(() => log.push('a'));
  l.remove(a);
  assert.deepEqual([h.size(), log.length], [0, 0]);
  const b = l.push(() => log.push('b'));
  h.pushState({});          // a link inside the panel
  l.sync();                 // closes the panel...
  l.remove(b);              // ...and its clean-up leaves the new page alone
  assert.deepEqual([log, h.size()], [['b'], 2]);
});

import { ambientKey, slotScenes, withoutHidden } from '../src/lounge/logic/ambient.ts';

test('ambient: remote keys never leave by accident', () => {
  assert.equal(ambientKey('ArrowUp', false), 'openBar');
  assert.equal(ambientKey('ArrowDown', false), 'openBar');
  assert.equal(ambientKey('x', false), 'ignore');
  assert.equal(ambientKey('Escape', false), 'exit');
  assert.equal(ambientKey('Escape', true), 'closeBar');
  assert.equal(ambientKey('ArrowRight', false), 'next');
  assert.equal(ambientKey('ArrowRight', true), 'barRight');
  assert.equal(ambientKey('Enter', false), 'play');
  assert.equal(ambientKey('Enter', true), 'activate');
  assert.equal(ambientKey('MediaPlayPause', false), 'hold');
});
test('ambient: hidden scenes are left out; slots keep their scene until faded', () => {
  assert.deepEqual(withoutHidden([{ id: '1' }, { id: '2' }, { id: '3' }], ['2']).map(s => s.id), ['1', '3']);
  assert.deepEqual(slotScenes([0, 1], 1, false), [0, 1]);
  assert.deepEqual(slotScenes([0, 1], 1, true), [2, 1]);
  assert.deepEqual(slotScenes([2, 1], 2, false), [2, 1]);
  assert.deepEqual(slotScenes([2, 3], 1, false), [2, 1]); // going back
});

import { cropBox, cycleOffset, parseFullBody } from '../src/lounge/logic/fullBody.ts';

test('full-body pictures: Performers Toolkit data, crops and a steady stagger', () => {
  const m = parseFullBody(JSON.stringify({ v: 1, m: { 13: { imageId: '5634', at: 17 }, 14: { pending: 1, file: 'x' }, 15: { imageId: '9', crop: [0.1, 0, 0.5, 1] } } }));
  assert.deepEqual(Object.keys(m), ['13', '15']);
  assert.equal(m['13'].src, '/image/5634/image?t=17');
  assert.equal(cropBox(m['15'].crop), 'inset(0% 40% 0% 10%)');
  assert.deepEqual(parseFullBody('not json'), {});
  assert.equal(cycleOffset('13', 18), cycleOffset('13', 18));
  assert.ok(cycleOffset('13', 18) >= 0 && cycleOffset('13', 18) <= 18);
  // ids 1..12 spread over the cycle, not bunched together
  const offs = Array.from({ length: 12 }, (_, i) => cycleOffset(String(i + 1), 18)).sort((a, b) => a - b);
  assert.ok(offs[offs.length - 1] - offs[0] > 10, 'spread: ' + offs.join(' '));
});

import { momentStart, reelOrder } from '../src/lounge/logic/reel.ts';

test('reel: best scenes interleaved without repeats; moments past the intro', () => {
  const ids = (s: string) => s.split('').map(id => ({ id }));
  assert.deepEqual(reelOrder([ids('abc'), ids('bde'), ids('f')], 5).map(x => x.id).join(''), 'abfdc');
  assert.equal(reelOrder([[], []], 5).length, 0);
  assert.equal(momentStart(30, 0, 0.5), 0);
  assert.ok(momentStart(600, 20, 0) >= 72);
  assert.ok(momentStart(600, 100, 0) >= 102);
  assert.ok(momentStart(600, 20, 1) <= 600 * 0.82);
});

import { NO_FILTER, activeFilters, ageBand, groupBy, letterOf, mostOf, nearest, perfCriteria, since } from '../src/lounge/logic/perfList.ts';

test('performers page: filters become Stash criteria', () => {
  const now = Date.parse('2026-12-09T00:00:00Z');
  assert.equal(perfCriteria(NO_FILTER, false, now), null);
  const c = perfCriteria({ ...NO_FILTER, unrated: true, noPhoto: true, country: 'US', age: '30' }, true, now)!;
  assert.deepEqual(c.rating100, { value: 0, modifier: 'IS_NULL' });
  assert.equal(c.is_missing, 'image');
  assert.equal(c.filter_favorites, true);
  assert.deepEqual(c.age, { value: 30, value2: 34, modifier: 'BETWEEN' });
  assert.deepEqual((perfCriteria({ ...NO_FILTER, age: '40' }, false, now) as any).age, { value: 39, modifier: 'GREATER_THAN' });
  assert.equal(activeFilters({ ...NO_FILTER, lately: true, hair: 'Red' }), 2);
});
test('performers page: groups, ages, studios, letters, "ago", arrow keys', () => {
  const now = Date.parse('2026-12-09T00:00:00Z');
  assert.equal(ageBand('2002-12-10', now), 'Under 25');
  assert.equal(ageBand('1994-03-12', now), '30 to 34');
  assert.equal(ageBand(null, now), null);
  const g = groupBy([{ k: 'b' }, { k: 'a' }, { k: '' }, { k: 'b' }], x => x.k);
  assert.deepEqual(g.map(x => x.key + x.items.length), ['b2', 'a1', 'Unknown1']);
  const ages = groupBy([{ k: '40 and over' }, { k: 'Under 25' }, { k: 'Under 25' }, { k: '30 to 34' }], x => x.k, true);
  assert.deepEqual(ages.map(x => x.key), ['Under 25', '30 to 34', '40 and over']);
  assert.equal(mostOf([['1', 'X'], ['1', 'Y'], ['1', 'Y'], ['2', 'X']]).get('1'), 'Y');
  assert.equal(letterOf('élise'), 'E');
  assert.equal(letterOf('2B'), '#');
  assert.equal(since('2026-12-08T10:00:00Z', now), 'today');
  assert.equal(since('2026-11-10T00:00:00Z', now), '4 weeks ago');
  const grid = [0, 1, 2, 3, 4, 5].map(i => ({ left: (i % 3) * 100, top: Math.floor(i / 3) * 150, width: 90, height: 140 }));
  assert.equal(nearest(grid[0], grid, 'right'), 1);
  assert.equal(nearest(grid[1], grid, 'down'), 4);
  assert.equal(nearest(grid[0], grid, 'up'), -1);
});

import { best, hours, parseIds, perfStats, pickWeekly, weekKey } from '../src/lounge/logic/perfList.ts';

test('performer of the week: ISO weeks, a stable pick, pools in order', () => {
  assert.equal(weekKey(Date.parse('2026-12-10T12:00:00Z')), '2026-W50');
  assert.equal(weekKey(Date.parse('2026-12-07T00:30:00Z')), '2026-W50'); // Monday
  assert.equal(weekKey(Date.parse('2026-12-06T23:00:00Z')), '2026-W49'); // Sunday
  assert.equal(weekKey(Date.parse('2027-01-01T00:00:00Z')), '2026-W53');
  const w = '2026-W50';
  assert.equal(pickWeekly([['3', '1', '2']], w), pickWeekly([['1', '2', '3']], w));
  assert.equal(pickWeekly([[], ['7']], w), '7');
  assert.equal(pickWeekly([[], []], w), null);
});
test('compare: stats per performer, the best value, small helpers', () => {
  const st = perfStats([
    { date: '2024-01-02', play_count: 2, play_duration: 600, last_played_at: '2026-11-01T00:00:00Z', files: [{ duration: 1200 }], studio: { name: 'A' } },
    { date: '2025-05-05', play_count: 1, play_duration: 300, files: [{ duration: 600 }], studio: { name: 'B' } },
    { created_at: '2026-01-01T00:00:00Z', files: [{ duration: 60 }], studio: { name: 'B' } },
  ]);
  assert.deepEqual(st, { scenes: 3, length: 1860, plays: 3, watched: 900, last: '2026-11-01T00:00:00Z', newest: '2026-01-01', studio: 'B' });
  assert.deepEqual([...best([3, 7, 7])], [1, 2]);
  assert.deepEqual([...best([5, 5])], []);
  assert.deepEqual([...best([0, 4])], [1]);
  assert.equal(hours(5400), '1.5 h');
  assert.deepEqual(parseIds('4,x,4,9,1,2'), ['4', '9', '1']);
});

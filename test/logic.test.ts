import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clipStart, isTall, playsDirectly, streamUrl, wantsSharp } from '../src/lounge/logic/source.ts';
import { pickSeeds, rank, reason, score, tagWeight, topPerformers } from '../src/lounge/logic/recommend.ts';
import { SECTIONS, normaliseSections } from '../src/lounge/settings/schema.ts';

const file = (o = {}) => ({ duration: 600, width: 1920, height: 1080, basename: 'a.mp4', video_codec: 'h264', format: 'mp4', bit_rate: 2e6, ...o });
const scene = (id: string, o: any = {}): any => ({ id, files: [file()], paths: {}, created_at: '', performers: [], tags: [], studio: null, play_count: 0, rating100: null, ...o });
const P = (...ids: string[]) => ids.map(id => ({ id, name: 'P' + id }));
const T = (...ids: string[]) => ids.map(id => ({ id, name: 'T' + id }));
const stats = { counts: { a: 90, b: 5, c: 10 }, total: 100 };

test('only browser-playable files stream directly', () => {
  assert.ok(playsDirectly(file()));
  assert.ok(playsDirectly(file({ video_codec: 'vp8', format: 'webm' })));
  assert.ok(!playsDirectly(file({ video_codec: 'wmv3', format: 'wmv' })));
  assert.ok(!playsDirectly(file({ video_codec: 'hevc' })));
  assert.ok(!playsDirectly(file({ format: 'matroska' })));
  assert.ok(!playsDirectly(undefined));
});
test('quality setting and slow connections', () => {
  assert.ok(wantsSharp(file(), 'auto'));
  assert.ok(!wantsSharp(file(), 'light'));
  assert.ok(!wantsSharp(file(), 'auto', { saveData: true }));
  assert.ok(!wantsSharp(file(), 'auto', { effectiveType: '3g' }));
  assert.ok(!wantsSharp(file(), 'auto', { effectiveType: 'slow-2g' }));
  assert.ok(wantsSharp(file(), 'auto', { effectiveType: '4g' }));
  assert.ok(!wantsSharp(file({ bit_rate: 60e6 }), 'auto'));
  assert.ok(wantsSharp(file({ bit_rate: 60e6 }), 'sharp', { saveData: true }));
  assert.ok(!wantsSharp(file({ video_codec: 'wmv3' }), 'sharp'));
});
test('clips start past the intro and leave room to play', () => {
  assert.equal(clipStart(600, 0), 120);
  assert.equal(clipStart(600, 200), 201);
  assert.equal(clipStart(7200, 0), 300);
  assert.equal(clipStart(25, 10), 5);
  assert.equal(clipStart(10, 4), 4);
  assert.equal(clipStart(10, 30), 5);
  assert.equal(clipStart(0, 0), 0);
  assert.equal(streamUrl({ id: '7' }, 120), '/scene/7/stream#t=120');
});
test('portrait and square are tall; 4:3 and unknown are not', () => {
  assert.ok(isTall({ width: 1080, height: 1920 }));
  assert.ok(isTall({ width: 720, height: 720 }));
  assert.ok(!isTall({ width: 640, height: 480 }));
  assert.ok(!isTall({ width: 0, height: 0 }));
  assert.ok(!isTall(undefined));
});
test('rare tags outweigh common ones; very common tags count zero', () => {
  assert.equal(tagWeight('a', stats), 0);
  assert.ok(tagWeight('b', stats) > tagWeight('c', stats));
  assert.equal(tagWeight('unknown', stats), 0);
});
test('seeds skip disliked and repeated casts', () => {
  const h = [scene('1', { performers: P('x'), rating100: 20 }), scene('2', { performers: P('y') }), scene('3', { performers: P('y') }), scene('4'), scene('5', { tags: T('b') })];
  assert.deepEqual(pickSeeds(h, 3).map(s => s.id), ['2', '5']);
});
test('ranking prefers cast, then studio, drops the seed, excluded and disliked', () => {
  const st = { id: 's', name: 'S' };
  const seed = scene('1', { performers: P('x'), studio: st, tags: T('b', 'a') });
  const c = [scene('1'), scene('2', { performers: P('x') }), scene('3', { studio: st }), scene('4', { tags: T('a') }),
    scene('5', { performers: P('x'), rating100: 20 }), scene('6', { performers: P('x'), studio: st }), scene('6', { performers: P('x') }), scene('7', { performers: P('x') })];
  assert.deepEqual(rank(seed, c, stats, new Set(['7']), 10).map(s => s.id), ['6', '2', '3']);
  assert.equal(score(seed, scene('9'), stats), 0);
  assert.ok(score(seed, scene('8', { performers: P('x'), play_count: 2 }), stats) < score(seed, c[1], stats));
});
test('reason names what is actually shared', () => {
  const seed = scene('1', { performers: P('x', 'z'), tags: T('b', 'a') });
  assert.equal(reason(seed, [scene('2', { performers: P('x'), tags: T('a', 'b') })], stats), 'In common: Px, Tb');
  assert.equal(reason(seed, [scene('2')], stats), '');
});
test('most-watched performers weigh recency, plays and ratings', () => {
  const h = [scene('1', { performers: P('x'), play_count: 1 }), scene('2', { performers: P('y'), play_count: 3 }), scene('3', { performers: P('z'), rating100: 20, play_count: 9 })];
  assert.deepEqual(topPerformers(h, 5).map(p => p.id), ['y', 'x']);
});
test('new sections slot into their place in a saved order', () => {
  const old = SECTIONS.filter(s => s.id !== 'because' && s.id !== 'morewith').map(s => ({ id: s.id, on: s.id !== 'recent' }));
  const out = normaliseSections(old).map(s => s.id);
  assert.deepEqual(out.slice(0, 2), ['continue', 'because']);
  assert.equal(out.length, SECTIONS.length);
  assert.equal(normaliseSections(old).find(s => s.id === 'recent')!.on, false);
  assert.equal(normaliseSections([{ id: 'galleries', on: true }, { id: 'gone', on: true }])[0].id, 'continue');
  assert.deepEqual(normaliseSections('junk').map(s => s.id), SECTIONS.map(s => s.id));
});

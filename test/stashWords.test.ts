import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addWords, removeWords, WORDS } from '../src/lounge/logic/stashWords.ts';

test('nothing there before: added, then gone again without a trace', () => {
  const r = addWords({ text: '', enabled: false, language: 'en-US' });
  assert.deepEqual(JSON.parse(r.next!.text), WORDS);
  assert.equal(r.next!.enabled, true);
  assert.deepEqual(removeWords(r.next!, r.added!), { text: '', enabled: false });
});

test('their own wording is kept, and comes back exactly as they typed it', () => {
  const theirs = '{ "studios":"Channels",   "performers" : "Cast", "actions": {"edit": "Change"} }';
  const r = addWords({ text: theirs, enabled: true });
  assert.equal(r.outcome, 'partly');
  const v = JSON.parse(r.next!.text);
  assert.deepEqual([v.performers, v.studios, v.actions.edit, v.scenes], ['Cast', 'Channels', 'Change', 'Videos']);
  assert.equal(r.added!.keys.includes('performers'), false);
  assert.deepEqual(removeWords(r.next!, r.added!), { text: theirs, enabled: true });
});

test('edited in between: only untouched additions go', () => {
  const r = addWords({ text: '', enabled: false });
  const edited = JSON.stringify({ ...WORDS, scenes: 'Films', tags: 'Labels' });
  const back = removeWords({ text: edited, enabled: true }, r.added!)!;
  assert.deepEqual(JSON.parse(back.text), { scenes: 'Films', tags: 'Labels' });
  assert.equal(back.enabled, true); // they use it now
  assert.equal(removeWords({ text: '{"scenes":"Films"}', enabled: true }, r.added!), null);
});

test('left alone: other languages, wording that is switched off, unreadable text, all four already set', () => {
  assert.equal(addWords({ text: '', enabled: false, language: 'de-DE' }).outcome, 'language');
  assert.equal(addWords({ text: '{"tags":"Labels"}', enabled: false }).outcome, 'off');
  assert.equal(addWords({ text: '{ tags: Labels', enabled: true }).outcome, 'unreadable');
  assert.equal(addWords({ text: '["x"]', enabled: true }).outcome, 'unreadable');
  assert.equal(addWords({ text: JSON.stringify({ performer: 'a', performers: 'b', scene: 'c', scenes: 'd' }), enabled: true }).outcome, 'theirs');
  assert.equal(addWords({ text: '{}', enabled: false }).outcome, 'done');
});

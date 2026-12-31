import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS } from '../src/lounge/settings/schema.ts';
import { forFamily } from '../src/lounge/logic/family.ts';
import { familyWords as w } from '../src/lounge/logic/words.ts';

test('performers are people and scenes are videos', () => {
  assert.equal(w('Performers & categories'), 'People & categories');
  assert.equal(w('Performer of the day'), 'Person of the day');
  assert.equal(w('Each scene stays'), 'Each video stays');
  assert.equal(w('Scenes'), 'Videos');
  assert.equal(w('Opening a performer, a scene’s page'), 'Opening a person, a video’s page');
});

test('phrases that a plain swap would spoil', () => {
  assert.equal(w('All performers'), 'Everyone');
  assert.equal(w('Show all performers'), 'Show everyone');
  assert.equal(w('No performers match “x”.'), 'Nobody matches “x”.');
  assert.equal(w('Skip studio intros'), 'Skip intros');
});

test('other plugins keep their names', () => {
  assert.equal(w('Needs Performer Image Search on performers'), 'Needs Performer Image Search on people');
  assert.equal(w('Performers Toolkit: change their picture'), 'Performers Toolkit: change their picture');
});

test('family mode drops sorting, filtering and grouping people by looks or age', () => {
  const s = forFamily({ ...DEFAULTS, perfSort: 'birthdate', perfGroup: 'hair', perfFilter: { ...DEFAULTS.perfFilter, hair: 'Red', age: 'u25', country: 'AU', noPhoto: true } });
  assert.equal(s.perfSort, DEFAULTS.perfSort);
  assert.equal(s.perfGroup, 'none');
  assert.deepEqual([s.perfFilter.hair, s.perfFilter.age, s.perfFilter.country, s.perfFilter.noPhoto], ['', '', 'AU', true]);
  assert.equal(forFamily({ ...DEFAULTS, perfSort: 'name', perfGroup: 'country' }).perfGroup, 'country');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navGroups, resolve, settingsUrl, whereOf } from '../src/lounge/logic/settingsNav.ts';

const groups = navGroups([{ id: 'tidy', label: 'Tidy up' }]);

test('settings addresses round-trip', () => {
  assert.equal(settingsUrl('top'), '/lounge/settings');
  assert.equal(whereOf(settingsUrl('tidy')), 'tidy');
  assert.equal(whereOf('/lounge/settings/'), '');
});

test('a part opens itself, a section opens the part it is in', () => {
  assert.deepEqual(resolve('home', groups), { part: 'home', section: null });
  assert.deepEqual(resolve('categories', groups), { part: 'pages', section: 'categories' });
  assert.deepEqual(resolve('hardware', groups), { part: 'features', section: 'hardware' });
});

test('add-ons appear only when installed; unknown names fall back to About', () => {
  assert.deepEqual(resolve('tidy', groups), { part: 'tidy', section: null });
  assert.deepEqual(resolve('tidy', navGroups([])), { part: 'about', section: null });
  assert.equal(navGroups([]).some(g => g.label === 'Add-ons'), false);
  assert.deepEqual(resolve('nonsense', groups), { part: 'about', section: null });
  assert.deepEqual(groups[0].items.map(i => i.id), ['about', 'report']);
});

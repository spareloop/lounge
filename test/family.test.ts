import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assumeFamily, forFamily } from '../src/lounge/logic/family.ts';
import { navGroups, resolve } from '../src/lounge/logic/settingsNav.ts';
import { DEFAULTS } from '../src/lounge/settings/schema.ts';

test('family mode overrides the adult settings and nothing else', () => {
  const mine = { ...DEFAULTS, afterDark: true, companion: true, companionChatty: 'often' as const, fullBody: 'cycle' as const, accent: '#123456' };
  const f = forFamily(mine);
  assert.deepEqual([f.afterDark, f.companion, f.companionChatty, f.fullBody, f.accent], [false, false, 'off', 'off', '#123456']);
  assert.equal(mine.afterDark, true); // the device's own choices are untouched
});

test('a browser that has never asked assumes family mode; one that has remembers', () => {
  assert.equal(assumeFamily(null), true);
  assert.equal(assumeFamily('1'), true);
  assert.equal(assumeFamily('0'), false);
});

test('family mode has its own place in the settings', () => {
  assert.equal(resolve('family', navGroups([])).part, 'family');
});

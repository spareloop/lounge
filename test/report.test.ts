import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ago, issueUrl, roughly, writeReport } from '../src/lounge/logic/report.ts';
import { placeOf, scrub } from '../src/lounge/logic/scrub.ts';

test('nothing private survives', () => {
  const cases = [
    '[Plugin / Lounge Tidy] Lounge Tidy: scene 416: no frames could be read from /media/@/wget/My Secret Video - Jane Doe.mp4',
    'open D:\\Videos\\Jane Doe\\holiday clip.mkv: access denied',
    'open \\\\NAS\\private\\Jane\\x.avi failed',
    'Couldn’t reach Ollama at http://192.168.1.20:11434. Check the address',
    'dial tcp: lookup jane-nas.lan on 10.0.0.1:53: no such host',
    'GET https://stash.jane-doe.com/scene/12/stream?apikey=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def failed',
    'title "My Secret Video" already exists for “Jane Doe”',
    "tag with name 'Jane Doe' already exists",
    'contact jane.doe@example.com, token: abc123secret',
    'could not read My Secret Video.mp4',
    'stat /home/jane/stash/plugin-data: permission denied',
    'connect [fe80::1ff:fe23:4567:890a]:9999 refused',
  ];
  for (const c of cases) {
    const s = scrub(c);
    assert.doesNotMatch(s, /jane|doe|secret|holiday|192\.168|10\.0\.0|nas\b|eyJ|wget|fe80|abc123/i, c + '\n → ' + s);
  }
});

test('what helps to find the fault stays', () => {
  assert.equal(scrub("Cannot read properties of undefined (reading 'performers')"), "Cannot read properties of undefined (reading 'performers')");
  assert.equal(scrub('at Xe (https://stash.example.com/plugin/lounge/javascript:12:3456)'), 'at Xe (<address>/plugin/lounge/javascript:12:3456)');
  assert.equal(scrub('Xe@http://10.1.1.1:9999/plugin/lounge/javascript?t=1:12:3456'), 'Xe@<address>/plugin/lounge/javascript:12:3456');
  assert.equal(scrub('http 502 from /graphql'), 'http 502 from /graphql');
  assert.match(scrub('scene 416: no frames could be read from /a/b.mp4'), /^scene 416: no frames could be read from <path>$/);
  assert.equal(scrub('Cannot query field "foo" on type "Scene".'), 'Cannot query field "foo" on type "<text>".');
  assert.equal(scrub(undefined), '');
  assert.equal(placeOf('/performers/123'), '/performers/#');
});

const facts = {
  lounge: '1.0.1', tidy: 'not installed', stash: 'v0.32.0', os: 'linux', browser: 'UA', screen: '1440 x 900', https: true, scenes: 30142, performers: 2987,
  changed: ['perfLayout: grid'], family: false, plugins: [], stashUi: [], ai: [], tidyLog: [], now: 100000,
  problems: [{ kind: 'script error', text: 'old', page: '/lounge', at: 1000, times: 1 }, { kind: 'request', text: 'new', page: '/lounge', at: 90000, times: 3, stack: 'a\nb' }],
};
test('the report reads well, newest problem first', () => {
  const r = writeReport(facts);
  assert.match(r, /about 30,000 scenes, about 3,000 performers/);
  assert.ok(r.indexOf('new') < r.indexOf('old'));
  assert.match(r, /10 s ago, 3 times, on \/lounge: request: new/);
  assert.equal(roughly(0), 'none');
  assert.equal(roughly(null), 'unknown');
  assert.equal(ago(0, 7200000), '2 h ago');
});

test('a report too long for an address is pasted instead', () => {
  const repo = 'https://github.com/x/y';
  const short = issueUrl(repo, 'It & that', '1. a\n2. b', 'details');
  assert.equal(short.paste, false);
  assert.equal(new URL(short.url).searchParams.get('what'), 'It & that');
  const long = issueUrl(repo, 'x', 'y', 'z'.repeat(9000));
  assert.equal(long.paste, true);
  assert.ok(long.url.length <= 7000);
});

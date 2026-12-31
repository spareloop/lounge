"""Lounge Tidy: suggestions for better scene titles (local AI) and intro detection.
An add-on for the Lounge plugin; its review page is Lounge's "Tidy up".

Tasks (run from Stash's task queue, started by Lounge's Tidy up page):
  titles    rewrite existing titles with a local text model
  untitled  suggest titles (and tags) for untitled scenes with a local vision model
  intros    find each studio's shared intro by comparing the opening seconds of its scenes
  dark_scan After dark: hottest frames, full-body pictures, explicit titles (see below)
Operations (quick calls from the Tidy up page): state, apply_titles, dismiss_titles,
undo_title, apply_intros, dismiss_intro, clear_intro, dark_data, dark_clear.

Nothing is changed in Stash until the user approves it on the Tidy up page.
Suggestions and history live in <Stash config dir>/plugin-data/lounge-tidy/, so
updating the plugin (which replaces its folder) keeps them.
"""
import base64
import contextlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

import ai
from urllib.parse import urlparse

PLUGIN = 'lounge-tidy'
STORE = None  # set in main() from the server connection
# Empty means automatic: the AI server is looked for in the usual places and the best installed models
# are used (see ai.py). ollamaUrl is the setting's old name, still read.
DEFAULTS = {'aiServer': 'ollama', 'aiUrl': '', 'aiKey': '', 'titleModel': '', 'visionModel': '', 'ollamaUrl': ''}
# A Stash data folder that ended up inside a library holds generated preview
# clips, not real scenes.
JUNK_PATH = '/.stash/'
TITLE_BATCH = 10
# Stash may be set up to send web traffic through a proxy (for downloads). The AI server and
# Stash itself are on the local network, so talk to them directly.
DIRECT = urllib.request.build_opener(urllib.request.ProxyHandler({}))

SCENE_FIELDS = '''id title details custom_fields
  studio { id name } performers { name } tags { id name }
  files { path basename duration }
  paths { screenshot sprite }'''


# ----------------------------------------------------------------- storage

def load(name, default):
    try:
        with open(os.path.join(STORE, name)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def save(name, value):
    os.makedirs(STORE, exist_ok=True)
    tmp = os.path.join(STORE, name + '.tmp')
    with open(tmp, 'w') as f:
        json.dump(value, f, indent=1)
    os.replace(tmp, os.path.join(STORE, name))


def pending():
    return load('titles.json', {})


def done_ids():
    return set(load('titles_done.json', []))


def mark_done(ids):
    save('titles_done.json', sorted(done_ids() | set(ids)))


# ------------------------------------------------------------------ stash

def all_scenes(stash):
    q = 'query { findScenes(filter: { per_page: -1 }) { scenes { %s } } }' % SCENE_FIELDS
    return [s for s in stash.call_GQL(q)['findScenes']['scenes']
            if s['files'] and JUNK_PATH not in s['files'][0]['path']]


def plugin_settings(stash):
    cfg = stash.call_GQL('{ configuration { plugins(include: ["%s", "lounge"]) } }' % PLUGIN)
    plugins = cfg['configuration']['plugins'] or {}
    mine = plugins.get(PLUGIN) or {}
    return {**{k: (mine.get(k) or v) for k, v in DEFAULTS.items()},
            'family': bool((plugins.get('lounge') or {}).get('family'))}  # Lounge's family mode


def local_base(conn):
    host = conn.get('Host') or '127.0.0.1'
    if host in ('0.0.0.0', '::', ''):
        host = '127.0.0.1'
    return f"{conn.get('Scheme') or 'http'}://{host}:{conn.get('Port') or 9999}"


def fetch_bytes(conn, url):
    """Fetch a Stash image (screenshot or sprite) through the local server with the plugin's session."""
    p = urlparse(url)
    req = urllib.request.Request(local_base(conn) + p.path + (('?' + p.query) if p.query else ''))
    cookie = conn.get('SessionCookie') or {}
    if cookie.get('Name'):
        req.add_header('Cookie', f"{cookie['Name']}={cookie['Value']}")
    with DIRECT.open(req, timeout=60) as r:
        return r.read()


# ----------------------------------------------------------------- AI server

def memory_slot(kind, family):
    """Automatic remembers its pick separately for family mode, which prefers ordinary models."""
    return 'family_' + kind if family else kind


def ai_settings(stash, *kinds):
    """Plugin settings with a reachable AI server and the models for the given kinds ('text', 'vision').
    On Automatic, a model once picked is kept while it's installed, so installing others (or a Tidy update
    with a different preference) doesn't quietly switch models."""
    cfg = ai.find_server(plugin_settings(stash))
    names = {m['name'] for m in cfg.get('_models') or []}
    picked = load('ai.json', {})
    for kind in kinds:
        key = 'titleModel' if kind == 'text' else 'visionModel'
        slot = memory_slot(kind, cfg['family'])
        if not (cfg.get(key) or '').strip() and picked.get(slot) in names:
            cfg[key] = picked[slot]
            continue
        cfg[key] = ai.pick_model(cfg, kind)
        if cfg[key] != picked.get(slot) and not (plugin_settings(stash).get(key) or '').strip():
            picked[slot] = cfg[key]
            save('ai.json', picked)
    return cfg


def ollama_chat(cfg, model, messages, schema, tries=2):  # the name stays: it's any AI server now
    return ai.chat(cfg, model, messages, schema, tries)


TITLE_SYSTEM = """You tidy video titles in a private adult video library.
Many titles are fine already. Leave those exactly as they are.
Only change a title when it reads badly: SHOUTING in capitals, emoji or symbols, hashtags,
the channel or site name stuck on the start or end (the channel is given with each title),
video quality labels (4K, HD, 60fps), part numbers, repeated punctuation, obvious spelling
mistakes, or a long list of keywords instead of a sentence.
When you change a title: keep its meaning and every detail it mentions, write it in Title Case,
use up to about 12 words, and never add names or details that are not in the original.
Plain explicit words are fine.
Answer only with JSON."""

UNTITLED_PROMPT = """These images come from one video in a private adult collection.
The first image is the cover frame; the second, if present, is a grid of frames taken across the whole video.
The video file is called: {filename}
If the file name reads like a title or names a performer (for example "Jane Example - Her First Road Trip"
or "Ann Sample dancing at the beach"), base the title on it: tidy it into Title Case, keep the names and
details, and drop site names, resolutions and codes. Ignore file names that are random letters, numbers,
dates, camera or app names (VID0042, Camera_2020-01-01, 7f3a9b2c, HappyBlueOtter).
Otherwise write a short, natural title of 3 to 8 words in Title Case describing what happens and the setting
(for example hair colour, outfit, place). Do not guess names that are not in the file name or written on screen.
Then choose up to 5 tags from this list that clearly apply, spelled exactly as listed:
{tags}
Answer only with JSON."""

# Family mode: the same jobs for a household's library, with clean wording.
TITLE_FAMILY = (TITLE_SYSTEM.replace('a private adult video library', "a family's video library")
                .replace('Plain explicit words are fine.', 'Keep the wording suitable for all ages.'))

UNTITLED_FAMILY = """These images come from one video in a family's video library: home videos, films, series and clips.
The first image is the cover frame; the second, if present, is a grid of frames taken across the whole video.
The video file is called: {filename}
If the file name reads like a title or says who or what it shows (for example "Emma first day of school" or
"The.Lost.Lighthouse.2019.1080p"), base the title on it: tidy it into Title Case, keep the names and details, and
drop site names, resolutions and codes. Ignore file names that are random letters, numbers, dates, camera or app
names (VID0042, IMG_2041, 7f3a9b2c).
Otherwise write a short, natural title of 3 to 8 words in Title Case describing what happens and where.
Do not guess names that are not in the file name or written on screen. Keep the wording suitable for all ages.
Then choose up to 5 tags from this list that clearly apply, spelled exactly as listed:
{tags}
Answer only with JSON."""

# Site marketing tags that say nothing about a scene; never suggest them.
JUNK_TAGS = {'hd', '4k', '60fps', 'exclusive', 'reality'}


def junk_tag(name):
    n = name.strip().lower()
    return n in JUNK_TAGS or bool(re.match(r'\d\d(\s*-\s*\d\d\b|\+|\s*years?\b)', n))  # also age brackets


# ---------------------------------------------------------------- titles

def norm(t):
    return re.sub(r'\s+', ' ', (t or '').strip()).lower()


def suggest_titles(stash, log, conn, redo=False):
    cfg = ai_settings(stash, 'text')
    if redo:
        save('titles.json', {k: v for k, v in pending().items() if v.get('kind') != 'rewrite'})
        skip = {k for k, v in pending().items()}
    else:
        skip = done_ids() | set(pending())
    applied = {e['id'] for e in load('applied.json', [])}
    todo = [s for s in all_scenes(stash) if (s['title'] or '').strip() and s['id'] not in skip and s['id'] not in applied]
    log.info(f'Lounge Tidy: {len(todo)} titles to look at with {cfg["titleModel"]}')
    schema = {'type': 'object', 'properties': {'titles': {'type': 'array', 'items': {
        'type': 'object', 'properties': {'id': {'type': 'string'}, 'title': {'type': 'string'}},
        'required': ['id', 'title']}}}, 'required': ['titles']}
    found = 0
    for start in range(0, len(todo), TITLE_BATCH):
        batch = todo[start:start + TITLE_BATCH]
        log.progress(start / max(1, len(todo)))
        listing = [{'id': s['id'], 'title': s['title'], 'channel': (s['studio'] or {}).get('name')} for s in batch]
        try:
            out = ollama_chat(cfg, cfg['titleModel'], [
                {'role': 'system', 'content': TITLE_FAMILY if cfg['family'] else TITLE_SYSTEM},
                {'role': 'user', 'content': 'Tidy these titles where needed. Return every id, with the title unchanged if it already reads well.\n'
                 + json.dumps(listing, ensure_ascii=False)},
            ], schema)
        except Exception as e:
            log.error(f'Lounge Tidy: title batch failed: {e}')
            continue
        by_id = {s['id']: s for s in batch}
        store = pending()
        unchanged = []
        for item in out.get('titles', []):
            s = by_id.get(str(item.get('id')))
            new = re.sub(r'\s+', ' ', (item.get('title') or '')).strip().strip('"')
            if not s or not new:
                continue
            if norm(new) == norm(s['title']):
                unchanged.append(s['id'])
                continue
            store[s['id']] = {'id': s['id'], 'kind': 'rewrite', 'old': s['title'], 'new': new, 'tags': []}
            found += 1
        save('titles.json', store)
        mark_done(unchanged)
    log.progress(1)
    log.info(f'Lounge Tidy: {found} title suggestions ready for review')


def suggest_untitled(stash, log, conn, redo=False):
    cfg = ai_settings(stash, 'vision')
    scenes = all_scenes(stash)
    if redo:
        save('titles.json', {k: v for k, v in pending().items() if v.get('kind') != 'untitled'})
        skip = set()
    else:
        skip = done_ids() | set(pending())
    todo = [s for s in scenes if not (s['title'] or '').strip() and s['id'] not in skip]
    counts = {}
    for s in scenes:
        for t in s['tags']:
            counts[(t['id'], t['name'])] = counts.get((t['id'], t['name']), 0) + 1
    vocab = [k for k, _ in sorted(counts.items(), key=lambda kv: -kv[1]) if not junk_tag(k[1])][:80]
    tag_by_name = {name.lower(): (tid, name) for tid, name in vocab}
    schema = {'type': 'object', 'properties': {
        'title': {'type': 'string'}, 'tags': {'type': 'array', 'items': {'type': 'string'}}},
        'required': ['title', 'tags']}
    tag_list = ', '.join(name for _, name in vocab) or '(none)'
    log.info(f'Lounge Tidy: {len(todo)} untitled scenes to look at with {cfg["visionModel"]}')
    found = 0
    for n, s in enumerate(todo):
        log.progress(n / max(1, len(todo)))
        images = []
        for key in ('screenshot', 'sprite'):
            url = s['paths'].get(key)
            if not url:
                continue
            try:
                images.append(base64.b64encode(fetch_bytes(conn, url)).decode())
            except Exception:
                pass  # no sprite generated yet: the cover alone will do
        if not images:
            continue
        try:
            prompt = (UNTITLED_FAMILY if cfg['family'] else UNTITLED_PROMPT).format(filename=s['files'][0]['basename'], tags=tag_list)
            out = ollama_chat(cfg, cfg['visionModel'], [{'role': 'user', 'content': prompt, 'images': images}], schema)
        except Exception as e:
            log.error(f'Lounge Tidy: scene {s["id"]} failed: {e}')
            continue
        title = re.sub(r'\s+', ' ', out.get('title') or '').strip().strip('"')
        if not title:
            continue
        have = {t['id'] for t in s['tags']}
        tags = []
        for name in out.get('tags') or []:
            hit = tag_by_name.get(str(name).strip().lower())
            if hit and hit[0] not in have and hit not in tags:
                tags.append(hit)
        path = s['files'][0]['path']
        store = pending()
        store[s['id']] = {'id': s['id'], 'kind': 'untitled', 'old': s['files'][0]['basename'], 'new': title,
                          'folder': os.path.basename(os.path.dirname(path)),
                          'tags': [{'id': tid, 'name': name} for tid, name in tags[:5]]}
        save('titles.json', store)
        found += 1
    log.progress(1)
    log.info(f'Lounge Tidy: {found} new titles ready for review')


def apply_titles(stash, items):
    store, log_ = pending(), load('applied.json', [])
    ids = [str(i['id']) for i in items]
    current = {s['id']: s for s in stash.call_GQL(
        'query($ids: [ID!]) { findScenes(ids: $ids, filter: { per_page: -1 }) { scenes { id title custom_fields tags { id } } } }',
        {'ids': ids})['findScenes']['scenes']}
    saved = []
    for item in items:
        sid = str(item['id'])
        s = current.get(sid)
        title = (item.get('title') or '').strip()
        if not s or not title:
            continue
        have = [t['id'] for t in s['tags']]
        add = [str(t) for t in item.get('tags') or [] if str(t) not in have]
        update = {'id': sid, 'title': title}
        if add:
            update['tag_ids'] = have + add
        if 'original_title' not in (s['custom_fields'] or {}):
            update['custom_fields'] = {'partial': {'original_title': s['title'] or ''}}
        stash.call_GQL('mutation($i: SceneUpdateInput!) { sceneUpdate(input: $i) { id } }', {'i': update})
        log_.insert(0, {'id': sid, 'old': s['title'] or '', 'new': title, 'added_tags': add, 'time': int(time.time())})
        store.pop(sid, None)
        saved.append(sid)
    save('titles.json', store)
    save('applied.json', log_[:300])
    mark_done(saved)
    return {'saved': len(saved)}


def dismiss_titles(ids):
    store = pending()
    for i in ids:
        store.pop(str(i), None)
    save('titles.json', store)
    mark_done([str(i) for i in ids])
    return {'dismissed': len(ids)}


def undo_title(stash, sid):
    log_ = load('applied.json', [])
    entry = next((e for e in log_ if e['id'] == str(sid)), None)
    if not entry:
        return {'undone': False}
    s = stash.call_GQL('query($id: ID!) { findScene(id: $id) { id tags { id } } }', {'id': entry['id']})['findScene']
    if s:
        update = {'id': entry['id'], 'title': entry['old'], 'custom_fields': {'remove': ['original_title']}}
        if entry.get('added_tags'):
            update['tag_ids'] = [t['id'] for t in s['tags'] if t['id'] not in entry['added_tags']]
        stash.call_GQL('mutation($i: SceneUpdateInput!) { sceneUpdate(input: $i) { id } }', {'i': update})
    save('applied.json', [e for e in log_ if e is not entry])
    return {'undone': True}


# ----------------------------------------------------------------- intros

FPS = 2
WINDOW = 45          # seconds of each scene to look at
CLOSE = 10           # max differing bits for two frames to count as the same picture
SHIFT = 2            # allow intros to start up to a second apart


def frame_hashes(path, window=WINDOW):
    """dHash of each frame in the first `window` seconds (FPS per second)."""
    cmd = ['ffmpeg', '-v', 'error', '-t', str(window), '-i', path,
           '-vf', f'fps={FPS},scale=9:8:flags=area,format=gray', '-f', 'rawvideo', '-']
    try:
        raw = subprocess.run(cmd, capture_output=True, timeout=180).stdout
    except (subprocess.TimeoutExpired, OSError):
        return []
    out = []
    for i in range(0, len(raw) - 71, 72):
        px = raw[i:i + 72]
        bits = 0
        for r in range(8):
            row = px[r * 9:(r + 1) * 9]
            for c in range(8):
                bits = (bits << 1) | (row[c] > row[c + 1])
        out.append(bits)
    return out


def same(fa, fb, k):
    if k >= len(fa):
        return False
    for d in range(-SHIFT, SHIFT + 1):
        j = k + d
        if 0 <= j < len(fb) and bin(fa[k] ^ fb[j]).count('1') <= CLOSE:
            return True
    return False


def detect_intro(frames):
    """Length in seconds of the opening most of these scenes share, and which scenes have it."""
    ids = [i for i in frames if frames[i]]
    n = len(ids)
    if n < 2:
        return None
    need = 1.0 if n == 2 else 0.6
    longest = max(len(frames[i]) for i in ids)
    last, misses, medoids = -1, 0, []
    for k in range(longest):
        best, best_id = 0, None
        for a in ids:
            c = sum(1 for b in ids if b == a or same(frames[a], frames[b], k))
            if c > best:
                best, best_id = c, a
        medoids.append(best_id)
        if best / n >= need:
            last, misses = k, 0
        else:
            misses += 1
            if misses > 2:
                break
    seconds = (last + 1) / FPS
    # Matching right to the end of the window means the same room or set, not an intro.
    if seconds < 2 or last >= longest - 2:
        return None
    has = {}
    for i in ids:
        hits = sum(1 for k in range(last + 1) if medoids[k] and same(frames[medoids[k]], frames[i], k))
        has[i] = hits >= 0.7 * (last + 1)
    return {'seconds': seconds, 'has': has}


SHARED_HEAD = 3 * FPS   # scenes must share their first 3 seconds to be grouped
SHARED_MIN = 3          # ...and at least this many must share it
SHARED_WINDOW = 25


def shared_groups(frames):
    """Group scenes (from any studio) whose openings match, e.g. a site's bumper on every upload."""
    left = {i for i, f in frames.items() if len(f) >= SHARED_HEAD}
    groups = []
    while left:
        members = []
        for a in left:
            m = [b for b in left if b == a or all(same(frames[a], frames[b], k) for k in range(SHARED_HEAD))]
            if len(m) > len(members):
                members = m
        if len(members) < SHARED_MIN:
            break
        hit = detect_intro({i: frames[i] for i in members})
        if hit:
            groups.append((members, hit))
        left -= set(members)
    return groups


def find_intros(stash, log, conn, redo=False):
    groups = {}
    for s in all_scenes(stash):
        if s['studio']:
            groups.setdefault(s['studio']['id'], {'name': s['studio']['name'], 'scenes': []})['scenes'].append(s)
    result = load('intros.json', {'studios': [], 'applied': {}, 'none': [], 'single': []})
    applied = result.get('applied', {})
    todo = {k: v for k, v in groups.items() if redo or k not in applied}
    found, none, single = [], [], []
    all_frames, covered = {}, set()
    for n, (sid, g) in enumerate(sorted(todo.items(), key=lambda kv: kv[1]['name'].lower())):
        log.progress(0.6 * n / max(1, len(todo)))
        scenes = g['scenes'][:40]
        if len(scenes) < 2:
            single.append(g['name'])
            continue
        frames = {s['id']: frame_hashes(s['files'][0]['path']) for s in scenes}
        all_frames.update(frames)
        hit = detect_intro(frames)
        if not hit:
            none.append(g['name'])
            continue
        with_intro = [s for s in scenes if hit['has'].get(s['id'])]
        covered.update(s['id'] for s in with_intro)
        found.append({
            'studio_id': sid, 'studio_name': g['name'], 'seconds': hit['seconds'], 'checked': len(scenes),
            'scenes': [{'id': s['id'], 'title': s['title'] or s['files'][0]['basename'], 'has_intro': bool(hit['has'].get(s['id']))}
                       for s in scenes],
            'sample_id': (with_intro or scenes)[0]['id'],
        })
        log.info(f'Lounge Tidy: {g["name"]}: {hit["seconds"]}s intro in {len(with_intro)} of {len(scenes)} scenes')

    # Second pass: openings shared across studios (or by scenes with no studio).
    by_id = {s['id']: s for s in all_scenes(stash)}
    rest = [i for i in by_id if i not in covered]
    for n, i in enumerate(rest):
        log.progress(0.6 + 0.35 * n / max(1, len(rest)))
        if i not in all_frames:
            all_frames[i] = frame_hashes(by_id[i]['files'][0]['path'], SHARED_WINDOW)
    for members, hit in shared_groups({i: all_frames[i] for i in rest}):
        scenes = [by_id[i] for i in members]
        studios = sorted({(s['studio'] or {}).get('name') or 'no studio' for s in scenes})
        sample = next((s for s in scenes if hit['has'].get(s['id'])), scenes[0])
        found.append({
            'studio_id': 'shared-' + sample['id'], 'shared': True,
            'studio_name': f'Shared intro in {len(scenes)} scenes',
            'studios': studios[:8] + ([f'{len(studios) - 8} more'] if len(studios) > 8 else []),
            'seconds': hit['seconds'], 'checked': len(scenes),
            'scenes': [{'id': s['id'], 'title': s['title'] or s['files'][0]['basename'], 'has_intro': bool(hit['has'].get(s['id']))}
                       for s in scenes],
            'sample_id': sample['id'],
        })
        log.info(f'Lounge Tidy: shared {hit["seconds"]}s intro in {len(scenes)} scenes from {len(studios)} studios')
    log.progress(1)
    save('intros.json', {'studios': found, 'applied': applied, 'none': sorted(none), 'single': sorted(single),
                         'checked_at': int(time.time())})
    log.info(f'Lounge Tidy: intros found for {len(found)} studios')


def regenerate_previews(stash, groups):
    """Regenerate previews per intro length so they leave the intro out. groups: {seconds: [scene ids]}"""
    g = stash.call_GQL('{ configuration { general { previewSegments previewSegmentDuration previewExcludeEnd previewPreset } } }')
    g = g['configuration']['general']
    jobs = []
    for seconds, ids in groups.items():
        if not ids:
            continue
        opts = {'previewSegments': g['previewSegments'], 'previewSegmentDuration': g['previewSegmentDuration'],
                'previewExcludeStart': str(seconds), 'previewExcludeEnd': g['previewExcludeEnd'], 'previewPreset': g['previewPreset']}
        jobs.append(stash.call_GQL('mutation($i: GenerateMetadataInput!) { metadataGenerate(input: $i) }',
                                   {'i': {'sceneIDs': ids, 'previews': True, 'imagePreviews': False,
                                          'overwrite': True, 'previewOptions': opts}})['metadataGenerate'])
    return jobs


def apply_intros(stash, items):
    data = load('intros.json', {'studios': [], 'applied': {}})
    groups = {}
    for item in items:
        seconds = round(float(item['seconds']) * 2) / 2
        ids = [str(i) for i in item.get('scene_ids') or []]
        existing = {}
        if item.get('shared') and ids:
            existing = {s['id']: float((s['custom_fields'] or {}).get('intro_seconds') or 0) for s in stash.call_GQL(
                'query($ids: [ID!]) { findScenes(ids: $ids, filter: { per_page: -1 }) { scenes { id custom_fields } } }',
                {'ids': ids})['findScenes']['scenes']}
        for sid in ids:
            value = max(seconds, existing.get(sid, 0))
            stash.call_GQL('mutation($i: SceneUpdateInput!) { sceneUpdate(input: $i) { id } }',
                           {'i': {'id': sid, 'custom_fields': {'partial': {'intro_seconds': value}}}})
            groups.setdefault(value, []).append(sid)
        data.setdefault('applied', {})[str(item['studio_id'])] = {
            'studio_name': item.get('studio_name'), 'seconds': seconds, 'scene_ids': ids}
        data['studios'] = [s for s in data.get('studios', []) if s['studio_id'] != str(item['studio_id'])]
    save('intros.json', data)
    return {'jobs': regenerate_previews(stash, groups)}


def dismiss_intro(studio_id):
    data = load('intros.json', {'studios': []})
    data['studios'] = [s for s in data.get('studios', []) if s['studio_id'] != str(studio_id)]
    save('intros.json', data)
    return {'dismissed': True}


def clear_intro(stash, studio_id):
    data = load('intros.json', {'studios': [], 'applied': {}})
    entry = data.get('applied', {}).pop(str(studio_id), None)
    if not entry:
        return {'cleared': False}
    for sid in entry['scene_ids']:
        stash.call_GQL('mutation($i: SceneUpdateInput!) { sceneUpdate(input: $i) { id } }',
                       {'i': {'id': sid, 'custom_fields': {'remove': ['intro_seconds']}}})
    g = stash.call_GQL('{ configuration { general { previewExcludeStart } } }')['configuration']['general']
    save('intros.json', data)
    jobs = regenerate_previews(stash, {g['previewExcludeStart'] or '0': entry['scene_ids']})
    return {'cleared': True, 'jobs': jobs}



# -------------------------------------------------------------- after dark
# One scan, three steps, each resumable (only what's new unless redo):
#   heat    sample frames from each scene; the vision model scores how explicit each is;
#           the hottest clear one is saved as frames/s<id>.jpg (Lounge's After dark pictures)
#   bodies  for each performer, the best full-body nude frame from her scenes, cropped to
#           a portrait, saved as frames/p<id>.jpg (After dark's full-body pictures)
#   text    the text model writes an explicit title and description per scene
# Everything stays in plugin-data (heat.json, bodies.json, dirty.json, frames/), never in
# Stash itself, so none of it shows on Stash's own pages. Lounge reads it with dark_data.

SAMPLES = 10          # frames looked at per scene
SAMPLE_WIDTH = 448    # what the vision model sees
FRAME_WIDTH = 1280    # the saved picture
DIRTY_BATCH = 4

HEAT_PROMPT = """These {n} images are frames from one video in a private adult collection, in time order, numbered 1 to {n}.
Everyone shown is an adult. For each frame give:
- heat: 0 to 10, how sexually explicit it is. 0 = no nudity (talking, titles, scenery, fully clothed). 3 = partial nudity or teasing.
  6 = full nudity or obvious sexual touching. 8 = a sex act clearly visible. 10 = the most graphic, close and unmistakable.
- clear: 0 to 10, how good a still picture it is: sharp, well lit, bodies and faces clearly visible, not blurred,
  not mid-transition, no large text over it.
Then describe, in one frank and explicit sentence, what is happening in the frame with the highest heat.
Answer only with JSON."""

BODY_PROMPT = """These {n} images are frames from videos of one adult performer, {name}, in a private adult collection.
For each frame give:
- body: 0 to 10, how well it shows one woman's whole body (head to at least the knees), nude or nearly nude,
  sharp and well lit, ideally facing the camera, with nobody else covering her. 0 if her body isn't shown
  or the frame is mostly someone else.
- x: where the middle of her body is across the frame, from 0 (left edge) to 1 (right edge).
Answer only with JSON."""

DIRTY_SYSTEM = """You write titles and descriptions for a private adult video library that only its owner sees.
Make them filthy, horny and explicit: plain crude words, no euphemisms, no coyness.
Base them only on the facts given for each video: its title, studio, performers, tags and what its hottest
moment shows. Use the performers' names when given; never invent names, places or acts that aren't there.
Everyone is an adult: never describe or imply anyone being under 18.
Title: up to 10 words, Title Case, no emoji, no hashtags, no site names.
Description: 2 or 3 sentences.
Answer only with JSON."""

PERFORMERS_Q = ('query { findPerformers(performer_filter: { scene_count: { value: 0, modifier: GREATER_THAN } }, '
                'filter: { per_page: -1 }) { performers { id name gender } } }')


_FRAMES = None


def frames_dir():
    """Where After dark's frames go. Normally plugin-data, which plugin updates leave alone, reached by Stash
    (which serves <plugin>/assets/ at /plugin/lounge-tidy/assets/) through the link assets/frames. Where a link
    can't be made (Windows without the right, some file systems) they go straight into assets/frames instead,
    and an update of the plugin means scanning again."""
    global _FRAMES
    if _FRAMES:
        return _FRAMES
    keep = os.path.join(STORE, 'frames')
    os.makedirs(keep, exist_ok=True)
    link = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets', 'frames')
    if os.path.islink(link) and os.path.realpath(link) == os.path.realpath(keep):
        _FRAMES = keep
    elif os.path.isdir(link) and not os.path.islink(link):
        _FRAMES = link  # a real folder: links aren't possible here
    else:
        try:
            os.makedirs(os.path.dirname(link), exist_ok=True)
            if os.path.lexists(link):
                os.remove(link)  # a link to the wrong place (plugins kept elsewhere), or one unpacked as a plain file
            os.symlink(os.path.relpath(keep, os.path.dirname(link)), link)
            _FRAMES = keep
        except OSError:
            if os.path.islink(link) and os.path.isdir(link):
                _FRAMES = os.path.realpath(link)  # read-only plugins folder with a working link
            else:
                os.makedirs(link, exist_ok=True)
                _FRAMES = link
    return _FRAMES


def ensure_frames_link():
    frames_dir()


def grab(path, t, width=None, vf=None):
    filt = vf or (f'scale={width}:-2' if width else 'null')
    try:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{max(0, t):.2f}', '-i', path, '-frames:v', '1',
                            '-vf', filt, '-q:v', '3', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-'],
                           capture_output=True, timeout=90)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return r.stdout if r.returncode == 0 and r.stdout else None


def sample_times(duration, intro):
    if not duration:
        return []
    lo = min(max(intro + 5, duration * 0.08), duration * 0.5)
    hi = duration * 0.95
    n = SAMPLES if duration > 60 else max(3, int(duration // 8))
    return [lo + (hi - lo) * (k + 0.5) / n for k in range(n)]


def write_frame(name, data):
    path = os.path.join(frames_dir(), name)
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(data)
    os.replace(tmp, path)


def clamp(v, lo=0, hi=10):
    try:
        return max(lo, min(hi, int(round(float(v)))))
    except (TypeError, ValueError):
        return lo


def dark_heat(stash, log, cfg, scenes, redo, limit, part, performers):
    heat = {} if redo else load('heat.json', {})
    todo = [s for s in scenes if s['id'] not in heat][:limit or None]
    log.info(f'Lounge Tidy: standout frames for {len(todo)} scenes with {cfg["visionModel"]}')
    schema = {'type': 'object', 'properties': {
        'frames': {'type': 'array', 'items': {'type': 'object', 'properties': {
            'heat': {'type': 'integer'}, 'clear': {'type': 'integer'}}, 'required': ['heat', 'clear']}},
        'description': {'type': 'string'}}, 'required': ['frames', 'description']}
    for n, s in enumerate(todo):
        part(n / max(1, len(todo)))
        f = s['files'][0]
        intro = float((s['custom_fields'] or {}).get('intro_seconds') or 0)
        times, images = [], []
        for t in sample_times(f.get('duration') or 0, intro):
            img = grab(f['path'], t, SAMPLE_WIDTH)
            if img:
                times.append(t)
                images.append(base64.b64encode(img).decode())
        if not images:
            log.warning(f'Lounge Tidy: scene {s["id"]}: no frames could be read from {f["path"]}')
            continue
        try:
            out = ollama_chat(cfg, cfg['visionModel'], [{'role': 'user', 'content': HEAT_PROMPT.format(n=len(images)), 'images': images}], schema)
        except Exception as e:
            log.error(f'Lounge Tidy: scene {s["id"]} failed: {e}')
            continue
        rows = out.get('frames') or []
        scored = [[round(t, 1), clamp((rows[k] if k < len(rows) else {}).get('heat')), clamp((rows[k] if k < len(rows) else {}).get('clear'))]
                  for k, t in enumerate(times)]
        best = max(scored, key=lambda x: x[1] * 3 + x[2] - (6 if x[2] < 4 else 0))
        big = grab(f['path'], best[0], FRAME_WIDTH)
        if not big:
            continue
        write_frame(f's{s["id"]}.jpg', big)
        heat[s['id']] = {'v': int(time.time()), 't': best[0], 'heat': max(x[1] for x in scored), 'frames': scored,
                         'desc': re.sub(r'\s+', ' ', out.get('description') or '').strip()[:400]}
        save('heat.json', heat)
    return len(todo)


def dark_bodies(stash, log, cfg, scenes, redo, limit, part, performers):
    heat = load('heat.json', {})
    bodies = {} if redo else load('bodies.json', {})
    cast = {s['id']: [p['id'] for p in s['performers']] for s in scenes}
    files = {s['id']: s['files'][0]['path'] for s in scenes}
    people = [p for p in performers
              if (p.get('gender') or '') != 'MALE' and p['id'] not in bodies][:limit or None]
    log.info(f'Lounge Tidy: full-body pictures for {len(people)} performers')
    schema = {'type': 'object', 'properties': {'frames': {'type': 'array', 'items': {'type': 'object', 'properties': {
        'body': {'type': 'integer'}, 'x': {'type': 'number'}}, 'required': ['body', 'x']}}}, 'required': ['frames']}
    for n, p in enumerate(people):
        part(n / max(1, len(people)))
        mine = [sid for sid, ids in cast.items() if p['id'] in ids and sid in heat]
        picks = []  # her solo scenes first, then the rest; their hottest clear moments
        for sid in sorted(mine, key=lambda i: (len(cast[i]) > 1, -heat[i]['heat'])):
            for t, h, c in sorted(heat[sid]['frames'], key=lambda x: -(x[1] * 2 + x[2]))[:3]:
                if h >= 3 and c >= 4:
                    picks.append((sid, t))
            if len(picks) >= 8:
                break
        images, used = [], []
        for sid, t in picks[:8]:
            img = grab(files[sid], t, SAMPLE_WIDTH)
            if img:
                images.append(base64.b64encode(img).decode())
                used.append((sid, t))
        if not images:
            bodies[p['id']] = {'v': 0, 'none': True}
            save('bodies.json', bodies)
            continue
        try:
            out = ollama_chat(cfg, cfg['visionModel'], [{'role': 'user', 'content': BODY_PROMPT.format(n=len(images), name=p['name']), 'images': images}], schema)
        except Exception as e:
            log.error(f'Lounge Tidy: performer {p["id"]} failed: {e}')
            continue
        rows = out.get('frames') or []
        rated = []
        for k, (sid, t) in enumerate(used):
            r = rows[k] if k < len(rows) else {}
            try:
                x = min(1.0, max(0.0, float(r.get('x') if r.get('x') is not None else 0.5)))
            except (TypeError, ValueError):
                x = 0.5
            rated.append((clamp(r.get('body')), x, sid, t))
        score, x, sid, t = max(rated, key=lambda r: r[0])
        if score < 4:
            bodies[p['id']] = {'v': 0, 'none': True, 'score': score}
            save('bodies.json', bodies)
            continue
        vf = f"crop=w='min(iw,ih*2/3)':h=ih:x='max(0,min(iw-ow,{x:.3f}*iw-ow/2))':y=0,scale=-2:1200"  # a 2:3 portrait around her
        big = grab(files[sid], t, vf=vf)
        if not big:
            continue
        write_frame(f'p{p["id"]}.jpg', big)
        bodies[p['id']] = {'v': int(time.time()), 'scene': sid, 't': t, 'score': score}
        save('bodies.json', bodies)
    return len(people)


def dark_text(stash, log, cfg, scenes, redo, limit, part, performers):
    heat = load('heat.json', {})
    dirty = {} if redo else load('dirty.json', {})
    todo = [s for s in scenes if s['id'] not in dirty][:limit or None]
    log.info(f'Lounge Tidy: After dark titles for {len(todo)} scenes with {cfg["titleModel"]}')
    schema = {'type': 'object', 'properties': {'videos': {'type': 'array', 'items': {'type': 'object', 'properties': {
        'id': {'type': 'string'}, 'title': {'type': 'string'}, 'description': {'type': 'string'}},
        'required': ['id', 'title', 'description']}}}, 'required': ['videos']}
    for n in range(0, len(todo), DIRTY_BATCH):
        part(n / max(1, len(todo)))
        batch = todo[n:n + DIRTY_BATCH]
        facts = [{
            'id': s['id'],
            'title': s['title'] or os.path.splitext(s['files'][0]['basename'])[0],
            'studio': (s['studio'] or {}).get('name'),
            'performers': [p['name'] for p in s['performers']],
            'tags': [t['name'] for t in s['tags'] if not junk_tag(t['name'])][:20],
            'details': (s['details'] or '')[:500],
            'hottest moment': (heat.get(s['id']) or {}).get('desc') or '',
        } for s in batch]
        try:
            out = ollama_chat(cfg, cfg['titleModel'], [
                {'role': 'system', 'content': DIRTY_SYSTEM},
                {'role': 'user', 'content': 'Write a title and description for each of these videos:\n' + json.dumps(facts, ensure_ascii=False)}],
                schema)
        except Exception as e:
            log.error(f'Lounge Tidy: After dark titles failed for {[s["id"] for s in batch]}: {e}')
            continue
        got = {str(v.get('id')): v for v in out.get('videos') or []}
        for s in batch:
            v = got.get(s['id']) or {}
            title = re.sub(r'\s+', ' ', v.get('title') or '').strip().strip('"')
            if title:
                dirty[s['id']] = {'t': title[:120], 'd': re.sub(r'\s+', ' ', v.get('description') or '').strip()[:700]}
        save('dirty.json', dirty)
    return len(todo)


def dark_scan(stash, log, conn, args):
    if plugin_settings(stash)['family']:
        log.info('Lounge Tidy: family mode is on in Lounge, so there is nothing to scan for')
        return
    ensure_frames_link()
    redo, limit = bool(args.get('redo')), int(args.get('limit') or 0)
    steps = [x for x in str(args.get('steps') or 'heat,bodies,text').split(',') if x in ('heat', 'bodies', 'text')]
    cfg = ai_settings(stash, *(['vision'] if {'heat', 'bodies'} & set(steps) else []), *(['text'] if 'text' in steps else []))
    q = 'query { findScenes(filter: { per_page: -1 }) { scenes { %s } } }' % SCENE_FIELDS.replace('performers { name }', 'performers { id name }')
    scenes = [s for s in stash.call_GQL(q)['findScenes']['scenes'] if s['files'] and JUNK_PATH not in s['files'][0]['path']]
    # Everything from Stash is fetched now: the session a task gets expires after an hour, and a scan takes longer.
    performers = stash.call_GQL(PERFORMERS_Q)['findPerformers']['performers'] if 'bodies' in steps else []
    run = {'heat': dark_heat, 'bodies': dark_bodies, 'text': dark_text}
    for k, step in enumerate(steps):
        part = (lambda k: lambda f: log.progress((k + f) / len(steps)))(k)
        n = run[step](stash, log, cfg, scenes, redo, limit, part, performers)
        log.info(f'Lounge Tidy: after dark step "{step}" looked at {n}')
    log.progress(1)


def dark_data():
    heat, dirty, bodies = load('heat.json', {}), load('dirty.json', {}), load('bodies.json', {})
    scenes = {}
    for sid in set(heat) | set(dirty):
        e = {}
        if sid in heat:
            e['v'], e['h'] = heat[sid]['v'], heat[sid]['heat']
        if sid in dirty:
            e['t'], e['d'] = dirty[sid]['t'], dirty[sid]['d']
        scenes[sid] = e
    return {'scenes': scenes, 'performers': {pid: b['v'] for pid, b in bodies.items() if b.get('v')},
            'counts': {'frames': len(heat), 'titles': len(dirty), 'bodies': sum(1 for b in bodies.values() if b.get('v')),
                       'noBody': sum(1 for b in bodies.values() if not b.get('v'))}}


def dark_clear(kind, sid):
    name = {'scene': 'heat.json', 'title': 'dirty.json', 'body': 'bodies.json'}[kind]
    store = load(name, {})
    store.pop(str(sid), None)
    save(name, store)
    return {'cleared': True}


# ------------------------------------------------------------------- main

def migrate_old_store():
    """Lounge 0.2 kept Tidy's files in <plugins>/lounge/tidy; move them once."""
    old = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lounge', 'tidy')
    if not os.path.isdir(old) or os.path.isdir(STORE):
        return
    os.makedirs(STORE, exist_ok=True)
    for name in os.listdir(old):
        if name.endswith('.json'):
            try:
                with open(os.path.join(old, name)) as src, open(os.path.join(STORE, name), 'w') as dst:
                    dst.write(src.read())
            except OSError:
                pass


def state(stash):
    return {
        'titles': list(pending().values()),
        'applied': load('applied.json', [])[:60],
        'intros': load('intros.json', {'studios': [], 'applied': {}, 'none': [], 'single': []}),
        'settings': plugin_settings(stash),
    }


def main():
    global STORE
    data = json.loads(sys.stdin.read())
    args = data.get('args') or {}
    mode = args.get('mode')
    import stashapi.log as log
    from stashapi.stashapp import StashInterface
    conn = data['server_connection']
    STORE = os.path.join(conn.get('Dir') or os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                         'plugin-data', PLUGIN)
    migrate_old_store()
    if mode == 'dark_data':  # quick read for Lounge, no Stash connection needed
        return dark_data()
    if mode == 'check':  # the settings page testing an AI server before saving it; also says what Automatic uses
        out = ai.check(args.get('server') or 'ollama', args.get('url') or '', args.get('key') or '')
        if out.get('ok'):
            names, picked, cfg = {m['name'] for m in out['models']}, load('ai.json', {}), {'_models': out['models'], 'family': bool(args.get('family'))}
            out['auto'] = {}
            for kind in ('text', 'vision'):
                try:
                    slot = memory_slot(kind, cfg['family'])
                    out['auto'][kind] = picked[slot] if picked.get(slot) in names else ai.pick_model(cfg, kind)
                except ai.AIError:
                    out['auto'][kind] = None
        return out
    stash = StashInterface(conn)
    redo = bool(args.get('redo'))
    if mode == 'state':
        return state(stash)
    if mode == 'titles':
        return suggest_titles(stash, log, conn, redo)
    if mode == 'untitled':
        return suggest_untitled(stash, log, conn, redo)
    if mode == 'intros':
        return find_intros(stash, log, conn, redo)
    if mode == 'dark_scan':
        return dark_scan(stash, log, conn, args)
    if mode == 'dark_clear':
        return dark_clear(args['kind'], args['id'])
    if mode == 'apply_titles':
        return apply_titles(stash, args.get('items') or [])
    if mode == 'dismiss_titles':
        return dismiss_titles(args.get('ids') or [])
    if mode == 'undo_title':
        return undo_title(stash, args['id'])
    if mode == 'apply_intros':
        return apply_intros(stash, args.get('items') or [])
    if mode == 'dismiss_intro':
        return dismiss_intro(args['studio_id'])
    if mode == 'clear_intro':
        return clear_intro(stash, args['studio_id'])
    raise ValueError(f'Unknown mode {mode!r}')


if __name__ == '__main__':
    out = sys.stdout
    try:
        # Stash reads stdout as the plugin result; keep library chatter off it.
        with contextlib.redirect_stdout(sys.stderr):
            result = main()
        out.write(json.dumps({'output': 'ok' if result is None else result}))
    except Exception as e:
        out.write(json.dumps({'error': f'{type(e).__name__}: {e}'}))

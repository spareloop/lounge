"""Talking to the AI server: Ollama, or any OpenAI-compatible server you run yourself
(LM Studio, llama.cpp, KoboldCpp, vLLM, text-generation-webui...), on this machine or another one.

Settings (Lounge Tidy's plugin settings):
  aiServer   'ollama' or 'openai'          (default: ollama)
  aiUrl      the server's address           (default: found automatically, see CANDIDATES)
  aiKey      an API key, only if your server asks for one
  titleModel, visionModel                   (default: the best installed one, see RECOMMENDED)
"""
import base64
import json
import re
import threading
import time
import urllib.error
import urllib.request

DIRECT = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # local network: never through a proxy

# Where an AI server usually is, tried in order when no address is set: on this machine, on the Docker
# host (Stash in Docker), and a container called "ollama" on the same Docker network.
CANDIDATES = {
    'ollama': ['http://localhost:11434', 'http://host.docker.internal:11434', 'http://ollama:11434', 'http://172.17.0.1:11434'],
    'openai': ['http://localhost:1234', 'http://localhost:8080', 'http://localhost:5001', 'http://localhost:8000',
               'http://host.docker.internal:1234', 'http://host.docker.internal:8080', 'http://host.docker.internal:5001'],
}

# Model families known to do this job well, best first, used when no model is chosen. Matched anywhere in the
# installed model's name, so community builds (on Hugging Face, say) count too.
RECOMMENDED = {
    'text': ['gemma-?4', 'gemma-?3', 'qwen-?3', 'mistral-small', 'mistral-nemo', 'llama-?3'],
    'vision': ['gemma-?4', 'gemma-?3', 'qwen-?2\\.5-?vl', 'qwen-?3-?vl', 'minicpm-?v', 'llava', 'llama-?3\\.2-vision'],
}
FITS = {'text': 13, 'vision': 10}  # GB on disk, about what a 16 GB card holds with room to work
# Uncensored builds come first: ordinary models often refuse to describe adult scenes.
UNCENSORED = re.compile(r'uncensored|abliterated|heretic|nsfw', re.I)


class AIError(RuntimeError):
    pass


def _req(url, body=None, key='', timeout=900):
    headers = {'Content-Type': 'application/json'}
    if key:
        headers['Authorization'] = 'Bearer ' + key
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers=headers)
    with DIRECT.open(req, timeout=timeout) as r:
        return json.loads(r.read() or b'{}')


def _base(url, server):
    url = url.rstrip('/')
    if server == 'openai' and url.endswith('/v1'):
        url = url[:-3]
    return url


# ------------------------------------------------------------------ finding the server

def list_models(server, url, key=''):
    """[{name, vision (True/False/None if unknown), size (GB or None)}] or raises."""
    base = _base(url, server)
    if server == 'ollama':
        tags = _req(base + '/api/tags', key=key, timeout=8).get('models') or []
        out = []
        for m in tags:
            vision = None
            try:
                info = _req(base + '/api/show', {'model': m['name']}, key=key, timeout=8)
                caps = info.get('capabilities')
                vision = ('vision' in caps) if isinstance(caps, list) else bool(info.get('projector_info'))
            except Exception:
                pass
            out.append({'name': m['name'], 'vision': vision, 'size': round((m.get('size') or 0) / 1e9, 1) or None})
        return out
    data = _req(base + '/v1/models', key=key, timeout=8).get('data') or []
    return [{'name': m.get('id'), 'vision': None, 'size': None} for m in data if m.get('id')]


def _answering(urls, server, key, wait=5):
    """The addresses where something answers, in the order given. All are tried at once: looking up a name
    that doesn't exist can take many seconds."""
    up = {}

    def probe(u):
        try:
            _req(_base(u, server) + ('/api/tags' if server == 'ollama' else '/v1/models'), key=key, timeout=wait)
            up[u] = True
        except Exception:
            up[u] = False

    for u in urls:
        threading.Thread(target=probe, args=(u,), daemon=True).start()
    end = time.monotonic() + wait
    while time.monotonic() < end:
        # Done once an address has answered and none before it can still turn up.
        for u in urls:
            if u not in up:
                break
            if up[u]:
                return [x for x in urls if up.get(x)]
        else:
            return []
        # A later one has answered: give the earlier ones a moment, then go with it.
        if any(up.values()) and time.monotonic() > end - wait + 1.5:
            break
        time.sleep(.05)
    return [x for x in urls if up.get(x)]


def find_server(cfg):
    """The settings with a working address filled in, or raises AIError explaining what was tried."""
    server = cfg.get('aiServer') or 'ollama'
    key = cfg.get('aiKey') or ''
    url = (cfg.get('aiUrl') or cfg.get('ollamaUrl') or '').strip()
    what = 'Ollama' if server == 'ollama' else 'an OpenAI-compatible server'
    for u in [url] if url else _answering(CANDIDATES.get(server, []), server, key):
        try:
            return {**cfg, 'aiServer': server, 'aiUrl': u, '_models': list_models(server, u, key)}
        except Exception:
            continue
    if not url:
        raise AIError(f'Didn’t find {what} on this computer, on the Docker host or in a container next to Stash. '
                      'If it runs on another computer, enter its address.')
    raise AIError(f'Couldn’t reach {what} at {url}. Check the address, '
                  'and that the server allows connections from the Stash machine.')


def pick_model(cfg, kind):
    """The chosen model, else the best installed one: an uncensored build of a known-good family, then any
    known-good family, then any uncensored build, then anything that fits (seeing images, for vision)."""
    chosen = (cfg.get('titleModel' if kind == 'text' else 'visionModel') or '').strip()
    if chosen:
        return chosen
    models = [m for m in (cfg.get('_models') or []) if kind == 'text' or m['vision'] is not False]
    family = lambda m: next((i for i, f in enumerate(RECOMMENDED[kind]) if re.search(f, m['name'], re.I)), None)
    passes = [
        *([lambda m: family(m) is not None and not UNCENSORED.search(m['name'])] if cfg.get('family') else []),
        lambda m: UNCENSORED.search(m['name']) and family(m) is not None,
        lambda m: family(m) is not None,
        lambda m: UNCENSORED.search(m['name']),
        lambda m: kind == 'text' or m['vision'],
    ]
    # Prefer what fits a typical 16 GB graphics card (a model that doesn't fit runs many times slower): the
    # biggest that fits for writing, and for pictures (looked at hundreds of times) nothing over 12B-class.
    cap = FITS[kind]
    def rank(m):
        size = m.get('size') or 0
        return (family(m) if family(m) is not None else 99, size > cap, -size if size <= cap else size)
    for ok in passes:
        hits = [m for m in models if ok(m)]
        if hits:
            return sorted(hits, key=rank)[0]['name']
    raise AIError(f'No {"vision " if kind == "vision" else ""}model chosen. Pick one in Tidy up’s settings.')


def check(server, url, key=''):
    """For the settings page: can we reach it, and what's installed."""
    try:
        cfg = find_server({'aiServer': server, 'aiUrl': url, 'aiKey': key})
        return {'ok': True, 'server': cfg['aiServer'], 'url': cfg['aiUrl'], 'models': cfg['_models']}
    except AIError as e:
        return {'ok': False, 'error': str(e)}


# ------------------------------------------------------------------ chatting

def _json_out(text):
    text = re.sub(r'^```(?:json)?|```$', '', (text or '').strip()).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r'\{.*\}', text, re.S)  # some servers wrap the JSON in prose
        if not m:
            raise
        return json.loads(m.group(0))


def _ollama(cfg, model, messages, schema, temperature):
    body = {'model': model, 'messages': messages, 'stream': False, 'format': schema,
            'options': {'temperature': temperature, 'num_predict': 4096}, 'keep_alive': '10m', 'think': False}
    url = _base(cfg['aiUrl'], 'ollama') + '/api/chat'
    try:
        resp = _req(url, body, cfg.get('aiKey') or '')
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors='replace')
        if 'think' not in detail:
            raise AIError(f'Ollama refused the request for {model}: {detail[:300]}') from e
        body.pop('think')  # older models reject the think switch
        resp = _req(url, body, cfg.get('aiKey') or '')
    return _json_out(resp['message']['content'])


def _openai(cfg, model, messages, schema, temperature):
    msgs = []
    for m in messages:  # Ollama-style images → OpenAI content parts
        if m.get('images'):
            parts = [{'type': 'text', 'text': m['content']}]
            parts += [{'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + (i if isinstance(i, str) else base64.b64encode(i).decode())}}
                      for i in m['images']]
            msgs.append({'role': m['role'], 'content': parts})
        else:
            msgs.append({'role': m['role'], 'content': m['content']})
    url = _base(cfg['aiUrl'], 'openai') + '/v1/chat/completions'
    # Structured output where the server supports it; plain JSON mode or just the prompt where it doesn't.
    formats = [{'type': 'json_schema', 'json_schema': {'name': 'answer', 'schema': schema}}, {'type': 'json_object'}, None]
    last = None
    for fmt in formats:
        body = {'model': model, 'messages': msgs, 'temperature': temperature, 'max_tokens': 4096, 'stream': False}
        if fmt:
            body['response_format'] = fmt
        try:
            resp = _req(url, body, cfg.get('aiKey') or '')
            return _json_out(resp['choices'][0]['message']['content'])
        except urllib.error.HTTPError as e:
            last = e.read().decode(errors='replace')[:300]
            if e.code not in (400, 422, 500):
                break
    raise AIError(f'The server refused the request for {model}: {last}')


def chat(cfg, model, messages, schema, tries=2):
    """JSON from the model, following schema. Messages may carry 'images' (base64 JPEG) Ollama-style."""
    run = _ollama if (cfg.get('aiServer') or 'ollama') == 'ollama' else _openai
    for k in range(tries):
        try:
            return run(cfg, model, messages, schema, 0.3 + 0.3 * k)
        except json.JSONDecodeError:  # the model rambled; a second go at a different temperature usually works
            if k == tries - 1:
                raise

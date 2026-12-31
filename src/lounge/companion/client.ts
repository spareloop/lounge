// The voice companion's connection, microphone and speaker. One per browser tab, outside any page,
// so the conversation carries on while you move around Lounge.
import { effective } from '../settings/store';
import { screenContext } from './context';

export type VoiceState = 'off' | 'connecting' | 'idle' | 'recording' | 'listening' | 'thinking' | 'speaking' | 'error';
export interface Line { who: 'you' | 'her'; text: string }
export interface Action { do: string; query?: string; rating?: number }

interface Snapshot { state: VoiceState; lines: Line[]; error: string | null; caption: string | null; voices: string[] }

let snap: Snapshot = { state: 'off', lines: [], error: null, caption: null, voices: [] };
const subs = new Set<() => void>();
const set = (patch: Partial<Snapshot>) => { snap = { ...snap, ...patch }; subs.forEach(f => f()); };
export const voiceSnapshot = () => snap;
export const busy = () => snap.state === 'recording' || snap.state === 'listening' || snap.state === 'thinking' || snap.state === 'speaking' || snap.state === 'connecting' || !!playing || wanted;
export let lastUserAt = 0;   // when you last said something
export let lastRemarkAt = 0; // when she last spoke up on her own
export const onVoiceChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

let actionHandler: (a: Action) => void = () => {};
export const setActionHandler = (f: (a: Action) => void) => { actionHandler = f; };

// ------------------------------------------------------------- connection

let sock: WebSocket | null = null;
let opening: Promise<WebSocket> | null = null;

function connect(): Promise<WebSocket> {
  if (sock && sock.readyState === WebSocket.OPEN) return Promise.resolve(sock);
  if (opening) return opening;
  set({ state: 'connecting', error: null });
  opening = new Promise((resolve, reject) => {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/lounge-voice/ws`);
    ws.binaryType = 'blob';
    ws.onopen = () => {
      sock = ws;
      opening = null;
      const s = effective();
      ws.send(JSON.stringify({ type: 'hello', name: s.companionName || 'Roxy', voice: s.companionVoice || 'builtin' }));
      set({ state: 'idle' });
      resolve(ws);
    };
    ws.onclose = e => {
      if (sock === ws) sock = null;
      opening = null;
      const why = e.code === 4401 ? 'Your Stash session has ended. Reload the page and sign in again.'
        : e.code === 1000 ? null : 'The voice companion isn’t reachable. Is Lounge Voice running?';
      stopSpeaking();
      set({ state: why ? 'error' : 'off', error: why });
      reject(new Error(why || 'closed'));
    };
    ws.onmessage = e => (typeof e.data === 'string' ? onText(JSON.parse(e.data)) : enqueue(e.data as Blob));
  });
  return opening;
}

export function sayHello() {
  if (sock && sock.readyState === WebSocket.OPEN) {
    const s = effective();
    sock.send(JSON.stringify({ type: 'hello', name: s.companionName || 'Roxy', voice: s.companionVoice || 'builtin' }));
  }
}

function onText(m: any) {
  if (m.type === 'hello') set({ voices: m.voices || [] });
  else if (m.type === 'state') set({ state: m.state });
  else if (m.type === 'heard') {
    if (m.text) push({ who: 'you', text: m.text });
    else set({ caption: 'I didn’t catch that.' });
  } else if (m.type === 'reply') {
    push({ who: 'her', text: m.text });
    set({ caption: m.text });
    if (m.action && m.action.do && m.action.do !== 'none') actionHandler(m.action);
  } else if (m.type === 'done') {
    finished = true;
    if (!playing) settle();
  } else if (m.type === 'error') set({ state: 'error', error: 'Something went wrong: ' + m.message });
}

const push = (l: Line) => set({ lines: [...snap.lines, l].slice(-30) });

// She speaks up on her own. extra: more facts for this remark (a scene she could suggest).
export async function nudge(reason: string, extra?: Record<string, unknown>) {
  if (busy()) return;
  lastRemarkAt = Date.now();
  const ws = await connect();
  ws.send(JSON.stringify({ type: 'context', ctx: { ...(await screenContext()), ...(extra || {}) } }));
  ws.send(JSON.stringify({ type: 'nudge', reason }));
}

export const keepConnected = () => connect().catch(() => {});

export async function sendText(text: string) {
  lastUserAt = Date.now();
  const ws = await connect();
  ws.send(JSON.stringify({ type: 'context', ctx: await screenContext() }));
  push({ who: 'you', text });
  stopSpeaking();
  ws.send(JSON.stringify({ type: 'text', text }));
}

export async function preview(voice: string) {
  const ws = await connect();
  stopSpeaking();
  ws.send(JSON.stringify({ type: 'preview', voice }));
}

export function newConversation() {
  set({ lines: [], caption: null });
  sock?.send(JSON.stringify({ type: 'reset' }));
}

export function disconnect() {
  stopSpeaking();
  sock?.close(1000);
  sock = null;
  set({ state: 'off', caption: null });
}

// ------------------------------------------------------------- microphone

let stream: MediaStream | null = null;
let streamTimer: ReturnType<typeof setTimeout> | undefined;
let recorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let startedAt = 0;
let wanted = false;

async function mic(): Promise<MediaStream> {
  clearTimeout(streamTimer);
  if (stream && stream.getAudioTracks().some(t => t.readyState === 'live')) return stream;
  stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return stream;
}

// The microphone stays open for a minute after you last spoke, so the next press starts instantly.
function releaseMicLater() {
  clearTimeout(streamTimer);
  streamTimer = setTimeout(() => { stream?.getTracks().forEach(t => t.stop()); stream = null; }, 60000);
}

export async function startTalking() {
  wanted = true;
  lastUserAt = Date.now();
  stopSpeaking();
  sock?.send(JSON.stringify({ type: 'stop' }));
  try {
    const [, s] = await Promise.all([connect(), mic()]);
    if (!wanted) { releaseMicLater(); return; } // let go before the microphone was ready
    chunks = [];
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(s, type ? { mimeType: type } : undefined);
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.start();
    startedAt = Date.now();
    duck(0.15);
    set({ state: 'recording', error: null, caption: null });
  } catch (e: any) {
    wanted = false;
    const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    set({ state: 'error', error: denied ? 'Lounge isn’t allowed to use the microphone. Allow it in the browser’s site settings.' : (e && e.message) || 'Couldn’t start the microphone.' });
  }
}

export async function stopTalking() {
  wanted = false;
  const r = recorder;
  recorder = null;
  if (!r) return;
  const short = Date.now() - startedAt < 400;
  await new Promise<void>(resolve => { r.onstop = () => resolve(); r.stop(); });
  releaseMicLater();
  if (short) { undock(); set({ state: 'idle' }); return; } // a tap, not speech
  const blob = new Blob(chunks, { type: r.mimeType });
  const ws = await connect();
  ws.send(JSON.stringify({ type: 'context', ctx: await screenContext() }));
  ws.send(await blob.arrayBuffer());
  set({ state: 'listening' });
}

export const isTalking = () => wanted;

// ---------------------------------------------------------------- speaker

const queue: Blob[] = [];
let playing: HTMLAudioElement | null = null;
let finished = true;

function enqueue(b: Blob) {
  finished = false;
  queue.push(b);
  if (!playing) playNext();
}

function playNext() {
  const b = queue.shift();
  if (!b) { playing = null; if (finished) settle(); return; }
  duck(0.3);
  const url = URL.createObjectURL(b);
  const a = new Audio(url);
  playing = a;
  const next = () => { URL.revokeObjectURL(url); if (playing === a) playNext(); };
  a.onended = next;
  a.onerror = next;
  a.play().catch(next);
}

function stopSpeaking() {
  queue.length = 0;
  finished = true;
  if (playing) { playing.pause(); playing = null; }
  undock();
}

function settle() {
  undock();
  if (snap.state !== 'recording' && snap.state !== 'error') set({ state: 'idle' });
  const was = snap.caption;
  setTimeout(() => { if (snap.caption === was && snap.state === 'idle') set({ caption: null }); }, 6000);
}

// Videos go quiet while you talk and while she does.
const volumes = new Map<HTMLVideoElement, number>();
function duck(level: number) {
  document.querySelectorAll('video').forEach(v => {
    if (!volumes.has(v)) volumes.set(v, v.volume);
    v.volume = Math.min(volumes.get(v)!, level);
  });
}
function undock() {
  volumes.forEach((vol, v) => { v.volume = vol; });
  volumes.clear();
}

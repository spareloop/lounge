// The voice companion's button, captions and panel. Hold V (or hold the button) to talk;
// a quick click opens the panel with the conversation and a box to type in.
import { Icon } from '../components/Icon';
import { React, useContext, useEffect, useRef, useState } from '../react';
import { effective, setSetting, useSettings } from '../settings/store';
import { ShellContext } from '../shell/context';
import { runAction } from './actions';
import { remarkNow, startProactive } from './proactive';
import { isTalking, newConversation, onVoiceChange, sendText, setActionHandler, startTalking, stopTalking, voiceSnapshot } from './client';

const HOLD_MS = 180;

function useVoice() {
  const [, force] = useState(0);
  useEffect(() => onVoiceChange(() => force(n => n + 1)), []);
  return voiceSnapshot();
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

const LABEL: Record<string, string> = {
  off: 'Hold V to talk', connecting: 'Connecting…', idle: 'Hold V to talk', recording: 'Listening… let go when you’re done',
  listening: 'Got it…', thinking: 'Thinking…', speaking: 'Talking', error: 'Something’s wrong',
};

export function Companion() {
  const v = useVoice();
  const shell = useContext(ShellContext);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout>>();
  const held = useRef(false);
  const log = useRef<HTMLDivElement>(null);
  const name = effective().companionName || 'Roxy';
  const chatty = useSettings().companionChatty || 'off';
  useEffect(() => { startProactive(); }, []);
  const toggleChatty = () => {
    const next = chatty === 'off' ? 'sometimes' : 'off';
    setSetting('companionChatty', next);
    setNote(next === 'off' ? `${name} will only talk when you do.` : `${name} will chat on her own now.`);
  };

  // Actions go to whichever page is showing now.
  useEffect(() => {
    setActionHandler(a => { runAction(a, shell).then(msg => setNote(msg), e => setNote(String(e.message || e))); });
  }, [shell]);
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(null), 5000); return () => clearTimeout(t); } return undefined; }, [note]);

  const toggleRef = useRef(toggleChatty);
  toggleRef.current = toggleChatty;
  // Hold V anywhere to talk. Capture phase, so the player's own keys don't take it.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if ((e.key === 'r' || e.key === 'R') && !e.shiftKey) { // R: she says something now
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) remarkNow();
        return;
      }
      if (e.key !== 'v' && e.key !== 'V') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.shiftKey) { toggleRef.current(); return; } // Shift+V: talks on her own, or not
      if (!isTalking()) startTalking();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key !== 'v' && e.key !== 'V') return;
      if (isTalking()) { e.preventDefault(); e.stopImmediatePropagation(); stopTalking(); }
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); };
  }, []);

  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [v.lines.length, open]);

  // On the button: press and hold talks, a quick click opens the panel.
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    held.current = false;
    holdTimer.current = setTimeout(() => { held.current = true; startTalking(); }, HOLD_MS);
  };
  const onUp = () => {
    clearTimeout(holdTimer.current);
    if (held.current) { held.current = false; stopTalking(); } else setOpen(o => !o);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    sendText(t).catch(() => {});
  };

  const caption = note || (!open ? v.error || v.caption : null);
  return (
    <div className={'lg-voice is-' + v.state + (open ? ' is-open' : '')}>
      {open ? (
        <section className="lg-voice-panel" aria-label={name}>
          <header>
            <div className="lg-voice-who"><strong>{name}</strong><span className="lg-voice-status">{LABEL[v.state]}</span></div>
            <button type="button" className="lg-icon-btn" aria-label="Close" onClick={() => setOpen(false)}><Icon name="close" size={18} /></button>
          </header>
          <div className="lg-voice-tools">
            <button type="button" className={'lg-voice-chip' + (chatty !== 'off' ? ' is-on' : '')} aria-pressed={chatty !== 'off'}
              title="Talks on her own (Shift+V)" onClick={toggleChatty}>{chatty === 'often' ? 'Chatty' : chatty === 'sometimes' ? 'Chats' : 'Quiet'}</button>
            <button type="button" className="lg-link-btn" title="She says something now (R)" onClick={() => remarkNow()}>Say something</button>
            <button type="button" className="lg-link-btn" onClick={newConversation}>Start over</button>
          </div>
          <div className="lg-voice-log" ref={log} aria-live="polite">
            {v.lines.length ? v.lines.map((l, i) => <p key={i} className={'is-' + l.who}>{l.text}</p>)
              : <p className="lg-hint">Hold V, or hold the button, and talk to {name}. She can see what’s on screen, and can play things, open performers, start Ambient, pause, skip and rate when you ask. Press R and she’ll say something on her own.</p>}
          </div>
          {v.error ? <p className="lg-error">{v.error}</p> : null}
          <form onSubmit={submit}>
            <input className="lg-input" value={text} onChange={e => setText(e.target.value)} placeholder={`Or type to ${name}…`} aria-label={`Message ${name}`} />
          </form>
        </section>
      ) : null}
      {caption ? <p className={'lg-voice-caption' + (v.error && caption === v.error ? ' is-error' : '')} role="status">{caption}</p> : null}
      <button type="button" className="lg-voice-orb" aria-label={`${name}: ${LABEL[v.state]}. Hold to talk, click for the conversation.`}
        title={`${name} · hold V or hold here to talk`} onPointerDown={onDown} onPointerUp={onUp}
        onPointerCancel={() => { clearTimeout(holdTimer.current); if (held.current) stopTalking(); held.current = false; }}
        onContextMenu={e => e.preventDefault()}>
        <span className="lg-voice-ring" aria-hidden="true" />
        <Icon name="mic" size={24} />
      </button>
    </div>
  );
}

// On any Stash scene page: if playback starts at the very beginning, jump past
// the intro (set by Lounge Tidy, or the studio's), with a "Watch it" undo.
import { gql } from './api/gql';
import { introOf } from './lib/nav';
import { loadConfig } from './settings/store';

let current: string | null = null;
let cleanup: (() => void) | null = null;

function toast(text: string, actionLabel: string, action: () => void) {
  document.getElementById('lounge-skip-toast')?.remove();
  const t = document.createElement('div');
  t.id = 'lounge-skip-toast';
  t.className = 'lounge-skip-toast';
  t.setAttribute('role', 'status');
  t.textContent = text;
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = actionLabel;
  b.addEventListener('click', () => { action(); t.remove(); });
  t.appendChild(b);
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 6000);
}

export async function checkIntroSkip() {
  const m = window.location.pathname.match(/^\/scenes\/(\d+)/);
  const key = m ? m[1] : null;
  if (key === current) return;
  current = key;
  cleanup?.();
  cleanup = null;
  if (!key) return;
  let scene: any;
  try {
    await loadConfig();
    scene = (await gql('query($id: ID!) { findScene(id: $id) { id custom_fields studio { id } } }', { id: key })).findScene;
  } catch { return; }
  if (!scene || current !== key) return;
  const intro = introOf(scene);
  if (!intro) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let video: HTMLVideoElement | null = null;
  let done = false;
  const onPlaying = () => {
    if (done || !video) return;
    done = true;
    if (video.currentTime < 2 && intro > video.currentTime + 0.5) {
      const v = video;
      v.currentTime = intro;
      toast(`Skipped the ${intro} s intro`, 'Watch it', () => { v.currentTime = 0; v.play().catch(() => {}); });
    }
  };
  const attach = () => {
    video = document.querySelector<HTMLVideoElement>('.video-js video, video.vjs-tech');
    if (!video) { timer = setTimeout(attach, 400); return; }
    video.addEventListener('playing', onPlaying);
    if (!video.paused) onPlaying();
  };
  attach();
  cleanup = () => { clearTimeout(timer); video?.removeEventListener('playing', onPlaying); };
}

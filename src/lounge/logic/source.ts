// Which video to show for a scene, and from where. Pure, so it can be tested.
//
// Stash's preview clips are 640px wide: fine on a card, soft in the header. The
// larger places play the real file instead (muted, a short stretch from inside
// the scene), and fall back to the preview when the browser can't play the
// file, the connection is slow, or the file is too heavy.
import type { Scene, VideoFile } from '../api/types';

export type VideoQuality = 'auto' | 'sharp' | 'light';
export interface Connection { saveData?: boolean; effectiveType?: string }

const CODECS = new Set(['h264', 'vp8', 'vp9', 'av1']);
const FORMATS = new Set(['mp4', 'm4v', 'mov', 'webm']);
const MAX_AUTO_MBPS = 25;
export const CLIP_SECONDS = 20;

export function playsDirectly(f?: VideoFile | null): boolean {
  if (!f || !f.video_codec || !CODECS.has(f.video_codec.toLowerCase())) return false;
  return (f.format || '').toLowerCase().split(',').some(x => FORMATS.has(x));
}

export function wantsSharp(f: VideoFile | undefined, quality: VideoQuality, conn?: Connection | null): boolean {
  if (quality === 'light' || !playsDirectly(f)) return false;
  if (quality === 'sharp') return true;
  if (conn && (conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || ''))) return false;
  return (f!.bit_rate || 0) <= MAX_AUTO_MBPS * 1e6;
}

// Where the stretch starts: past the intro and any slow opening, leaving room to play.
export function clipStart(duration: number, intro: number): number {
  if (!duration || duration < CLIP_SECONDS) return Math.max(0, Math.min(intro, duration / 2)) || 0;
  const wanted = Math.max(intro + 1, Math.min(duration * 0.2, 300));
  return Math.floor(Math.max(0, Math.min(wanted, duration - CLIP_SECONDS)));
}

// Portrait and square videos are shown whole over a blurred backdrop.
export const isTall = (f?: Pick<VideoFile, 'width' | 'height'> | null): boolean =>
  !!f && f.width > 0 && f.height > 0 && f.width / f.height < 1.2;

export const streamUrl = (s: Pick<Scene, 'id'>, start: number) =>
  `/scene/${s.id}/stream` + (start ? `#t=${start}` : '');

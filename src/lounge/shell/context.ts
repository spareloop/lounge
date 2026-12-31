import type { Scene } from '../api/types';
import { createContext, React, useContext } from '../react';

export interface AmbientOptions { filter?: Record<string, unknown> | null; title?: string }

export interface PlayOptions { queue?: Scene[]; restart?: boolean }

export interface ShellApi {
  play: (s: Scene, opts?: PlayOptions) => void;
  covered: boolean;   // the player or ambient mode is on top: background video should rest
  quiet: boolean;     // a scene is open (its details, the player or ambient mode): previews behind it are silent
  openScene: (s: Scene) => void;
  clickScene: (e: React.MouseEvent, s: Scene) => void;
  openSettings: (section?: string) => void;
  startAmbient: (opts?: AmbientOptions) => void;
}

export const ShellContext = createContext<ShellApi | null>(null);
export const useShell = () => useContext(ShellContext)!;

export const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const canHover = window.matchMedia('(hover: hover)').matches;

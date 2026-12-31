import { useEffect, useRef } from '../react';
import { createLayers } from './layers';

export const layers = createLayers(window.history);
window.addEventListener('popstate', () => layers.sync());

// While mounted, Back calls onClose.
export function useLayer(onClose: () => void, on = true) {
  const cb = useRef(onClose);
  cb.current = onClose;
  useEffect(() => {
    if (!on) return undefined;
    const id = layers.push(() => cb.current());
    return () => layers.remove(id);
  }, [on]);
}

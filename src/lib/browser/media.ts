// matchMedia helpers.
export function mediaMatches(query: string): boolean {
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

export function onMediaChange(query: string, cb: (matches: boolean) => void): () => void {
  try {
    const mq = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => cb(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  } catch {
    return () => undefined;
  }
}

export const prefersReducedMotion = () => mediaMatches('(prefers-reduced-motion: reduce)');

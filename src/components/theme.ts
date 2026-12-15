// Theme application: settings.theme -> .dark class on <html>.
import { useEffect, useState } from 'react';
import { mediaMatches, onMediaChange } from '../lib/browser/media';
import { useStore } from '../state/store';
import type { ThemeSetting } from '../types';

const DARK_QUERY = '(prefers-color-scheme: dark)';

export function resolveDark(theme: ThemeSetting): boolean {
  return theme === 'dark' || (theme === 'system' && mediaMatches(DARK_QUERY));
}

export function applyTheme(dark: boolean): void {
  document.documentElement.classList.toggle('dark', dark);
}

export function useTheme() {
  const { state, dispatch } = useStore();
  const theme = state.settings.theme;
  const [systemDark, setSystemDark] = useState(() => mediaMatches(DARK_QUERY));
  useEffect(() => onMediaChange(DARK_QUERY, setSystemDark), []);
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  useEffect(() => applyTheme(dark), [dark]);
  return {
    dark,
    toggle: () => dispatch({ type: 'settings', patch: { theme: dark ? 'light' : 'dark' } }),
  };
}

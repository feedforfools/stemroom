import { useMemo, useSyncExternalStore } from 'react';
import { THEME_KEY } from './script.ts';

export type Theme = 'light' | 'dark';

const current = (): Theme => (document.documentElement.classList.contains('light') ? 'light' : 'dark');

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => mo.disconnect();
}

export const useTheme = (): Theme => useSyncExternalStore(subscribe, current, () => 'dark');

export function applyTheme(theme: Theme) {
  const c = document.documentElement.classList;
  c.toggle('light', theme === 'light');
  c.toggle('dark', theme === 'dark');
}

export function setTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // storage unavailable: the choice lasts until the page closes
  }
}

// For canvas drawing: the current value of a color token, e.g. cssColor('--color-fg').
export const cssColor = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// Neutral colors for canvas drawing; a new value (and so a redraw) arrives when the theme changes.
const TOKENS = ['fg', 'fg-muted', 'fg-subtle', 'line', 'line-strong', 'surface', 'bg'] as const;
const colorsKey = () => TOKENS.map((n) => cssColor(`--color-${n}`)).join('|');
export type ThemeColors = { fg: string; fgMuted: string; fgSubtle: string; line: string; lineStrong: string; surface: string; bg: string };
export function useThemeColors(): ThemeColors {
  const key = useSyncExternalStore(subscribe, colorsKey, () => '||||||');
  return useMemo(() => {
    const [fg = '', fgMuted = '', fgSubtle = '', line = '', lineStrong = '', surface = '', bg = ''] = key.split('|');
    return { fg, fgMuted, fgSubtle, line, lineStrong, surface, bg };
  }, [key]);
}

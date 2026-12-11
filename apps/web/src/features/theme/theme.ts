import { useSyncExternalStore } from 'react';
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
const colorsKey = () => `${cssColor('--color-fg')}|${cssColor('--color-fg-muted')}`;
export function useThemeColors(): { fg: string; fgMuted: string } {
  const [fg = '', fgMuted = ''] = useSyncExternalStore(subscribe, colorsKey, () => '|').split('|');
  return { fg, fgMuted };
}

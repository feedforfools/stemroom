'use client';

import { useLayoutEffect } from 'react';
import { en } from '@/i18n/en';
import { THEME_KEY } from './script.ts';
import { applyTheme, setTheme, useTheme } from './theme.ts';

export default function ThemeToggle() {
  const theme = useTheme();
  // React's dev Strict Mode remount resets <html>'s class; re-apply the stored choice (no-op in production).
  useLayoutEffect(() => {
    try {
      if (localStorage.getItem(THEME_KEY) === 'light') applyTheme('light');
    } catch {
      // storage unavailable
    }
  }, []);
  return (
    <button
      type="button"
      aria-label={theme === 'light' ? en.header.toDark : en.header.toLight}
      className="h-11 rounded-md border border-line-strong px-3"
      onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
    >
      {en.header.theme}
    </button>
  );
}

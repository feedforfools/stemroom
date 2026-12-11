'use client';

import { useLayoutEffect } from 'react';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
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
      title={theme === 'light' ? en.header.toDark : en.header.toLight}
      className="btn-ghost w-8 px-0 pointer-coarse:w-11"
      onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
    >
      <Icon name={theme === 'light' ? 'moon' : 'sun'} />
    </button>
  );
}

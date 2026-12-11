import { useSyncExternalStore } from 'react';

const KEY = 'stemroom-comments-collapsed';
const listeners = new Set<() => void>();

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
};
const read = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

// CM-9: the panel's collapsed state survives reloads.
export function useCollapsed(): [boolean, (v: boolean) => void] {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  const set = (v: boolean) => {
    try {
      localStorage.setItem(KEY, v ? '1' : '0');
    } catch {
      // storage unavailable: the choice is lost on reload
    }
    listeners.forEach((l) => l());
  };
  return [collapsed, set];
}

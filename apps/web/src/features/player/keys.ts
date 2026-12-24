export type KeyTarget = { tagName?: string; type?: string; isContentEditable?: boolean } | null;

const TEXT_INPUTS = new Set(['text', 'password', 'search', 'email', 'number', 'url']);
const SLIDER_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

// TR-4: should a global shortcut for `key` (KeyboardEvent.key) run while `target` has focus?
export function shortcutAllowed(key: string, target: KeyTarget): boolean {
  if (!target) return true;
  const tag = target.tagName?.toUpperCase();
  const type = (target.type ?? 'text').toLowerCase();
  if (target.isContentEditable || tag === 'TEXTAREA' || (tag === 'INPUT' && TEXT_INPUTS.has(type))) return false;
  // Space is always play/pause, as in a DAW: it never presses the control that was clicked last. Enter does.
  if (key === ' ') return true;
  if (tag === 'SELECT') return false;
  if (tag === 'INPUT') {
    if (type === 'range') return !SLIDER_KEYS.has(key);
    if (type === 'checkbox' || type === 'radio') return !(type === 'radio' && SLIDER_KEYS.has(key));
  }
  // A focused button or link activates itself with Enter.
  if ((tag === 'BUTTON' || tag === 'A') && key === 'Enter') return false;
  return true;
}

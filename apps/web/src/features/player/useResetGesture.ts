import { useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';

const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE_PX = 10;

// MIX-9: double-click, or a 500 ms long-press on touch, resets a control to its default.
export function useResetGesture(onReset: () => void) {
  const timer = useRef<number | undefined>(undefined);
  const origin = useRef({ x: 0, y: 0 });
  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return {
    onDoubleClick: onReset,
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      origin.current = { x: e.clientX, y: e.clientY };
      cancel();
      timer.current = window.setTimeout(onReset, LONG_PRESS_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      if (timer.current !== undefined && Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > MOVE_TOLERANCE_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
  };
}

import { useEffect, useRef } from 'react';
import { hold } from '../game/hold';

interface Stick {
  x: number;
  y: number;
}

/** Buttons of a standard gamepad by where they are, with the names of an Xbox controller. */
export const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, start: 9, leftStick: 10, rightStick: 11, up: 12, down: 13 };

interface GamepadUse {
  /** Every frame. A stick at rest is null. */
  onSticks: (left: Stick | null, right: Stick | null) => void;
  onPress: (button: number) => void;
  onRelease?: (button: number) => void;
}

const DEAD_ZONE = 0.22;

/** Reads the first standard gamepad while `active`. */
export function useGamepad(active: boolean, use: GamepadUse) {
  const latest = useRef(use);
  latest.current = use;
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    let held: boolean[] | null = null;
    const poll = () => {
      frame = requestAnimationFrame(poll);
      if (hold.on) return;
      const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
      if (!pad) return;
      const stick = (i: number): Stick | null => {
        const [x, y] = [pad.axes[i] ?? 0, pad.axes[i + 1] ?? 0];
        const size = Math.hypot(x, y);
        return size < DEAD_ZONE ? null : { x: x / Math.max(1, size), y: y / Math.max(1, size) };
      };
      latest.current.onSticks(stick(0), stick(2));
      const now = pad.buttons.map((b) => b.pressed);
      const before = held ?? now; // what is held when it starts is not a new press
      now.forEach((on, i) => {
        if (on && !before[i]) latest.current.onPress(i);
        if (!on && before[i]) latest.current.onRelease?.(i);
      });
      held = now;
    };
    poll();
    return () => cancelAnimationFrame(frame);
  }, [active]);
}

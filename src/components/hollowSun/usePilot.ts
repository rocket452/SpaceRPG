import { useEffect } from 'react';
import type { HollowSunRaid } from '../../game/hollowSun/HollowSunRaid';

const MOVE: Record<string, [ahead: number, side: number]> = {
  KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, 1], ArrowLeft: [0, 1], KeyD: [0, -1], ArrowRight: [0, -1],
};
const SLOTS: Record<string, number> = { Space: 0, Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4 };
/** Buttons of a standard gamepad: the lower four, then the shoulders. */
const PAD_SLOTS: [button: number, slot: number][] = [[0, 0], [7, 1], [2, 1], [3, 2], [1, 3], [5, 4]];
const DEAD_ZONE = 0.22;

interface PilotKeys {
  onMenu: () => void;
  onSteer: () => void;
}

/** Flies the player's ship with the keyboard or a gamepad. The mouse is handled where the camera is, in RaidView. */
export function usePilot(raid: HollowSunRaid | null, busy: boolean, { onMenu, onSteer }: PilotKeys) {
  useEffect(() => {
    if (!raid || busy) return;
    const { helm } = raid;
    const down = new Set<string>();
    const steer = () => {
      const sum = (axis: 0 | 1) => Math.sign([...down].reduce((total, code) => total + (MOVE[code]?.[axis] ?? 0), 0));
      helm.ahead = sum(0);
      helm.side = sum(1);
      helm.turn = +down.has('KeyQ') - +down.has('KeyE');
    };
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { code } = e;
      const known = code in MOVE || code in SLOTS || ['KeyQ', 'KeyE', 'Tab', 'KeyF', 'KeyR', 'KeyC', 'KeyX', 'Escape'].includes(code);
      if (!known) return;
      e.preventDefault();
      if (down.has(code)) return;
      down.add(code);
      steer();
      if (code in SLOTS) raid.press(SLOTS[code]);
      else if (code === 'Tab') raid.cycle(e.shiftKey);
      else if (code === 'KeyF') raid.callNext();
      else if (code === 'KeyR') raid.start();
      else if (code === 'KeyC' && raid.view) raid.view.lockOn = !raid.view.lockOn;
      else if (code === 'KeyX') onSteer();
      else if (code === 'Escape') onMenu();
    };
    const release = (e: KeyboardEvent) => {
      down.delete(e.code);
      steer();
    };
    const letGo = () => {
      down.clear();
      steer();
      raid.view?.release(1);
      raid.view?.release(2);
    };

    let frame = 0;
    let held: boolean[] = [];
    let flying = false;
    const pollPad = () => {
      frame = requestAnimationFrame(pollPad);
      const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
      if (!pad) return;
      const stick = (i: number) => {
        const [x, y] = [pad.axes[i] ?? 0, pad.axes[i + 1] ?? 0];
        const size = Math.hypot(x, y);
        return size < DEAD_ZONE ? null : { x: x / Math.max(1, size), y: y / Math.max(1, size) };
      };
      const left = stick(0);
      if (left) Object.assign(helm, { ahead: -left.y, side: -left.x });
      else if (flying) steer();
      flying = !!left;
      const right = stick(2);
      if (raid.view) raid.view.stick = right && Math.atan2(-right.x, -right.y);
      const now = pad.buttons.map((b) => b.pressed);
      const fresh = (i: number) => now[i] && !held[i];
      PAD_SLOTS.forEach(([button, slot]) => fresh(button) && raid.press(slot));
      if (fresh(4)) raid.cycle();
      if (fresh(12)) raid.callNext();
      if (fresh(11) && raid.view) raid.view.lockOn = !raid.view.lockOn;
      if (fresh(9)) (raid.stage === 'staging' ? raid.start() : onMenu());
      held = now;
    };
    pollPad();

    window.addEventListener('keydown', press);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', letGo);
    return () => {
      cancelAnimationFrame(frame);
      letGo();
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', letGo);
    };
  }, [raid, busy, onMenu, onSteer]);
}

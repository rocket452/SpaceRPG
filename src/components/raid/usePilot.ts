import { useEffect, useRef } from 'react';
import type { RaidBattle } from '../../game/raid/RaidBattle';
import { SKILL } from '../../game/raid/crewData';
import { SIDE_KEYS } from '../../game/shieldRecharge';
import { PAD, useGamepad } from '../useGamepad';

const MOVE: Record<string, [ahead: number, side: number]> = {
  KeyW: [1, 0], KeyS: [-1, 0], KeyA: [0, 1], KeyD: [0, -1],
};
/** C boosts in the other maps, here it is the dash. */
const SLOTS: Record<string, number> = { KeyC: 0, Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4 };
/** The healer's beam. */
const BEAM = SKILL.tether.slot;
const PAD_SLOTS: Record<number, number> = { [PAD.lt]: 0, [PAD.leftStick]: 0, [PAD.x]: 1, [PAD.y]: 2, [PAD.b]: 3, [PAD.rb]: 4 };

interface PilotKeys {
  onMenu: () => void;
  onSteer: () => void;
}

/** Flies the player's ship with the keyboard or a gamepad. The mouse is handled where the camera is, in RaidStage. */
export function usePilot(raid: RaidBattle<any, any> | null, busy: boolean, { onMenu, onSteer }: PilotKeys) {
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
      const known = code in MOVE || code in SLOTS || code in SIDE_KEYS || ['Space', 'KeyQ', 'KeyE', 'Tab', 'KeyF', 'KeyR', 'KeyV', 'KeyX', 'Escape'].includes(code);
      if (!known) return;
      e.preventDefault();
      if (down.has(code)) return;
      down.add(code);
      steer();
      if (code === 'Space') raid.fire();
      else if (code in SLOTS) raid.press(SLOTS[code]);
      else if (code in SIDE_KEYS) raid.rechargeSide(SIDE_KEYS[code]);
      else if (code === 'Tab') raid.cycle(e.shiftKey);
      else if (code === 'KeyF') raid.callNext();
      else if (code === 'KeyR') (raid.stage === 'staging' ? raid.start() : raid.press(BEAM));
      else if (code === 'KeyV' && raid.view) raid.view.lockOn = !raid.view.lockOn;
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
    };

    window.addEventListener('keydown', press);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', letGo);
    return () => {
      letGo();
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', letGo);
    };
  }, [raid, busy, onMenu, onSteer]);

  const flying = useRef(false);
  useGamepad(!!raid && !busy, {
    onSticks: (left, right) => {
      const { helm, view } = raid!;
      if (left) Object.assign(helm, { ahead: -left.y, side: -left.x });
      else if (flying.current) Object.assign(helm, { ahead: 0, side: 0 });
      flying.current = !!left;
      if (view) view.stick = right && Math.atan2(-right.x, -right.y);
    },
    onPress: (button) => {
      if (button === PAD.a || button === PAD.rt) raid!.fire();
      else if (button === PAD.lt && raid!.player.kit.role === 'healer') raid!.press(BEAM);
      else if (button in PAD_SLOTS) raid!.press(PAD_SLOTS[button]);
      else if (button === PAD.lb) raid!.cycle();
      else if (button === PAD.up) raid!.callNext();
      else if (button === PAD.rightStick && raid!.view) raid!.view.lockOn = !raid!.view.lockOn;
      else if (button === PAD.start) (raid!.stage === 'staging' ? raid!.start() : onMenu());
    },
  });
}

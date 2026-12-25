import { useEffect } from 'react';
import { dropCourse } from '../game/helm';
import type { SpaceCombatEngine } from '../game/spaceCombatEngine';
import { PAD, useGamepad } from './useGamepad';

const STEER = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'];

/** Keys and gamepad that fly a ship, the same in every map. The mouse is handled in ThreeCanvas. */
export function useHelm(engine: SpaceCombatEngine | null, active: boolean) {
  useEffect(() => {
    if (!engine || !active) return;
    const { helm } = engine;
    const down = new Set<string>();
    const steer = () => {
      const on = (code: string) => +down.has(code);
      helm.turn = on('KeyA') - on('KeyD');
      helm.push = on('KeyW') - on('KeyS');
      helm.slide = down.has('ShiftLeft') || down.has('ShiftRight');
    };
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (STEER.includes(e.code)) {
        down.add(e.code);
        steer();
      } else if (e.code === 'KeyX') allStop(engine);
      else if (e.code === 'KeyC') {
        if (!e.repeat) engine.boost();
      } else return;
      e.preventDefault();
    };
    const release = (e: KeyboardEvent) => {
      if (down.delete(e.code)) steer();
    };
    const letGo = () => {
      down.clear();
      helm.letGo();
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
  }, [engine, active]);

  // The left stick is the wheel and the lever, the right one points the nose as seen from the camera
  useGamepad(!!engine && active, {
    onSticks: (left, right) => {
      const { helm } = engine!;
      if (left || helm.pad) Object.assign(helm, { turn: left && Math.abs(left.x) > 0.3 ? -left.x : 0, push: left && Math.abs(left.y) > 0.4 ? -left.y : 0 });
      if (right || helm.pad) helm.face = right && engine!.viewYaw + Math.atan2(-right.x, -right.y);
      helm.pad = !!(left || right);
    },
    onPress: (button) => {
      if (button === PAD.leftStick) engine!.boost();
      else if (button === PAD.down) allStop(engine!);
      else if (button === PAD.lt) engine!.helm.slide = true;
    },
    onRelease: (button) => {
      if (button === PAD.lt) engine!.helm.slide = false;
    },
  });
}

export function allStop({ player }: SpaceCombatEngine) {
  dropCourse(player);
  player.targetSpeed = 0;
}

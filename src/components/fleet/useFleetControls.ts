import { useEffect, useRef } from 'react';
import { EARLY, fireGuns } from '../../game/gunnery';
import { SIDE_KEYS } from '../../game/shieldRecharge';
import type { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import type { ShieldArcKey, ShipEntity } from '../../types';
import { PAD, useGamepad } from '../useGamepad';
import { buttonsOf } from './controls';
import { POWER, POWER_KEY } from './parts';

const ABILITIES = ['E', 'R', 'T', 'Q', 'F', 'G'];
const NUMPAD: Record<string, ShieldArcKey> = { Numpad8: 'front', Numpad2: 'back', Numpad4: 'port', Numpad6: 'starboard' };
const PAD_KEYS: Record<number, string> = { [PAD.x]: 'E', [PAD.y]: 'Q', [PAD.b]: 'R', [PAD.up]: 'F' };

/** Weapons, abilities, power and shields of the duel, the Leviathan fight and the older missions. useHelm.ts flies the ship. */
export function useFleetControls(engine: SpaceCombatEngine | null, active: boolean) {
  const use = useRef<{ press: (key: string) => void; release: (key: string) => void } | null>(null);

  useEffect(() => {
    if (!engine || !active) return;
    const held = new Set<string>();
    /** A key that was pressed a moment too early, or that is held until its weapon is ready. */
    let soon: string | null = null;

    const buttonFor = (key: string) => {
      const { player } = engine;
      const find = (target: ShipEntity | null) => buttonsOf(engine, target).find((b) => b.hotkey.replace('Hold ', '') === key);
      const target = engine.enemies.find((e) => e.id === player.targetId && !e.isDestroyed) ?? null;
      const button = find(target);
      if (!button || target || button.heals) return button;
      const nearest = engine.getSortedTargets(player)[0] ?? null;
      player.targetId = nearest?.id ?? null;
      return find(nearest);
    };
    const press = (key: string) => {
      const button = buttonFor(key);
      if (!button) return;
      if (button.wait > 0 && (button.onUp || button.wait < EARLY)) soon = key;
      else button.onDown();
    };
    const release = (key: string) => {
      const button = buttonFor(key);
      if (!button?.onUp) return;
      if (soon === key) soon = null;
      if (button.active) button.onUp();
    };
    use.current = { press, release };
    const timer = window.setInterval(() => {
      if (!soon || engine.still) return;
      const button = engine.player.isDestroyed ? undefined : buttonFor(soon);
      if (button && button.wait > 0) return;
      soon = null;
      button?.onDown();
    }, 16);

    const keyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const { player, duel } = engine;
      if (player.isDestroyed) return;
      const side = SIDE_KEYS[e.code] ?? NUMPAD[e.code];
      const digit = e.code.startsWith('Digit') ? +e.code.slice(5) : 0;
      const preset = duel ? undefined : POWER[digit - POWER_KEY]?.preset;
      const gun = digit > 0 && digit < 5;
      const key = e.code.replace('Key', '');
      if (!side && !preset && !gun && !ABILITIES.includes(key) && !['Space', 'Digit5', 'Numpad5', 'Tab', 'KeyH'].includes(e.code)) return;
      e.preventDefault();
      if (held.has(e.code)) return;
      held.add(e.code);
      if (side) engine.rechargeSide(side);
      else if (preset) engine.setPowerPreset(player, preset);
      else if (gun) fireGuns(engine, digit - 1);
      else if (e.code === 'Space') fireGuns(engine);
      else if (ABILITIES.includes(key)) press(key);
      else if (e.code === 'Tab' || e.code === 'KeyH') engine.cycleTarget(player);
      else engine.rechargeSide(null);
    };
    const keyUp = (e: KeyboardEvent) => {
      if (held.delete(e.code) && !engine.player.isDestroyed) release(e.code.replace('Key', ''));
    };
    const blur = () => {
      soon = null;
      if (held.has('KeyE') && !engine.player.isDestroyed) release('E');
      held.clear();
    };
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    return () => {
      blur();
      use.current = null;
      window.clearInterval(timer);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
    };
  }, [engine, active]);

  useGamepad(!!engine && active, {
    onSticks: () => {},
    onPress: (button) => {
      if (engine!.player.isDestroyed) return;
      if (button === PAD.a || button === PAD.rt) fireGuns(engine!);
      else if (button === PAD.lb || button === PAD.rb) engine!.cycleTarget(engine!.player);
      else if (button in PAD_KEYS) use.current?.press(PAD_KEYS[button]);
    },
    onRelease: (button) => button in PAD_KEYS && !engine!.player.isDestroyed && use.current?.release(PAD_KEYS[button]),
  });
}

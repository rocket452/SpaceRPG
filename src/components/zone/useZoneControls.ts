import { useCallback, useEffect, useRef } from 'react';
import { SIDE_KEYS } from '../../game/shieldRecharge';
import type { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import { EARLY } from '../../game/gunnery';
import type { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import type { ShipEntity } from '../../types';
import { PAD, useGamepad } from '../useGamepad';
import { useHelm } from '../useHelm';

/** What the keys work on: every map with the rules of Haven Reach. */
export interface Flown {
  readonly time: number;
  readonly player: { ship: ShipEntity; setup: { classId: string } };
  fire(engine: SpaceCombatEngine, gun?: number): void;
  cycle(engine: SpaceCombatEngine): void;
  clearTarget(): void;
  mobById(id: string | null): ShipEntity | undefined;
  /** The Wisp holds its skill to charge it, the others press it once. */
  charge(engine: SpaceCombatEngine): void;
  useSkill(engine: SpaceCombatEngine): unknown;
  useSpecial(engine: SpaceCombatEngine): unknown;
  skillWait(): number;
  specialWait(): number;
}
export interface Hunt<Map extends Flown = HuntingZoneController> {
  zone: Map;
  engine: SpaceCombatEngine;
}

interface Extras {
  reactor?: import('../../game/war/kestrel').Kestrel;
  air?: import('../../game/war/osprey').Hangar;
  /** More keys, by their code. */
  keys: Record<string, () => void>;
  /** More buttons of a gamepad. */
  buttons?: Record<number, () => void>;
}

/** Every gun has its own key, from left to right. */
const GUN_KEYS: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 };
const isWisp = (zone: Flown) => zone.player.setup.classId === 'vector_dragoon';

/** Keyboard and gamepad for every map with the rules of Haven Reach. Returns what the buttons on the screen do. */
export function useZoneControls(hunt: Hunt<Flown> | null, busy: boolean, extras: Extras) {
  const keys = useRef(new Set<string>());
  const early = useRef<{ what: 'skill' | 'special'; until: number } | null>(null);
  const holdingSkill = useRef(false);
  const more = useRef(extras);
  more.current = extras;
  useHelm(hunt?.engine ?? null, !busy);

  /** One gun, or every gun that points at the target. */
  const fire = useCallback((gun?: number) => {
    if (hunt) hunt.zone.fire(hunt.engine, gun);
  }, [hunt]);
  const skillDown = useCallback(() => {
    if (!hunt) return;
    const { zone, engine } = hunt;
    holdingSkill.current = true;
    const wait = zone.skillWait();
    // The Wisp charges for as long as the key is held, so it can wait longer
    if (wait > 0 && (isWisp(zone) || wait < EARLY)) early.current = { what: 'skill', until: zone.time + wait + 0.1 };
    else if (isWisp(zone)) zone.charge(engine);
    else zone.useSkill(engine);
  }, [hunt]);
  const skillUp = useCallback(() => {
    holdingSkill.current = false;
    if (!hunt || !hunt.zone.player.ship.plasmaCharge?.isCharging) return;
    const { zone, engine } = hunt;
    engine.releasePlasmaCharge(zone.player.ship, zone.mobById(zone.player.ship.targetId));
  }, [hunt]);
  const special = useCallback(() => {
    if (!hunt || hunt.zone.player.ship.isDestroyed) return;
    const { zone, engine } = hunt;
    const wait = zone.specialWait();
    if (wait > 0 && wait < EARLY) early.current = { what: 'special', until: zone.time + wait + 0.1 };
    else zone.useSpecial(engine);
  }, [hunt]);

  // Abilities that were pressed a moment too early
  useEffect(() => {
    if (!hunt) return;
    const { zone, engine } = hunt;
    early.current = null;
    const timer = setInterval(() => {
      const next = early.current;
      if (!next || engine.still) return;
      const charging = next.what === 'skill' && isWisp(zone);
      if (zone.time > next.until + 0.3 || zone.player.ship.isDestroyed || (charging && !holdingSkill.current)) early.current = null;
      else if ((next.what === 'skill' ? zone.skillWait() : zone.specialWait()) <= 0) {
        early.current = null;
        if (next.what === 'special') zone.useSpecial(engine);
        else if (charging) zone.charge(engine);
        else zone.useSkill(engine);
      }
    }, 16);
    return () => clearInterval(timer);
  }, [hunt]);

  useGamepad(!!hunt && !busy, {
    onSticks: () => {},
    onPress: (button) => {
      const { zone, engine } = hunt!;
      if (button === PAD.a || button === PAD.rt) fire();
      else if (button === PAD.x) skillDown();
      else if (button === PAD.y) special();
      else if (button === PAD.lb || button === PAD.rb) {
        zone.cycle(engine);
      } else more.current.buttons?.[button]?.();
    },
    onRelease: (button) => button === PAD.x && skillUp(),
  });

  useEffect(() => {
    if (!hunt || busy) {
      keys.current.clear();
      return;
    }
    const { zone, engine } = hunt;
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const first = !keys.current.has(e.code);
      const known = e.code in SIDE_KEYS || e.code in GUN_KEYS || ['Space', 'Tab', 'KeyH', 'KeyE', 'KeyQ', 'Escape'].includes(e.code) || e.code in more.current.keys;
      if (!known) return;
      e.preventDefault();
      keys.current.add(e.code);
      if (!first) return;
      if (e.code in SIDE_KEYS) engine.rechargeSide(SIDE_KEYS[e.code]);
      if (e.code in GUN_KEYS) fire(GUN_KEYS[e.code]);
      switch (e.code) {
        case 'Space': fire(); break;
        case 'KeyE':
          if (e.shiftKey && more.current.reactor) more.current.reactor.skill(true);
          else if (e.shiftKey && more.current.air) more.current.air.recall('fighters');
          else skillDown();
          break;
        case 'KeyQ':
          if (more.current.reactor) more.current.reactor.beginAim();
          else if (!more.current.air) special();
          else if (e.shiftKey) more.current.air.recall('bombers');
          else more.current.air.beginAim();
          break;
        case 'Tab': case 'KeyH':
          zone.cycle(engine);
          break;
        case 'Escape':
          zone.clearTarget();
          break;
      }
      more.current.keys[e.code]?.();
    };
    const release = (e: KeyboardEvent) => {
      keys.current.delete(e.code);
      if (e.code === 'KeyE') skillUp();
      if (e.code === 'KeyQ' && more.current.reactor) {
        if (engine.still) more.current.reactor.aiming = false;
        else more.current.reactor.releaseAim();
      }
      if (e.code === 'KeyQ' && more.current.air) {
        if (engine.still) more.current.air.aim = undefined;
        else more.current.air.releaseAim();
      }
    };
    const blur = () => {
      keys.current.clear();
      if (more.current.reactor) more.current.reactor.aiming = false;
      if (more.current.air) more.current.air.aim = undefined;
      skillUp();
    };
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', blur);
    return () => {
      if (more.current.reactor) more.current.reactor.aiming = false;
      if (more.current.air) more.current.air.aim = undefined;
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', blur);
    };
  }, [hunt, busy, fire, skillDown, skillUp, special]);

  return { fire, skillDown, skillUp, special };
}

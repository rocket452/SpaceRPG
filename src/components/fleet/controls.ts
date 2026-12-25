import { setCourse } from '../../game/helm';
import type { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import { INTERCEPT, OPEN } from '../../game/duel/duelData';
import { bears, gunName, isHeal, whyNoGun } from '../../game/shipGuns';
import type { ShipEntity } from '../../types';
import { groupShipWeapons, WeaponGroup } from '../../utils/weaponUtils';

const NAME: Record<string, string> = {
  brawler_port_pulse_battery: 'Side Guns',
  dragoon_charged_bow_plasma: 'Plasma Shot',
  support_shield_transfer_beam: 'Shield Beam',
  support_hull_repair_beam: 'Repair Beam',
};
const SKILLS: Record<string, { name: string; hint: string }> = {
  inertial_mine: { name: 'Gravity Mine', hint: 'Drops a mine that blows up near an enemy' },
  launch_drone: { name: 'Launch', hint: 'Launches a fighter' },
  vector_burst: { name: 'Vector Burst', hint: 'Side thrusters push the ship over, the way you are turning' },
  aegis_restoration_pulse: { name: 'Aegis Wave', hint: 'Repairs shields and hull of every friend within 220 m' },
  swarm_detonation: { name: 'Detonate', hint: 'All fighters fly at the target and blow up' },
  torpedo_high_yield: { name: 'High Yield', hint: 'The next Plasma Shot does 80% more damage' },
  hazard_emitters: { name: 'Hazard Crew', hint: 'Repairs your own hull for 10 seconds' },
};

export interface Button {
  id: string; hotkey: string; name: string; hint: string; wait: number; total: number;
  charge?: number; active?: boolean; now?: boolean; main?: boolean;
  /** Helps a friend, so it needs no enemy. */
  heals?: boolean;
  onDown: () => void; onUp?: () => void;
}

export const isCarrier = ({ shipClass, hangarState }: ShipEntity) => shipClass.modelType === 'carrier' || /carrier|aegis|hive/.test(shipClass.id) || !!hangarState;
const isDragoon = ({ shipClass }: ShipEntity) => /dragoon|interceptor/.test(shipClass.id);

/** What the keys of a ship do in the older missions, in the order of its buttons. App.tsx presses them with the keys named here, useHelm.ts flies the ship. */
export function buttonsOf(engine: SpaceCombatEngine, target: ShipEntity | null): Button[] {
  const { player, duel } = engine;
  if (duel) {
    const { me, foe } = duel;
    const torpedo = player.weapons.find((w) => w.isTorpedo)!;
    const threat = duel.threat(me);
    return [
      { id: 'torpedo', hotkey: 'E', name: 'Torpedo', main: true, hint: 'Slow, and follows the enemy. A quarter of the damage against a shield, three times as much on the bare hull', wait: Math.max(0, torpedo.currentCooldown), total: torpedo.cooldown,
        now: duel.share(foe.ship, duel.shown(foe)) < OPEN && bears(player, foe.ship, torpedo), onDown: () => duel.launch(me) },
      { id: 'intercept', hotkey: 'Q', name: 'Shoot Down', main: true, hint: `A beam destroys the nearest torpedo within ${INTERCEPT.reach} m`, wait: me.wait, total: INTERCEPT.cooldown,
        now: duel.canIntercept(me) && !!threat && duel.share(player, threat.side) < 0.5, onDown: () => duel.intercept(me) },
    ];
  }
  const carrier = isCarrier(player);
  const weapon = (group: WeaponGroup, i: number): Button => {
    const [first] = group.weapons;
    const heals = isHeal(first);
    const base = {
      id: group.id, name: NAME[first.id] ?? gunName(first).replace(/ \w/g, (c) => c.toUpperCase()), main: true, heals,
      hint: heals ? `${group.name}: helps the friend you target, or whoever needs it most` : group.name,
      wait: Math.max(0, Math.min(...group.weapons.map((w) => w.currentCooldown))), total: first.cooldown,
    };
    if (group.isTorpedo && isDragoon(player)) {
      const { isCharging, chargeTime = 0, maxChargeTime = 1 } = player.plasmaCharge ?? { isCharging: false };
      return {
        ...base, hotkey: 'Hold E', hint: 'Hold to charge, let go to fire. Three times the damage where the shield is down', active: isCharging,
        charge: isCharging ? chargeTime / maxChargeTime : 0, now: isCharging && chargeTime > maxChargeTime * 0.8,
        onDown: () => engine.startPlasmaCharge(player), onUp: () => engine.releasePlasmaCharge(player, target ?? undefined),
      };
    }
    return { ...base, hotkey: carrier ? 'T' : ['Space', 'E', 'T'][i] ?? 'Click', onDown: () => engine.fireWeaponGroup(player, group.indices, target ?? undefined) };
  };
  const skill = (id: string, hotkey: string, main = false): Button[] => {
    const ability = player.abilities.find((a) => a.id === id);
    if (!ability) return [];
    return [{ id, hotkey, main, ...SKILLS[id], wait: Math.max(0, ability.currentCooldown), total: ability.cooldown, onDown: () => engine.useAbility(player, id) }];
  };

  const weapons = groupShipWeapons(player.weapons);
  const list = weapons.map(weapon);
  if (carrier) {
    const drones = player.hangarState?.drones ?? [];
    const wait = player.hangarState?.launchCooldown ?? 0;
    return [
      { id: 'launch', hotkey: 'Space', main: true, ...SKILLS.launch_drone, wait: Math.max(0, wait), total: 0.8, onDown: () => engine.launchDrone(player) },
      { id: 'recall', hotkey: 'R', main: true, name: 'Recall', hint: 'Calls all fighters back', wait: 0, total: 1, active: drones.some((d) => d.state === 'active'), onDown: () => engine.recallSwarm(player) },
      ...skill('swarm_detonation', 'E', true),
      ...list,
    ];
  }
  return [
    ...list,
    ...['inertial_mine', 'vector_burst', 'aegis_restoration_pulse'].flatMap((id) => skill(id, 'Q', true)),
    ...(weapons.some((g) => g.isTorpedo) ? skill('torpedo_high_yield', 'F') : []),
    ...skill('hazard_emitters', 'G'),
  ];
}

/** What keeps the ship from hitting anything, or what to do with a charged shot. */
export function aimHint({ player, enemies }: SpaceCombatEngine, target: ShipEntity | null): { text: string; urgent?: boolean } | null {
  if (player.isDestroyed || !enemies.some((e) => !e.isDestroyed && e.team !== player.team && e.raidRole !== 'generator')) return null;
  if (player.hardpointOverheatTimer && player.hardpointOverheatTimer > 0) return { text: `Plasma overheated, ${player.hardpointOverheatTimer.toFixed(1)} s`, urgent: true };
  const { plasmaCharge: plasma } = player;
  if (plasma?.isCharging) {
    if (plasma.chargeTime > plasma.maxChargeTime) return { text: 'Let go now, or it blows up in the ship', urgent: true };
    const wrong = target && whyNoGun(player, target, player.weapons.filter((w) => w.isTorpedo));
    if (wrong) return { text: wrong };
    return plasma.chargeTime > plasma.maxChargeTime * 0.8 ? { text: 'Fully charged, let go' } : null;
  }
  if (!target) return { text: 'No target. Tab picks the nearest enemy' };
  if (target.team === player.team) return null;
  const wrong = whyNoGun(player, target);
  return wrong ? { text: wrong } : null;
}

/** A course for the ship, and for the fighters of a carrier. */
export function flyTo(engine: SpaceCombatEngine, x: number, z: number) {
  const { player } = engine;
  setCourse(player, x, z);
  if (isCarrier(player)) engine.setSwarmWaypoint(x, z, player);
}

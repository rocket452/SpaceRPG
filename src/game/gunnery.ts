/** How the player fires guns, the same in every map: nothing fires without a press. */
import type { ShipEntity, Weapon } from '../types';
import { bears, isGun } from './shipGuns';
import { SpaceCombatEngine } from './spaceCombatEngine';

/** A key that is pressed this many seconds too early still counts. */
export const EARLY = 0.45;
/** The first shots need a word, because nothing fires by itself. */
const LESSONS = 3;
const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const FIRE_HINT = `In your sights, ${touch ? 'tap Fire' : 'press Space to fire'}`;

export interface AimedGun {
  weapon: Weapon;
  /** Its place in the ship's list of weapons. */
  index: number;
  /** Whom it would hit from here. */
  mark?: ShipEntity;
  /** Cooled down and pointing at somebody. */
  ready: boolean;
  /** A good moment: the hit would do extra damage, or go straight into the hull. */
  open: boolean;
  /** A torpedo that a shield would stop. The key for all guns saves it, its own key fires it anyway. */
  held?: boolean;
}

/** The guns of a ship from left to right, as the keys 1, 2 and 3 fire them. */
export function aimGuns(ship: ShipEntity, markFor: (weapon: Weapon) => ShipEntity | undefined, isOpen: (mark: ShipEntity, weapon: Weapon) => boolean): AimedGun[] {
  return ship.weapons
    .map((weapon, index) => ({ weapon, index }))
    .filter(({ weapon }) => isGun(weapon))
    // Ships from the shipyard already have them in order
    .sort((a, b) => (a.weapon.mountAt ? 0 : (b.weapon.localFacingAngle ?? 0) - (a.weapon.localFacingAngle ?? 0)))
    .map(({ weapon, index }) => {
      const mark = ship.isDestroyed ? undefined : markFor(weapon);
      return { weapon, index, mark, ready: !!mark && weapon.currentCooldown <= 0, open: !!mark && isOpen(mark, weapon) };
    });
}

/** Turns presses into shots, and remembers the ones that came a moment too early. */
export class Trigger {
  private ship = '';
  private shots = 0;
  private idle = 0;
  /** Seconds that an early press of each gun still counts. */
  private readonly early = new Map<number, number>();

  /** Somebody is in the sights, but the player does not seem to know the key yet. */
  get unsure() {
    return this.idle > 1.2;
  }

  /** Fires those of the chosen guns that are ready. Returns whether any did. */
  press(engine: SpaceCombatEngine, ship: ShipEntity, chosen: AimedGun[]): boolean {
    this.board(ship);
    const fired = chosen.filter((gun) => gun.ready && this.discharge(engine, ship, gun)).length > 0;
    chosen.forEach(({ index, mark, ready, weapon }) => {
      // Too early counts for a gun that cools down, and before anything points at an enemy
      if (weapon.currentCooldown < EARLY && (mark ? !ready : !fired)) this.early.set(index, Math.max(0, weapon.currentCooldown) + EARLY);
    });
    return fired;
  }

  update(dt: number, engine: SpaceCombatEngine, ship: ShipEntity, guns: AimedGun[]) {
    this.board(ship);
    this.idle = this.shots < LESSONS && guns.some((g) => g.ready && !g.held) ? this.idle + dt : 0;
    if (!this.early.size) return;
    guns.forEach((gun) => gun.ready && this.early.has(gun.index) && this.discharge(engine, ship, gun));
    this.early.forEach((left, index) => (left > dt ? this.early.set(index, left - dt) : this.early.delete(index)));
  }

  /** Presses do not carry over to another ship. */
  private board({ id }: ShipEntity) {
    if (this.ship !== id) this.early.clear();
    this.ship = id;
  }

  private discharge(engine: SpaceCombatEngine, ship: ShipEntity, { index, mark }: AimedGun): boolean {
    this.early.delete(index);
    if (!mark || !engine.fireWeapon(ship, index, mark)) return false;
    this.shots++;
    return true;
  }
}

// ---------------------------------------------------------------- The duel, the Leviathan fight and the older missions

const teamOf = ({ team, isPlayer }: ShipEntity) => team ?? (isPlayer ? 'alpha' : 'beta');
/** Weapons that hardly scratch a bare hull, see applyDamage in the engine. */
const isForShields = (w: Weapon) => w.type.includes('disruptor') || w.id === 'dragoon_omnidirectional_turret';

/** Whom the player's guns hit from here: the target, or somebody else if there are many. Haven Reach has its own rules. */
export function playerGuns(engine: SpaceCombatEngine): AimedGun[] {
  if (engine.huntingZone) return engine.huntingZone.guns();
  const { player, enemies, bossRaidController: raid, duel } = engine;
  const picked = enemies.find((e) => e.id === player.targetId && !e.isDestroyed && teamOf(e) !== teamOf(player));
  // The healer may have picked a friend, and shoots at the Leviathan all the same
  const target = picked ?? (raid && !raid.bossShip.isDestroyed ? raid.bossShip : undefined);
  let others: ShipEntity[] | undefined;
  return aimGuns(
    player,
    (weapon) => {
      if (target && bears(player, target, weapon)) return target;
      if (raid || duel) return undefined;
      others ??= engine.getSortedTargets(player);
      return others.find((e) => bears(player, e, weapon));
    },
    (mark, weapon) => {
      const side = mark.shields[SpaceCombatEngine.calculateShieldArcHit(mark.position, mark.rotation.y, player.position)];
      return side.max > 0 && side.current / side.max <= 0.05 && !isForShields(weapon);
    },
  );
}

/** One press: the gun with this number, or every gun that points at an enemy. Without a target it also picks the nearest. */
export function fireGuns(engine: SpaceCombatEngine, which?: number) {
  const { player, huntingZone: zone } = engine;
  if (engine.still || player.isDestroyed) return;
  if (zone) return zone.fire(engine, which);
  if (!engine.enemies.some((e) => e.id === player.targetId && !e.isDestroyed)) player.targetId = engine.getSortedTargets(player)[0]?.id ?? null;
  const guns = playerGuns(engine);
  engine.trigger.press(engine, player, which === undefined ? guns : guns.slice(which, which + 1));
}

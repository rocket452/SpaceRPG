/** What each hero ship does all the time, without a key. Ranks come from the points of its levels. */
import type { ShipEntity } from '../../types';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import { clamp, gapTo } from './craft';
import { ROUTE } from './kestrel';
import type { Hero } from './heroes';
import type { WarController } from './WarController';

const pc = (n: number) => `${Math.round(n * 100)}%`;

/** The first number of each list is never used, the others belong to the ranks. */
export const PASSIVE = {
  /** Meridian: for every enemy this close, up to so many. */
  firm: { reach: 60, most: 4, damage: [0, 0.035, 0.05, 0.065, 0.08], shelter: [0, 0.02, 0.03, 0.04, 0.05] },
  /** Wisp: more damage on a side without shield. */
  eye: { damage: [0, 0.18, 0.28, 0.38, 0.5] },
  /** Solace: share of the hull that friendly ships around it get back every second, also in a fight. */
  hands: { reach: 60, hull: [0, 0.003, 0.0045, 0.006, 0.008] },
  /** Magpie: seconds that E and Q are ready sooner after every ship that it destroys, and more credits for it. */
  quick: { sooner: [0, 2, 3, 4, 5], pay: [0, 0.15, 0.25, 0.35, 0.5] },
  /** Harrow: more damage from this far, all of it at the end. */
  aim: { from: 20, to: 58, damage: [0, 0.14, 0.22, 0.3, 0.4] },
  /** Rampart: friendly warships around it take less damage, and so does it. */
  shared: { reach: 60, shelter: [0, 0.07, 0.11, 0.15, 0.2] },
  /** Mason: miners and builders around it work faster. */
  foreman: { reach: 90, work: [0, 0.25, 0.4, 0.55, 0.7] },
  /** Osprey: lost aircraft are replaced sooner, and all of them hit harder. */
  deck: { replace: [0, 0.15, 0.25, 0.35, 0.45], damage: [0, 0.1, 0.17, 0.24, 0.32] },
  /** Aegis: charges are ready sooner, and drones take less damage. */
  bays: { build: [0, 0.14, 0.22, 0.3, 0.4], tough: [0, 0.1, 0.17, 0.24, 0.32] },
};

export interface Passive {
  name: string;
  /** In a few words, for the choice of a ship. */
  hint: string;
  text: (rank: number) => string;
}
export const PASSIVES: Record<string, Passive> = {
  vanguard_brawler: { name: 'Stand Firm', hint: 'Stronger with every enemy around you', text: (r) => `For every enemy within ${PASSIVE.firm.reach} m, up to ${PASSIVE.firm.most}, you do ${(PASSIVE.firm.damage[r] * 100).toFixed(1).replace('.0', '')}% more damage and take ${pc(PASSIVE.firm.shelter[r])} less` },
  vector_dragoon: { name: 'Keen Eye', hint: 'More damage where a shield is gone', text: (r) => `${pc(PASSIVE.eye.damage[r])} more damage where a target has no shield left` },
  sanctuary_support: { name: 'Field Care', hint: 'Friendly ships near you repair themselves', text: (r) => `Friendly ships within ${PASSIVE.hands.reach} m repair ${(PASSIVE.hands.hull[r] * 100).toFixed(1)}% of their hull every second, also in a fight` },
  raider_magpie: { name: 'Quick Hands', hint: 'Every ship destroyed pays more, and E and Q come back sooner', text: (r) => `Every ship you destroy pays ${pc(PASSIVE.quick.pay[r])} more, and makes E and Q ready ${PASSIVE.quick.sooner[r]} s sooner` },
  siege_harrow: { name: 'Long Aim', hint: 'The farther the target, the harder you hit', text: (r) => `The farther the target, the harder you hit: up to ${pc(PASSIVE.aim.damage[r])} more damage at ${PASSIVE.aim.to} m` },
  guard_rampart: { name: 'Bulwark', hint: 'Warships near you take less damage', text: (r) => `You and the warships within ${PASSIVE.shared.reach} m take ${pc(PASSIVE.shared.shelter[r])} less damage` },
  tactical_kestrel: { name: 'Fire Control', hint: 'Keep firing at one target to build damage', text: r => `Each gun hit adds ${ROUTE.focus[r]}% damage against that enemy, up to five hits. Lost after 6 s or on switching targets.` },
  carrier_osprey: { name: 'Hangars', hint: 'Aircraft hit harder, and lost ones come back sooner', text: (r) => `Your aircraft do ${pc(PASSIVE.deck.damage[r])} more damage, and lost ones are replaced ${pc(PASSIVE.deck.replace[r])} sooner` },
  drone_tender: { name: 'Drone Bays', hint: 'Drone charges are ready sooner, and drones last longer', text: (r) => `A drone charge is ready ${pc(PASSIVE.bays.build[r])} sooner, and your drones take ${pc(PASSIVE.bays.tough[r])} less damage` },
  works_mason: { name: 'Foreman', hint: 'Miners and builders near you work faster', text: (r) => `Miners and builders within ${PASSIVE.foreman.reach} m work ${pc(PASSIVE.foreman.work[r])} faster` },
};

/** Counted a few times a second: the enemies around a Meridian. */
export function countFoes(war: WarController, hero: Hero) {
  hero.pressed = hero.setup.classId === 'vanguard_brawler' && hero.ranks.passive && !hero.ship.isDestroyed
    ? Math.min(PASSIVE.firm.most, war.foesNear(hero.side, hero.ship.position, PASSIVE.firm.reach).filter((s) => war.mightOf(s) > 0).length) : 0;
}

/** What the passive multiplies a hit of its hero by. */
export function passivePower({ setup, ranks, pressed, ship }: Hero, target: ShipEntity): number {
  const rank = ranks.passive;
  if (!rank) return 1;
  switch (setup.classId) {
    case 'vanguard_brawler': return 1 + pressed * PASSIVE.firm.damage[rank];
    case 'vector_dragoon': {
      const side = SpaceCombatEngine.calculateShieldArcHit(target.position, target.rotation.y, ship.position);
      return target.shields[side].current <= 0 ? 1 + PASSIVE.eye.damage[rank] : 1;
    }
    case 'siege_harrow': {
      const { from, to, damage } = PASSIVE.aim;
      const far = gapTo(target, ship.position);
      return 1 + damage[rank] * clamp((far - from) / (to - from), 0, 1);
    }
    default: return 1;
  }
}

/** And how much less damage the hero itself takes, as a factor. */
export const passiveShelter = ({ setup, ranks, pressed }: Hero): number =>
  setup.classId === 'vanguard_brawler' ? 1 - pressed * PASSIVE.firm.shelter[ranks.passive] : setup.classId === 'guard_rampart' ? 1 - PASSIVE.shared.shelter[ranks.passive] : 1;

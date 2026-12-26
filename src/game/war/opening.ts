/**
 * How every war begins. The commander sends its hero against the pirates at the second moon, while a builder and two miners
 * wait behind. As soon as the pirates are gone they move in, so everybody sees what the fight was good for: a refinery, miners,
 * and more crystal for the fleet. Both sides start the same way.
 */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import type { Site } from './Camps';
import { bearing, gap, type Spot } from './craft';
import type { Commander } from './Commander';
import type { Moon, WarController } from './WarController';
import { HOME, type Side } from './warData';

export const OPENING = {
  /** Metres from the command station where the heroes start, on the way to the pirates. */
  start: 80,
  /** And this far to the left of that way. */
  aside: 22,
  /** Metres from the pirates where builder and miners wait. */
  wait: 76,
  miners: 2,
  /** They bring the refinery along in parts, so it stands this many times sooner. */
  quick: 2,
  /** Credits for the heroes of this side once it works. */
  reward: 150,
  /** After so many seconds the fleet helps with the pirates. */
  patience: 70,
  /** A Mason has so many seconds to build the refinery itself. */
  mason: 50,
  /** It has hardly any guns, so its fleet starts with this many more frigates, and they see to the pirates at once. */
  escort: 1,
};
const MOON: Record<Side, string> = { tide: 'thistle', cinder: 'coalbright' };

/** What helps in the first fight, for each ship. */
const FIRST_FIGHT: Record<string, string> = {
  tactical_kestrel: 'Tab selects the leader. Face it and fire with Space. Hold Q to aim your missile, then release.',
  carrier_osprey: 'Pick the pack leader with Tab. E sends interceptors. Hold Q to aim bombers. T recalls both wings.',
  drone_tender: 'Pick one with Tab and launch your drones with E. Q lets every drone fire a torpedo straight ahead.',
  vanguard_brawler: 'They fly at you from two sides. Arrow keys strengthen the shield they are about to hit, Q drops a gravity mine in their way.',
  vector_dragoon: 'They fly at you from two sides. Hold E and let go to fire plasma along your nose, Q pushes you out of their way.',
  sanctuary_support: 'They fly at you from two sides. Arrow keys strengthen the shield they are about to hit, E and Q repair you.',
  raider_magpie: 'Q hides you. Come out behind one of them and fire: hits from behind are much harder for a few seconds.',
  siege_harrow: 'Point your nose at them and press E: the lance goes through all of them in one line. Q throws them back.',
  trial_halberd: 'Turn a side to one of them and fire until its shield is gone. Then point your bow at it and fire the torpedo.',
  sunring_corona: 'Point your nose at one of them and fire until its shield is gone. Then fly past it and send the torpedo out behind you.',
  twin_pivot: 'The line shows the way of your missiles. Turn, and they come in on another side. Fire with Space, and stay more than 25 m away.',
  guard_rampart: 'E raises a wall in front of you that stops their shots, Q drags one of them in front of your guns.',
};

export interface OrderStep { text: string; done: boolean; now: boolean }

export class Opening {
  step: 'clear' | 'build' | 'mine' | 'done' = 'clear';
  readonly moon: Moon;
  /** When the current step began. */
  since = 0;
  private site: Site | null = null;
  private many = 0;
  private builder: ShipEntity | null = null;
  private miners: ShipEntity[] = [];
  private told = false;
  /** Crystal that this moon had when the refinery began to work. */
  private full = 0;

  constructor(private readonly war: WarController, private readonly commander: Commander) {
    this.moon = war.moon(MOON[commander.side]);
  }

  private get side() {
    return this.commander.side;
  }
  /** A Mason sees to the refinery itself. */
  get mason() {
    return this.war.heroes.find((h) => h.side === this.side && h.works);
  }
  /** Between the base and the pirates, this far from the base. */
  private static between(from: Spot, to: Spot, out: number): Spot {
    const way = bearing(from, to);
    return { x: from.x + Math.sin(way) * out, z: from.z + Math.cos(way) * out };
  }
  /** Where a hero begins: beside the straight way to its first pirates, because the first shipyard is built on it. A second one is ahead of it. */
  static place(side: Side, camp: Spot, i = 0, left = OPENING.aside): { at: Spot; way: number } {
    const { x, z } = Opening.between(HOME[side], camp, OPENING.start + 10 * i);
    const out = bearing(HOME[side], camp);
    const aside = left + 10 * i;
    const at = { x: x + Math.cos(out) * aside, z: z - Math.sin(out) * aside };
    return { at, way: bearing(at, camp) };
  }

  /** The ships that wait behind the hero. Called once the camps are there. */
  begin(site: Site) {
    this.site = site;
    const { war, side, commander } = this;
    const wait = (i: number) => {
      const at = Opening.between(site.def, HOME[side], OPENING.wait + 9 * i);
      return { x: at.x + (i % 2 ? 9 : -9), z: at.z };
    };
    const come = (kind: 'builder' | 'miner', i: number) => {
      const to = wait(i);
      const ship = war.add(kind, side, Opening.between(to, HOME[side], 16), bearing(HOME[side], site.def));
      ship.craft!.order = { do: 'wait', at: to };
      return ship;
    };
    if (!this.mason) {
      this.builder = come('builder', 0);
      commander.claimEarly(this.moon, this.builder, OPENING.quick);
    }
    for (let i = 0; i < OPENING.miners; i++) this.miners.push(come('miner', i + 1));
  }

  /** The commander keeps its hands off this moon, as long as a Mason may still build there. */
  get reserved(): Moon | null {
    return this.mason && (this.step === 'clear' || (this.step === 'build' && this.war.time - this.since < OPENING.mason)) ? this.moon : null;
  }
  /** The pirates, as long as they are there. */
  get guards(): Site | null {
    return this.step === 'clear' && this.site?.mobs.length ? this.site : null;
  }
  /** Whether the builder of a job still has to stay back. */
  holds = (builder: ShipEntity) => this.step === 'clear' && builder === this.builder;

  private go(step: Opening['step']) {
    this.step = step;
    this.since = this.war.time;
    if (step === 'mine' || step === 'done') this.miners.forEach((s) => !s.isDestroyed && (s.craft!.order = { do: 'mine' }));
  }

  /** Twice a second. */
  update() {
    const { war, side, moon, commander } = this;
    const { name } = moon.def;
    const tell = (text: string, important = false) => war.tell(side, text, important);
    const { mason } = this;
    if (!this.told) {
      this.told = true;
      if (mason) tell(`Our frigates clear out the pirates at ${name}. Follow them, and build our second refinery there.`);
      else tell(`Captain, clear the pirate pack at ${name}, so that we can set up our second refinery there. A builder waits right behind you.`);
    }
    const works = moon.refinery && !moon.refinery.isDestroyed ? moon.refinery : null;
    const ours = works?.craft!.side === side;
    if (this.step !== 'done' && works && !ours) return this.go('done');
    if (this.step === 'clear') {
      this.many = Math.max(this.many, this.site!.mobs.length);
      if (this.many && !war.camps.guardsOf(moon)) {
        this.go('build');
        if (this.builder && !this.builder.isDestroyed) this.builder.craft!.order = { do: 'build' };
        if (mason) tell(`The pirates are gone. Fly close to ${name} and press R for the refinery, the miners are waiting.`, true);
        else tell('Well done, the pirates are gone. The builder moves in now. Stay close until the refinery stands.', true);
      }
    } else if (this.step === 'build') {
      if (ours && works!.craft!.built >= 1) {
        this.go('mine');
        this.full = moon.left;
        war.heroesOf(side).forEach((h) => war.pay(h, OPENING.reward, h.ship.position));
        war.flash({ kind: 'healWave', position: { ...works!.position }, radius: 60 });
        if (side === 'tide') {
          war.show(`${name} is ours`, `The second refinery works. ${OPENING.reward} credits for you.`, '#8ff7e0', 5);
          soundManager.playHorn();
        }
      } else if (!works && !mason && !commander.jobs.some((j) => j.moon === moon.def.id)) this.go('done'); // the builder was lost, the usual plans take over
      else if (!works && mason && war.time - this.since > OPENING.mason + 20) this.go('done');
    } else if (this.step === 'mine') {
      const first = war.crafts[side].find((s) => s.craft!.kind === 'miner' && s.craft!.works === works && s.craft!.step === 'back' && gap(s.position, works!.position) < works!.craft!.def.room + 14);
      if (first || moon.left < this.full - 60) {
        this.go('done');
        tell(`The first crystal from ${name} is here. Now we can build twice as fast.`);
        if (side === 'tide') war.say({ x: works!.position.x, y: 9, z: works!.position.z }, 'First crystal', 'loot', '#8ff7e0');
      }
    }
  }

  // ---------------------------------------------------------------- For the player

  /** The order as the player sees it. It stays for a moment after it was carried out. */
  card(): { who: string; order: string; steps: OrderStep[]; tip: string | null } | null {
    const { war, moon, step, many, site } = this;
    const hero = war.player;
    if (!site || (step === 'done' && (!moon.refinery || war.time - this.since > 7)) || (war.time > 300)) return null;
    const { name } = moon.def;
    const left = site.mobs.length;
    const built = moon.refinery?.craft!.built ?? 0;
    const at = ['clear', 'build', 'mine', 'done'].indexOf(step);
    const mark = (text: string, done: boolean, now: boolean) => ({ text, done, now });
    const far = gap(hero.ship.position, site.def);
    let tip: string | null = null;
    if (step === 'clear') {
      if (hero.works) tip = far > 90 ? 'J flies you there. Your own guns are weak, stay behind the frigates.' : 'Stay behind the frigates. E mines crystal while you wait.';
      else if (far > 78 && hero.calm) tip = hero.points > 0 ? 'Press 6, 7 or 8 for your first upgrade, then J to fly there.' : 'J flies you there. Take the controls whenever you like.';
      else tip = FIRST_FIGHT[hero.setup.classId] ?? null;
    } else if (step === 'build') {
      if (hero.works && !moon.refinery) tip = `Press R beside ${name}, and stay close while you build.`;
      else tip = hero.points > 0 ? 'Level up: press 6 to 9 for an upgrade while they build.' : 'The refinery comes in parts and stands in a few seconds.';
    } else if (step === 'mine') tip = 'The miners fly out now. Every load pays for stations and warships.';
    else tip = 'K flies you home, B opens the shop there.';
    return {
      who: war.commanders.tide.name,
      order: at || far < 78 ? (at > 1 ? `Second refinery at ${name}` : at ? `Our second refinery at ${name}` : `Clear the pirates at ${name}`) : hero.works ? `Follow our frigates to ${name} and build our second refinery there.` : `Clear the pirate pack at ${name}, so that we can set up our second refinery.`,
      steps: [
        mark(`Pirates ${step === 'clear' ? `${Math.max(0, many - left)} of ${many || left}` : 'gone'}`, at > 0, at === 0),
        mark(built > 0 && built < 1 ? `Refinery ${Math.round(built * 100)}%` : built >= 1 ? 'Refinery works' : hero.works ? 'Refinery' : at === 1 ? 'Builder on its way' : 'Refinery', at > 1, at === 1),
        mark(at === 3 ? 'Miners at work' : 'First crystal', at > 2, at === 2),
      ],
      tip,
    };
  }
}

/**
 * What a fleet does about the Glass Colossus. Both commanders make up their minds some time before it wakes, say so, and
 * gather on their own side of it, so that everybody sees the big fight coming. The stronger fleet takes it on. The weaker
 * one waits close by until the others are busy with it: only the last hit counts.
 */
import { gap, health, type Spot } from './craft';
import type { Commander } from './Commander';
import type { Fleet } from './Fleet';
import type { WarController } from './WarController';
import { otherSide } from './warData';

export const GATHER = {
  call: 100,       // seconds before it wakes in which the commander decides
  leave: 80,       // and in which the ships set out
  out: { take: 112, ambush: 150 }, // metres from it where they wait
  least: 330,      // strength without which a fleet stays at home
  alone: 720,      // strength with which a fleet can take it on
  even: 0.8,       // share of the enemy's strength with which it dares to take it on
  open: 0.75,      // of its hull is left when an ambush begins
  patience: 40,    // seconds that an ambush waits for the enemy
  breaking: 0.25,  // of its hull is left when both sides are told that the last hit counts
};
/** Takes it on, waits for the others to do the work, or stays at home. */
export type Stand = 'take' | 'ambush' | 'leave';

export class Gathering {
  stand: Stand | null = null;
  private since = 0;
  /** How often its ships set out for it, and whether they went at it. */
  private tries = 0;
  private struck = false;
  private readonly said = new Set<string>();

  constructor(private readonly war: WarController, private readonly chief: Commander) {}

  /** Where its fleet waits. */
  get post(): Spot {
    const { x, z } = this.war.camps.lair;
    return { x, z: z + (this.chief.side === 'tide' ? -1 : 1) * GATHER.out[this.stand === 'ambush' ? 'ambush' : 'take'] };
  }
  /** It keeps its ships for the Colossus, and starts no other attack. */
  get busy() {
    return !!this.stand && this.stand !== 'leave';
  }
  /** Ships of the enemy that came for the Colossus, as far as this side can see them. */
  private rivals() {
    const { war, chief } = this;
    const { army } = war.commanders[otherSide(chief.side)];
    if (!army || gap(army.goal, war.camps.lair) > 160) return 0;
    return war.crafts[otherSide(chief.side)].filter((s) => !s.craft!.station && s.craft!.def.power > 0 && gap(s.position, war.camps.lair) < 175 && war.canSee(chief.side, s)).length;
  }

  update() {
    const { war, chief } = this;
    const { colossus, due } = war.camps;
    if (!colossus && due > GATHER.call) {
      this.stand = null;
      // Somebody else was faster: its ships look for something better to do
      if (chief.army) chief.army.post = null;
      return;
    }
    if (!this.stand) this.decide(due);
    this.report(!!colossus);
    if (!this.busy) return;

    const { threat, army } = chief;
    if (chief.muster && chief.muster.target !== colossus) chief.muster = null;
    if (!colossus && due > GATHER.leave) return;
    if (!army) {
      // Beaten there once, it does not try again
      // Driven off before it woke, it tries again from an ambush. Beaten in the fight itself, it does not
      if (this.struck || this.tries >= 2) this.stand = 'leave';
      else if (!threat && chief.guard.ships.length >= 4) this.go(chief.send());
      return;
    }
    if (army.mode === 'home') {
      if (this.tries) this.stand = this.struck ? 'leave' : 'ambush';
      return;
    }
    if (!this.struck) {
      // An attack that is under way comes to its end first
      if (army.mode === 'fight' && !army.post) return;
      if (!army.post) this.go(army);
      if (!colossus || !this.ready(war.time - this.since, health(colossus))) return;
      this.struck = true;
      army.attack(colossus);
      if (this.stand === 'ambush') war.tell(chief.side, 'Now! All ships, into them while they are busy with it.', true);
      return;
    }
    if (!colossus) this.stand = null;
  }

  private go(army: Fleet) {
    this.tries++;
    army.wait(this.post);
  }

  private decide(due: number) {
    const { war, chief } = this;
    const { side } = chief;
    const strength = (who: typeof side) => war.fleetMight(who) + war.heroesOf(who).reduce((sum, h) => sum + war.mightOf(h.ship), 0);
    const [ours, theirs] = [strength(side), strength(otherSide(side))];
    this.stand = ours < GATHER.least ? 'leave' : ours > GATHER.alone && ours > GATHER.even * theirs ? 'take' : 'ambush';
    this.since = war.time + Math.max(0, due);
    this.struck = false;
    this.tries = 0;
    this.said.clear();
    const when = `The Glass Colossus wakes in ${Math.max(1, Math.round(due / 10) * 10)} seconds`;
    war.tell(side, this.stand === 'take' ? `${when}. We take it on, come with us.`
      : this.stand === 'ambush' ? `${when}. They are stronger, so we strike once they are busy with it.`
        : `${when}. We are too few to go, but the last hit is all that counts.`, true);
    if (this.busy) war.heroesOf(side).forEach((h) => war.giveRally(h));
  }

  /** Whether it is time to strike. */
  private ready(passed: number, left: number) {
    if (this.stand === 'take') return true;
    return left < GATHER.open || (passed > GATHER.patience && !this.rivals()) || passed > GATHER.patience * 3;
  }

  /** What the player should know about it. */
  private report(out: boolean) {
    const { war, chief } = this;
    if (chief.side !== 'tide') return;
    const once = (id: string, text: string) => {
      if (this.said.has(id)) return;
      this.said.add(id);
      war.tell('tide', text, true);
    };
    const rivals = this.rivals();
    if (rivals >= 4) once('rivals', `${rivals} of their ships are at the Colossus. ${this.stand === 'take' ? 'Expect a fight for it.' : 'Now is the time to strike from behind.'}`);
    if (out && health(war.camps.colossus!) < GATHER.breaking) once('breaking', 'The Colossus is about to break. Whoever hits it last gets its light.');
  }
}

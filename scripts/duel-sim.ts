/**
 * Lets the computer fly both ships of the duel, to check that it is fair and that turning matters.
 *
 *   npx tsx scripts/duel-sim.ts [fights] [easy|normal|hard] [you]
 *
 * The rows are who flies your ship: a captain of each skill, somebody who parks with the nose or one side
 * towards the enemy, taps the arrow key for the side that is being hit and never turns away ("nose", "side"),
 * or a "beginner" who only turns when a side is almost gone, uses no arrow keys and fires every torpedo at once.
 * A parked ship should lose to a normal captain, a beginner should beat an easy one.
 * Name one row in [you] to run only that.
 */
import { Duel } from '../src/game/duel/Duel';
import { LoadoutId, OPEN, SKILLS, SkillId } from '../src/game/duel/duelData';
import { bearingTo } from '../src/game/duel/captain';
import { fireGuns } from '../src/game/gunnery';
import { pointNose } from '../src/game/helm';
import { chooseSide, rechargeOf, SIDES } from '../src/game/shieldRecharge';

(globalThis as any).window ??= {}; // the sound manager looks for an audio context

const STEP = 1 / 60;
const [fights, skill, only] = [Number(process.argv[2] ?? 10), (process.argv[3] ?? 'normal') as SkillId, process.argv[4]];
const PARKED: Record<string, number> = { nose: 0, side: 1.35, beginner: 1.35 };
/** Bearings that show each side while guns still reach. */
const SHOW = { front: 0, port: 1.35, starboard: -1.35, back: Math.PI };

function fight(row: string, mine: LoadoutId, theirs: LoadoutId) {
  const parked = PARKED[row];
  const duel = new Duel(mine, theirs, skill, parked === undefined ? SKILLS[row as SkillId] : undefined);
  const { engine, me, foe } = duel;
  let far = 0;
  let wanted: number | undefined;
  let turned = 0;
  let sighted = 0;
  while (!duel.result && duel.time < 900) {
    if (parked !== undefined) {
      const { ship } = me;
      const distance = Math.hypot(foe.ship.position.x - ship.position.x, foe.ship.position.z - ship.position.z);
      if (row === 'beginner') {
        const [best] = SIDES.filter((s) => s !== 'back').sort((a, b) => duel.share(ship, b) - duel.share(ship, a));
        if (wanted === undefined || (duel.share(ship, duel.shown(me)) < 0.12 && duel.time - turned > 6)) { wanted = SHOW[mine === 'cannons' && wanted === undefined ? 'front' : best]; turned = duel.time; }
      } else {
        wanted = parked;
        if (!rechargeOf(ship).to && duel.share(ship, duel.shown(me)) < 0.7) chooseSide(ship, duel.shown(me));
      }
      pointNose(ship, bearingTo(ship, foe.ship) - (distance > 62 ? 0 : wanted));
      ship.targetSpeed = distance > 45 ? 8 : distance < 28 ? -2 : 3;
      sighted = duel.readyGuns(me).length ? sighted + STEP : 0;
      if (sighted > (row === 'beginner' ? 0.8 : SKILLS.normal.trigger)) fireGuns(engine);
      if (row === 'beginner' || duel.share(foe.ship, duel.shown(foe)) < OPEN) duel.launch(me);
    }
    engine.update(STEP);
    engine.effectEvents.length = 0;
    engine.shieldImpacts.length = 0;
    far += Math.hypot(foe.ship.position.x - me.ship.position.x, foe.ship.position.z - me.ship.position.z) * STEP;
  }
  return { duel, far: far / duel.time };
}

for (const row of only ? [only] : ['easy', 'normal', 'hard', 'nose', 'side', 'beginner']) {
  for (const mine of ['broadside', 'cannons'] as LoadoutId[]) {
    for (const theirs of ['broadside', 'cannons'] as LoadoutId[]) {
      const all = Array.from({ length: fights }, () => fight(row, mine, theirs));
      const mean = (of: (d: (typeof all)[0]) => number) => all.reduce((sum, d) => sum + of(d), 0) / fights;
      const both = (of: (f: Duel['me'], d: Duel) => number, digits = 0) => `${mean(({ duel }) => of(duel.me, duel)).toFixed(digits)}/${mean(({ duel }) => of(duel.foe, duel)).toFixed(digits)}`;
      const top = (f: Duel['me']) => (100 * Math.max(...Object.values(f.tally.taken))) / (Object.values(f.tally.taken).reduce((a, b) => a + b, 0) || 1);
      console.log(
        `${row.padEnd(6)} ${mine.padEnd(9)} against ${skill} ${theirs.padEnd(9)}  won ${String(all.filter(({ duel }) => duel.result === 'won').length).padStart(2)}/${fights}` +
        `  time ${Math.round(mean(({ duel }) => duel.time))} s (${all.map(({ duel }) => Math.round(duel.time)).sort((a, b) => a - b).filter((_, i) => i === 0 || i === fights - 1).join('-')})` +
        `  hull left ${both((f) => (100 * f.ship.hull) / f.ship.maxHull)}%  distance ${Math.round(mean((d) => d.far))} m  guns reach ${both((f, d) => (100 * f.tally.reach) / d.time)}%` +
        `  worst side ${both(top)}%  torpedoes ${both((f) => f.tally.fired, 1)}, on hull ${both((f) => f.tally.struck, 1)}, on shield ${both((f) => f.tally.caught, 1)}, shot down ${both((f) => f.tally.stopped, 1)}`
      );
    }
  }
}

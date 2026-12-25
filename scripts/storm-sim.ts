/**
 * Fights the Singing Storm raid without graphics to check its difficulty.
 *
 *   npx tsx scripts/storm-sim.ts [runs] [tank|healer|dps] [easy|normal|hard] [good|clumsy|beginner|idle]
 *
 * "good" flies the player's ship like the rest of the crew, "clumsy" reacts late, misses a third of all attacks and uses
 * an ability every three seconds, "beginner" misses most of them and "idle" does nothing at all.
 * With DIVERT=1 the player also uses the arrow keys to keep up the shield side that faces the boss.
 */
import { SingingStormRaid } from '../src/game/singingStorm/SingingStormRaid';
import { Difficulty, Role, SIDES } from '../src/game/raid/crewData';
import { sideToward } from '../src/game/raid/space';

(globalThis as any).window ??= {}; // the sound manager looks for an audio context

const STEP = 1 / 30;
const [, , runs = '6', onlyRole, difficulty = 'normal', onlyStyle] = process.argv;
const roles = (onlyRole ? [onlyRole] : ['tank', 'healer', 'dps']) as Role[];

function fight(role: Role, style: 'good' | 'clumsy' | 'beginner' | 'idle') {
  const raid = new SingingStormRaid(role, difficulty as Difficulty);
  const engine = raid.createEngine();
  raid.autopilot = style !== 'idle';
  if (style === 'clumsy') Object.assign(raid.player.mind, { react: 1.2, slip: 0.33, pause: 3 });
  if (style === 'beginner') Object.assign(raid.player.mind, { react: 1.6, slip: 0.65, pause: 6 });
  raid.start();
  const phases: number[] = [];
  let low = 0; // share of the time in which the own ship is in trouble
  for (let time = 0; time < 900 && raid.stage !== 'won' && raid.stage !== 'lost'; time += STEP) {
    engine.update(STEP);
    if (process.env.DIVERT && !raid.player.flow && raid.player.down === null) {
      const side = sideToward(raid.player.ship, raid.boss.position);
      if (raid.share(raid.player, side) < 0.5 && SIDES.some((s) => raid.share(raid.player, s) > 0.6)) raid.divert(side);
    }
    engine.effectEvents.length = 0;
    raid.floats.length = 0;
    if (raid.player.down === null && raid.health(raid.player) < 0.55) low += STEP;
    while (phases.length < raid.phase) phases.push(raid.elapsed);
  }
  return { raid, phases, low: low / raid.elapsed };
}

for (const role of roles) {
  for (const style of ['good', 'clumsy', 'beginner', 'idle'] as const) {
    if (onlyStyle && style !== onlyStyle) continue;
    const results = Array.from({ length: +runs }, () => fight(role, style));
    const mean = (value: (r: (typeof results)[0]) => number) => results.reduce((sum, r) => sum + value(r), 0) / results.length;
    const won = results.filter((r) => r.raid.stage === 'won');
    const share = mean(({ raid }) => raid.player.tally.dealt / raid.crew.reduce((sum, c) => sum + c.tally.dealt, 0));
    console.log(
      `${role.padEnd(6)} ${style.padEnd(8)} won ${won.length}/${results.length}  time ${mean((r) => r.raid.elapsed).toFixed(0)} s  phases ${[0, 1].map((i) => mean((r) => r.phases[i] ?? 0).toFixed(0)).join('/')}`
      + `  hull left ${mean((r) => (100 * r.raid.boss.hull) / r.raid.boss.maxHull).toFixed(0)}%  lost ${mean((r) => r.raid.crew.reduce((sum, c) => sum + c.tally.lost, 0)).toFixed(1)} (own ${mean((r) => r.raid.player.tally.lost).toFixed(1)})`
      + `  broken ${mean((r) => r.raid.counts.breaks).toFixed(1)}  stuns ${mean((r) => r.raid.counts.grounded).toFixed(1)}  wires ${mean((r) => r.raid.counts.shocks).toFixed(1)}/${mean((r) => r.raid.counts.zapped).toFixed(1)}  breached ${mean((r) => r.raid.counts.breached).toFixed(1)}`
      + `  caught ${mean((r) => r.raid.tuneOf(r.raid.player).caught).toFixed(0)}/${mean((r) => r.raid.tuneOf(r.raid.player).missed).toFixed(0)}`
      + `  own damage ${(share * 100).toFixed(0)}%  hurt ${(100 * mean((r) => r.low)).toFixed(0)}% of the time`
    );
    if (style === 'good') {
      const names = ['tank', 'healer', 'dps', 'dps', 'dps'];
      console.log('       ' + names.map((name, i) => `${name} dealt ${(mean((r) => r.raid.crew[i].tally.dealt / r.raid.elapsed)).toFixed(0)}/s healed ${mean((r) => r.raid.crew[i].tally.healed / r.raid.elapsed).toFixed(0)}/s taken ${mean((r) => r.raid.crew[i].tally.taken / r.raid.elapsed).toFixed(0)}/s (avoidable ${mean((r) => r.raid.crew[i].tally.avoidable / r.raid.elapsed).toFixed(0)}) lost ${mean((r) => r.raid.crew[i].tally.lost).toFixed(1)}`).join('\n       '));
    }
  }
}

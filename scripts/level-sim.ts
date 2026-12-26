/**
 * How fast heroes grow: the median level of the player and of the enemy captain at some minutes of the war.
 * For example: npx tsx scripts/level-sim.ts 4 0.7 "Meridian Mason"
 */
import { soundManager } from '../src/audio/soundManager';
import { WarController } from '../src/game/war/WarController';
import { WAR_SHIPS } from '../src/game/war/warShips';
import { MasonPilot } from './masonPilot';

const [matches = '3', pilot = '0.7', names = 'Meridian'] = process.argv.slice(2);
const MINUTES = [2, 5, 8, 13, 20];
if (!soundManager.getMuted()) soundManager.toggleMute();
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? NaN;

names.split(' ').forEach((name) => {
  const setup = WAR_SHIPS.find((s) => s.title === name)!;
  const levels: Record<'me' | 'rival', number[][]> = { me: MINUTES.map(() => []), rival: MINUTES.map(() => []) };
  const [ends, wins]: number[][] = [[], []];
  for (let i = 0; i < Number(matches); i++) {
    const mason = setup.classId === 'works_mason';
    const war = new WarController(setup.classId, 'even', { autopilot: mason ? undefined : Number(pilot) });
    const engine = war.createEngine();
    const own = mason ? new MasonPilot(war, Number(pilot)) : null;
    for (let t = 0; !war.result && t < 40 * 60; t += 1 / 20) {
      own?.update(1 / 20, engine);
      engine.update(1 / 20);
      const at = MINUTES.findIndex((m) => t < m * 60 && t + 1 / 20 >= m * 60);
      if (at < 0) continue;
      levels.me[at].push(war.heroes[0].level);
      levels.rival[at].push(war.heroes[1].level);
    }
    ends.push(war.time / 60);
    wins.push(war.result?.won ? 1 : 0);
  }
  const line = (who: 'me' | 'rival') => MINUTES.map((m, i) => `${m} min ${middle(levels[who][i]) || '-'}`).join(', ');
  console.log(`${name.padEnd(9)} level at ${line('me')} | rival ${line('rival')} | ${wins.filter(Boolean).length} of ${matches} won, ${middle(ends).toFixed(0)} min`);
});

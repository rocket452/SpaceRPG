/**
 * Compares everything that fits into the engine or the shield slot, or all makes of guns or torpedoes, in fights without graphics.
 *
 *   npx tsx scripts/slot-sim.ts engine|shield|guns|tubes [fights] [Meridian|Wisp|Solace] [level]
 *   HARD=1 ONLY=engine,comet npx tsx ...     a golden hauler and one more enemy in every group, and only these ids
 *
 * Every line is one engine, shield or make (on all guns or torpedoes of the ship), every column a kind of fight: seconds to win, and how much hull and shield is left
 * in percent, for a pilot who keeps flying ("moves") and one who only stops and shoots ("stands"). Lost fights stand behind it.
 * The pilots pick the side towards the enemy with the arrow keys and boost out of marked ground, with an Ember drive also in
 * between. Nobody is good at everything here, that is the point: what is best in every column needs a higher price.
 */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { MAKES } from '../src/game/zone/makes';
import { MODULES } from '../src/game/zone/modules';

const slot = process.argv[2] ?? 'engine';
const fights = process.argv[3] ?? '24';
const ship = process.argv[4] ?? 'Meridian';
const level = process.argv[5] ?? '3';
const hard = !!process.env.HARD;
const only = process.env.ONLY?.split(',');
const FIGHTS: [string, string[]][] = [
  ['Slag Hauler', ['scripts/mob-sim.ts', fights, ship, level, hard ? 'loaded' : '']],
  ['Pack', ['scripts/group-sim.ts', 'pack', fights, ship, level, hard ? '3' : '2']],
  ['Ember Bells', ['scripts/group-sim.ts', 'bells', fights, ship, level, hard ? '2' : '1']],
  ['Mender and skiffs', ['scripts/group-sim.ts', 'mender', fights, ship, level, hard ? '2' : '1']],
];

const run = (args: string[], id: string) => new Promise<string>((done) => {
  const env = { ...process.env, QUICK: '1', [slot.toUpperCase()]: id, ...(id === 'ember' ? { BOOST: '1' } : {}) };
  const child = spawn('npx', ['tsx', ...args], { env });
  let text = '';
  child.stdout.on('data', (part) => (text += part));
  child.stderr.on('data', (part) => (text += part));
  child.on('close', () => done(text));
});
const read = (line = '') => {
  const [, won, of, time, left] = /won (\d+)\/(\d+) +time (\d+) s.*?left (\d+)%/.exec(line) ?? [];
  return won === undefined ? '?' : `${time} s ${left}%${won === of ? '' : ` -${Number(of) - Number(won)}`}`;
};

const list = slot === 'guns' ? MAKES.filter((m) => m.only !== 'torpedoes') : slot === 'tubes' ? MAKES.filter((m) => m.only !== 'guns') : MODULES.filter((m) => m.slot === slot);
const modules = list.filter((m) => !only || only.includes(m.id));
const jobs = modules.flatMap((m) => FIGHTS.map(([, args], i) => ({ m, i, args })));
const cells = new Map<string, string>();
await Promise.all(Array.from({ length: Math.min(4, cpus().length) }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const [stands, first, second] = (await run(job.args, job.m.id)).trim().split('\n');
    // Of the two who fly, the first one keeps moving and the second one gives the best answer
    cells.set(job.m.id + job.i, `${read(first)} | ${read(second)} | ${read(stands)}`);
  }
}));
console.log(`${ship}, level ${level}, ${fights} fights each: moves | smart | stands`);
console.log(''.padEnd(19) + FIGHTS.map(([name]) => name.padEnd(36)).join(''));
modules.forEach((m) => console.log(m.name.padEnd(19) + FIGHTS.map((_, i) => cells.get(m.id + i)!.padEnd(36)).join('')));

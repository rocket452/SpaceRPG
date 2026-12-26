/**
 * Which hero ship wins how often: npx tsx scripts/war-league.ts [seconds] [skill] [file]
 * Wars between random ships, both flown by equally good captains. Every war adds a line to the file. Without seconds it only sums up the file.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { soundManager } from '../src/audio/soundManager';
import { WarController } from '../src/game/war/WarController';
import { LEVELS, type Side, SIDES_OF_WAR } from '../src/game/war/warData';
import { FIGHTERS } from '../src/game/war/warShips';

const [seconds = '0', skill = '0.75', file = 'league.txt'] = process.argv.slice(2);
if (!soundManager.getMuted()) soundManager.toggleMute();
const even = LEVELS.find((l) => l.id === 'even')!;
Object.assign(even, { skill: Number(skill), income: 1 });

/** ONLY=Kestrel,Wisp before the command puts one of these into every war, to measure a change to them sooner. */
const only = process.env.ONLY?.split(',');
const pair = () => {
  const mix = [...FIGHTERS].sort(() => Math.random() - 0.5);
  const one = mix.find((s) => !only || only.includes(s.title))!;
  const other = mix.find((s) => s !== one)!;
  return Math.random() < 0.5 ? [one, other] : [other, one];
};

const until = Date.now() + Number(seconds) * 1000;
while (Date.now() < until) {
  const [a, b] = pair();
  const war = new WarController(a.classId, 'even', { autopilot: Number(skill), rival: b.classId });
  const engine = war.createEngine();
  const marks: Record<number, number[]> = {};
  const low: Partial<Record<Side, number>> = {};
  while (!war.result && war.time < 40 * 60) {
    engine.update(1 / 20);
    SIDES_OF_WAR.forEach((side) => war.command[side] && war.command[side]!.hull < 0.9 * war.command[side]!.maxHull && (low[side] ??= war.time));
    [2, 5, 8, 13, 20].forEach((m) => war.time >= m * 60 && (marks[m] ??= war.heroes.map((h) => h.level)));
  }
  const heroes = war.heroes.map((h) => ({ ship: h.setup.title, level: h.level, ults: h.ult.used, kills: h.kills, deaths: h.deaths, dealt: Math.round(h.dealt), relics: h.relics }));
  appendFileSync(file, `${JSON.stringify({ won: war.result?.won ?? null, minutes: +(war.time / 60).toFixed(1), fell: war.result ? Math.round(war.time - (low[war.result.won ? 'cinder' : 'tide'] ?? war.time)) : null, marks, heroes, great: war.camps.past.map(({ at, side, toll, stolen }) => ({ at: Math.round(at), side, tide: Math.round(toll.tide), cinder: Math.round(toll.cinder), stolen })) })}\n`);
}

if (existsSync(file)) {
  type Row = { fell?: number | null; great?: { side: string; tide: number; cinder: number; stolen: boolean }[]; won: boolean | null; minutes: number; marks: Record<number, number[]>; heroes: { ship: string; ults: number; kills: number; deaths: number; dealt: number; relics: string[] }[] };
  const rows: Row[] = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const middle = (list: number[]) => [...list].sort((x, y) => x - y)[Math.floor(list.length / 2)] ?? 0;
  const mean = (list: number[]) => list.reduce((x, y) => x + y, 0) / (list.length || 1);
  console.log(`${rows.length} wars, ${mean(rows.map((r) => r.minutes)).toFixed(1)} min on average (${Math.min(...rows.map((r) => r.minutes))} to ${Math.max(...rows.map((r) => r.minutes))}), the player's side won ${rows.filter((r) => r.won).length}`);
  console.log(`levels at 2, 5, 8, 13, 20 min: ${[2, 5, 8, 13, 20].map((m) => middle(rows.flatMap((r) => r.marks[m] ?? []))).join(', ')}`);
  const fell = rows.flatMap((r) => (r.fell == null ? [] : [r.fell]));
  if (fell.length) console.log(`the station that lost stood for ${middle(fell)} s below 90% (${Math.min(...fell)} to ${Math.max(...fell)})`);
  const first = rows.filter((r) => r.great?.length).map((r) => ({ ...r.great![0], won: r.won }));
  const share = (list: unknown[]) => `${list.length} of ${first.length}`;
  console.log(`first Colossus: both sides hurt it ${share(first.filter((g) => Math.min(g.tide, g.cinder) > 250))}, stolen ${share(first.filter((g) => g.stolen))}, its side won ${share(first.filter((g) => g.won === (g.side === 'tide')))}`);
  FIGHTERS.forEach(({ title }) => {
    const mine = rows.flatMap((r) => r.heroes.map((h, i) => ({ ...h, won: r.won === (i === 0), minutes: r.minutes })).filter((h) => h.ship === title));
    console.log(`${title.padEnd(9)} won ${mine.filter((h) => h.won).length} of ${mine.length}  kills ${mean(mine.map((h) => h.kills)).toFixed(0)} deaths ${mean(mine.map((h) => h.deaths)).toFixed(1)} ultimates ${mean(mine.map((h) => h.ults)).toFixed(1)} damage ${mean(mine.map((h) => h.dealt / h.minutes)).toFixed(0)} a minute, relics ${mean(mine.map((h) => h.relics.length)).toFixed(1)}`);
  });
}

/**
 * How the first minutes go for every ship: npx tsx scripts/opening-sim.ts [matches] [player] [ships]
 * Prints the median second of the first damage, level 2, the pirates gone, the refinery and the first crystal.
 */
import { soundManager } from '../src/audio/soundManager';
import { WarController } from '../src/game/war/WarController';
import { WAR_SHIPS } from '../src/game/war/warShips';
import { MasonPilot } from './masonPilot';

const [matches = '6', player = '0.6', only] = process.argv.slice(2);
if (!soundManager.getMuted()) soundManager.toggleMute();
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
for (const { classId, title } of WAR_SHIPS.filter((s) => !only || only.split(' ').includes(s.title))) {
  const marks: Record<string, number[]> = { damage: [], 'level 2': [], pirates: [], refinery: [], crystal: [] };
  let deaths = 0;
  for (let i = 0; i < Number(matches); i++) {
    const war = new WarController(classId, 'even', { autopilot: classId === 'works_mason' ? undefined : Number(player) });
    const engine = war.createEngine();
    const pilot = war.player.works ? new MasonPilot(war, Number(player)) : null;
    const { player: hero } = war;
    const opening = war.commanders.tide.opening!;
    const seen = new Map<string, number>();
    const see = (what: string, now: boolean) => now && !seen.has(what) && seen.set(what, war.time);
    while (war.time < 240 && seen.size < 5) {
      pilot?.update(0.05, engine);
      engine.update(0.05);
      see('damage', hero.dealt > 0 || war.heroes.some((h) => h.side === 'tide' && h.dealt > 0));
      see('level 2', hero.level > 1);
      see('pirates', opening.step !== 'clear');
      see('refinery', opening.step === 'mine' || (opening.step === 'done' && seen.has('refinery')));
      see('crystal', opening.step === 'done' && seen.has('refinery'));
    }
    Object.keys(marks).forEach((what) => marks[what].push(seen.get(what) ?? 999));
    deaths += hero.deaths;
  }
  console.log(`${title.padEnd(9)} ${Object.entries(marks).map(([what, list]) => `${what} ${middle(list).toFixed(0)} (${Math.min(...list).toFixed(0)} to ${Math.max(...list).toFixed(0)})`).join(', ')}; ${deaths} lost ships in ${matches}`);
}

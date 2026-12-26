/**
 * Plays whole wars without graphics: npx tsx scripts/war-sim.ts [matches] [level] [player] [ship] [rival] [--fangs]
 * With the ship "works_mason" the player mines and builds, see masonPilot.ts.
 * `player` is how well the player's ship is flown from 0 to 1, or "idle" for one that stays at home.
 */
import { WarController } from '../src/game/war/WarController';
import type { LevelId } from '../src/game/war/warData';
import { MasonPilot } from './masonPilot';
import { soundManager } from '../src/audio/soundManager';

const [matches = '3', level = 'even', player = '0.8', ship = 'vanguard_brawler', rival, verbose] = process.argv.slice(2).filter(a => a !== '--fangs');
if (!soundManager.getMuted()) soundManager.toggleMute();
const f = (n: number, d = 0) => n.toFixed(d);
let wins = 0;
const lengths: number[] = [];
for (let i = 0; i < Number(matches); i++) {
  const war = new WarController(ship, level as LevelId, { twinFangs: process.argv.includes('--fangs'), autopilot: player === 'idle' || ship === 'works_mason' ? undefined : Number(player), rival: rival === '-' ? undefined : rival });
  const engine = war.createEngine();
  const pilot = war.player.works && player !== 'idle' ? new MasonPilot(war, Number(player)) : null;
  const step = 1 / 20;
  let next = 60;
  const began = Date.now();
  let peak = 0;
  const camps: string[] = [];
  let before = { tide: 0, cinder: 0, light: war.camps.light };
  while (!war.result && war.time < 40 * 60) {
    pilot?.update(step, engine);
    engine.update(step);
    const { taken, light } = war.camps;
    (['tide', 'cinder'] as const).forEach((side) => taken[side] > before[side] && camps.push(`${f(war.time / 60, 1)}${side[0]}${light && light !== before.light ? '!' : ''}`));
    before = { ...taken, light };
    if (war.time < next) continue;
    next += 60;
    peak = Math.max(peak, war.all.length);
    if (!verbose || (war.time / 60) % 2 > 1) continue;
    const line = (side: 'tide' | 'cinder') => {
      const c = war.commanders[side];
      const count = (k: string) => war.crafts[side].filter((s) => s.craft!.kind === k && s.craft!.built >= 1).length;
      const h = war.heroes[side === 'tide' ? 0 : 1];
      return `${side.padEnd(6)} mined ${f(c.mined).padStart(5)} miners ${count('miner')} ref ${count('refinery')} yard ${count('shipyard')}/${count('drydock')} lab ${count('lab')} (${c.guns}/${c.armour}) tur ${count('turret')} | F${count('frigate')} C${count('cruiser')} B${count('bombard')} T${count('tender')} S${count('battleship')} might ${f(war.fleetMight(side)).padStart(5)} purse ${f(c.purse.base)}/${f(c.purse.fleet)} army ${c.army ? `${c.army.mode}${c.army.ships.length}` : '-'} cmd ${f(((war.command[side]?.hull ?? 0) / 6000) * 100)}% | L${h.level} k${h.kills} d${h.deaths} ${f(h.credits)}cr ${h.items.map((o) => o.id + o.grade).join(' ')}`;
    };
    console.log(`${f(war.time / 60)} min\n  ${line('tide')}\n  ${line('cinder')}`);
  }
  const [me, foe] = war.heroes;
  if (war.result?.won) wins++;
  lengths.push(war.time / 60);
  const lost = (side: 'tide' | 'cinder') => Object.values(war.commanders[side].lost).reduce((a, b) => a + b, 0);
  console.log(`${war.result ? (war.result.won ? 'won ' : 'lost') : 'open'} after ${f(war.time / 60, 1)} min, ${me.setup.title} L${me.level} ${me.kills} kills ${me.deaths} deaths ${f(me.dealt)} dmg, ${foe.setup.title} L${foe.level} ${foe.kills} kills ${foe.deaths} deaths ${f(foe.dealt)} dmg; lost ${lost('tide')} : ${lost('cinder')}; camps ${war.camps.taken.tide} : ${war.camps.taken.cinder}, hunted ${me.hunted} : ${foe.hunted}; most ships ${peak}; ${f((Date.now() - began) / 1000, 1)} s to compute`);
  for (const h of war.heroes) if (h.air) {
    console.log(`  ${h.side} drones: ${f(h.air.damage)} damage (${f(100 * h.air.damage / Math.max(1, h.dealt))}%), ${h.air.sorties} launches, ${h.air.losses} lost`);
  }
  if (war.flanker) console.log('Flanker', war.flanker.setup.title, war.flanker.level, war.flanker.kills, f(war.flanker.dealt));
  if (war.mate) console.log(`  ${war.mate.setup.title} beside it L${war.mate.level} ${war.mate.kills} kills ${war.mate.deaths} deaths`);
  if (pilot) console.log(`  brought ${f(me.works!.brought)} of ${f(war.commanders.tide.mined)}, built ${me.works!.built}, ${Object.entries(pilot.time).map(([k, v]) => `${k} ${f(v)} s`).join(' ')}; ${me.items.map((o) => o.id + o.grade).join(' ')}`);
  if (verbose) console.log(`  camps cleared at ${camps.join(' ')}`);
}
console.log(`${wins} of ${matches} won, ${f(lengths.reduce((a, b) => a + b, 0) / lengths.length, 1)} min on average`);

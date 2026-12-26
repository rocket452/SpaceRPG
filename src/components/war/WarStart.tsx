import React, { useState } from 'react';
import { PASSIVES } from '../../game/war/passives';
import { ULTIMATES } from '../../game/war/ultimates';
import { FIGHTERS, WAR_SHIPS } from '../../game/war/warShips';
import { FLEETS, LEVELS, type LevelId } from '../../game/war/warData';
import { classOf } from '../../game/zone/zoneShips';
import { FullscreenButton } from '../FullscreenButton';
import { useShipStages } from '../shipStages';

export interface WarChoice { classId: string; level: LevelId }
const KEPT = 'spacerpg.war';
export function loadChoice(): WarChoice {
  try {
    const { classId, level } = JSON.parse(localStorage.getItem(KEPT) ?? '{}');
    return { classId: WAR_SHIPS.find((s) => s.classId === classId)?.classId ?? WAR_SHIPS[0].classId, level: LEVELS.find((l) => l.id === level)?.id ?? 'calm' };
  } catch {
    return { classId: WAR_SHIPS[0].classId, level: 'calm' };
  }
}

/** How each ship helps its fleet. */
const PART: Record<string, string> = {
  vanguard_brawler: 'Leads from the front. Its broadsides wear down stations and battleships, and it can take a beating.',
  vector_dragoon: 'Hunts miners and lone ships, and breaks stations with a charged plasma shot. Do not stay in a crowd.',
  sanctuary_support: 'Keeps your fleet alive and makes it hit harder. You earn experience and credits for every ship you repair.',
  raider_magpie: 'Steals crystal from the enemy and brings it home. Strikes from behind and gets away again.',
  siege_harrow: 'Breaks stations and whole groups with its lance from far away. Keep your fleet in front, its sides are soft.',
  guard_rampart: 'Stays in front of the fleet. Its wall stops enemy shots, and your ships fire out through it.',
  tactical_kestrel: 'Aim forward. Strip shields with 1 and 3, then hit hull with 2. Shift + E cycles power backwards.',
  carrier_osprey: 'Tab selects. E and Q give separate orders within 160 m. Shift + E or Q recalls one wing. T recalls both. Drones return beyond 200 m.',
  works_mason: 'Works instead of fighting. What you mine goes to your whole fleet and pays for what you build. A captain fights in your place.',
};
const ABILITIES: Record<string, [string, string]> = {
  vanguard_brawler: ['Evens out your shields and restores some', 'Drops a mine that hurts everything near it'],
  vector_dragoon: ['Hold to charge, release to fire', 'Pushes you over, and you hit harder for a while'],
  sanctuary_support: ['Repairs a friendly ship, and it hits harder', 'The same for all friendly ships near you'],
  raider_magpie: ['Pulls crystal out of an enemy miner or refinery', 'Hides you, then you hit much harder from behind'],
  siege_harrow: ['Stands still, charges, and fires through a whole line', 'Throws every enemy ship near you away'],
  guard_rampart: ['A wall of light in front that stops enemy shots', 'Drags an enemy ship in front of your guns'],
  tactical_kestrel: ['Cycle weapons, shields and engines', 'Hold to aim with the bow, release to slow a group'],
  carrier_osprey: ['Interceptors orbit and attack', 'Hold to rotate the bombing run, release to attack'],
  works_mason: ['Digs crystal. Bring it to a refinery or a busy shipyard', 'Builds a turret in front of you'],
};
/** What each ship is good at, from 1 to 5. */
const TRAITS = ['Mobility', 'Damage', 'Durability', 'Help for the fleet'];
const GOOD_AT: Record<string, number[]> = {
  vanguard_brawler: [2, 4, 4, 2], vector_dragoon: [4, 4, 2, 1], sanctuary_support: [3, 2, 3, 5], raider_magpie: [5, 3, 1, 2], siege_harrow: [1, 5, 2, 2], guard_rampart: [2, 2, 5, 4], works_mason: [3, 1, 2, 5],
  tactical_kestrel: [3, 4, 3, 3],
  carrier_osprey: [3, 4, 2, 4],
};
const RULES: [string, string][] = [
  ['Two computer commanders', 'mine crystal, build stations and send out fleets. You do not give orders.'],
  ['You fly one hero ship.', 'Enemies lost near you give experience, and the ones you hit pay credits.'],
  ['Every level makes you stronger', 'and gives you a point for an ability. Your ultimate opens at level 6.'],
  ['Your base repairs your hull', 'and sells equipment. Nowhere else does a hull repair itself.'],
  ['The enemy has a hero as well.', 'The war ends when a command station falls, usually after 20 to 30 minutes.'],
  ['Pirates and creatures', 'guard free moons and camp in the belts. Two packs far out guard relics that no shop has.'],
  ['After 8 minutes the Glass Colossus', 'comes to the middle. The last hit makes a whole fleet stronger for a while.'],
];
const KEYS: [string, string][] = [
  ['W A S D', 'fly'], ['Tab', 'pick a target'], ['Space', 'fire'], ['1 to 3', 'one weapon'], ['E Q R F', 'abilities'], ['6 to 9', 'upgrade'], ['Arrow keys', 'shift shields'],
  ['J', 'join the fleet'], ['K', 'fly home'], ['B', 'shop'], ['M', 'map'], ['P', 'pause'],
];

export const WarStart: React.FC<{ twinFangs: boolean; onStart: (choice: WarChoice) => void; onLeave: () => void }> = ({ twinFangs, onStart, onLeave }) => {
  const ships = twinFangs ? FIGHTERS : WAR_SHIPS;
  const rules: [string, string][] = twinFangs ? [
    ['One against two.', 'Your commander runs the fleet. You are its only hero. Destroy the shared Cinder command station.'],
    ['Solo bonus.', 'Earn 25% more XP and credit rewards. Tide extracts 12% more crystal.'], RULES[2],
    ['Watch both flanks.', 'One captain raids exposed refineries. Intercept it before the two enemies regroup.'],
    ['Lead the fleet.', 'Ships within 90 m of you deal 25% more damage and take 15% less. Press J to join them.'],
    RULES[5],
  ] : RULES;
  const [choice, setChoice] = useState(() => {
    const saved = loadChoice();
    return ships.some(s => s.classId === saved.classId) ? saved : { ...saved, classId: ships[0].classId };
  });
  const pick = (part: Partial<WarChoice>) => setChoice({ ...choice, ...part });
  const start = (classId = choice.classId) => {
    const final = { ...choice, classId };
    try {
      localStorage.setItem(KEPT, JSON.stringify(final));
    } catch { /* it only remembers the choice */ }
    onStart(final);
  };
  const stages = useShipStages(ships.map((s) => {
    const { modelType, faction } = classOf(s);
    return { model: modelType, faction };
  }), ships.findIndex((s) => s.classId === choice.classId));
  const level = LEVELS.find((l) => l.id === choice.level)!;
  const works = choice.classId === 'works_mason';
  const chosen = ships.find((z) => z.classId === choice.classId)!;

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[#06131d]/95 text-slate-100">
      <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-center gap-4 px-5 py-4 [@media(max-height:700px)]:gap-3 [@media(max-height:700px)]:py-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-white">{twinFangs ? 'Twin Fangs' : 'Glass Moons'}</h1>
            <p className="mt-1 text-slate-300">{twinFangs ? '1 vs 2 CPU  ·  Nine moons, two crossings. Break through to the Cinder command station.' : <>The {FLEETS.tide.name} and the {FLEETS.cinder.name} fight a war over seven moons. You are the hero of one side.</>}</p>
          </div>
          <div className="flex shrink-0 gap-2 text-sm">
            <button onClick={onLeave} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Other missions</button>
            <FullscreenButton note="below" className="rounded-lg border border-slate-600 px-3 py-2 text-slate-200 hover:bg-slate-800" />
          </div>
        </div>

        <div className="grid auto-cols-fr grid-flow-col gap-2.5" role="radiogroup" aria-label="Ship">
          {ships.map((ship, i) => {
            const on = ship.classId === choice.classId;
            return (
              <button key={ship.classId} role="radio" aria-checked={on} onClick={() => pick({ classId: ship.classId })} onDoubleClick={() => start(ship.classId)}
                className={`rounded-2xl border text-left transition-colors ${on ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'}`}>
                <div ref={(el) => { stages.current[i] = el; }} className="h-40 w-full overflow-hidden rounded-t-2xl bg-[radial-gradient(ellipse_at_center,#15394a_0%,transparent_70%)] [@media(max-height:700px)]:h-24 [@media(max-height:630px)]:!h-16" />
                <div className="px-3 pb-2 pt-0.5">
                  <div className="text-base font-bold leading-tight text-white">{ship.title}</div>
                  <div className="text-sm leading-tight text-cyan-200">{ship.role}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-6 text-sm leading-snug text-slate-300">
          <div className="space-y-1.5">
            <p className="text-[15px] leading-snug text-slate-100">{PART[choice.classId]}</p>
            <div className="grid grid-cols-2 gap-x-5 gap-y-1 pb-1 text-[13px]">
              {TRAITS.map((trait, i) => (
                <div key={trait} className="flex items-center justify-between gap-2" title={`${trait}: ${GOOD_AT[choice.classId][i]} of 5`}>
                  <span className="whitespace-nowrap">{trait}</span>
                  <span className="flex gap-0.5">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={`h-2 w-3 rounded-sm ${n <= GOOD_AT[choice.classId][i] ? 'bg-cyan-300' : 'bg-white/15'}`} />)}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 text-[13px]">
            {ABILITIES[choice.classId].map((text, i) => <p key={text}><b className="text-white">{['E', 'Q'][i]} {i ? chosen.special.name : chosen.skill.name}.</b> {text}.</p>)}
            <p><b className="text-white">R {works ? 'Refinery' : 'Rally'}.</b> {works ? 'Builds a refinery beside a moon' : 'Warships near you go for your target and hit harder'}.</p>
            <p><b className="text-amber-200">F {ULTIMATES[choice.classId].name}.</b> {ULTIMATES[choice.classId].hint}, from level 6.</p>
            <p className="col-span-2"><b className="text-white">Always: {PASSIVES[choice.classId].name}.</b> {PASSIVES[choice.classId].hint}.</p>
            </div>
          </div>
          <div className="grid grid-cols-2 content-start gap-x-5 gap-y-2 text-[13px]">
            {rules.map(([what, more]) => <p key={what} className="border-l-2 border-cyan-300/50 pl-2.5 leading-snug"><b className="text-white">{what}</b> {more}</p>)}
          </div>
        </div>

        <div className="flex items-end justify-between gap-6">
          <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-[13px] text-slate-300">
            {KEYS.map(([key, what]) => <span key={key} className="whitespace-nowrap"><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-sans font-semibold text-white">{key}</kbd> {what}</span>)}
          </div>
          <div className="flex shrink-0 items-end gap-3">
            <div>
              <div className="mb-1 max-w-64 text-right text-xs text-slate-300">{twinFangs ? ({ calm: 'Slower captains, half rewards and lower Cinder income.', even: 'Skilled captains earn 80% rewards. Standard fleet income.', hard: 'Veterans earn full rewards and extra fleet income.' })[level.id] : level.text}</div>
              <div className="flex justify-end gap-1" role="radiogroup" aria-label="Difficulty">
                {LEVELS.map((l) => (
                  <button key={l.id} role="radio" aria-checked={l.id === choice.level} onClick={() => pick({ level: l.id })}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold ${l.id === choice.level ? 'bg-[#1b4f66] text-white ring-1 ring-cyan-300' : 'bg-[#0a1d2a] text-slate-300 hover:bg-[#12384a]'}`}>{l.name}</button>
                ))}
              </div>
            </div>
            <button onClick={() => start()} className="rounded-xl bg-cyan-300 px-8 py-3 text-lg font-bold text-slate-950 hover:bg-cyan-200">Launch</button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Gauge, Plus, Shield, Trash2 } from 'lucide-react';
import type { Part } from '../../game/zone/parts';
import {
  arcOn, type Build, damageOn, firepower, fits, type Hardpoint, hullOf, HULLS, loadBuilds, MOST_BUILDS, newBuild, saveBuilds, YARD_WEAPONS, type YardWeapon, yardWeapon,
} from '../../game/zone/shipyard';
import { zoneShipFor } from '../../game/zone/zoneData';
import type { Mission } from '../../types';
import { FullscreenButton } from '../FullscreenButton';
import { percent } from '../hudParts';
import { MissionSelectModal } from '../MissionSelectModal';
import { CombatTest } from '../zone/CombatTest';
import { YardStage } from './YardStage';

const PART_ICONS: Record<Part, typeof Gauge> = { engines: Gauge, weapons: Crosshair, shields: Shield };
const SIDES = [['front', 'Front'], ['left', 'Left'], ['right', 'Right'], ['back', 'Back']] as const;
const quiet = 'rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800';

/** One line of the list of weapons. */
const Offer: React.FC<{ weapon: YardWeapon; mount: Hardpoint; on: boolean; onPick: () => void }> = ({ weapon, mount, on, onPick }) => {
  const ok = fits(mount, weapon);
  const Icon = weapon.disables && PART_ICONS[weapon.disables];
  return (
    <button onClick={onPick} disabled={!ok} aria-pressed={on} title={ok ? undefined : 'Needs a heavy hardpoint'}
      className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left ${on ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] enabled:hover:border-slate-500 disabled:opacity-40'}`}>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ background: `${weapon.color}38`, color: weapon.color }}>
        {Icon ? <Icon size={15} /> : <span className="h-2.5 w-2.5 rounded-full" style={{ background: weapon.color }} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-white">{weapon.name}</span>
          <span className="whitespace-nowrap text-xs tabular-nums text-slate-300">
            <b className="text-white">{damageOn(mount, weapon)}</b> every {weapon.cooldown} s, {arcOn(mount, weapon)}°
          </span>
        </span>
        <span className="block text-xs leading-snug text-slate-300">{weapon.about}</span>
      </span>
    </button>
  );
};

interface ShipyardProps {
  mission: Mission;
  onSelectMission: (mission: Mission) => void;
}

/** The map where ships are built: choose a hull, put weapons on its hardpoints, and fly the ship in the test arena. */
export const Shipyard: React.FC<ShipyardProps> = ({ mission, onSelectMission }) => {
  const [builds, setBuilds] = useState(loadBuilds);
  const [chosen, setChosen] = useState(builds[0].id);
  const [spot, setSpot] = useState('bow');
  const [adding, setAdding] = useState(false);
  const [sure, setSure] = useState(false);
  const [flying, setFlying] = useState(false);
  const [showMissions, setShowMissions] = useState(false);
  const build = builds.find((b) => b.id === chosen) ?? builds[0];
  const hull = hullOf(build.classId);
  const mount = hull.mounts.find((m) => m.id === spot) ?? hull.mounts[0];
  const mounted = yardWeapon(build.mounts[mount.id]);
  const setup = zoneShipFor(build.classId);
  useEffect(() => saveBuilds(builds), [builds]);

  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<YardStage | null>(null);
  const marks = useRef<Record<string, HTMLButtonElement | null>>({});
  useEffect(() => {
    if (flying) return;
    stage.current = new YardStage(host.current!, (id, x, y) => {
      const mark = marks.current[id];
      if (mark) mark.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    });
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, [flying]);
  useEffect(() => stage.current?.show(build, mount.id), [build, mount, flying]);

  const change = (part: Partial<Build>) => setBuilds(builds.map((b) => (b.id === build.id ? { ...b, ...part } : b)));
  const put = (weapon?: YardWeapon) => {
    const { [mount.id]: _, ...rest } = build.mounts;
    change({ mounts: weapon ? { ...rest, [mount.id]: weapon.id } : rest });
  };
  const add = (classId: string) => {
    const next = newBuild(classId, builds);
    setBuilds([...builds, next]);
    setChosen(next.id);
    setAdding(false);
  };
  const scrap = () => {
    const left = builds.filter((b) => b.id !== build.id);
    setBuilds(left);
    setChosen(left[0].id);
    setSure(false);
  };

  if (flying) return <CombatTest mission={mission} onSelectMission={onSelectMission} builds={builds} start={build} onBack={() => setFlying(false)} />;

  const power = firepower(build);
  const most = Math.max(30, ...Object.values(power));
  const armed = Object.keys(build.mounts).length > 0;

  return (
    <div className="grid h-screen w-screen grid-cols-[13.5rem_1fr_20.5rem] overflow-hidden bg-[#06131d] font-sans text-slate-100">
      <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4 pr-2">
        <h1 className="text-2xl font-bold text-white">Shipyard</h1>
        <div className="space-y-1.5" role="radiogroup" aria-label="Your ships">
          {builds.map((b) => (
            <button key={b.id} role="radio" aria-checked={b.id === build.id} onClick={() => { setChosen(b.id); setSure(false); }}
              className={`block w-full rounded-lg border px-3 py-1.5 text-left ${b.id === build.id ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'}`}>
              <span className="block truncate text-sm font-bold text-white">{b.name}</span>
              <span className="block text-xs text-slate-300">{zoneShipFor(b.classId).title} hull</span>
            </button>
          ))}
        </div>
        {adding ? (
          <div className="space-y-1.5">
            <div className="text-xs text-slate-300">On which hull?</div>
            {HULLS.map(({ classId, mounts }) => (
              <button key={classId} onClick={() => add(classId)} className="flex w-full items-baseline justify-between rounded-lg bg-[#12384a] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1b4f66]">
                {zoneShipFor(classId).title}<span className="text-xs font-normal text-slate-200">{mounts.length} hardpoints</span>
              </button>
            ))}
            <button onClick={() => setAdding(false)} className="w-full text-xs text-slate-300 hover:text-white">Cancel</button>
          </div>
        ) : builds.length < MOST_BUILDS && (
          <button onClick={() => setAdding(true)} className={`${quiet} flex items-center justify-center gap-1.5`}><Plus size={15} /> New ship</button>
        )}
        <div className="mt-auto flex flex-col gap-2">
          <button onClick={() => setShowMissions(true)} className={quiet}>Other missions</button>
        </div>
      </aside>

      <main className="relative min-h-0 min-w-0">
        <div ref={host} className="absolute inset-0" />
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {hull.mounts.map((m) => {
            const weapon = yardWeapon(build.mounts[m.id]);
            const on = m.id === mount.id;
            return (
              <button key={m.id} ref={(el) => { marks.current[m.id] = el; }} onClick={() => setSpot(m.id)} aria-pressed={on}
                className="group pointer-events-auto absolute left-0 top-0 flex h-9 w-9 items-center justify-center" aria-label={`${m.name}: ${weapon?.name ?? 'empty'}`}>
                <span className={`rounded-full border-2 ${m.size === 'heavy' ? 'h-7 w-7' : 'h-5 w-5'} ${on ? 'border-cyan-200 bg-cyan-300/25' : 'border-white/60 group-hover:border-white'} ${weapon ? '' : 'border-dashed'}`} />
                <span className={`absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${on ? 'bg-cyan-300 font-semibold text-slate-950' : 'bg-[#071621]/80 text-slate-100'}`}>{weapon?.name ?? 'Empty'}</span>
              </button>
            );
          })}
        </div>

        <div className="pointer-events-none absolute inset-x-3 top-4 flex items-start justify-between gap-3">
          <div className="pointer-events-auto max-w-sm">
            <input value={build.name} maxLength={18} aria-label="Name of the ship" spellCheck={false}
              onChange={(e) => change({ name: e.target.value })}
              onBlur={() => !build.name.trim() && change({ name: 'No name' })}
              className="w-60 rounded-lg border border-transparent bg-transparent px-2 py-0.5 text-xl font-bold text-white hover:border-slate-600 focus:border-cyan-300 focus:bg-[#071621] focus:outline-none" />
            <p className="px-2 text-sm leading-snug text-slate-300">{hull.about}</p>
          </div>
          <div className="pointer-events-auto flex gap-2">
            {builds.length > 1 && (
              <button onClick={() => (sure ? scrap() : setSure(true))} onBlur={() => setSure(false)} title="Scrap this ship" aria-label="Scrap this ship"
                className={`rounded-lg px-3 py-2 text-sm ${sure ? 'bg-red-900/80 text-red-100' : 'border border-slate-600 text-slate-200 hover:bg-slate-800'}`}>
                {sure ? 'Scrap it?' : <Trash2 size={16} />}
              </button>
            )}
            <FullscreenButton note="below" className={quiet} />
          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-3 bottom-4 flex items-end justify-between gap-4">
          <div className="w-56 rounded-xl bg-[#071621]/80 p-3">
            <div className="mb-1.5 text-xs text-slate-300">Gun damage per second</div>
            {SIDES.map(([side, name]) => (
              <div key={side} className="grid grid-cols-[2.6rem_1fr_1.6rem] items-center gap-2 text-xs text-slate-200">
                {name}
                <span className="h-1.5 rounded-full bg-black/50"><span className="block h-full rounded-full bg-cyan-300" style={{ width: percent(power[side], most) }} /></span>
                <span className="text-right font-semibold tabular-nums text-white">{Math.round(power[side])}</span>
              </div>
            ))}
          </div>
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div className="text-right text-xs text-slate-300">{setup.hull} hull, {setup.shield} shield on each side</div>
            <button onClick={() => setFlying(true)} disabled={!armed} title={armed ? undefined : 'Mount a weapon first'} className="rounded-xl bg-cyan-300 px-8 py-3 text-lg font-bold text-slate-950 enabled:hover:bg-cyan-200 disabled:opacity-40">Test flight</button>
          </div>
        </div>
      </main>

      <aside className="min-h-0 space-y-1.5 overflow-y-auto p-4 pl-2">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold text-white">{mount.name}</h2>
          <span className="text-sm text-cyan-200">{mount.size === 'heavy' ? 'Heavy hardpoint' : 'Light hardpoint'}</span>
        </div>
        {mount.turret && <p className="pb-0.5 text-xs text-slate-300">Shoots all the way round, with a fifth less damage.</p>}
        {YARD_WEAPONS.filter((w) => !w.disables).map((w) => <Offer key={w.id} weapon={w} mount={mount} on={mounted === w} onPick={() => put(w)} />)}
        <div className="pt-1.5">
          <h3 className="text-sm font-bold text-white">Torpedoes</h3>
          <p className="text-xs leading-snug text-slate-300">A shield stops nearly all of it. On the bare hull it hits hard and knocks out a part for 12 s.</p>
        </div>
        {YARD_WEAPONS.filter((w) => w.disables).map((w) => <Offer key={w.id} weapon={w} mount={mount} on={mounted === w} onPick={() => put(w)} />)}
        {mounted && <button onClick={() => put()} className="w-full pt-1 text-xs text-slate-300 hover:text-white">Leave this hardpoint empty</button>}
      </aside>
      {showMissions && <MissionSelectModal currentMission={mission} onStart={onSelectMission} onClose={() => setShowMissions(false)} />}
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  type Build, fits, fitted, hullOf, HULLS, loadBuilds, MOST_BUILDS, newBuild, saveBuilds, YARD_WEAPONS, type YardWeapon, yardWeapon,
} from '../../game/zone/shipyard';
import { zoneShipFor } from '../../game/zone/zoneData';
import type { Mission } from '../../types';
import { FullscreenButton } from '../FullscreenButton';
import { MissionSelectModal } from '../MissionSelectModal';
import { CombatTest } from '../zone/CombatTest';
import { Dock, Firepower, Ghost, LIST, useCarry, WeaponCard } from './WeaponDock';

const quiet = 'rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800';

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

  const change = (part: Partial<Build>) => setBuilds(builds.map((b) => (b.id === build.id ? { ...b, ...part } : b)));
  const put = (weapon?: YardWeapon) => {
    const { [mount.id]: _, ...rest } = build.mounts;
    change({ mounts: weapon ? { ...rest, [mount.id]: weapon.id } : rest });
  };
  const can = (id: string, mountId: string) => fits(hull.mounts.find((m) => m.id === mountId)!, yardWeapon(id)!);
  /** What the ship has after a drop. A weapon from another hardpoint changes places with the one there. */
  const dropped = (id: string, over: string, from?: string): Build['mounts'] => {
    const mounts = { ...build.mounts };
    const there = mounts[over];
    if (from) delete mounts[from];
    if (over === LIST) return mounts;
    if (from && there && can(there, from)) mounts[from] = there;
    return { ...mounts, [over]: id };
  };
  const { carry, grab, ghost } = useCarry(can, (id, over, from) => {
    change({ mounts: dropped(id, over, from) });
    if (over !== LIST) setSpot(over);
  });
  const weapons = useMemo(() => fitted(build), [build]);
  const shown = useMemo(() => (carry?.over && carry.over !== carry.from ? fitted({ ...build, mounts: dropped(carry.id, carry.over, carry.from) }) : weapons), [build, carry]);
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

  const offer = (w: YardWeapon) => {
    const ok = fits(mount, w);
    const place = ok ? mount : hull.mounts.find((m) => fits(m, w))!;
    return <WeaponCard key={w.id} weapon={w} mount={place} on={mounted === w} dim={!ok} title={ok ? undefined : 'Needs a heavy hardpoint'} onPick={() => (ok ? put(w) : setSpot(place.id))} onGrab={(e) => grab(e, w.id)} />;
  };
  const armed = Object.keys(build.mounts).length > 0;

  return (
    <div className="grid h-screen w-screen grid-cols-[13.5rem_1fr_20.5rem] select-none overflow-hidden bg-[#06131d] font-sans text-slate-100">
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
        <Dock classId={build.classId} weapons={shown} chosen={mount.id} onChoose={setSpot} carry={carry} can={can}
          onGrab={(e, from) => grab(e, build.mounts[from], from)} />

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
          <Firepower now={weapons} then={shown} />
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div className="text-right text-xs text-slate-300">{setup.hull} hull, {setup.shield} shield on each side</div>
            <button onClick={() => setFlying(true)} disabled={!armed} title={armed ? undefined : 'Mount a weapon first'} className="rounded-xl bg-cyan-300 px-8 py-3 text-lg font-bold text-slate-950 enabled:hover:bg-cyan-200 disabled:opacity-40">Test flight</button>
          </div>
        </div>
      </main>

      <aside data-list className="min-h-0 space-y-1.5 overflow-y-auto p-4 pl-2">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold text-white">{mount.name}</h2>
          <span className="text-sm text-cyan-200">{mount.size === 'heavy' ? 'Heavy hardpoint' : 'Light hardpoint'}</span>
        </div>
        {mount.turret && <p className="pb-0.5 text-xs text-slate-300">Shoots all the way round, with a fifth less damage.</p>}
        {YARD_WEAPONS.filter((w) => !w.disables).map(offer)}
        <div className="pt-1.5">
          <h3 className="text-sm font-bold text-white">Torpedoes</h3>
          <p className="text-xs leading-snug text-slate-300">A shield stops nearly all of it. On the bare hull it hits hard and knocks out a part for 12 s.</p>
        </div>
        {YARD_WEAPONS.filter((w) => w.disables).map(offer)}
        {mounted && <button onClick={() => put()} className="w-full pt-1 text-xs text-slate-300 hover:text-white">Leave this hardpoint empty</button>}
      </aside>
      <Ghost at={ghost} weapon={yardWeapon(carry?.id)} />
      {showMissions && <MissionSelectModal currentMission={mission} onStart={onSelectMission} onClose={() => setShowMissions(false)} />}
    </div>
  );
};

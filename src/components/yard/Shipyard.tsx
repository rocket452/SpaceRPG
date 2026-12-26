import React, { useEffect, useState } from 'react';
import { type FitIds, fitFrom } from '../../game/zone/modules';
import { ZONE_SHIPS, zoneShipFor } from '../../game/zone/zoneData';
import type { Mission } from '../../types';
import { FullscreenButton } from '../FullscreenButton';
import { MissionSelectModal } from '../MissionSelectModal';
import { CombatTest } from '../zone/CombatTest';
import { ShipScreen } from './ShipScreen';

const quiet = 'rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800';

/** The ship that was looked at last, and the parts of each. */
interface Saved {
  classId: string;
  fits: Record<string, FitIds>;
}
const KEY = 'spacerpg.shipyard.v2';
function load(): Saved {
  try {
    const { classId, fits } = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { classId: zoneShipFor(classId).classId, fits: fits && typeof fits === 'object' ? fits : {} };
  } catch {
    return { classId: ZONE_SHIPS[0].classId, fits: {} }; // no storage, or something else wrote there
  }
}

interface ShipyardProps {
  mission: Mission;
  onSelectMission: (mission: Mission) => void;
}

/** Shows every ship with its guns and arcs. All parts can be tried here, also on a test flight. */
export const Shipyard: React.FC<ShipyardProps> = ({ mission, onSelectMission }) => {
  const [{ classId, fits }, setSaved] = useState(load);
  const [flying, setFlying] = useState(false);
  const [showMissions, setShowMissions] = useState(false);
  const setup = zoneShipFor(classId);
  const fit = fitFrom(fits[classId]);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ classId, fits }));
    } catch {
      // Private windows have no storage: the choice then lasts until the page is closed
    }
  }, [classId, fits]);

  if (flying) return <CombatTest mission={mission} onSelectMission={onSelectMission} start={{ classId, fit: fits[classId] }} onBack={() => setFlying(false)} />;

  return (
    <>
      <ShipScreen
        key={classId} className="h-screen w-screen" classId={classId} level={1} fit={fit}
        onFit={(module) => setSaved({ classId, fits: { ...fits, [classId]: { ...fits[classId], [module.slot]: module.id } } })}
        title={<h1 className="text-2xl font-bold text-white">Shipyard</h1>}
        foot={(
          <>
            <button onClick={() => setShowMissions(true)} className={quiet}>Other missions</button>
            <button onClick={() => setFlying(true)} className="rounded-xl bg-cyan-300 px-4 py-2.5 text-lg font-bold text-slate-950 hover:bg-cyan-200">Test flight</button>
          </>
        )}
        head={(
          <>
            <div className="flex justify-between gap-2">
              <div className="pointer-events-auto flex gap-1 rounded-lg bg-black/30 p-1" role="radiogroup" aria-label="Ship">
                {ZONE_SHIPS.map((ship) => (
                  <button key={ship.classId} role="radio" aria-checked={ship.classId === classId} onClick={() => setSaved({ classId: ship.classId, fits })}
                    className={`rounded-md px-3 py-1 text-sm font-semibold ${ship.classId === classId ? 'bg-cyan-300 text-slate-950' : 'text-slate-200 hover:text-white'}`}>
                    {ship.title}
                  </button>
                ))}
              </div>
              <FullscreenButton note="below" className={`pointer-events-auto ${quiet}`} />
            </div>
            <p className="mt-1.5 max-w-md text-sm leading-snug text-slate-300">{setup.pitch}</p>
          </>
        )}
      />
      {showMissions && <MissionSelectModal currentMission={mission} onStart={onSelectMission} onClose={() => setShowMissions(false)} />}
    </>
  );
};

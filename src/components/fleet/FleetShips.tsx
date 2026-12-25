import React, { useState } from 'react';
import { CARRIER_DESIGNS } from '../../game/carrierDesigns';
import { PLAYABLE_SHIP_ARCHETYPES } from '../../game/ShipArchetypeDefinitions';
import type { ShipClass } from '../../types';
import { useShipStages } from '../shipStages';

interface FleetShipsProps {
  current: ShipClass;
  /** Only the three ships of the crew, for the Leviathan fight. */
  crewOnly: boolean;
  onLaunch: (shipClass: ShipClass) => void;
  onClose: () => void;
}

const { vanguard_brawler, vector_dragoon, sanctuary_support, aegis_hive_carrier } = PLAYABLE_SHIP_ARCHETYPES;
const SHIPS: { ship: ShipClass; name: string; role: string; pitch: string; keys: string[] }[] = [
  { ship: vanguard_brawler, name: 'Vanguard', role: 'Tank', pitch: 'Slow, but hard to break. Its strongest guns are on its sides.', keys: ['Space Fire', 'Q Gravity Mine'] },
  { ship: vector_dragoon, name: 'Dragoon', role: 'Damage', pitch: 'Fast and fragile. A charged Plasma Shot hits hard where a shield is down.', keys: ['Space Turret', 'E Plasma Shot', 'Q Vector Burst'] },
  { ship: sanctuary_support, name: 'Sanctuary', role: 'Healer', pitch: 'Repairs the shields and hulls of its friends, with a few light guns.', keys: ['E Repair Beam', 'R Shield Beam', 'Q Aegis Wave'] },
  { ship: aegis_hive_carrier, name: 'Hive Carrier', role: 'Carrier', pitch: 'Heavy and slow. Sends out six fighters that do its fighting.', keys: ['Space Twin cannons', 'E Launch', 'Q Detonate'] },
];
const STAGE = 'w-full overflow-hidden bg-[radial-gradient(ellipse_at_center,#15394a_0%,transparent_70%)]';

/** The hulls a carrier can have. They only look different. */
const Hulls: React.FC<{ chosen: string; onChoose: (id: ShipClass['carrierDesign']) => void }> = ({ chosen, onChoose }) => {
  const stages = useShipStages(CARRIER_DESIGNS.map(({ id }) => ({ model: 'carrier', faction: aegis_hive_carrier.faction, design: id })), CARRIER_DESIGNS.findIndex((d) => d.id === chosen));
  return (
    <div>
      <h2 className="mb-2 text-sm font-semibold text-white">Hull of the carrier <span className="font-normal text-slate-300">(only changes how it looks)</span></h2>
      <div className="grid grid-cols-4 gap-2 lg:grid-cols-8" role="radiogroup" aria-label="Hull of the carrier">
        {CARRIER_DESIGNS.map(({ id, name }, i) => (
          <button key={id} role="radio" aria-checked={id === chosen} onClick={() => onChoose(id)}
            className={`rounded-xl border pb-2 text-center text-xs ${id === chosen ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'}`}>
            <div ref={(el) => { stages.current[i] = el; }} className={`h-20 rounded-t-xl ${STAGE}`} />
            {name}
          </button>
        ))}
      </div>
    </div>
  );
};

/** Choice of the ship for the older missions. */
export const FleetShips: React.FC<FleetShipsProps> = ({ current, crewOnly, onLaunch, onClose }) => {
  const [ships] = useState(() => (crewOnly ? SHIPS.filter(({ ship }) => ship !== aegis_hive_carrier) : SHIPS));
  const [chosen, setChosen] = useState(() => Math.max(0, ships.findIndex(({ ship }) => ship.id === current.id)));
  const [hull, setHull] = useState(current.carrierDesign ?? aegis_hive_carrier.carrierDesign);
  const stages = useShipStages(ships.map(({ ship }) => ({ model: ship.modelType, faction: ship.faction })), chosen);
  const best = Math.max(...ships.map(({ ship }) => ship.maxHull + 4 * ship.maxShieldPerArc));
  const fastest = Math.max(...ships.map(({ ship }) => ship.maxSpeed));
  const quickest = Math.max(...ships.map(({ ship }) => ship.turnRate));
  const carrier = ships[chosen].ship === aegis_hive_carrier;
  const launch = (i: number) => {
    const { ship } = ships[i];
    onLaunch(ship === aegis_hive_carrier ? { ...ship, carrierDesign: hull } : ship);
  };

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[#06131d]/95 text-slate-100">
      <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-center gap-5 px-5 pt-6">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-white">Choose your ship</h1>
            <p className="mt-1 text-slate-300">The mission starts again with the new ship.</p>
          </div>
          <button onClick={onClose} className="rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800">Back</button>
        </div>
        <div className={`grid gap-3 sm:grid-cols-2 ${crewOnly ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`} role="radiogroup" aria-label="Ship">
          {ships.map(({ ship, name, role, pitch, keys }, i) => {
            const stats: [string, number][] = [['Toughness', (ship.maxHull + 4 * ship.maxShieldPerArc) / best], ['Speed', ship.maxSpeed / fastest], ['Turning', ship.turnRate / quickest]];
            return (
              <button key={ship.id} role="radio" aria-checked={i === chosen} onClick={() => setChosen(i)} onDoubleClick={() => launch(i)}
                className={`flex flex-col rounded-2xl border text-left transition-colors ${i === chosen ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'}`}>
                <div ref={(el) => { stages.current[i] = el; }} className={`${carrier ? 'h-28' : 'h-36'} rounded-t-2xl ${STAGE}`} />
                <div className="flex w-full flex-1 flex-col gap-3 p-4 pt-2">
                  <div className="flex items-baseline justify-between"><span className="text-xl font-bold text-white">{name}</span><span className="text-sm text-cyan-200">{role}</span></div>
                  <p className="text-sm leading-relaxed text-slate-300">{pitch}</p>
                  <div className="mt-auto space-y-1.5">
                    {stats.map(([label, share]) => (
                      <div key={label} className="grid grid-cols-[5rem_1fr] items-center gap-2 text-xs text-slate-300">
                        {label}<span className="h-1.5 rounded-full bg-slate-800"><span className="block h-full rounded-full bg-cyan-300" style={{ width: `${share * 100}%` }} /></span>
                      </div>
                    ))}
                  </div>
                  <div className="text-xs text-slate-200">{keys.join(', ')}</div>
                </div>
              </button>
            );
          })}
        </div>
        {carrier && <Hulls chosen={hull!} onChoose={setHull} />}
        <div className="sticky bottom-0 -mt-2 flex justify-end bg-gradient-to-t from-[#06131d] from-70% pb-5 pt-4">
          <button onClick={() => launch(chosen)} className="rounded-xl bg-cyan-300 px-8 py-3 text-lg font-bold text-slate-950 hover:bg-cyan-200">Launch {ships[chosen].name}</button>
        </div>
      </div>
    </div>
  );
};

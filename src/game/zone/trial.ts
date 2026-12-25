/** The combat testing map: one empty arena, one ship and as many enemies as asked for. The rules are those of Haven Reach. */
import type { FitIds } from './modules';
import type { Build } from './shipyard';
import type { Camp, MobKind } from './zoneData';

export interface Trial {
  classId: string;
  /** A ship from the shipyard. Without one, the ship has the loadout of the progress that the arena was opened with. */
  build?: Build;
  /** What is in its engine and shield slot, see modules.ts. */
  fit?: FitIds;
  /** One of LINEUPS. */
  lineup: string;
  count: number;
}

export const TRIAL = {
  most: 10,
  /** Radius of the arena, and where the ship starts: this far from the enemies, which are in the middle. */
  edge: 170,
  start: 72,
};

/** What can be fought. Enemies that need others get them, and count among the total. */
export const LINEUPS: { id: string; name: string; kind: (i: number) => MobKind }[] = [
  { id: 'ray', name: 'Drift Ray', kind: () => 'ray' },
  { id: 'skiff', name: 'Scrap Skiff', kind: () => 'skiff' },
  { id: 'pack', name: 'Pack Leader with skiffs', kind: (i) => (i ? 'skiff' : 'leader') },
  { id: 'hauler', name: 'Slag Hauler', kind: () => 'hauler' },
  { id: 'jelly', name: 'Ember Bell', kind: () => 'jelly' },
  { id: 'mender', name: 'Mender Drone with skiffs', kind: (i) => (i % 5 ? 'skiff' : 'mender') },
  { id: 'mixed', name: 'A mix of everything', kind: (i) => (['skiff', 'jelly', 'mender', 'hauler', 'leader', 'ray'] as const)[i % 6] },
];

export function trialCamp({ lineup, count }: Trial): Camp {
  const { kind } = LINEUPS.find((l) => l.id === lineup) ?? LINEUPS[0];
  return {
    id: 'trial', area: 'shoals', x: 0, z: 0, spread: 10 + 2 * count, levels: [1, 1], respawn: 1e9,
    mobs: Array.from({ length: count }, (_, i) => kind(i)),
  };
}

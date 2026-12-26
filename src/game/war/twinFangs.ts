import { CAMPS_OF_WAR, type CampDef } from './campData';
import { MOONS, type MoonDef } from './warData';

// Two pairs of mining moons across narrow crossings. The rich inner ends
// of the lanes tempt both fleets away from the direct route through Great Glass.
const lanes: MoonDef[] = [
  { id: 'ivory', name: 'Ivory', x: 320, z: -180, radius: 22, crystal: 3500, color: '#ffe5cc' },
  { id: 'onyx', name: 'Onyx', x: -320, z: 180, radius: 22, crystal: 3500, color: '#bfa1ff' },
  { id: 'spark', name: 'Spark', x: 320, z: 125, radius: 26, crystal: 6400, color: '#ff9264' },
  { id: 'surf', name: 'Surf', x: -320, z: -125, radius: 26, crystal: 6400, color: '#5fffd5' },
];
const retained = (id?: string) => id !== 'wren' && id !== 'halloway';
export const FANG_MOONS = [...MOONS.filter(m => retained(m.id)), ...lanes];
export const FANG_CAMPS: CampDef[] = [
  ...CAMPS_OF_WAR.filter(c => retained(c.moon)),
  ...lanes.map((m): CampDef => ({
    id: m.id, moon: m.id, kind: 'guard', level: 1,
    x: m.x - Math.sign(m.x) * 47, z: m.z + Math.sign(m.z) * 30,
    name: m.crystal === 3500 ? 'Skiff patrol' : 'Slag convoy',
    mobs: m.crystal === 3500 ? ['skiff', 'skiff'] : ['hauler', 'mender', 'skiff'],
  })),
];

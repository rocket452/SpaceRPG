/** The Aegis and its drones. The hull is a shield with the point ahead, and on its back lie three bays with a drone in each. */
import * as THREE from 'three';
import { A } from './auroraFleet.ts';
import { halves, Kit } from './lowPolyKit.ts';

/** Where the drones lie on the deck, from left to right. The parts are called bay0 to bay2, see `poseBays` in war/view/DroneView.ts. */
export const BAYS: [number, number, number][] = [[1.62, 0.66, -1.75], [0, 0.66, -1.1], [-1.62, 0.66, -1.75]];

export function buildAegis(): THREE.Group {
  const k = new Kit();
  // the shield: a gold rim, a broad pearl face that falls off to the sides, dark below
  k.disc([0, 0, 0], halves([[0, 5.1], [1.35, 3.9], [2.75, 1.9], [3.15, -0.6], [2.6, -3.1], [1.2, -4.0], [0, -4.0]]),
    [[0.52, 0.7], [0.3, 0.93], [0.08, 1], [-0.42, 0.86], [-0.72, 0.5]],
    (l, i) => (l === -1 ? A.shell : l < 0 ? A.night : [i % 2 ? A.shell : A.pearl, A.gold, A.deep, A.night][l]));
  // the ridge on the bow
  k.disc([0, 0.5, 1.9], halves([[0, 2.35], [0.62, 1.1], [0.78, -0.5], [0, -1.1]]), [[0.42, 0.42], [0.26, 0.8], [0, 1]], (l) => (l < 0 ? A.pearl : l ? A.deep : A.teal));
  k.both(() => {
    // walls between the bays, with a light along the top
    k.block(0.82, 0.1, -3.5, 0.2, 0.98, 0.4, [A.pearl, A.shell, A.mist, A.night], 0.08);
    k.block(2.42, -0.7, -3.1, 0.18, 0.86, 0.3, [A.pearl, A.shell, A.mist, A.night], 0.08);
    k.bar([0.82, 1.0, -0.1], [0.82, 1.0, -3.3], 0.05, 0.05, A.glow, 4, k.glow);
    // engine pods on short wings
    k.wing([[[2.6, -0.1, 0.4], [2.5, -0.1, -2.4], 0.36], [[3.55, -0.2, -0.4], [3.5, -0.2, -2.6], 0.24]], (_, i) => (i % 3 ? A.shell : A.mist));
    k.nacelle(3.55, -0.2, 1.1, -4.0, 0.46, [A.pearl, A.shell, A.night], A.gold, A.glow);
    // the twin cannons under the bow
    k.block(1.05, 3.1, 1.1, 0.46, -0.12, -0.66, [A.mist, A.deep, A.night, A.night], 0.12);
    k.bar([1.05, -0.42, 2.9], [1.05, -0.42, 4.75], 0.2, 0.15, A.gold, 6);
    k.bar([1.05, -0.42, 4.75], [1.05, -0.42, 4.9], 0.1, 0.07, 0x3fb4ff, 6, k.glow);
  });
  // the dark floor of the bays, and a strip of light where a drone takes off
  for (const [x, , z] of BAYS) {
    k.block(x, z + 1.25, z - 1.35, x ? 1.36 : 1.42, 0.6, 0.3, [A.night, A.night, A.night, A.night], 0.02);
    k.bar([x - 0.45, 0.63, z + 1.18], [x + 0.45, 0.63, z + 1.18], 0.06, 0.06, A.warm, 4, k.glow);
  }
  k.engine(0, -0.1, -4.1, 0.42, A.night, A.glow);
  const ship = k.finish('aegis');
  BAYS.forEach(([x, y, z], i) => {
    const drone = buildDrone(0.72);
    drone.name = `bay${i}`;
    drone.position.set(x, y + 0.22, z);
    ship.add(drone);
  });
  return ship;
}

/** A small winged hull with a torpedo below it. Its nose says where that will fly. */
export function buildDrone(scale = 1): THREE.Group {
  const k = new Kit();
  k.disc([0, 0, 0], halves([[0, 1.7], [0.3, 0.75], [0.46, -0.5], [0.26, -1.05], [0, -1.05]]), [[0.3, 0.42], [0.1, 0.94], [-0.05, 1], [-0.22, 0.55]], (l, i) => (l < 0 ? A.pearl : l === 0 ? (i % 2 ? A.shell : A.pearl) : l === 1 ? A.gold : A.mist));
  k.both(() => {
    k.wing([[[0.3, 0, 0.35], [0.3, 0, -0.8], 0.13], [[1.35, 0.16, -0.75], [1.35, 0.16, -1.25], 0.06]], (_, i) => (i % 3 ? A.teal : A.pearl));
    k.plate([[1.33, -0.1, -0.7], [1.4, 0.55, -1.15], [1.4, 0.55, -1.4], [1.33, -0.1, -1.3]], 0.06, A.gold, A.amber);
  });
  k.bar([0, -0.3, 0.75], [0, -0.3, -0.75], 0.13, 0.13, A.deep, 6);
  k.bar([0, -0.3, 0.75], [0, -0.3, 1.1], 0.13, 0.03, 0x5be58c, 6, k.glow);
  k.bar([0, 0, -1.05], [0, 0, -1.5], 0.2, 0.05, A.glow, 6, k.glow);
  return k.finish('drone', scale);
}

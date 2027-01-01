import { config } from './config.js';

// The view builds bulkheads and furniture from these same footprints.
export const walls = [];
function wall(x1, z1, x2, z2) {
  walls.push({ x1, z1, x2, z2 });
}

import {machineWidth,bays,hardware,core,storage} from './layout.js';
for(const side of [-1,1]) {
  const x=side*7.13;
  const rooms=bays.filter(b=>Math.sign(b.x)===side).sort((a,b)=>a.z-b.z);
  let start=-18;
  for(const b of rooms) {
    wall(x-0.13,start,x+0.13,b.z-1.45);
    start=b.z+1.45;
    wall(Math.min(x,b.x),b.z-4,Math.max(x,b.x)+0.01,b.z-3.8);
    wall(Math.min(b.x,15*side),b.z-4,Math.max(b.x,15*side),b.z-3.8);
  }
  wall(x-0.13,start,x+0.13,18);
  const end=rooms.at(-1).z+4;
  for(const b of rooms) {
    const x=side*(15+(b.id==='Shields'?config.grid.shieldExtra:0));
    wall(x-0.12,b.z-4,x+0.12,b.z+4);
    if(b.id==='Shields') {
      wall(15,b.z-4,x,b.z-3.8);
      wall(15,b.z+3.8,x,b.z+4);
    }
  }
  wall(Math.min(x,15*side),end-0.2,Math.max(x,15*side),end);
}
wall(-7.3, -18.3, 7.3, -18);
wall(-7.3, 18, 7.3, 18.3);
for (const z of [-8, 8]) {
  wall(-7, z - 0.15, -1.65, z + 0.15);
  wall(1.65, z - 0.15, 7, z + 0.15);
}
// Two cross passages connect the side corridors around the central rooms.
for (const z of [-4.8, 1.5]) {
  wall(-3.7, z - 0.15, -1.45, z + 0.15);
  wall(1.45, z - 0.15, 3.7, z + 0.15);
}
wall(-3.7, -4.8, -3.4, -3.1);
wall(-3.7, -0.3, -3.4, 4.95);
wall(3.4, -4.8, 3.7, 1.9);
wall(3.4, 4.6, 3.7, 4.95);
wall(-3.7, 4.65, 3.7, 4.95);

export const fixtures = [
  { type: 'console', role: 0, x: -1.55, z: -11.65, w: 2.5, d: 0.9 },
  { type: 'console', role: 1, x: 2.1, z: -15.25, w: 2.5, d: 0.9 },
  { type: 'console', role: 3, x: 2.98, z: -1.7, w: 0.84, d: 2.5 },
  {type:'core',x:core.x,z:core.z,w:machineWidth(core),d:machineWidth(core)},
  {type:'storage',x:storage.x,z:storage.z,w:2,d:0.8},
  ...bays.map(b=>({...b,type:'machine',w:machineWidth(b),d:machineWidth(b)})),
  ...hardware.filter(h=>h.kind==='pillar').map(h=>({...h,type:'pillar',w:0.9,d:0.9})),
  { type: 'locker', x: -2.76, z: 0.53, w: 1.2, d: 1.4 }
];

export function roomAt({x, z}) {
  if(Math.abs(x)>7) {
    const bay=bays.find(b=>Math.sign(x)===Math.sign(b.x) && Math.abs(z-b.z)<=4);
    if(bay) return bay.id;
  }
  if (z < -8) return 'Bridge';
  if (z > 8) return 'Engineering';
  if (Math.abs(x) < 3.7 && z > -4.8 && z < 4.8) return z < 1.5 ? 'Armory' : 'Airlock';
  return 'Corridor';
}

export const solids = walls.concat(fixtures.map(({x, z, w, d}) => ({
  x1: x - w / 2, x2: x + w / 2, z1: z - d / 2, z2: z + d / 2
})));

export function createDeck() {
  return {
    bodies: config.crew.map(({x, z, yaw}) => ({x, z, yaw, pitch: 0, hp: config.damage.crewHP, task:"Standby"})),
    active: 0, transfer: null, exterior: false, paused: false
  };
}

export function possess(deck, index) {
  if (deck.paused || deck.transfer || !deck.bodies[index]?.hp || index === deck.active) return;
  deck.transfer = { to: index, left: config.transfer };
}

export function look(deck, dx, dy) {
  if (deck.exterior || deck.transfer || deck.paused) return;
  const body = deck.bodies[deck.active];
  body.yaw += dx * config.sensitivity;
  body.pitch = Math.max(-config.pitchLimit, Math.min(config.pitchLimit, body.pitch - dy * config.sensitivity));
}

// Sweep one axis at a time. Stop exactly at contact and slide along the other axis.
function slide(body, axis, amount, obstacles) {
  if (!amount) return;
  const other = axis === 'x' ? 'z' : 'x';
  const r = config.radius;
  let end = body[axis] + amount;
  for (const box of obstacles) {
    if (body[other] <= box[other + '1'] - r || body[other] >= box[other + '2'] + r) continue;
    const near = box[axis + '1'] - r;
    const far = box[axis + '2'] + r;
    if (amount > 0 && body[axis] <= near) end = Math.min(end, near);
    if (amount < 0 && body[axis] >= far) end = Math.max(end, far);
  }
  body[axis] = end;
}

export function advance(deck, dt, keys) {
  if (deck.paused) return;
  if (deck.transfer) {
    deck.transfer.left -= dt;
    if (deck.transfer.left <= 1e-8) {
      deck.active = deck.transfer.to;
      deck.transfer = null;
    }
    return;
  }
  if (deck.exterior) return;
  const body = deck.bodies[deck.active];
  const forward = keys.has('KeyW') - keys.has('KeyS');
  const right = keys.has('KeyD') - keys.has('KeyA');
  if (!forward && !right) return;
  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? config.sprint : config.walk;
  const load = body.carried ? config.laser.carrySpeed : 1;
  const length = speed * load * dt / config.deckScale / Math.hypot(forward, right);
  const c = Math.cos(body.yaw), s = Math.sin(body.yaw);
  const r = config.radius;
  const others = deck.bodies.filter(b => b !== body && b.hp>0).map(({x, z}) => ({
    x1: x-r, x2: x+r, z1: z-r, z2: z+r
  }));
  const obstacles = solids.concat(others);
  slide(body, 'x', length * (forward*s + right*c), obstacles);
  slide(body, 'z', length * (right*s - forward*c), obstacles);
}

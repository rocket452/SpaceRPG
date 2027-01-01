import {config} from './config.js';
import {roomAt} from './deck.js';
import {distance,clear} from './navigation.js';
import {powered} from './power.js';
import {bays} from './layout.js';
import {engineeringTick,strike} from './engineering.js';

const c=config.damage;
export const points={
  Weapons:{x:1.9,z:-1.7},Shields:{x:2.1,z:-14},
  Engines:{x:-4.25,z:15.3},Reactor:{x:1.7,z:12.25},'Life Support':{x:-1.7,z:3.9}
};
export const rooms=['Bridge','Corridor','Armory','Airlock','Engineering'];
export function damageState() {
  return Object.fromEntries([...rooms,...bays.map(b=>b.id)].map(name=>[name,{oxygen:1,vent:0,fire:0}]));
}
export const closeTo=(body,point)=>distance(body,point)<=c.reach && clear(body,point);

export function fault(g,s,id,type) {
  if(s===g.home) return strike(g,id);
  const p=s.parts[id];
  if(p.fault && type!=='Fire') return;
  p.fault=type || ['Fire','Coolant leak','Conduit','Breach'][Math.floor(g.random()*4)];
  p.ai=0;
}
export function damageControl(g,dt,keys) {
  // Enemy subsystems retain their existing abstract combat and repair model.
  const enemy=g.enemy;
  for(const p of Object.values(enemy.parts)) {
    if(p.fault==='Coolant leak') enemy.power.heat=Math.min(config.power.cap,enemy.power.heat+dt*c.leakHeat);
    if(p.fault==='Fire') {
      p.hp=Math.max(0,p.hp-c.burnRate*dt);
      if(!p.hp) p.offline=true;
    }
    if((p.fault || p.offline) && enemy.parts.Reactor.hp) {
      p.ai=(p.ai||0)+dt/c.enemyRepair;
      if(p.ai>=1) Object.assign(p,{hp:p.max,offline:false,fault:null,ai:0});
    }
  }
  engineeringTick(g,dt,keys);
  const flow=powered(g.home,'Life Support')/config.laser.rated[3];
  for(const room of Object.values(g.rooms)) {
    room.vent=Math.max(0,room.vent-dt);
    room.oxygen=room.vent?0:Math.min(1,room.oxygen+dt*c.oxygenGain*flow);
  }
  for(const b of g.deck.bodies) {
    if(!b.hp) continue;
    const rate=g.rooms[roomAt(b)].oxygen<c.thinAir?-c.suffocate:config.power.lifeHeal*flow;
    b.hp=Math.min(c.crewHP,Math.max(0,b.hp+rate*dt));
  }
}

import {config} from './config.js';

const c=config.power;
export const circuits=['Weapons','Shields','Engines','Life Support'];
export function plant() {
  return {coreBoost:false,bypass:null,demand:[...c.initial],supply:[...c.initial],priority:0,selected:0,spool:0,heat:0,
    vent:0,boost:-1,boostTime:0,boostWait:0,faultWait:0};
}
export const total=levels=>levels.reduce((sum,n)=>sum+n,0)+c.reserved;
export function capacity(s) {
  const r=s.parts.Reactor;
  const rate=r.offline?0:r.fault==='Conduit'?(r.breakPoint?0:0.5):r.rerouted?config.engineering.rerouteEfficiency:1;
  const output=s.power.coreBoost?Math.round(c.output*config.engineering.coreBoost):c.output;
  return Math.max(c.reserved,c.reserved-(s.stolen||0)+Math.floor((output-c.reserved)*rate*r.hp/r.max));
}
export function effective(s) {
  const levels=[...s.power.supply];
  let loss=total(levels)-Math.min(capacity(s),Math.max(c.reserved,total(levels)-(s.stolen||0)));
  // Protect the priority circuit. Shed high draws before dropping a circuit to zero.
  while(loss>0) {
    let index=-1,score=-1;
    levels.forEach((n,i)=>{
      if (!n) return;
      const rank=i===s.power.priority?0:n;
      if (rank>score) {index=i;score=rank;}
    });
    levels[index]--;
    loss--;
  }
  return levels;
}

export function powered(s,key) {
  const i=circuits.indexOf(key);
  if (s.parts[key].fault==='Conduit' || s.parts[key].offline || (i===0 && (s.power.vent>0 || s.outage>0))) return 0;
  const p=s.power;
  const draw=effective(s)[i]+(i===1?s.received||0:0);
  const part=s.parts[key];
  // Life support already scales with component health in the room simulation.
  const efficiency=(part.rerouted?config.engineering.rerouteEfficiency:1)*
    (part.jury && key!=='Life Support'?config.damage.partial:1);
  return draw && multiplier(s,key)*(draw+(p.boostTime && p.boost===i?c.extra:0))*efficiency;
}
export const multiplier=(s,key)=>s.power.bypass===key?config.engineering.bypass:1;
export function adjust(s,index,by) {
  const p=s.power;
  if (p.demand[index]+by<0 || p.demand[index]+by>c.maximum || (by>0 && total(p.demand)>=capacity(s))) return;
  p.demand[index]+=by;
  p.spool=c.spool;
}
export function prioritize(s,index) {
  const p=s.power;
  p.priority=index;
  const donor=p.demand.findIndex((n,i)=>i!==index && n>1 && n===Math.max(...p.demand.filter((_,j)=>j!==index)));
  if (donor>=0 && p.demand[index]<c.maximum) {
    p.demand[donor]--;
    p.demand[index]++;
    p.spool=c.spool;
  }
}
export function overclock(s) {
  const p=s.power;
  if (p.boostWait || p.vent || !powered(s,circuits[p.selected])) return;
  p.boost=p.selected;
  p.boostTime=c.boostTime;
  p.boostWait=c.boostCooldown;
}
export function updatePlant(s,dt,random) {
  const p=s.power;
  for (const key of ['spool','boostTime','boostWait','faultWait']) p[key]=Math.max(0,p[key]-dt);
  if (!p.spool) p.supply=[...p.demand];
  const excess=total(effective(s))-c.safe;
  let rate=excess>0?excess*c.build:-c.cool;
  if (p.coreBoost) rate+=config.engineering.coreHeat;
  if (p.boostTime) rate+=c.boostHeat;
  if (p.vent) {
    p.coreBoost=false;
    p.vent=Math.max(0,p.vent-dt);
    rate=-c.ventRate;
  }
  p.heat=Math.min(c.cap,Math.max(0,p.heat+rate*dt));
  if (p.heat>=c.warn && !p.faultWait) {
    const key=circuits[Math.floor(random()*circuits.length)];
    p.faultWait=c.faultEvery;
    const part=s.parts[key];
    part.hp=Math.max(0,part.hp-(p.heat>=c.critical?c.burn:c.fault));
    if (!part.hp) part.offline=true;
    return key;
  }
}

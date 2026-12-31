import {config} from './config.js';
import {roomAt} from './deck.js';
import {walk, distance} from './navigation.js';
import {powered,circuits} from './power.js';

import {cables,classify,points,sockets,closeTo,playerRepairs,autoEngineer} from './engineering.js';
export {points,closeTo};
const c=config.damage;

export const rooms=['Bridge','Corridor','Armory','Airlock','Engineering'];
const neighbors={
  Bridge:['Corridor'],Corridor:['Bridge','Engineering','Armory','Airlock'],
  Armory:['Corridor','Airlock'],Airlock:['Armory','Corridor'],Engineering:['Corridor']
};
const failures=['Conduit','Component','Fire','Coolant leak'];
const e=config.engineering;
const types=['Fire','Coolant leak','Conduit','Breach'];
export function damageState() {
  return Object.fromEntries(rooms.map(name=>[name,{steam:0,oxygen:1,vent:0,fire:0}]));
}

export function fault(g,s,id,type) {
  const part=s.parts[id];
  if(s===g.home) {
    // Repeated hits still do HP damage. Never erase an open socket, a
    // partially completed repair or a fire by rolling another fault.
    if(!part.fault) classify(g,id,type || failures[Math.floor(g.random()*failures.length)]);
    return;
  }
  if (part.fault && type!=='Fire') return;
  part.fault=type || types[Math.floor(g.random()*types.length)];
  part.ai=0;
}
function restore(part,quick,remote=false) {
  part.hp=quick?part.max*c.partial:part.max;
  part.rerouted=remote;
  part.closed=false;
  part.lineHeat=part.temperature=part.exposure=0;
  part.empty=part.inspected=false;
  part.breakPoint=null;
  part.jury=quick;
  part.offline=part.hp<config.battle.reboot*part.max;
  part.fault=null;
  part.ai=0;
}

const hall=config.engineering.hall;
export function problems(g) {
  const jobs=[];
  for (const [id,station] of Object.entries(sockets)) {
    const part=g.home.parts[id];
    if(!part.fault && part.hp===part.max && !part.rerouted) continue;
    const point=part.fault==='Coolant leak' && !part.closed?e.valves[id]:part.breakPoint || station;
    jobs.push({id,point,joint:!!part.breakPoint,room:roomAt(point),type:part.fault || 'Damage'});
  }
  if(g.rooms.Corridor.hallFire) jobs.push({id:'Corridor',point:hall,room:'Corridor',type:'Fire'});
  return jobs.sort((a,b)=>priority(g,b)-priority(g,a));
}
function priority(g,job) {
  if (job.type==='Fire') return 5;
  if (job.id==='Weapons' && !powered(g.home,'Weapons')) return 4;
  if (job.type==='Breach' || job.type==='Coolant leak') return 3;
  return job.type==='Damage'?1:2;
}
export function closestJob(g,body) {
  return problems(g).filter(j=>closeTo(body,j.point)).sort((a,b)=>distance(body,a.point)-distance(body,b.point))[0];
}
function complete(g,job,quick) {
  if(job.id!=='Corridor') {
    const p=g.home.parts[job.id],joint=p.breakPoint;
    restore(p,quick,!!job.remote);
    if(job.remote) p.breakPoint=joint;
  }
  if(job.id==='Corridor') g.rooms.Corridor.hallFire=false;
  if(job.type==='Fire' && !g.rooms[job.room].hallFire && !Object.entries(points).some(([id,pt])=>roomAt(g.home.parts[id].breakPoint || pt)===job.room && g.home.parts[id].fault==='Fire')) {
    g.rooms[job.room].fire=0;
  }
}

function environment(g,dt) {
  const ship=g.home;
  const life=ship.parts['Life Support'];
  const flow=powered(ship,'Life Support')/config.power.baseline[3]*life.hp/life.max;
  for (const [name,room] of Object.entries(g.rooms)) {
    const breach=Object.entries(points).some(([id,p])=>roomAt(ship.parts[id].breakPoint || p)===name && ship.parts[id].fault==='Breach');
    room.vent=Math.max(0,room.vent-dt);
    room.oxygen=room.vent?0:Math.max(0,Math.min(1,room.oxygen+dt*(breach?-c.oxygenLoss:c.oxygenGain*flow)));
    if (room.fire && room.oxygen<c.thinAir) {
      room.fire=0;
      room.hallFire=false;
      for(const [id,p] of Object.entries(points)) {
        if (roomAt(ship.parts[id].breakPoint || p)===name && ship.parts[id].fault==='Fire') ship.parts[id].fault=null;
      }
    }
    if (room.fire && (room.fire-=dt)<=0) {
      room.fire=c.spread;
      const choices=neighbors[name].filter(n=>!g.rooms[n].fire && g.rooms[n].oxygen>c.thinAir);
      const next=choices[Math.floor(g.random()*choices.length)];
      if(next==='Corridor') {
        g.rooms[next].hallFire=true;
        g.rooms[next].fire=c.spread;
        g.engineering.alarms.push('Fire');
      } else if(next) {
        const id=Object.keys(points).find(id=>roomAt(points[id])===next && !ship.parts[id].fault);
        if(id) fault(g,ship,id,'Fire');
      }
    }
  }
  for (const b of g.deck.bodies) {
    if(!b.hp) continue;
    const room=g.rooms[roomAt(b)];
    const rate=room.oxygen<c.thinAir?-c.suffocate:room.fire?-c.fireDps:config.power.lifeHeal*flow;
    b.hp=Math.min(c.crewHP,Math.max(0,b.hp+rate*dt));
  }
}

function crewRepairs(g,dt,keys) {
  const {deck}=g, body=deck.bodies[deck.active];
  const ready=body.hp && !deck.transfer && !deck.exterior && !g.home.power.vent;
  if(ready && deck.active===2) playerRepairs(g,dt,keys,problems(g),complete);
  else {
    // Crew can still assist with ordinary service and a physical splice.
    // Component handling, the extinguisher and field patches need Engineering.
    const job=ready && keys.has('KeyR') && closestJob(g,body);
    if(job && canAssist(job)) {
      if(g.work?.id!==job.id || g.work.action!=='Assist') g.work={id:job.id,action:'Assist',progress:0};
      g.work.progress+=dt/c.repairTime;
      if(g.work.progress>=1) {
        complete(g,job,false);
        g.work=null;
      }
    } else g.work=null;
  }
  autoEngineer(g,problems(g),dt,complete);
  const tasks=problems(g);
  const index=3,b=deck.bodies[index];
  if(index===deck.active || !b.hp || b.busy) return;
  const task=tasks.find(j=>canAssist(j) && j.id!==g.work?.id && j.id===b.job) ||
    tasks.filter(j=>j.id!==g.work?.id && canAssist(j))[1];
  b.job=task?.id;
  const point=task?.point || config.crew[index];
  if(distance(b,point)>c.arrival) {
    b.task=task?'To '+task.id:'Returning';
    walk(b,point,dt);
  } else if(task) {
    b.task='Fix '+task.id;
    const item=g.home.parts[task.id]||g.rooms.Corridor;
    item.ai=(item.ai||0)+dt*c.assist/c.repairTime;
    if(item.ai>=1) { complete(g,task,false); item.ai=0; }
  } else {
    b.task='Standby';
    b.yaw=point.yaw;
  }
}

export function canAssist(job) {
  return job.type!=='Coolant leak' && job.type!=='Component' && job.type!=='Fire';
}

export function damageControl(g,dt,keys) {
  for(const ship of [g.home,g.enemy]) {
    for(const [id,part] of Object.entries(ship.parts)) {
      if(ship===g.enemy && part.fault==='Coolant leak') ship.power.heat=Math.min(config.power.cap,ship.power.heat+dt*c.leakHeat);
      if(part.fault==='Fire') {
        part.hp=Math.max(0,part.hp-c.burnRate*dt);
        if(!part.hp) part.offline=true;
      }
      if(part.jury && (ship.power.heat>=config.power.warn || (ship.power.boostTime>0 && circuits[ship.power.boost]===id)) && g.random()<c.juryFail*dt) {
        part.jury=false;
        fault(g,ship,id,'Conduit');
      }
      if(ship===g.enemy && (part.fault || part.offline) && ship.parts.Reactor.hp) {
        part.ai=(part.ai||0)+dt/c.enemyRepair;
        if(part.ai>=1) restore(part,false);
      }
    }
  }
  thermalTick(g,dt);
  environment(g,dt);
  crewRepairs(g,dt,keys);
  if (!g.deck.bodies[2].hp) {
    const item=problems(g).find(canAssist);
    if (item) {
      const part=g.home.parts[item.id] || g.rooms.Corridor;
      part.ai=(part.ai||0)+dt*config.boarding.fallback/c.repairTime;
      if(part.ai>=1) {complete(g,item,false);part.ai=0;}
    }
  }
}

// Thermal damage is local to the player's deck. Preserve any repair already
// in progress, including open sockets, when another hazard reaches a circuit.
function scorch(g,id,amount) {
  const p=g.home.parts[id];
  if(!p.hp) return;
  if(!p.fault && p.hp===p.max) g.alarm=true;
  p.hp=Math.max(0,p.hp-amount);
  if(!p.hp) p.offline=true;
}

function thermalTick(g,dt) {
  const ship=g.home, power=ship.power;
  const steam=new Set();
  const fires=[];
  if(g.rooms.Corridor.hallFire) fires.push(hall);
  if(power.heat>=config.power.critical) scorch(g,'Reactor',e.coreDamage*dt);
  if(ship.parts.Reactor.offline) power.coreBoost=false;
  for(const [id,p] of Object.entries(ship.parts)) {
    if(p.fault==='Fire') fires.push(p.breakPoint || sockets[id]);
    if(p.fault!=='Coolant leak' || p.closed) continue;
    steam.add(roomAt(sockets[id]));
    const running=id==='Reactor'?!p.offline && !power.vent:powered(ship,id)>0;
    const rate=running?e.thermalLimit/e.leakWarmup:-e.thermalLimit/e.leakCool;
    p.temperature=Math.max(0,Math.min(e.thermalLimit,(p.temperature||0)+dt*rate));
    if(p.temperature>=e.thermalLimit) scorch(g,id,e.leakDamage*dt);
  }
  for(const [name,room] of Object.entries(g.rooms)) {
    room.steam=Math.max(0,Math.min(1,room.steam+dt*(steam.has(name)?1/e.steamFill:-1/e.steamClear)));
  }
  for(const [id,p] of Object.entries(ship.parts)) {
    const joints=cables[id].joints;
    const hotJoint=joints.find(j=>fires.some(f=>distance(f,j)<e.fireRadius));
    p.exposure=hotJoint?(p.exposure||0)+dt:0;
    if(!p.fault && p.exposure>=e.burnThrough) {
      fault(g,ship,id,'Conduit');
      p.breakPoint=hotJoint;
    }
    const i=circuits.indexOf(id);
    if(i<0) continue;
    const draw=powered(ship,id);
    const excess=draw-config.power.baseline[i];
    p.lineHeat=Math.max(0,Math.min(e.thermalLimit,(p.lineHeat||0)+dt*(excess>0?excess*e.lineHeat:-e.lineCool)));
    if(!draw || p.fault) continue;
    if(power.bypass===id && g.random()<dt*e.blowoutRate) {
      fault(g,ship,id,'Conduit');
    } else if(p.lineHeat>=e.thermalLimit) {
      const joint=joints[Math.floor(g.random()*joints.length)];
      p.lineHeat=0;
      p.breakPoint=joint;
      p.fault='Fire';
      p.ai=0;
      p.jury=p.rerouted=false;
      g.engineering.alarms.push('Fire');
      power.bypass=power.bypass===id?null:power.bypass;
      g.rooms.Corridor.fire=c.spread;
    }
  }
}

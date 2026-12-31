import {config} from './config.js';
import {roomAt} from './deck.js';
import {walk, distance, clear} from './navigation.js';
import {powered} from './power.js';

const c=config.damage;
// Accessible service points beside their physical equipment.
export const points={
  Weapons:{x:1.9,z:-1.7},Shields:{x:2.1,z:-14},
  Engines:{x:-4.25,z:15.3},Reactor:{x:1.7,z:12.25},'Life Support':{x:-1.7,z:3.9}
};
export const rooms=['Bridge','Corridor','Armory','Airlock','Engineering'];
const neighbors={
  Bridge:['Corridor'],Corridor:['Bridge','Engineering','Armory','Airlock'],
  Armory:['Corridor','Airlock'],Airlock:['Armory','Corridor'],Engineering:['Corridor']
};
const types=['Fire','Coolant leak','Conduit','Breach'];
export function damageState() {
  return Object.fromEntries(rooms.map(name=>[name,{oxygen:1,vent:0,fire:0}]));
}

export function fault(g,s,id,type) {
  const part=s.parts[id];
  if (part.fault && type!=='Fire') return;
  if (s===g.home) g.alarm=true;
  part.fault=type || types[Math.floor(g.random()*types.length)];
  part.ai=0;
  if (s===g.home && part.fault==='Fire') g.rooms[roomAt(points[id])].fire=c.spread;
}
function restore(part,quick) {
  part.hp=quick?Math.min(part.max,part.hp+part.max*c.partial):part.max;
  part.jury=quick;
  part.offline=part.hp<config.battle.reboot*part.max;
  part.fault=null;
  part.ai=0;
}

const hall={x:0,z:-6.4};
export function problems(g) {
  const jobs=[];
  for (const [id,point] of Object.entries(points)) {
    const part=g.home.parts[id];
    if (part.fault || part.hp<part.max) jobs.push({id,point,room:roomAt(point),type:part.fault||'Damage'});
  }
  if(g.rooms.Corridor.fire) jobs.push({id:'Corridor',point:hall,room:'Corridor',type:'Fire'});
  return jobs.sort((a,b)=>priority(g,b)-priority(g,a));
}
function priority(g,job) {
  if (job.type==='Fire') return 5;
  if (job.id==='Weapons' && !powered(g.home,'Weapons')) return 4;
  if (job.type==='Breach' || job.type==='Coolant leak') return 3;
  return job.type==='Damage'?1:2;
}
export function closeTo(body,point) {
  return distance(body,point)<=c.reach && clear(body,point);
}
export function closestJob(g,body) {
  return problems(g).filter(j=>closeTo(body,j.point)).sort((a,b)=>distance(body,a.point)-distance(body,b.point))[0];
}
function complete(g,job,quick) {
  if(job.id!=='Corridor') restore(g.home.parts[job.id],quick);
  if(job.type==='Fire' && !Object.entries(points).some(([id,pt])=>roomAt(pt)===job.room && g.home.parts[id].fault==='Fire')) {
    g.rooms[job.room].fire=0;
  }
}

function environment(g,dt) {
  const ship=g.home;
  const life=ship.parts['Life Support'];
  const flow=powered(ship,'Life Support')/config.power.baseline[3]*life.hp/life.max;
  for (const [name,room] of Object.entries(g.rooms)) {
    const breach=Object.entries(points).some(([id,p])=>roomAt(p)===name && ship.parts[id].fault==='Breach');
    room.vent=Math.max(0,room.vent-dt);
    room.oxygen=room.vent?0:Math.max(0,Math.min(1,room.oxygen+dt*(breach?-c.oxygenLoss:c.oxygenGain*flow)));
    if (room.fire && room.oxygen<c.thinAir) {
      room.fire=0;
      for(const [id,p] of Object.entries(points)) {
        if (roomAt(p)===name && ship.parts[id].fault==='Fire') ship.parts[id].fault=null;
      }
    }
    if (room.fire && (room.fire-=dt)<=0) {
      room.fire=c.spread;
      const choices=neighbors[name].filter(n=>!g.rooms[n].fire && g.rooms[n].oxygen>c.thinAir);
      const next=choices[Math.floor(g.random()*choices.length)];
      if(next==='Corridor') g.rooms[next].fire=c.spread;
      else if(next) fault(g,ship,Object.keys(points).find(id=>roomAt(points[id])===next),'Fire');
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
  const quick=keys.has('KeyJ');
  const job=!deck.transfer && !deck.exterior && (quick || keys.has('KeyR')) && closestJob(g,body);
  if(job && body.hp && !g.home.power.vent) {
    if(g.work?.id!==job.id || g.work.quick!==quick) g.work={id:job.id,quick,progress:0};
    g.work.progress+=dt*(deck.active===2?c.engineerSpeed:1)/(quick?c.juryTime:c.repairTime);
    if(g.work.progress>=1) {
      complete(g,job,quick);
      g.work=null;
    }
  } else g.work=null;
  const tasks=problems(g);
  for(const index of [2,3]) {
    const b=deck.bodies[index];
    if(index===deck.active || !b.hp || b.busy) continue;
    const task=tasks.find(j=>j.id!==g.work?.id && j.id===b.job) ||
      tasks.filter(j=>j.id!==g.work?.id)[index===2?0:1];
    b.job=task?.id;
    const point=task?.point || config.crew[index];
    if(distance(b,point)>c.arrival) {
      b.task=task?'To '+task.id:'Returning';
      walk(b,point,dt);
    } else if(task) {
      b.task='Fix '+task.id;
      const item=g.home.parts[task.id]||g.rooms.Corridor;
      item.ai=(item.ai||0)+dt*(index===2?c.aiSpeed:c.assist)/c.repairTime;
      if(item.ai>=1) { complete(g,task,false); item.ai=0; }
    } else {
      b.task='Standby';
      b.yaw=point.yaw;
    }
  }
}

export function damageControl(g,dt,keys) {
  for(const ship of [g.home,g.enemy]) {
    for(const [id,part] of Object.entries(ship.parts)) {
      if(part.fault==='Coolant leak') ship.power.heat=Math.min(config.power.cap,ship.power.heat+dt*c.leakHeat);
      if(part.fault==='Fire') {
        part.hp=Math.max(0,part.hp-c.burnRate*dt);
        if(!part.hp) part.offline=true;
      }
      if(part.jury && ship.power.heat>=config.power.warn && g.random()<c.juryFail*dt) {
        part.jury=false;
        fault(g,ship,id,'Conduit');
      }
      if(ship===g.enemy && (part.fault || part.offline) && ship.parts.Reactor.hp) {
        part.ai=(part.ai||0)+dt/c.enemyRepair;
        if(part.ai>=1) restore(part,false);
      }
    }
  }
  environment(g,dt);
  crewRepairs(g,dt,keys);
  if (!g.deck.bodies[2].hp) {
    const item=problems(g)[0];
    if (item) {
      const part=g.home.parts[item.id] || g.rooms.Corridor;
      part.ai=(part.ai||0)+dt*config.boarding.fallback/c.repairTime;
      if(part.ai>=1) {complete(g,item,false);part.ai=0;}
    }
  }
}

import {config} from './config.js';
import {fixtures,roomAt} from './deck.js';
import {clear,distance,walk} from './navigation.js';

const c=config.engineering, d=config.damage;
export const points={
  Weapons:{x:1.9,z:-1.7},Shields:{x:2.1,z:-14},
  Engines:{x:-4.25,z:15.3},Reactor:{x:1.7,z:12.25},'Life Support':{x:-1.7,z:3.9}
};

// Keep repair sockets clear of the occupied consoles. Other systems, including
// boarders and counter-script resets, still use the original equipment positions.
export const sockets={...points,Weapons:{x:1.45,z:-3},Shields:{x:0.8,z:-14}};

// Each cable leaves the switchboard via the aft bulkhead. Only exposed
// corridor joints can break. Drawing and repair use the same coordinates.
function cable(id,color,joints,path) {
  const line=path.map(([x,z])=>({x,z}));
  return {color,line:[...line,sockets[id],points[id]],joints:joints.map(i=>line[i])};
}
export const cables={
  Weapons:cable('Weapons','#ffae72',[3,4,5],[[-2.9,13],[-2.9,11],[-0.9,11],[-0.9,6.7],[-5.8,6.7],[-5.8,-1.7],[0,-1.7]]),
  Shields:cable('Shields','#76dfff',[3,4,5,6],[[-2.6,13],[-2.6,10.7],[-0.45,10.7],[-0.45,6.2],[-4.9,6.2],[-4.9,-6.1],[0,-6.1],[0,-14]]),
  Engines:cable('Engines','#fede62',[3,4],[[-3.12,13],[-3.12,11.3],[-1.16,11.3],[-1.16,7.25],[-2.7,7.25],[-2.7,7.55],[-1.36,7.55],[-1.36,11.7],[-4.25,11.7]]),
  Reactor:cable('Reactor','#90e8b3',[3,4],[[-2.35,13],[-2.35,10.4],[0.2,10.4],[0.2,7],[2.8,7],[2.8,7.4],[0.52,7.4],[0.52,11],[1.7,11]]),
  'Life Support':cable('Life Support','#b8a1ff',[3,4,5],[[-2.1,13],[-2.1,10.1],[0.9,10.1],[0.9,6.25],[5.45,6.25],[5.45,3.35],[-1.7,3.35]])
};
export const engineeringState=()=>({stock:c.spares,panelTarget:null,alarms:[]});
export const engineer=g=>g.deck.bodies[2];
export const closeTo=(body,point)=>distance(body,point)<=d.reach && clear(body,point);
const panel=fixtures.find(f=>f.role===2);
export const atPanel=g=>distance(engineer(g),panel)<=config.reach;
const isOpen=part=>part.fault==='Component' && part.empty;
const isDonor=part=>!part.fault && !part.jury && !part.offline && part.hp===part.max;

export function classify(g,id,type) {
  const p=g.home.parts[id], cable=cables[id];
  p.fault=type;
  p.closed=false;
  if(g.home.power.bypass===id) g.home.power.bypass=null;
  p.breakPoint=null;
  p.jury=p.rerouted=p.inspected=false;
  p.ai=0;
  if(type==='Conduit') p.breakPoint=cable.joints[Math.floor(g.random()*cable.joints.length)];
  if(type==='Component') p.offline=true;
  if(type==='Fire') g.rooms[roomAt(points[id])].fire=d.spread;
  g.engineering.alarms.push(type);
}

export function panelOptions(g) {
  return Object.keys(points).filter(id=>{
    const part=g.home.parts[id];
    return part.fault==='Conduit' && part.inspected;
  });
}

// Inputs use the existing held-key set. A tap is consumed once, even if a
// frame contains several simulation steps.
function take(keys,key) {
  if(!keys.has(key)) return false;
  keys.delete(key);
  return true;
}
function store(g) {
  const b=engineer(g);
  if(b.carried==='Spare') g.engineering.stock++;
  b.carried=null;
}
function collect(g,item) {
  store(g);
  if(item==='Spare') g.engineering.stock--;
  engineer(g).carried=item;
}

export function repairTarget(g,jobs) {
  const b=engineer(g);
  if(atPanel(g)) {
    const ids=panelOptions(g);
    const id=ids.includes(g.engineering.panelTarget)?g.engineering.panelTarget:ids[0];
    if(id) return {...jobs.find(j=>j.id===id),remote:true};
  }
  return jobs.filter(j=>closeTo(b,j.point)).sort((a,bJob)=>distance(b,a.point)-distance(b,bJob.point))[0];
}

function donor(g) {
  const b=engineer(g);
  if(g.engineering.stock || b.carried || !Object.values(g.home.parts).some(isOpen)) return;
  return Object.keys(points).find(id=>closeTo(b,sockets[id]) && isDonor(g.home.parts[id]));
}

function duration(job,quick) {
  const seconds=job.remote?c.rerouteTime:job.joint?c.spliceTime:d.repairTime/d.engineerSpeed;
  return quick?seconds*d.juryTime/d.repairTime:seconds;
}

// Return the same interaction to the renderer and the headless simulation.
export function interaction(g,jobs) {
  const b=engineer(g), e=g.engineering;
  if(closeTo(b,c.storage)) return {storage:true};
  const job=repairTarget(g,jobs);
  if(!job) {
    const id=donor(g);
    if(id) return {id,action:'Salvage',seconds:c.salvageTime};
    return;
  }
  const id=job.id;
  if(job.type==='Coolant leak' && !g.home.parts[id].closed) return {id,action:'Close valve',seconds:c.valveTime};
  if(job.type==='Component') {
    if(!g.home.parts[id].empty) return b.carried?{id,need:'Empty hands'}:{id,action:'Pull',seconds:c.pullTime};
    if(b.carried!=='Spare') return {id,need:e.stock?'Spare':b.carried?'Empty hands':'Donor'};
  }
  if(job.type==='Fire' && b.carried!=='Extinguisher') return {id,need:'Extinguisher'};
  const action=job.remote?'Reroute':job.type==='Component'?'Install':job.type==='Fire'?'Extinguish':
    job.joint?'Splice':'Repair';
  return {job,id,action,quick:duration(job,true),proper:duration(job,false)};
}

function work(g,task,quick,dt) {
  if(g.work?.id!==task.id || g.work.action!==task.action || g.work.quick!==quick) {
    g.work={id:task.id,action:task.action,quick,progress:0};
  }
  g.work.progress+=dt/(task.seconds || (quick?task.quick:task.proper));
  if(g.work.progress<1) return false;
  g.work=null;
  return true;
}

function closeValve(part) {
  part.closed=true;
  part.offline=true;
  part.ai=0;
}

function pull(g,id) {
  g.home.parts[id].empty=true;
  g.home.parts[id].ai=0;
  engineer(g).carried='Burnt';
}

export function playerRepairs(g,dt,keys,jobs,complete) {
  const b=engineer(g),e=g.engineering;
  for(const p of Object.values(g.home.parts)) {
    if(p.fault==='Conduit' && !p.inspected && distance(b,p.breakPoint)<=c.inspectRange && clear(b,p.breakPoint)) p.inspected=true;
  }
  if(atPanel(g) && take(keys,'KeyY')) {
    const ids=panelOptions(g);
    e.panelTarget=ids[(Math.max(0,ids.indexOf(e.panelTarget))+1)%ids.length];
  }
  const task=interaction(g,jobs);
  if(task?.storage) {
    if(take(keys,'KeyG')) store(g);
    else if(take(keys,'KeyT')) collect(g,'Extinguisher');
    else if(take(keys,'KeyF') && e.stock) collect(g,'Spare');
  }
  const quick=keys.has('KeyJ');
  if(quick && task?.job?.type==='Damage' && g.home.parts[task.id]?.jury) {g.work=null;return;}
  if(!task?.id || task.need || !(task.seconds?keys.has('KeyF'):quick || keys.has('KeyR'))) {
    g.work=null;
    return;
  }
  if(!work(g,task,quick,dt)) return;
  if(task.action==='Close valve') closeValve(g.home.parts[task.id]);
  else if(task.action==='Pull') pull(g,task.id);
  else if(task.action==='Salvage') {
    classify(g,task.id,'Component');
    g.home.parts[task.id].empty=true;
    b.carried='Spare';
  } else {
    if(task.action==='Install') b.carried=null;
    complete(g,task.job,quick);
  }
}

// AI may finish work that was handed off, but never strips a working system.
export function autoEngineer(g,jobs,dt,complete) {
  const b=engineer(g);
  if(!b.hp || b.busy || g.deck.active===2) return;
  const available=jobs.filter(j=>j.id!==g.work?.id &&
    (j.type!=='Component' || g.engineering.stock || b.carried==='Spare'));
  const task=available.find(j=>j.type==='Fire') || available.find(j=>j.id===b.job) || available[0];
  b.job=task?.id;
  const part=g.home.parts[task?.id];
  const valve=task?.type==='Coolant leak' && !part.closed;
  const needsPull=task?.type==='Component' && !part.empty;
  const tool=task?.type==='Fire'?'Extinguisher':task?.type==='Component' && !needsPull?'Spare':null;
  const stow=b.carried && (!task || needsPull || b.carried==='Burnt');
  const visit=stow || tool && tool!==b.carried;
  const point=visit?c.storage:task?.point || config.crew[2];
  b.task=visit?'Storage':task?'To '+task.id:'Returning';
  if(distance(b,point)>d.arrival) return walk(b,point,dt,d.walk*(b.carried?c.carrySpeed:1));
  if(visit) return collect(g,tool);
  if(!task) {
    b.task=jobs.some(j=>j.type==='Component')?'No spares':'Standby';
    b.yaw=point.yaw;
    return;
  }
  b.task='Fix '+task.id;
  const item=part || g.rooms.Corridor;
  item.ai=(item.ai||0)+dt*d.aiSpeed/(valve?c.valveTime:needsPull?c.pullTime:task.type==='Conduit'?c.spliceTime:d.repairTime);
  if(item.ai>=1) {
    item.ai=0;
    if(valve) closeValve(part);
    else if(needsPull) pull(g,task.id);
    else {
      if(tool==='Spare') b.carried=null;
      complete(g,task,false);
    }
  }
}

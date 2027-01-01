import {initializeGrid,activeBay,reactorGrid,routeGrid} from './grid.js';
import {config} from './config.js';
import {hardware,bays,core,storage} from './layout.js';
import {distance,clear,walk} from './navigation.js';
import {walls} from './deck.js';

const c=config.laser;
export function engineeringState() {
  const devices=hardware.map(h=>({...h,blocks:2,cracked:false,skew:false,order:0,progress:0}));
  const net={devices,clocked:false,heat:0,serial:0,wait:0,feeds:{}};
  bays.forEach(({id},i)=>{
    const walls=devices.filter(d=>d.id===id && d.kind==='wall');
    const pillars=devices.filter(d=>d.id===id && d.kind==='pillar');
    net.feeds[id]={walls,pillars};
    initializeGrid(net.feeds[id],bays[i]);
    for(const d of walls.slice(0,c.initial[i])) if(free(net)>0) d.order=++net.serial;
  });
  net.reactor=reactorGrid(devices.filter(d=>d.kind==='wall'));
  return net;
}
export const limit=n=>c.total+(n.clocked?c.bonus:0);
export const free=n=>limit(n)-n.devices.filter(d=>d.order).length;
export const damaged=d=>d.blocks<2 || d.cracked || d.skew;
export const share=d=>d.skew?0:d.blocks/2*(d.cracked?0.5:1);
export const allocation=f=>f.walls.reduce((sum,d)=>sum+(d.order && d.path.length?share(d):0),0);
export function delivered(f,extra=0) {
  const input=allocation(f);
  return input?(input+extra)*f.pillars.reduce((sum,d)=>sum+(d.connected?share(d):0),0)/f.pillars.length:0;
}
export function toggle(net,d) {
  if(d===core) {
    net.clocked=!net.clocked;
    const recent=net.devices.filter(p=>p.order).sort((a,b)=>b.order-a.order);
    while(free(net)<0) recent.shift().order=0;
  } else if(d.kind==='wall' && d.blocks) {
    if(d.order) d.order=0;
    else if(free(net)>0) d.order=++net.serial;
  }
}

export function strike(g,target,heat=false) {
  const net=g.home.net;
  const available=net.devices.filter(d=>d.blocks && (!heat || d.kind==='wall'));
  if(!available.length) return;
  const weights=available.map(d=>{
    if(heat) return 1;
    const hot=d.id==='Weapons'||d.id==='Shields';
    const bias=hot?1+c.hotWeight*allocation(net.feeds[d.id]):1;
    const aimed=target==='Reactor'?d.kind==='wall':target===d.id;
    return bias*(aimed?c.targetWeight:1)*(damaged(d)?c.repeatWeight:1)*
      (d.kind==='wall'?c.wallChance:1-c.wallChance);
  });
  let roll=g.random()*weights.reduce((a,b)=>a+b,0);
  const d=available.find((_,i)=>(roll-=weights[i])<=0) || available.at(-1);
  if(d.cracked || d.blocks===1) {
    d.blocks=0;
    d.order=0;
    d.cracked=d.skew=false;
  } else if(d.kind==='pillar' && !d.skew && g.random()<c.skewChance) d.skew=true;
  else d.cracked=true;
  if(d.kind==='pillar') routeGrid(net.feeds[d.id]);
  d.progress=0;
  g.hitFrom=d;
  g.alarm=true;
  g.notice=d.id+' failing!';
  g.noticeUntil=g.time+config.noticeTime;
  return d;
}

export function focus(g) {
  const deck=g.deck,b=deck.bodies[2];
  if(deck.active!==2 || deck.exterior || deck.transfer || !b.hp) return;
  let best,score=Infinity;
  for(const d of [core,storage,...g.home.net.devices]) {
    const range=distance(b,d);
    if(range>c.reach || !clear(b,d,0,walls)) continue;
    const bearing=Math.atan2(d.x-b.x,b.z-d.z);
    const angle=Math.acos(Math.cos(bearing-b.yaw));
    if(angle<c.aim && angle<score) {best=d;score=angle;}
  }
  return best;
}
function finish(g,d,blocks=2) {
  d.blocks=blocks;
  if(d.kind==='pillar') routeGrid(g.home.net.feeds[d.id]);
  d.cracked=d.skew=false;
  d.progress=0;
  d.flash=g.time;
  g.thunk=true;
}
export function use(g) {
  const d=focus(g),b=g.deck.bodies[2];
  g.pendingTap=null;
  if(!d) return false;
  if(d.kind==='wall' && d.cracked) {
    g.pendingTap={device:d,time:g.time,progress:d.progress};
    return false;
  }
  if(d===core || (d.kind==='wall' && !damaged(d))) {
    toggle(g.home.net,d);
  } else if(d===storage) b.carried=b.carried?null:'Block';
  else if(d.kind==='pillar' && d.blocks<2 && b.carried) {
    b.carried=null;
    finish(g,d,d.blocks+1);
  } else return false;
  g.thunk=true;
  return true;
}
export function release(g) {
  const tap=g.pendingTap;
  g.pendingTap=null;
  if(!tap || g.deck.paused || g.result || g.time-tap.time>c.tap) return;
  const d=tap.device;
  if(d===focus(g) && d.cracked) {
    d.progress=tap.progress;
    toggle(g.home.net,d);
    g.thunk=true;
  }
}

export function engineeringTick(g,dt,keys) {
  const net=g.home.net,b=g.deck.bodies[2];
  net.heat=Math.min(c.cap,Math.max(0,net.heat+dt*(net.clocked?c.heatRate:-c.cooling)));
  net.wait=Math.max(0,net.wait-dt);
  if(net.clocked && net.heat>=c.hot && !net.wait) {
    strike(g,'Reactor',true);
    net.wait=c.heatInterval;
  }
  g.work=null;
  if(g.build && !activeBay(g)) g.build=false;
  if(!b.hp) return;
  if(g.deck.active===2) {
    if(!keys.has('KeyE')) return;
    const d=focus(g);
    if(!d || !damaged(d) || (d.kind==='pillar' && d.blocks<2)) return;
    d.progress+=dt/(d.skew?c.align:c.repair);
    g.work={action:d.skew?'Align':'Repair',id:d.id,progress:d.progress};
    if(d.progress>=1) {
      if(d.skew && d.cracked) {d.skew=false;d.progress=0;g.thunk=true;}
      else finish(g,d);
      keys.delete('KeyE');
    }
    return;
  }
  if(b.busy || g.deck.transfer?.to===2) return;
  const job=net.devices.find(d=>damaged(d) && d===b.job) || net.devices.find(damaged);
  b.job=job;
  const point=job?.access || config.crew[2];
  if(distance(b,point)>config.damage.arrival) {
    b.task=job?'To '+job.id:'Returning';
    walk(b,point,dt,config.damage.walk*(b.carried?c.carrySpeed:1));
  } else if(job) {
    b.task='Fix '+job.id;
    b.yaw=Math.atan2(job.x-b.x,b.z-job.z);
    const duration=job.blocks<2?c.aiRebuild:job.skew?c.aiAlign:c.aiRepair;
    job.progress+=dt/duration;
    if(job.progress>=1) finish(g,job);
  } else {
    b.task='Standby';
    b.yaw=point.yaw;
  }
}

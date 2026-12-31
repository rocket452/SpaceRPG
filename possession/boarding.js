import {config} from './config.js';
import {roomAt,walls,fixtures} from './deck.js';
import {clear,distance,walk} from './navigation.js';
import {points,fault,closeTo} from './damage.js';

const c=config.boarding;
export const rack={x:-1.8,z:0.45};
const landing=[
  {x:0,z:-9.5},{x:0,z:10.7},{x:0,z:-2.2},{x:0,z:3.15},{x:0,z:6.45}
];
export function board(g) {
  if(g.boarded) return;
  g.boarded=true;
  g.alarm=true;
  const spot=landing[Math.floor(g.random()*landing.length)];
  const count=c.minimum+Math.floor(g.random()*(c.maximum-c.minimum+1));
  for(let i=0;i<count;i++) {
    g.boarders.push({x:spot.x+i-(count-1)/2,z:spot.z,yaw:0,hp:c.hp,wait:c.grace});
  }
}

function closest(list,body) {
  return list.reduce((best,item)=>!best || distance(item,body)<distance(best,body)?item:best,null);
}

export function nextLiving(deck) {
  for(let i=1;i<=deck.bodies.length;i++) {
    const index=(deck.active+i)%deck.bodies.length;
    if(deck.bodies[index].hp>0) return index;
  }
  return -1;
}
export function casualties(g) {
  const d=g.deck;
  if (d.transfer && !d.bodies[d.transfer.to].hp) d.transfer=null;
  if (d.bodies[d.active].hp>0) return;
  const survivor=nextLiving(d);
  if (survivor<0) {g.result='Crew lost';return;}
  g.notice=config.crew[d.active].name+' lost · transferred to '+config.crew[survivor].name;
  g.noticeUntil=g.time+config.noticeTime;
  d.active=survivor;
  d.transfer=null;
  g.work=null;
  g.panel=false;
  g.terminal.open=false;
}

function attack(g,b,dt) {
  const room=g.rooms[roomAt(b)];
  if(room.vent && roomAt(b)==='Airlock') b.hp=0;
  if(room.fire) b.hp=Math.max(0,b.hp-dt*config.damage.fireDps);
  if(!b.hp) return;
  b.wait=Math.max(0,b.wait-dt);
  const crew=g.deck.bodies.filter(body=>body.hp>0);
  const targets=Object.keys(points).filter(id=>g.home.parts[id].hp>0);
  const target=closest([...crew,...targets.map(id=>points[id])],b);
  if(!target) return;
  const id=targets.find(key=>points[key]===target);
  b.yaw=Math.atan2(target.x-b.x,b.z-target.z);
  if(distance(b,target)>c.reach || !clear(b,target)) {
    walk(b,target,dt,c.speed);
    return;
  }
  if(b.wait) return;
  b.wait=c.interval;
  b.strike=g.time;
  if(id) {
    const part=g.home.parts[id];
    part.hp=Math.max(0,part.hp-c.sabotage);
    if(!part.hp) part.offline=true;
    fault(g,g.home,id,'Conduit');
  } else {
    target.hp=Math.max(0,target.hp-c.wound);
    if (target===g.deck.bodies[g.deck.active]) {
      g.lastHit=g.time;
      g.hitFrom={x:b.x,z:b.z};
    }
  }
}

function securityAI(g,body,foe,dt) {
  const d=distance(body,foe);
  if (d>c.securityRange || !clear(body,foe)) {
    body.task='Intercept';
    walk(body,foe,dt);
    return;
  }
  body.task='Fighting';
  body.yaw=Math.atan2(foe.x-body.x,body.z-foe.z);
  if(!body.cool) {
    body.cool=c.securityInterval;
    foe.hp=Math.max(0,foe.hp-c.securityDamage);
  }
}
function moveCrew(g,dt) {
  g.deck.bodies.forEach((body,i)=>{
    body.busy=false;
    body.cool=Math.max(0,(body.cool||0)-dt);
    if(body.reload && (body.reload=Math.max(0,body.reload-dt))===0) body.ammo=c.magazine;
    if(i===g.deck.active || !body.hp) return;
    if(body===g.patient) {
      body.busy=true;
      body.task='With medic';
      const medic=g.deck.bodies[3];
      if(distance(body,medic)>c.follow) walk(body,medic,dt,config.sprint);
      if(closeTo(body,medic)) body.hp=Math.min(config.damage.crewHP,body.hp+dt*c.heal);
      return;
    }
    const foe=closest(g.boarders,body);
    if (foe && i===3) {
      body.busy=true;
      securityAI(g,body,foe,dt);
    } else if(foe && distance(foe,body)<c.panic && clear(body,foe)) {
      body.busy=true;
      body.task='Fleeing';
      const exit=body.z>0?landing[0]:landing[1];
      walk(body,exit,dt);
    } else if(i<2) {
      const home=config.crew[i];
      if(distance(body,home)>config.damage.arrival) {
        body.task='Returning';
        walk(body,home,dt);
      } else {
        body.yaw=home.yaw;
        body.task=i===0?'Orders':g.terminal.channel?'Uploading':'Tracking';
      }
    }
  });
}
export function patient(deck) {
  const medic=deck.bodies[3];
  return closest(deck.bodies.filter(b=>b!==medic && b.hp && b.hp<config.damage.crewHP && closeTo(medic,b)),medic);
}

export function boardTick(g,dt,keys) {
  if(!g.boarded && (g.enemy.hull/g.enemy.maxHull<=c.threshold || g.time>=c.arrival)) board(g);
  for(const b of g.boarders) attack(g,b,dt);
  g.boarders=g.boarders.filter(b=>b.hp>0);
  const {deck}=g;
  const tending=deck.active===3 && deck.bodies[3].hp && !deck.exterior && !deck.transfer && keys.has('KeyF');
  g.patient=tending?(g.patient?.hp?g.patient:patient(deck)):null;
  moveCrew(g,dt);
}

export function rifleOrder(g,code) {
  const d=g.deck,body=d.bodies[d.active];
  if(d.exterior || d.transfer || d.paused || g.terminal.open || g.result) return;
  if(code==='KeyE' && closeTo(body,rack) && !body.rifle) {
    body.rifle=true;
    body.ammo=c.magazine;
    return true;
  }
  if(!body.rifle || body.reload) return;
  if(code==='KeyL' && body.ammo<c.magazine) body.reload=c.reload;
  if(code!=='Shoot' || body.cool || !body.ammo) return;
  body.ammo--;
  body.cool=c.intervalRifle;
  body.fired=g.time;
  const yaw=body.yaw+(g.random()-0.5)*c.spread;
  const pitch=body.pitch+(g.random()-0.5)*c.spread;
  body.pitch=Math.min(config.pitchLimit,body.pitch+c.recoil);
  const hits=[];
  for(const foe of g.boarders) {
    const dx=foe.x-body.x,dz=foe.z-body.z;
    const depth=dx*Math.sin(yaw)-dz*Math.cos(yaw);
    const side=dx*Math.cos(yaw)+dz*Math.sin(yaw);
    const y=config.eyeHeight+Math.tan(pitch)*depth;
    if(depth<0 || Math.abs(side)>c.width || y<0 || y>c.height || !clear(body,foe,0,cover)) continue;
    hits.push(foe);
  }
  const victim=closest(hits,body);
  if(victim) {
    victim.hp=Math.max(0,victim.hp-c.damage);
    victim.hit=g.time;
  }
  return true;
}

// Eye-height shots clear low consoles but stop at bulkheads, lockers and the core.
const cover=walls.concat(fixtures.filter(f=>f.type!=='console').map(({x,z,w,d})=>({
  x1:x-w/2,x2:x+w/2,z1:z-d/2,z2:z+d/2
})));

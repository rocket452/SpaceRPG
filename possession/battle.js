import {boardTick,casualties} from './boarding.js';
import {terminalState,terminalTick} from './terminal.js';
import {engineeringState} from './engineering.js';
import {damageState,damageControl,fault,rooms,points} from './damage.js';
import {plant, multiplier, powered, circuits, adjust, prioritize, updatePlant, overclock} from './power.js';
import { config } from './config.js';
import { advance, createDeck, fixtures } from './deck.js';

const c = config.battle;
export const systems = ['Weapons','Shields','Engines','Reactor','Life Support'];
export const stances = ['Hold range','Evasive','Close','Protect side','Retreat'];
export const modes = ['Sustained','Alpha','Disabling'];
export const clamp = (value,max=1) => Math.min(max,Math.max(0,value));
export const range = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export const online = (ship,key) => !ship.parts[key].offline;
export const fraction = (ship,key) => ship.parts[key].hp / ship.parts[key].max;

function newShip(scale, damage) {
  const parts = {};
  for (const key of systems) {
    const max = (key==='Reactor' ? c.reactor : c.subsystem)*scale;
    parts[key] = {port:key==="Weapons" || key==="Reactor",max,hp:max,offline:false};
  }
  return {
    parts, power:plant(), damage, hull:c.hull*scale, maxHull:c.hull*scale,
    shield:c.shield*scale, maxShield:c.shield*scale, quiet:0,
    target:'Weapons', stance:'Hold range', mode:'Sustained',
    charge:c.initialCharge, escape:0, lock:0, scanned:0,
    torpedoes:c.torpedoes, tube:0, turn:0, turnWait:0, modulation:0, modWait:0
  };
}

export function createGame({hp=c.enemyHP,damage=c.enemyDamage,random=Math.random}={}) {
  const home = newShip(1,1), enemy = newShip(hp,damage);
  return {deck:createDeck(),home,enemy,random,settings:{hp,damage},
    boarded:false,boarders:[],terminal:terminalState(),rooms:damageState(),engineering:engineeringState(),ventRoom:3,time:0,decision:c.firstDecision,shots:[],result:'',notice:'',noticeUntil:0,
    weak:systems[Math.floor(random()*systems.length)]};
}

export function tell(g,message) {
  g.notice = message;
  g.noticeUntil = g.time + config.noticeTime;
}

export function atConsole(deck,role=deck.active) {
  const desk = fixtures.find(item=>item.role===role);
  return !deck.exterior && deck.active===role && range(deck.bodies[role],desk)<=config.reach;
}

export function target(ship,key) {
  if (key!==ship.target) ship.lock=0;
  ship.target=key;
}

export function launch(g,ship) {
  if (!powered(ship,'Weapons') || !ship.torpedoes || ship.tube>0 || !online(ship,'Weapons')) return false;
  ship.torpedoes--;
  ship.tube=c.torpedoReload;
  g.shots.push({from:ship,system:ship.target,torpedo:true,left:c.travel});
  tell(g,ship===g.home?'Torpedo away':'Incoming torpedo');
  return true;
}

export function order(g,code) {
  const {deck,home:s} = g;
  if (deck.transfer || deck.paused || g.result || !atConsole(deck)) return;
  const next = (list,current)=>list[(list.indexOf(current)+1)%list.length];
  if(deck.active===3) {
    if(code==='KeyT') g.ventRoom=(g.ventRoom+1)%rooms.length;
    if(code==='KeyE') g.rooms[rooms[g.ventRoom]].vent=config.damage.ventRoom;
    return;
  }
  if(deck.active>1) return;
  if (code==='KeyT') target(s,next(systems,s.target));
  if (code==='KeyF') changeMode(s,next(modes,s.mode));
  if (code==='KeyG' && !launch(g,s)) tell(g,'Tube empty, reloading or offline');
  if (deck.active===0) {
    if (code==='KeyQ') s.stance=next(stances,s.stance);
    if (code==='KeyE' && s.turnWait<=0 && powered(s,'Engines')) {
      s.turn=c.turn;
      s.turnWait=c.turnCooldown;
    }
  } else {
    if (code==='KeyQ') {
      s.scanned=c.scanTime;
      tell(g,'Weak point · '+g.weak);
    }
    if (code==='KeyE' && !s.modWait && powered(s,'Shields')) {
      s.modulation=c.modTime;
      s.modWait=c.modCooldown;
    }
  }
}

function changeMode(s,mode) {
  // Convert charge back to seconds first, so switching to Alpha cannot bypass its wind-up.
  const duration=m=>m==='Alpha'?c.alphaTime:1;
  s.charge=Math.min(1,s.charge*duration(s.mode)/duration(mode));
  s.mode=mode;
}
function decide(g,s,foe) {
  const pick = list=>list[Math.floor(g.random()*list.length)];
  target(s,pick(['Weapons','Shields','Reactor','Engines','Reactor','Life Support']));
  s.stance=pick(['Close','Evasive','Hold range','Protect side']);
  changeMode(s,pick(foe.shield>foe.maxShield*c.volleyAt?modes.slice(0,2):modes));
  const priority=s.shield<s.maxShield*c.volleyAt && s.power.demand[0]>=c.aiWeapons ? 1 : 0;
  if(s.power.demand[priority]<c.aiWeapons) prioritize(s,priority);
  if (foe.shield<foe.maxShield*c.volleyAt || !online(foe,'Weapons')) launch(g,s);
}

export function hit(g,defender,key,damage,disable=false) {
  defender.quiet=0;
  if (defender===g.home) {
    g.lastHit=g.time;
    g.hitFrom=defender.shield>=damage?{x:0,z:-59}:points[key];
  }
  const efficiency = defender.modulation>0 ? c.modAbsorb : 1;
  const absorbed = Math.min(defender.shield,damage*efficiency);
  defender.shield-=absorbed;
  const through = Math.max(0,damage-absorbed/efficiency);
  if (through<1e-6) return;
  const part=defender.parts[key];
  const protection = defender.stance==='Protect side' ? c.protect : 1;
  part.hp = Math.max(0,part.hp-through*c.systemShare*protection*(disable?c.disableShare:1));
  if(defender===g.home || through>=part.max*config.damage.hazardThreshold || !part.hp) fault(g,defender,key);
  defender.hull = Math.max(0,defender.hull-through);
  if (!part.hp) {
    part.offline=true;
    if (key==='Shields') defender.shield=0;
  }
}

function fire(g,s,foe) {
  const close = s.stance==='Close' || foe.stance==='Close';
  const dodge = powered(foe,'Engines') ? c.dodge*output(foe,2)+(foe.stance==='Evasive'?c.evade:0)+(foe.turn?c.turnDodge:0) : 0;
  const accuracy = c.accuracy + s.lock*c.lockAccuracy + (close?c.closeAccuracy:0)
    - (s.stance==='Evasive'?c.evadePenalty:0);
  const miss = g.random()>=clamp(accuracy-dodge);
  g.shots.push({from:s,miss,left:c.beamTime});
  if (miss) return;
  const power = s.mode==='Alpha'?c.alphaDamage:s.mode==='Disabling'?c.disableDamage:1;
  const weak = s===g.home && s.scanned && s.target===g.weak ? c.weakBonus : 1;
  hit(g,foe,s.target,c.damage*s.damage*power*weak*(close?c.closeBonus:1),s.mode==='Disabling');
}

function output(s,i) {
  const boost=multiplier(s,circuits[i]);
  const ratio=powered(s,circuits[i])/config.power.baseline[i]/boost;
  return boost*(ratio>1 ? 1+(ratio-1)*c.highDraw : ratio);
}
export function nearCore(deck) {
  return !deck.exterior && range(deck.bodies[deck.active],fixtures.find(f=>f.type==='core'))<config.reach+1;
}
export function powerOrder(g,code) {
  const {deck,home:s}=g, p=s.power;
  if (deck.transfer || ![0,2].includes(deck.active)) return;
  if (code==='KeyP') g.panel=!g.panel;
  if (deck.active===2 && code==='KeyZ' && !p.vent && nearCore(deck)) p.vent=config.power.ventTime;
  if (!g.panel && !atConsole(deck,2)) return;
  if (code==='ArrowUp') p.selected=(p.selected+3)%4;
  if (code==='ArrowDown') p.selected=(p.selected+1)%4;
  if (code==='ArrowRight') adjust(s,p.selected,1);
  if (code==='ArrowLeft') adjust(s,p.selected,-1);
  if (code==='KeyB') prioritize(s,p.selected);
  if(atConsole(deck,2)) {
    const key=circuits[p.selected];
    if(code==='KeyU') p.bypass=p.bypass===key?null:key;
    if(code==='KeyO' && !p.vent && !s.parts.Reactor.offline) p.coreBoost=!p.coreBoost;
  }
  if (code==='KeyX' && deck.active===2) overclock(s);
}

function tickShip(g,s,foe,dt) {
  if (s===g.home && (g.deck.active!==2 || !nearCore(g.deck))) s.power.vent=0;
  const failed=updatePlant(s,dt,g.random);
  if (failed) {
    fault(g,s,failed,s.power.heat>=config.power.critical?'Fire':'Conduit');
    if(s===g.home) tell(g,'Alarm · '+failed);
  }
  if (s.parts.Shields.offline) s.shield=0;
  for (const key of ['tube','turn','turnWait','modulation','modWait','scanned']) s[key]=Math.max(0,s[key]-dt);
  s.stolen=s===g.enemy && s.siphon>0?config.terminal.stolen:0;
  s.received=s===g.home && s.siphon>0?config.terminal.stolen:0;
  const manual = s===g.home && atConsole(g.deck,1);
  const tactical=s===g.enemy || g.deck.bodies[1].hp ? 1 : config.boarding.fallback;
  s.lock=clamp(s.lock+dt*(manual?c.lockBoost:c.lockRate)*tactical);
  s.quiet+=dt;
  if (s.quiet>c.shieldDelay && powered(s,'Shields')) s.shield=clamp(s.shield+c.shieldRate*dt*output(s,1),s.maxShield);
  if (s.stance==='Retreat' && powered(s,'Engines')) s.escape=clamp(s.escape+dt*output(s,2)/c.escapeTime);
  else if (s.stance!=='Retreat') s.escape=0;
  if (powered(s,'Weapons')) s.charge+=output(s,0)*dt/(c.interval*(s.mode==='Alpha'?c.alphaTime:1));
  if (s.charge>=1 && powered(s,'Weapons')) {
    s.charge-=1;
    fire(g,s,foe);
    if(s.primed>0) {
      s.primed=0;
      s.outage=config.terminal.outage;
      fault(g,s,'Weapons','Fire');
      tell(g,'Enemy weapons overheated');
    }
  }
}

function step(g,dt,keys) {
  const {home,enemy,deck}=g;
  g.time+=dt;
  if(!g.terminal.open) advance(deck,dt,keys);
  terminalTick(g,dt,keys);
  if ((g.decision-=dt)<=0) {
    decide(g,enemy,home);
    if(g.autoplay && !deck.transfer && atConsole(deck,0)) decide(g,home,enemy);
    g.decision=c.decision;
  }
  // The enemy can anticipate a charged volley, but cannot evade a torpedo.
  if(enemy.shield>=enemy.maxShield*c.volleyAt && !enemy.modWait && home.charge>=c.enemyModAt && powered(enemy,'Shields')) {
    enemy.modulation=c.modTime;
    enemy.modWait=c.modCooldown;
  } else if(enemy.shield<enemy.maxShield*c.volleyAt && !enemy.turnWait && home.charge>=c.enemyTurnAt && powered(enemy,'Engines')) {
    enemy.turn=c.turn;
    enemy.turnWait=c.turnCooldown;
  }
  for (const shot of g.shots) {
    shot.left-=dt;
    if (!shot.torpedo || shot.left>0) continue;
    const defender=shot.from===home?enemy:home;
    if (powered(defender,'Weapons') && g.random()<c.intercept) {
      tell(g,defender===home?'Point defense · torpedo destroyed':'Enemy intercepted torpedo');
    } else {
      hit(g,defender,shot.system,c.torpedoDamage*shot.from.damage);
      tell(g,defender===home?'Torpedo impact':'Torpedo hit · '+shot.system);
    }
  }
  g.shots=g.shots.filter(shot=>shot.left>0);
  boardTick(g,dt,keys);
  damageControl(g,dt,keys);
  casualties(g);
  if(g.result) return;
  tickShip(g,home,enemy,dt);
  tickShip(g,enemy,home,dt);
  if (!home.hull) g.result='Hull destroyed';
  else if (!enemy.hull || !enemy.parts.Reactor.hp) g.result='Victory';
  else if (home.escape>=1) g.result='Escaped';
}

const idle = new Set();
export function tick(g,seconds,keys=idle) {
  if (g.deck.paused) return;
  for (let left=seconds;left>1e-8 && !g.result;left-=config.step) step(g,Math.min(config.step,left),keys);
}

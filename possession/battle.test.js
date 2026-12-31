import test from 'node:test';
import assert from 'node:assert/strict';
import {config} from './config.js';
import {createGame,hit,launch,order,tick} from './battle.js';

test('a stationary duel resolves with no pilot input',()=>{
  const g=createGame({random:()=>0.45});
  tick(g,600);
  assert.ok(g.result);
  assert.ok(g.time>30);
});
test('shields absorb first, damage passes through, reactor loss ends the duel',()=>{
  const g=createGame();
  hit(g,g.enemy,'Weapons',40);
  assert.equal(g.enemy.hull,g.enemy.maxHull);
  g.enemy.shield=0;
  hit(g,g.enemy,'Reactor',g.enemy.parts.Reactor.max/config.battle.systemShare+1);
  tick(g,0.05);
  assert.equal(g.result,'Victory');
});
test('point defense needs weapons at impact',()=>{
  for (const disabled of [true,false]) {
    const g=createGame({random:()=>0});
    if (disabled) Object.assign(g.enemy.parts.Weapons,{hp:0,offline:true});
    g.home.charge=0;
    launch(g,g.home);
    assert.equal(g.enemy.shield,g.enemy.maxShield);
    tick(g,config.battle.travel+0.05);
    assert.equal(g.home.torpedoes,config.battle.torpedoes-1);
    assert.equal(g.enemy.shield<g.enemy.maxShield,disabled);
  }
});
test('captain can escape from the original position',()=>{
  const g=createGame({random:()=>0.95});
  for(let i=0;i<4;i++) order(g,'KeyQ');
  tick(g,config.battle.escapeTime+1);
  assert.equal(g.result,'Escaped');
});

import {adjust,capacity,effective,powered,overclock} from './power.js';
import {powerOrder} from './battle.js';
test('spooling, losing capacity, overclocking and venting',()=>{
  const g=createGame(),s=g.home;
  adjust(s,0,1);
  assert.equal(powered(s,'Weapons'),3);
  tick(g,2);
  assert.equal(powered(s,'Weapons'),4);
  assert.ok(s.power.heat>0);
  overclock(s);
  assert.equal(powered(s,'Weapons'),6);
  s.parts.Reactor.hp/=2;
  assert.ok(effective(s).reduce((a,b)=>a+b)<=capacity(s)-1);
  g.deck.active=2;
  Object.assign(g.deck.bodies[2],{x:1,z:12});
  powerOrder(g,'KeyZ');
  assert.equal(powered(s,'Weapons'),0);
  tick(g,1);
  assert.equal(s.power.heat,0);
});

import {fault,damageControl,points} from './damage.js';
import {route} from './navigation.js';
test('engineer can route between all service points',()=>{
  for (const a of Object.values(points)) for(const b of Object.values(points)) assert.ok(route(a,b).length);
});
test('AI reaches a remote fault and repairs it',()=>{
  const g=createGame();
  fault(g,g.home,'Shields','Conduit');
  assert.equal(powered(g.home,'Shields'),0);
  for(let i=0;i<600;i++) damageControl(g,0.05,new Set());
  assert.equal(powered(g.home,'Shields'),3);
});
test('fire spreads, a local jury-rig restores service, and a breach drains oxygen',()=>{
  const g=createGame({random:()=>0});
  const p=g.home.parts.Weapons;
  Object.assign(p,{offline:true,hp:0});
  fault(g,g.home,'Weapons','Fire');
  fault(g,g.home,'Shields','Breach');
  g.deck.active=2;
  g.deck.bodies[3].busy=true;
  for(let i=0;i<config.damage.spread*20+2;i++) damageControl(g,0.05,new Set());
  assert.ok(g.rooms.Corridor.fire && g.rooms.Bridge.oxygen<0.1);
  g.deck.active=3;
  for(let i=0;i<48;i++) damageControl(g,0.05,new Set(['KeyJ']));
  assert.equal(p.fault,'Fire');
  g.deck.active=2;
  Object.assign(g.deck.bodies[2],points.Weapons,{carried:'Extinguisher'});
  for(let i=0;i<48;i++) damageControl(g,0.05,new Set(['KeyJ']));
  assert.ok(p.jury && !p.offline && p.hp===p.max*config.damage.partial);
});

import {command,completion,terminalTick} from './terminal.js';
test('terminal rejects unapproved uploads, supports abbreviations and transfers to AI',()=>{
  const g=createGame();
  g.deck.active=1;
  g.home.lock=1;
  assert.equal(completion('scan w'),'scan weapons');
  assert.ok(command(g,'sc w'));
  assert.equal(command(g,'inj over w'),false);
  assert.ok(command(g,'spo auth') && command(g,'inj over w'));
  terminalTick(g,1,new Set());
  assert.equal(g.terminal.upload.progress,0);
  g.deck.active=0;
  tick(g,config.terminal.aiCommand*2+0.1);
  assert.ok(g.enemy.primed || g.enemy.outage);
});
test('siphon diverts power, full trace triggers an infection that can be purged',()=>{
  const g=createGame();
  g.deck.active=1;
  g.terminal.open=true;
  g.home.lock=1;
  for(const text of ['scan reactor','spoof auth','inject siphon reactor']) assert.ok(command(g,text));
  tick(g,5.2);
  assert.ok(command(g,'exec --delay 2'));
  tick(g,3);
  assert.equal(powered(g.home,'Shields'),5);
  assert.equal(capacity(g.enemy),config.power.output-2);
  for(let i=0;i<8;i++) command(g,'typo');
  assert.ok(g.terminal.counter);
  assert.ok(command(g,'purge '+g.terminal.counter.id));
  assert.equal(g.terminal.counter,null);
});

import {board,casualties,rifleOrder,rack} from './boarding.js';
import {possess} from './deck.js';
test('one boarding party, hitscan respects walls, cooldown and reload',()=>{
  const g=createGame({random:()=>0.5});
  board(g);
  board(g);
  assert.equal(g.boarders.length,3);
  const b=g.deck.bodies[0];
  Object.assign(b,rack,{yaw:0});
  assert.ok(rifleOrder(g,'KeyE'));
  Object.assign(b,{x:0,z:6});
  const foe=g.boarders[0];
  Object.assign(foe,{x:0,z:3});
  rifleOrder(g,'Shoot');
  assert.equal(foe.hp,config.boarding.hp);
  Object.assign(b,{z:4});
  b.cool=0;
  rifleOrder(g,'Shoot');
  rifleOrder(g,'Shoot');
  assert.equal(foe.hp,config.boarding.hp-config.boarding.damage);
  rifleOrder(g,'KeyL');
  tick(g,2);
  assert.equal(b.ammo,config.boarding.magazine);
});
test('loss transfers control, blocks dead crew, ends on last death',()=>{
  const g=createGame();
  g.deck.bodies[0].hp=0;
  casualties(g);
  assert.equal(g.deck.active,1);
  possess(g.deck,0);
  assert.equal(g.deck.transfer,null);
  for(const b of g.deck.bodies) b.hp=0;
  casualties(g);
  assert.equal(g.result,'Crew lost');
});
test('Security vents the airlock, including its occupants',()=>{
  const g=createGame();
  g.boarded=true;
  g.boarders.push({hp:50,x:1,z:3,wait:1});
  g.deck.active=3;
  order(g,'KeyE');
  tick(g,0.5);
  assert.equal(g.boarders.length,0);
  assert.equal(g.rooms.Airlock.oxygen,0);
});

test('Security can escort a wounded crewmate, then release them to their station',()=>{
  const g=createGame(),deck=g.deck;
  deck.active=3;
  Object.assign(deck.bodies[0],{x:0.5,z:-1.7,hp:24});
  tick(g,0.5,new Set(['KeyF','KeyD']));
  assert.equal(g.patient,deck.bodies[0]);
  assert.ok(g.patient.hp>30);
  assert.ok(g.patient.z> -1);
  tick(g,0.1);
  assert.equal(g.patient,null);
});

test('a power cut, a vent and a weapons hit interrupt automatic fire',()=>{
  for(const reason of ['Conduit','Vent','Offline']) {
    const g=createGame();
    g.home.charge=1;
    if(reason==='Conduit') fault(g,g.home,'Weapons','Conduit');
    if(reason==='Offline') g.home.parts.Weapons.offline=true;
    if(reason==='Vent') {
      g.deck.active=2;
      Object.assign(g.deck.bodies[2],points.Reactor);
      powerOrder(g,'KeyZ');
    }
    tick(g,0.1);
    assert.equal(g.shots.length,0);
  }
});

test('Engineer can physically purge an infection and a delayed upload can be purged by the enemy',()=>{
  const g=createGame();
  g.deck.active=2;
  g.terminal.counter={id:'Reactor',left:10,reset:0};
  g.terminal.pending={payload:'siphon',left:config.terminal.maxDelay};
  Object.assign(g.deck.bodies[2],points.Reactor);
  tick(g,config.terminal.resetTime+0.1,new Set(['KeyC']));
  assert.equal(g.terminal.counter,null);
  tick(g,config.terminal.enemyPurge);
  assert.equal(g.terminal.pending,null);
  assert.ok(!g.home.siphon);
});

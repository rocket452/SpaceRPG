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
  hit(g,g.enemy,'Reactor',700);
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

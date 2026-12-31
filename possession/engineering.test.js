import {test} from 'node:test';
import assert from 'node:assert/strict';
import {config} from './config.js';
import {createGame,hit} from './battle.js';
import {damageControl,fault,problems} from './damage.js';
import {cables,points,engineer,interaction,panelOptions} from './engineering.js';
import {advance,roomAt} from './deck.js';
import {clear,route} from './navigation.js';
import {powered,capacity} from './power.js';

const c=config.engineering;
function setup(id,type) {
  const g=createGame({random:()=>0});
  g.deck.active=2;
  if(id) fault(g,g.home,id,type);
  return g;
}
const move=(g,p)=>Object.assign(engineer(g),{x:p.x,z:p.z});
function hold(g,letter='',time=config.step) {
  const keys=new Set(letter?['Key'+letter]:[]);
  for(let i=0;i<Math.ceil(time/config.step);i++) damageControl(g,config.step,keys);
}

test('every exposed hit creates one local failure, a shield hit creates none',()=>{
  for(const [i,type] of ['Conduit','Component','Fire','Coolant leak'].entries()) {
    const g=createGame({random:()=>i/4+0.05});
    hit(g,g.home,'Weapons',1);
    assert.equal(problems(g).length,0);
    hit(g,g.home,'Weapons',g.home.shield+1);
    hit(g,g.home,'Weapons',2);
    assert.equal(problems(g).length,1);
    assert.equal(g.home.parts.Weapons.fault,type);
    assert.ok(g.home.parts.Weapons.hp<g.home.parts.Weapons.max);
    assert.deepEqual(g.engineering.alarms,[type]);
  }
});
test('each feed follows the deck through reachable corridor joints',()=>{
  for(const [id,{line,joints}] of Object.entries(cables)) {
    for(const joint of joints) {
      assert.equal(roomAt(joint),'Corridor');
      assert.ok(route(c.storage,joint).length,id);
      assert.ok(route(joint,points[id]).length,id);
    }
    for(let i=1;i<line.length;i++) assert.ok(clear(line[i-1],line[i]),id+' segment '+i);
  }
});
test('inspection unlocks a slower panel reroute, a later splice removes its output penalty',()=>{
  const g=setup('Weapons','Conduit'),p=g.home.parts.Weapons;
  assert.equal(powered(g.home,'Weapons'),0);
  assert.deepEqual(panelOptions(g),[]);
  move(g,p.breakPoint);
  hold(g);
  assert.deepEqual(panelOptions(g),['Weapons']);
  move(g,config.crew[2]);
  hold(g,'R',c.spliceTime+1);
  assert.equal(powered(g.home,'Weapons'),0);
  hold(g,'R',c.rerouteTime);
  assert.equal(powered(g.home,'Weapons'),3*c.rerouteEfficiency);
  move(g,p.breakPoint);
  hold(g,'R',5);
  assert.equal(powered(g.home,'Weapons'),3);
  assert.equal(problems(g).length,0);
});
test('a patch restores 60 percent and fails under stress, a proper splice is permanent',()=>{
  const g=setup('Weapons','Conduit'),p=g.home.parts.Weapons;
  move(g,p.breakPoint);
  hold(g,'J',2);
  assert.equal(p.hp,p.max*config.damage.partial);
  assert.equal(powered(g.home,'Weapons'),3*config.damage.partial);
  g.home.power.heat=config.power.warn;
  hold(g);
  assert.equal(powered(g.home,'Weapons'),0);
  move(g,p.breakPoint);
  hold(g,'R',4);
  assert.equal(powered(g.home,'Weapons'),3);
  assert.equal(p.hp,p.max);
});
test('component extraction, exchange and install conserve the single carried item',()=>{
  const g=setup('Shields','Component'),p=g.home.parts.Shields,b=engineer(g);
  move(g,points.Shields);
  hold(g,'R',6);
  assert.equal(powered(g.home,'Shields'),0);
  hold(g,'F',2);
  assert.equal(b.carried,'Burnt');
  assert.ok(p.empty);
  move(g,c.storage);
  hold(g,'F');
  assert.equal(b.carried,'Spare');
  assert.equal(g.engineering.stock,c.spares-1);
  hold(g,'T');
  assert.equal(b.carried,'Extinguisher');
  assert.equal(g.engineering.stock,c.spares);
  hold(g,'F');
  move(g,points.Shields);
  hold(g,'R',5);
  assert.equal(b.carried,null);
  assert.ok(!p.empty && !p.offline);
  assert.equal(g.engineering.stock,c.spares-1);
});
test('a donor stays offline after its part is installed elsewhere',()=>{
  const g=setup('Weapons','Component');
  g.engineering.stock=0;
  move(g,points.Weapons);
  hold(g,'F',2);
  move(g,c.storage);
  hold(g,'G');
  move(g,points.Engines);
  assert.equal(interaction(g,problems(g)).action,'Salvage');
  hold(g,'F',3);
  assert.equal(powered(g.home,'Engines'),0);
  move(g,points.Weapons);
  hold(g,'R',5);
  assert.equal(powered(g.home,'Weapons'),3);
  g.deck.active=0;
  hold(g,'',30);
  assert.equal(powered(g.home,'Engines'),0);
  assert.equal(g.engineering.stock,0);
});
test('a carried extinguisher slows only its carrier and is needed for a fire',()=>{
  const g=setup('Reactor','Fire'),b=engineer(g);
  move(g,points.Reactor);
  hold(g,'J',2);
  assert.equal(g.home.parts.Reactor.fault,'Fire');
  assert.ok(b.hp<config.damage.crewHP);
  move(g,c.storage);
  hold(g,'T');
  const start=b.z;
  advance(g.deck,0.1,new Set(['KeyW']));
  assert.ok(Math.abs(b.z-start-config.walk*0.1*c.carrySpeed)<1e-6);
  move(g,points.Reactor);
  hold(g,'R',5);
  assert.equal(g.rooms.Engineering.fire,0);
  assert.equal(capacity(g.home),config.power.output);
});
test('AI fetches supplies and completes proper work without duplicating spares',()=>{
  for(const type of ['Conduit','Fire','Component']) {
    const g=setup('Shields',type);
    g.deck.active=0;
    hold(g,'',58);
    assert.equal(problems(g).length,0,type);
    assert.equal(g.engineering.stock,c.spares-Number(type==='Component'));
    assert.ok(!g.home.parts.Shields.jury);
    assert.ok(!engineer(g).carried);
  }
});

test('rerouting requires an inspected joint, physical panel and uninterrupted hold',()=>{
  const g=setup('Shields','Conduit');
  const p=g.home.parts.Shields;
  hold(g,'R',12);
  assert.equal(powered(g.home,'Shields'),0);
  move(g,p.breakPoint);
  hold(g);
  move(g,config.crew[2]);
  hold(g,'R',6);
  g.deck.exterior=true;
  hold(g);
  g.deck.exterior=false;
  hold(g,'R',6);
  assert.equal(powered(g.home,'Shields'),0);
  hold(g,'J',4);
  assert.ok(Math.abs(powered(g.home,'Shields')-3*c.rerouteEfficiency*config.damage.partial)<1e-8);
  assert.ok(p.jury && p.rerouted);
});

test('AI takes over an empty socket without consuming a second spare',()=>{
  const g=setup('Engines','Component');
  move(g,points.Engines);
  hold(g,'F',2);
  move(g,c.storage);
  hold(g,'F');
  move(g,points.Engines);
  hold(g,'R',2);
  g.deck.active=0;
  hold(g,'',14);
  const p=g.home.parts.Engines;
  assert.equal(p.hp,p.max);
  assert.ok(!p.offline && !p.jury && !engineer(g).carried);
  assert.equal(g.engineering.stock,c.spares-1);
});

test('a break in the reactor feed removes usable power until spliced',()=>{
  const g=setup('Reactor','Conduit');
  assert.equal(capacity(g.home),config.power.reserved);
  move(g,g.home.parts.Reactor.breakPoint);
  hold(g,'R',4);
  assert.equal(capacity(g.home),config.power.output);
});

test('non-engineers cannot collect or use Engineering tools',()=>{
  const g=setup('Engines','Component');
  for(const i of [0,1,3]) {
    g.deck.active=i;
    Object.assign(g.deck.bodies[i],c.storage);
    for(const key of ['T','F','G']) hold(g,key);
    assert.ok(!g.deck.bodies[i].carried);
    assert.equal(g.engineering.stock,c.spares);
  }
});

test('leaks fill rooms, stop cooking when unpowered and require isolation before repair',()=>{
  const g=setup('Weapons','Coolant leak'),p=g.home.parts.Weapons;
  move(g,points.Weapons);
  hold(g,'R',12);
  assert.equal(g.rooms.Armory.steam,1);
  assert.ok(p.hp<p.max && !p.closed);
  const hp=p.hp;
  g.home.power.supply[0]=0;
  hold(g,'',3);
  assert.equal(p.hp,hp);
  move(g,c.valves.Weapons);
  hold(g,'F',2);
  assert.ok(p.closed && p.offline);
  move(g,points.Weapons);
  hold(g,'R',5);
  assert.equal(g.rooms.Armory.steam,0);
  assert.equal(p.fault,null);
  assert.equal(p.hp,p.max);
});

test('AI can reach and isolate every valve before doing a proper repair',()=>{
  for(const [id,valve] of Object.entries(c.valves)) {
    assert.equal(roomAt(valve),roomAt(points[id]));
    assert.ok(route(c.storage,valve).length,id);
    const g=setup(id,'Coolant leak');
    g.deck.active=0;
    hold(g,'',45);
    assert.equal(g.home.parts[id].fault,null,id);
  }
});

import {powerOrder} from './battle.js';
import {updatePlant} from './power.js';
test('panel toggles are Engineer-only and a bypass can blow the selected feed',()=>{
  const g=setup(),s=g.home;
  g.deck.active=0;
  powerOrder(g,'KeyU');
  powerOrder(g,'KeyO');
  assert.equal(powered(s,'Weapons'),3);
  assert.equal(capacity(s),config.power.output);
  g.deck.active=2;
  powerOrder(g,'KeyU');
  assert.equal(powered(s,'Weapons'),3*c.bypass);
  hold(g);
  assert.equal(s.parts.Weapons.fault,'Conduit');
  assert.equal(s.power.bypass,null);
});
test('excess load starts a local fire that burns through a nearby feed',()=>{
  const g=setup(),s=g.home;
  s.power.supply[0]=5;
  hold(g,'',14);
  assert.equal(s.parts.Weapons.fault,'Fire');
  assert.ok(cables.Weapons.joints.includes(s.parts.Weapons.breakPoint));
  assert.equal(problems(g).length,1);
  hold(g,'',c.burnThrough);
  assert.equal(s.parts.Shields.fault,'Conduit');
  assert.equal(powered(s,'Shields'),0);
});
test('reactor boost increases available pips, overheating permanently costs HP until repaired',()=>{
  const g=setup(),s=g.home;
  powerOrder(g,'KeyO');
  assert.equal(capacity(s),Math.round(config.power.output*c.coreBoost));
  updatePlant(s,1,g.random);
  assert.ok(s.power.heat>0);
  s.power.heat=config.power.critical;
  hold(g,'',5);
  assert.ok(s.parts.Reactor.hp<s.parts.Reactor.max);
  powerOrder(g,'KeyO');
  assert.ok(capacity(s)<config.power.output);
});

import {buildAction,prioritize,routeGrid,targetCell,key,world} from "./grid.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,hit,tick} from './battle.js';
import {engineeringTick,allocation,free,toggle,limit,strike,use,focus} from './engineering.js';
import {core,storage,hardware,machineWidth} from './layout.js';
import {route} from './navigation.js';
import {powered} from './power.js';
import {config} from './config.js';

function setup(){
  const g=createGame({random:()=>0});
  g.deck.active=2;
  return g;
}
function face(g,d){
  const b=g.deck.bodies[2];
  Object.assign(b,d.access);
  b.yaw=Math.atan2(d.x-b.x,b.z-d.z);
  assert.equal(focus(g),d);
}
test('every receiver and conduit is accessible and individually selectable',()=>{
  const g=setup();
  for(const d of [core,storage,...g.home.net.devices]) {
    assert.ok(route(config.crew[2],d.access).length,JSON.stringify(d));
    face(g,d);
  }
});
test('core draws are conserved through priority changes and overclock',()=>{
  const n=setup().home.net,r=n.reactor;
  assert.deepEqual(Object.values(n.feeds).map(allocation),config.laser.initial);
  const waiting=r.sources[limit(n)],last=r.sources[limit(n)-1];
  assert.ok(!r.flow.has(waiting));
  prioritize(r,waiting);
  assert.ok(r.flow.has(waiting) && !r.flow.has(last));
  assert.equal(free(n),0);
  toggle(n,core);
  assert.equal(r.routes.length,12);
  assert.ok(r.flow.has(last));
  toggle(n,core);
  assert.equal(r.routes.length,10);
  assert.ok(!r.flow.has(last));
  prioritize(r,waiting);
  assert.ok(!r.flow.has(waiting) && r.flow.has(last));
});

function redirectIntoCore(n,id) {
  for(const wall of n.feeds[id].walls) {
    const source=wall.path[0]?.from;
    if(source) source.dir=Math.abs(source.col)===2?(source.col<0?1:3):0;
  }
  routeGrid(n.reactor);
}
test('damage multiplies across both stages and zero allocation is dark',()=>{
  const g=setup(),f=g.home.net.feeds.Weapons;
  const watts=()=>powered(g.home,'Weapons');
  f.walls[0].cracked=true;
  assert.equal(watts(),2.5);
  f.pillars[0].cracked=true;
  assert.equal(watts(),2.5*0.875);
  f.pillars[1].skew=true;
  assert.equal(watts(),2.5*0.625);
  for(const d of f.pillars) d.blocks=0;
  assert.equal(watts(),0);
  f.pillars[0].blocks=2;
  redirectIntoCore(g.home.net,'Weapons');
  assert.equal(allocation(f),0);
  assert.equal(watts(),0);
});
test('broken receivers keep their incoming beam and automatically recover on repair',()=>{
  const g=setup(),n=g.home.net;
  hit(g,g.home,'Weapons',1);
  assert.ok(!n.devices[0].cracked);
  g.home.shield=0;
  hit(g,g.home,'Weapons',10);
  assert.ok(n.devices[0].cracked);
  strike(g,'Weapons');
  assert.equal(free(n),0);
  assert.equal(allocation(n.feeds.Weapons),2);
  assert.ok(n.devices[0].path.length);
  face(g,n.devices[0]);
  engineeringTick(g,3,new Set(['KeyE']));
  assert.equal(allocation(n.feeds.Weapons),3);
  assert.equal(free(n),0);
});
test('two storage trips restore a destroyed pillar with immediate half share',()=>{
  const g=setup(),p=g.home.net.feeds.Shields.pillars[0];
  p.blocks=0;
  for(const count of [1,2]){
    face(g,storage);
    use(g);
    face(g,p);
    use(g);
    use(g);
    assert.equal(p.blocks,count);
    assert.equal(powered(g.home,'Shields'),3*(3+count/2)/4);
  }
});
test('heat damages receivers and AI rebuilds without reallocating',()=>{
  const g=setup(),n=g.home.net;
  toggle(n,core);
  engineeringTick(g,30,new Set());
  assert.ok(n.devices[0].cracked);
  toggle(n,core);
  g.deck.active=0;
  const pillar=n.feeds.Sensors.pillars[0];
  pillar.blocks=0;
  for(let i=0;i<800;i++) engineeringTick(g,0.05,new Set());
  assert.equal(pillar.blocks,2);
  assert.ok(!n.devices[0].cracked);
  assert.equal(free(n),0);
});
test('sensor output controls lock acquisition',()=>{
  const g=setup();
  redirectIntoCore(g.home.net,'Sensors');
  tick(g,1);
  assert.equal(g.home.lock,0);
});


test('editing a live relay disconnects and restores one quarter of Weapons',()=>{
  const g=setup(), feed=g.home.net.feeds.Weapons;
  const b=g.deck.bodies[2];
  Object.assign(b,{x:-9.1,z:5.8,yaw:0.524,pitch:-0.29});
  g.build=true;
  assert.equal(targetCell(g).id,'3,0');
  assert.equal(powered(g.home,'Weapons'),3);
  buildAction(g,'rotate');
  assert.equal(powered(g.home,'Weapons'),2.25);
  buildAction(g,'remove');
  assert.equal(feed.relays.size,7);
  b.pitch=-0.475;
  assert.equal(targetCell(g).id,'3,0');
  for(let i=0;i<3;i++) buildAction(g,'rotate');
  buildAction(g,'place');
  assert.equal(feed.relays.size,8);
  assert.equal(powered(g.home,'Weapons'),3);
  g.deck.active=0;
  buildAction(g,'remove');
  assert.equal(feed.relays.size,8);
});

test('a relay loop terminates without generating power and can be redirected',()=>{
  const g=setup(),feed=g.home.net.feeds.Weapons;
  const relay={col:2,row:0,dir:1};
  feed.relays.set('2,0',relay);
  routeGrid(feed);
  assert.equal(powered(g.home,'Weapons'),2.25);
  relay.dir=3;
  routeGrid(feed);
  assert.equal(powered(g.home,'Weapons'),3);
  assert.equal(setup().home.net.feeds.Weapons.relays.size,8);
});

test('all power lanes start at lasers and follow one axis',()=>{
  const g=setup();
  for(const feed of Object.values(g.home.net.feeds)) {
    for(const wall of feed.walls) {
      if(!wall.path.length) continue;
      const first=wall.path[0].from;
      assert.equal(Math.max(0,Math.abs(first.col)-1)+Math.max(0,Math.abs(first.row)-1),1);
      for(const {from,to} of wall.path) {
        const a=world(core,from.col,from.row);
        assert.equal(from.layer,first.layer);
        assert.notEqual(Math.abs(a.x-to.x)<1e-6,Math.abs(a.z-to.z)<1e-6);
      }
    }
    for(const p of feed.pillars) {
      assert.ok(p.connected);
      const first=p.path[0].from;
      assert.equal(Math.abs(first.col-p.col)+Math.abs(first.row-p.row)+Math.max(0,first.layer-1),1);
      for(const {from,to} of p.path) {
        assert.equal(feed.relays.get(key(from.col,from.row,from.layer)),from);
        const a=world(feed.bay,from.col,from.row);
        assert.notEqual(a.x===to.x,a.z===to.z);
      }
    }
  }
});

test('a conduit needs contact and two adjacent lasers cannot double its power',()=>{
  const g=setup(),feed=g.home.net.feeds.Weapons;
  const watts=()=>powered(g.home,'Weapons');
  feed.relays.set('-3,-2',{col:-3,row:-2,dir:2});
  routeGrid(feed);
  assert.equal(watts(),3);
  feed.relays.delete('-2,-3');
  routeGrid(feed);
  assert.equal(watts(),3);
  feed.relays.delete('-3,-2');
  feed.relays.set('-1,-3',{col:-1,row:-3,dir:1});
  routeGrid(feed);
  assert.equal(watts(),2.25);
});

test('shield generator occupies nine cells and receives off-centre shots',()=>{
  const g=setup(),feed=g.home.net.feeds.Shields;
  assert.equal(machineWidth(feed.bay),3*config.grid.pitch-0.04);
  for(const p of feed.pillars) {
    const {x,z}=p.path.at(-1).to;
    assert.ok(Math.abs(Math.abs(x-feed.bay.x)-config.grid.pitch)<1e-6);
    assert.ok(Math.abs(Math.abs(z-feed.bay.z)-config.grid.pitch)<1e-6);
  }
  g.build=true;
  Object.assign(g.deck.bodies[2],{x:feed.bay.x-2.1,z:4.98,yaw:Math.PI/2,pitch:-0.75});
  assert.equal(targetCell(g),undefined);
});

test('diagonal contact and mismatched beam heights leave a relay dark',()=>{
  const g=setup(),feed=g.home.net.feeds.Shields;
  feed.relays.clear();
  feed.supports.clear();
  feed.supports.set(key(-4,-3),{col:-4,row:-3,layer:0,support:true});
  const add=(col,row,layer,dir)=>feed.relays.set(key(col,row,layer),{col,row,layer,dir});
  add(-4,-2,0,1);
  add(0,-2,0,2);
  routeGrid(feed);
  assert.equal(powered(g.home,'Shields'),0);
  add(-4,-3,1,2);
  routeGrid(feed);
  assert.equal(powered(g.home,'Shields'),0);
  add(-4,-2,1,1);
  add(0,-2,1,2);
  routeGrid(feed);
  assert.equal(powered(g.home,'Shields'),0.75);
  feed.relays.delete(key(-4,-3,1));
  routeGrid(feed);
  assert.equal(powered(g.home,'Shields'),0);
});

test('three distinct elevations reach shield and core without creating power',()=>{
  const g=setup(),n=g.home.net,feed=n.feeds.Shields;
  for(let layer=0;layer<3;layer++) {
    feed.relays.clear();
    feed.supports.clear();
    const col=layer===2?-5:-4;
    for(let i=0;i<layer;i++) {
      if(layer!==2) feed.supports.set(key(col,-3,i),{col,row:-3,layer:i,support:true});
      feed.supports.set(key(0,-3,i),{col:0,row:-3,layer:i,support:true});
    }
    feed.relays.set(key(col,-3,layer),{col,row:-3,layer,dir:1});
    feed.relays.set(key(0,-3,layer),{col:0,row:-3,layer,dir:2});
    routeGrid(feed);
    assert.equal(powered(g.home,'Shields'),0.75);
    n.reactor.relays.set(key(0,-2,layer),{col:0,row:-2,layer,dir:2});
    routeGrid(n.reactor);
    prioritize(n.reactor,n.reactor.relays.get(key(0,-2,layer)));
    assert.equal(n.reactor.routes.filter(r=>r.connected).length,layer+1);
    assert.equal(free(n),0);
  }
});

test('removing reactor contact cuts the route to an allocated receiver',()=>{
  const g=setup(),n=g.home.net;
  const first=n.feeds.Weapons.walls[0].path[0].from;
  const waiting=n.reactor.sources[limit(n)];
  n.reactor.relays.delete(key(first.col,first.row,first.layer));
  routeGrid(n.reactor);
  assert.equal(n.feeds.Weapons.walls[0].path.length,0);
  assert.ok(n.reactor.flow.has(waiting));
  assert.equal(free(n),0);
});

test('aim selects the visible laser on each tier, with top-down removal',()=>{
  const g=setup(),feed=g.home.net.feeds.Weapons,b=g.deck.bodies[2];
  g.build=true;
  Object.assign(b,{x:-9.1,z:5.8,yaw:0.524});
  const aim=layer=>{
    b.pitch=[-0.38,-0.08,0.25][layer];
    assert.equal(targetCell(g).id,key(3,0,layer));
  };
  for(let layer=0;layer<3;layer++) {
    aim(layer);
    const block=targetCell(g).block,dir=block.dir;
    buildAction(g,'rotate');
    assert.equal(block.dir,(dir+1)%4);
    buildAction(g,'place');
  }
  assert.equal(feed.relays.size,10);
  for(const layer of [0,1]) {
    aim(layer);
    buildAction(g,'remove');
    assert.equal(feed.relays.size,10);
  }
  for(const layer of [2,1,0]) {
    aim(layer);
    buildAction(g,'remove');
    assert.ok(!feed.relays.has(key(3,0,layer)));
  }
  assert.equal(feed.relays.size,7);
});

test('open frames support elevated lasers without changing the beam below',()=>{
  const g=setup(),feed=g.home.net.feeds.Weapons,b=g.deck.bodies[2];
  g.build=true;
  Object.assign(b,{x:-9.1,z:5.8,yaw:0.524,pitch:-0.38});
  g.supportMode=true;
  buildAction(g,'place');
  b.pitch=-0.08;
  assert.ok(targetCell(g).block.support);
  g.supportMode=false;
  buildAction(g,'place');
  buildAction(g,'remove');
  assert.ok(feed.supports.has(key(3,0,1)));
  assert.ok(feed.relays.has(key(3,0,2)));
  assert.equal(powered(g.home,'Weapons'),3);
});

test('no laser survives midair or remains powered after losing its support',()=>{
  const g=setup(),feed=g.home.net.feeds.Shields;
  const pillar=feed.pillars.find(p=>p.col===5 && p.row===3);
  assert.ok(feed.relays.has(key(5,3,2)));
  pillar.blocks=0;
  feed.relays.set(key(2,2,1),{col:2,row:2,layer:1,dir:1});
  feed.relays.set(key(2,2,2),{col:2,row:2,layer:2,dir:2});
  routeGrid(feed);
  assert.ok(!feed.relays.has(key(5,3,2)));
  assert.ok(!feed.relays.has(key(2,2,1)));
  assert.ok(!feed.relays.has(key(2,2,2)));
  assert.equal(powered(g.home,'Shields'),2.25);
  pillar.blocks=1;
  routeGrid(feed);
  assert.ok(!feed.relays.has(key(5,3,2)));
  pillar.blocks=2;
  routeGrid(feed);
  assert.ok(feed.relays.has(key(5,3,2)));
  assert.equal(powered(g.home,'Shields'),3);
});

test('a live laser fires at blank walls, turns through a relay, and powers any receiver it hits',()=>{
  const n=setup().home.net,r=n.reactor;
  r.relays.clear();
  r.supports.clear();
  const source={col:0,row:-2,dir:0,layer:0};
  r.relays.set(key(0,-2),source);
  routeGrid(r);
  assert.equal(free(n),9);
  assert.deepEqual(r.flow.get(source).path[0].to,{x:0,z:8});
  assert.equal(r.flow.get(source).receiver,undefined);
  const elbow={col:0,row:-3,dir:1,layer:0};
  r.relays.set(key(0,-3),elbow);
  routeGrid(r);
  assert.equal(r.flow.get(elbow).path.length,2);
  assert.equal(r.flow.get(elbow).path.at(-1).to.x,7);
  source.dir=1;
  routeGrid(r);
  assert.ok(!r.flow.has(elbow));
  assert.equal(allocation(n.feeds.Sensors),1);
  source.dir=3;
  routeGrid(r);
  assert.equal(allocation(n.feeds.Sensors),0);
  assert.equal(allocation(n.feeds['Life Support']),1);
  assert.equal(free(n),9);
});

test('merged beams cannot double a receiver or create free energy in a loop',()=>{
  const n=setup().home.net,r=n.reactor;
  r.relays.clear();
  r.supports.clear();
  const a={col:0,row:-2,dir:1,layer:0},b={col:1,row:-2,dir:1,layer:0};
  r.relays.set(key(0,-2),a);
  r.relays.set(key(1,-2),b);
  routeGrid(r);
  assert.equal(free(n),8);
  assert.equal(allocation(n.feeds.Sensors),1);
  b.dir=3;
  routeGrid(r);
  assert.equal(free(n),8);
  assert.equal(allocation(n.feeds.Sensors),0);
  assert.ok(r.routes.every(route=>route.loop && route.path.length===2));
});

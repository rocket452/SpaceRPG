import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from './config.js';
import { advance, createDeck, look, possess, roomAt } from './deck.js';

function sprint(deck, x, z) {
  const body = deck.bodies[deck.active];
  body.yaw = Math.atan2(x-body.x,body.z-z);
  const seconds = Math.hypot(x-body.x,z-body.z)*config.deckScale/config.sprint;
  const steps = Math.ceil(seconds*60);
  const keys = new Set(['ShiftLeft','KeyW']);
  for (let frame=0;frame<steps;frame++) advance(deck,seconds/steps,keys);
  assert.ok(Math.hypot(body.x-x,body.z-z)<0.001, 'Could not reach '+x+', '+z);
  return seconds;
}

test('both paths from the bow to the stern fit the sprint budget', () => {
  for (const side of [-1,1]) {
    const deck = createDeck();
    const captain = deck.bodies[0];
    Object.assign(captain,{x:0.35,z:-17.5});
    let seconds = 0;
    for (const [x,z] of [[0.35,-6.4],[side*5.3,-6.4],[side*5.3,6.4],[side*1.1,6.4],[side*1.1,9],[side*1.9,10.8],[side*1.9,17.5]]) {
      seconds += sprint(deck,x,z);
    }
    assert.equal(roomAt(captain),'Engineering');
    assert.ok(seconds<=8*config.deckScale,seconds+' s');
  }
});

test('the central rooms and both side doors are accessible', () => {
  const deck = createDeck();
  const captain = deck.bodies[0];
  sprint(deck,0,-10);
  sprint(deck,0,-1.7);
  assert.equal(roomAt(captain),'Armory');
  sprint(deck,-5,-1.7);
  assert.equal(roomAt(captain),'Corridor');
  sprint(deck,0,-1.7);
  sprint(deck,0,3.25);
  assert.equal(roomAt(captain),'Airlock');
  sprint(deck,5,3.25);
  assert.equal(roomAt(captain),'Corridor');
});

test('solid desks, crew, outer walls and window stop movement', () => {
  const deck = createDeck();
  const body = deck.bodies[0];
  body.yaw = 0;
  advance(deck,1,new Set(['KeyW']));
  assert.ok(Math.abs(body.z-(-11.2+config.radius))<0.001);
  sprint(deck,2.1,body.z);
  body.yaw = 0;
  advance(deck,1,new Set(['KeyW']));
  assert.equal(body.z,deck.bodies[1].z+2*config.radius);
  advance(deck,8,new Set(['KeyD','KeyW']));
  assert.equal(body.x,7-config.radius);
  assert.equal(body.z,-18+config.radius);
});

test('transfers keep the current body until complete, pause and resume, and preserve poses', () => {
  const deck = createDeck();
  look(deck,320,-160);
  const before = structuredClone(deck.bodies);
  possess(deck,2);
  advance(deck,1.49,new Set(['KeyW']));
  assert.equal(deck.active,0);
  possess(deck,1);
  deck.paused = true;
  advance(deck,2,new Set());
  assert.equal(deck.active,0);
  deck.paused = false;
  deck.exterior = true;
  advance(deck,0.01,new Set());
  assert.equal(deck.active,2);
  look(deck,240,130);
  advance(deck,1,new Set(['KeyW']));
  possess(deck,0);
  advance(deck,1.5,new Set());
  assert.equal(deck.active,0);
  assert.deepEqual(deck.bodies,before);
});

import {config} from './config.js';
import {solids} from './deck.js';

export const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);

// Segment vs expanded floor-plan rectangles. Radius zero is a line of sight.
export function clear(a,b,r=0,boxes=solids) {
  for(const wall of boxes) {
    let entry=0,exit=1;
    for(const axis of ['x','z']) {
      const delta=b[axis]-a[axis];
      const lo=wall[axis+'1']-r,hi=wall[axis+'2']+r;
      if (!delta) {
        if (a[axis]<=lo || a[axis]>=hi) exit=-1;
      } else {
        const t=(lo-a[axis])/delta,u=(hi-a[axis])/delta;
        entry=Math.max(entry,Math.min(t,u));
        exit=Math.min(exit,Math.max(t,u));
      }
    }
    if(entry<exit) return false;
  }
  return true;
}

import {bays} from './layout.js';
const nodes=[
  ...bays.flatMap(({x,z,cols})=>[[Math.sign(x)*5.3,z],[x-Math.sign(x)*2,z],
    ...[-2,2].flatMap(dx=>[-2,2].map(dz=>[x+dx*(cols?2:1),z+dz]))]),
  [-2,10],[-2,16],[2,10],[2,16],
  [0,-6.4],[0,6.4],[0,-1.7],[0,3.25],[-1.6,-1.7],[1.6,-1.7],
  [-5.3,-6.4],[-5.3,-1.7],[-5.3,6.4],[5.3,-6.4],[5.3,3.25],[5.3,6.4],
  [0,-9.8],[0.2,-13.5],[0.2,-16.8],[-4,-10],[-4,-14],[4.6,-13],[4.6,-17],
  [0,10.6],[-4.3,12],[4.1,12],[-0.8,12],[-0.8,16.7],[4.1,16.7],[-4.3,16.7]
].map(([x,z])=>({x,z}));
const walkable=(a,b)=>clear(a,b,config.radius-1e-6);
const edges=nodes.map(a=>nodes.map((b,i)=>({i,d:distance(a,b)})).filter(e=>e.d && walkable(a,nodes[e.i])));

// Attach start and goal to the fixed graph and find a shortest clear route.
export function route(start,goal) {
  if (walkable(start,goal)) return [goal];
  const costs=nodes.map(n=>walkable(n,start)?distance(start,n):Infinity);
  const prev=nodes.map(()=>-1), visited=new Set();
  let best=Infinity, last=-1;
  for (;;) {
    let i=-1;
    costs.forEach((cost,j)=>{
      if(!visited.has(j) && cost<best && (i===-1 || cost<costs[i])) i=j;
    });
    if(i<0) break;
    visited.add(i);
    const length=costs[i]+distance(nodes[i],goal);
    if (length<best && walkable(nodes[i],goal)) {best=length;last=i;}
    for (const link of edges[i]) {
      if(costs[i]+link.d<costs[link.i]) {
        costs[link.i]=costs[i]+link.d;
        prev[link.i]=i;
      }
    }
  }
  if(last<0) return [];
  const path=[goal];
  for(let i=last;i>=0;i=prev[i]) path.unshift(nodes[i]);
  return path;
}

export function walk(body,goal,dt,speed=config.damage.walk) {
  if (body.goal!==goal || !body.path?.length || !walkable(body,body.path[0])) {
    body.goal=goal;
    body.path=route(body,goal);
  }
  const next=body.path[0];
  if(!next) return;
  const d=distance(body,next);
  const t=Math.min(1,speed*dt/config.deckScale/(d||1));
  body.yaw=Math.atan2(next.x-body.x,body.z-next.z);
  body.x+=(next.x-body.x)*t;
  body.z+=(next.z-body.z)*t;
  if (t===1 || d===0) body.path.shift();
}

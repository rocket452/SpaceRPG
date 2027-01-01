import {config} from './config.js';

import {machineRadius,machineWidth} from './layout.js';
import {roomAt} from './deck.js';

const c=config.grid;
export const steps=[[0,-1],[1,0],[0,1],[-1,0]];
export const key=(x,z)=>x+','+z;
export function world(bay,x,z) {
  return {x:bay.x+x*c.pitch,z:bay.z+z*c.pitch};
}
export function initializeGrid(feed,bay) {
  feed.bay=bay;
  feed.relays=new Map();
  for(const source of feed.pillars) {
    source.col=Math.sign(source.x-bay.x)*c.edge;
    source.row=Math.sign(source.z-bay.z)*c.edge;
    const {col:x,row:z}=source;
    const forward=x===z?(x<0?1:3):(x<0?0:2);
    const [dx,dz]=steps[forward];
    const first={col:x+dx,row:z+dz,dir:forward};
    feed.relays.set(key(first.col,first.row),first);
    const offset=-machineRadius(bay);
    const col=x===z?Math.sign(x)*offset:x,row=x===z?z:Math.sign(z)*offset;
    const dir=x===z?(row<0?2:0):(col<0?1:3);
    feed.relays.set(key(col,row),{col,row,dir});
  }
  routeGrid(feed);
}

function onMachine(bay,x,z) {
  return Math.max(Math.abs(x),Math.abs(z))<=machineRadius(bay);
}

// Only a block touching a conduit can draw its share. Prefer a working
// outlet if both adjacent cells have lasers, never duplicate the share.
export function routeGrid(feed) {
  for(const source of feed.pillars) {
    source.path=[];
    source.connected=false;
    for(const [dx,dz] of steps) {
      const first=feed.relays.get(key(source.col+dx,source.row+dz));
      if(!first) continue;
      const route=trace(feed,first);
      if(!source.path.length || route.connected) Object.assign(source,route);
      if(route.connected) break;
    }
  }
}

function trace(feed,current) {
  const path=[],visited=new Set();
  while(current && !visited.has(current)) {
    visited.add(current);
    const [dx,dz]=steps[current.dir];
    let x=current.col,z=current.row,next;
    for(;;) {
      x+=dx;
      z+=dz;
      if(Math.max(Math.abs(x),Math.abs(z))>c.edge) {
        x-=dx*0.55;
        z-=dz*0.55;
        break;
      }
      if(onMachine(feed.bay,x,z) || (Math.abs(x)===c.edge && Math.abs(z)===c.edge)) break;
      next=feed.relays.get(key(x,z));
      if(next) break;
    }
    path.push({from:current,to:world(feed.bay,x,z)});
    if(onMachine(feed.bay,x,z)) return {path,connected:true};
    current=next;
  }
  return {path,connected:false};
}
export function activeBay(g) {
  const d=g.deck;
  if(d.active!==2 || d.transfer || d.exterior || d.paused || g.result) return;
  return g.home.net.feeds[roomAt(d.bodies[2])];
}
export function targetCell(g) {
  const feed=activeBay(g);
  if(!feed || !g.build) return;
  const b=g.deck.bodies[2];
  const dx=Math.sin(b.yaw), dz=-Math.cos(b.yaw);
  const slope=Math.tan(b.pitch)*config.deckScale;
  // Pick the nearest visible face, then fall back to the floor behind it.
  let nearest=c.reach, hit;
  function intersect(block,half,height) {
    const pos=world(feed.bay,block.col,block.row);
    let near=0,far=nearest;
    for(const [offset,dir,size] of [
      [pos.x-b.x,dx,half],[pos.z-b.z,dz,half],[height/2-config.eyeHeight,slope,height/2]
    ]) {
      if(!dir) {
        if(Math.abs(offset)>size) return;
        continue;
      }
      near=Math.max(near,(offset-Math.sign(dir)*size)/dir);
      far=Math.min(far,(offset+Math.sign(dir)*size)/dir);
      if(near>far) return;
    }
    nearest=near;
    hit=block;
  }
  intersect({col:0,row:0},machineWidth(feed.bay)/2,2.8);
  for(const pillar of feed.pillars) intersect(pillar,0.43,pillar.blocks*0.96+0.22);
  for(const relay of feed.relays.values()) intersect(relay,0.4,c.height);
  const range=(0.063-config.eyeHeight)/slope;
  if(!hit && (slope>=0 || range>c.reach)) return;
  const col=hit?.col??Math.round((b.x+range*dx-feed.bay.x)/c.pitch);
  const row=hit?.row??Math.round((b.z+range*dz-feed.bay.z)/c.pitch);
  if(Math.max(Math.abs(col),Math.abs(row))>c.edge || onMachine(feed.bay,col,row)) return;
  const id=key(col,row);
  const source=feed.pillars.find(p=>p.col===col && p.row===row);
  if(!source) return {feed,col,row,id,block:feed.relays.get(id)};
}
export function buildAction(g,action) {
  const cell=targetCell(g);
  if(!cell) return;
  const {feed,col,row,id,block}=cell;
  if(action==='rotate' && !block) {
    g.direction=((g.direction||0)+1)%steps.length;
    return;
  }
  if(action==='rotate') block.dir=(block.dir+1)%steps.length;
  else if(action==='remove' && block) feed.relays.delete(id);
  else if(action==='place' && !block) feed.relays.set(id,{col,row,dir:g.direction||0});
  else return;
  routeGrid(feed);
  g.thunk=true;
}

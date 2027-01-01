import {config} from './config.js';
import {bays,core,machineRadius,machineWidth} from './layout.js';
import {roomAt} from './deck.js';

const c=config.grid;
export const steps=[[0,-1],[1,0],[0,1],[-1,0]];
export const key=(x,z,layer=0)=>x+','+z+(layer?','+layer:'');
export const world=(bay,x,z)=>({x:bay.x+x*c.pitch,z:bay.z+z*c.pitch});
const inside=(bay,x,z)=>Math.abs(x)<=(bay.cols??c.edge) && Math.abs(z)<=(bay.rows??c.edge);
const onMachine=(bay,x,z)=>Math.max(Math.abs(x),Math.abs(z))<=machineRadius(bay);

function put(feed,col,row,dir,layer=0) {
  feed.relays.set(key(col,row,layer),{col,row,dir,layer});
}
function pillarAt(feed,col,row) {
  return feed.pillars.find(p=>p.col===col && p.row===row);
}

function occupied(feed,col,row,layer) {
  const id=key(col,row,layer);
  return feed.relays.has(id) || feed.supports.has(id) || (pillarAt(feed,col,row)?.blocks??0)>layer;
}

// Open frames carry weight without intercepting or supplying a beam.
function supportInitialLayout(feed) {
  feed.supports=new Map();
  for(const {col,row,layer} of feed.relays.values()) {
    for(let i=0;i<layer;i++) {
      if(!occupied(feed,col,row,i)) feed.supports.set(key(col,row,i),{col,row,layer:i,support:true});
    }
  }
}

export function initializeGrid(feed,bay) {
  feed.bay=bay;
  feed.relays=new Map();
  for(const source of feed.pillars) {
    const x=source.col=Math.sign(source.x-bay.x)*(bay.cols??c.edge);
    const z=source.row=Math.sign(source.z-bay.z)*c.edge;
    const horizontal=x*z>0;
    const forward=horizontal?(x<0?1:3):(x<0?0:2);
    const [dx,dz]=steps[forward];
    // The far pair of shield conduits demonstrate side and top contacts.
    const layer=bay.id==='Shields' && x>0?(z<0?1:2):0;
    put(feed,layer===2?x:x+dx,layer===2?z:z+dz,forward,layer);
    const offset=-machineRadius(bay);
    put(feed,horizontal?Math.sign(x)*offset:x,horizontal?z:Math.sign(z)*offset,
      horizontal?(z<0?2:0):(x<0?1:3),layer);
  }
  supportInitialLayout(feed);
  routeGrid(feed);
}

// Twenty independent starter routes to the wall receivers. Each starts
// against a core face. Bends are ordinary removable, rotatable laser blocks.
export function reactorGrid(walls) {
  const feed={bay:core,walls,pillars:[],relays:new Map(),capacity:config.laser.total};
  for(const s of [-1,1]) {
    const out=s<0?3:1;
    for(let z=-1;z<=1;z++) {
      put(feed,2*s,z,out);
      put(feed,(5-z)*s,z,2);
    }
    put(feed,2*s,1,out,1);
    put(feed,3*s,1,2,1);
    put(feed,2*s,-1,out,1);
    put(feed,2*s,0,out,1);
    put(feed,2*s,-1,0,2);
    put(feed,2*s,-2,out,2);
    put(feed,2*s,0,out,2);
    put(feed,4*s,0,2,2);
    put(feed,4*s,1,out,2);
  }
  for(let x=-1;x<=1;x++) put(feed,x,2,2);
  put(feed,-2,1,2,2);
  supportInitialLayout(feed);
  // Seed the original combat split once. Thereafter priority belongs to the
  // same physical lasers, even if the player redirects them into empty space.
  const starters=new Map();
  for(const block of feed.relays.values()) {
    if(touchesCore(block)) starters.set(trace(feed,block).receiver,block);
  }
  feed.sources=[];
  bays.forEach(({id},i)=>{
    const bank=walls.filter(w=>w.id===id);
    for(const wall of bank.slice(0,config.laser.initial[i])) {
      const source=starters.get(wall);
      if(source) feed.sources.push(source);
    }
  });
  routeGrid(feed);
  return feed;
}

function touchesCore(block) {
  return steps.some(([dx,dz])=>onMachine(core,block.col+dx,block.row+dz));
}

function routeReactor(feed) {
  // Keep existing draws stable. New outlets join the back of the queue.
  const contacts=new Set([...feed.relays.values()].filter(touchesCore));
  feed.sources=feed.sources.filter(b=>contacts.delete(b));
  feed.sources.push(...contacts);
  feed.routes=[];
  feed.flow=new Map();
  for(const wall of feed.walls) wall.path=[];
  for(const source of feed.sources.slice(0,feed.capacity)) {
    const route=trace(feed,source);
    feed.routes.push(route);
    for(const {from} of route.path) feed.flow.set(from,route);
    // A receiver has one socket, even when several sources hit it.
    if(route.receiver && !route.receiver.path.length) route.receiver.path=route.path;
  }
}

export function prioritize(feed,block) {
  const index=feed.sources.indexOf(block);
  if(index<0 || feed.sources.length<=feed.capacity) return;
  feed.sources.splice(index,1);
  if(index<feed.capacity) feed.sources.push(block);
  else feed.sources.unshift(block);
  routeReactor(feed);
}

// Select one outlet per conduit. A second path can take over but cannot
// duplicate power. The block directly on top shares a vertical face.
export function routeGrid(feed) {
  // A conduit rebuild reinstalls its original head once both blocks are back.
  for(const pillar of feed.pillars) {
    const mount=key(pillar.col,pillar.row,2);
    const head=feed.relays.get(mount);
    if(pillar.blocks<2 && head) pillar.detached=head;
    if(pillar.blocks===2 && pillar.detached) {
      feed.relays.set(mount,pillar.detached);
      delete pillar.detached;
    }
  }
  // Damage can destroy the conduit under a mounted laser. Resolve support
  // bottom-up before calculating routes so nothing can hang in midair.
  for(let layer=1;layer<c.layers;layer++) {
    for(const blocks of [feed.relays,feed.supports]) {
      for(const [id,b] of blocks) {
        if(b.layer===layer && !occupied(feed,b.col,b.row,layer-1)) blocks.delete(id);
      }
    }
  }
  if(feed.bay===core) return routeReactor(feed);
  for(const source of feed.pillars) {
    source.path=[];
    source.connected=false;
    if(!source.blocks) continue;
    for(let layer=0;layer<=source.blocks && layer<c.layers;layer++) {
      const offsets=layer===source.blocks?[[0,0]]:steps;
      for(const [dx,dz] of offsets) {
        const first=feed.relays.get(key(source.col+dx,source.row+dz,layer));
        if(!first) continue;
        const route=trace(feed,first);
        if(!source.path.length || route.connected) Object.assign(source,route);
        if(route.connected) break;
      }
      if(source.connected) break;
    }
  }
}

function trace(feed,current) {
  const path=[],visited=new Set();
  const layer=current.layer??0;
  while(current && !visited.has(current)) {
    visited.add(current);
    const [dx,dz]=steps[current.dir];
    let x=current.col,z=current.row,next,receiver;
    for(;;) {
      x+=dx;
      z+=dz;
      if(!inside(feed.bay,x,z)) {
        if(feed.bay===core) receiver=feed.walls.find(w=>w.col===x && w.row===z);
        if(feed.bay===core) {
          if(dx) x=dx*7/c.pitch;
          if(dz) z=dz*5/c.pitch;
        } else {
          x-=dx*0.55;
          z-=dz*0.55;
        }
        break;
      }
      if(onMachine(feed.bay,x,z)) break;
      if(feed.pillars.some(p=>p.col===x && p.row===z && p.blocks>layer)) break;
      next=feed.relays.get(key(x,z,layer));
      if(next) break;
    }
    path.push({from:current,to:receiver?{x:receiver.x,z:receiver.z}:world(feed.bay,x,z)});
    if(receiver) return {path,receiver,connected:false};
    if(onMachine(feed.bay,x,z)) return {path,connected:true};
    current=next;
  }
  return {path,connected:false,loop:!!current};
}
export function activeBay(g) {
  const d=g.deck;
  if(d.active!==2 || d.transfer || d.exterior || d.paused || g.result) return;
  const room=roomAt(d.bodies[2]);
  return room==='Engineering'?g.home.net.reactor:g.home.net.feeds[room];
}
export function relayVisible(viewer,bay,block) {
  const pos=world(bay,block.col,block.row);
  return Math.abs(config.eyeHeight-block.layer*c.pitch-c.beamY)>c.eyeClearance ||
    Math.max(Math.abs(viewer.x-pos.x),Math.abs(viewer.z-pos.z))>c.eyeClearance;
}

export function targetCell(g) {
  const feed=activeBay(g);
  if(!feed || !g.build) return;
  const b=g.deck.bodies[2];
  const dx=Math.sin(b.yaw), dz=-Math.cos(b.yaw);
  const slope=Math.tan(b.pitch)*config.deckScale;
  // Pick the nearest visible face, then fall back to the floor behind it.
  let nearest=c.reach, hit;
  function intersect(block,half,height,base=0) {
    const pos=world(feed.bay,block.col,block.row);
    let near=0,far=nearest;
    for(const [offset,dir,size] of [
      [pos.x-b.x,dx,half],[pos.z-b.z,dz,half],[base+height/2-config.eyeHeight,slope,height/2]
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
  intersect({col:0,row:0},machineWidth(feed.bay)/2,c.layers*c.pitch);
  for(const pillar of feed.pillars) intersect(pillar,0.43,pillar.blocks*0.96+0.22);
  for(const blocks of [feed.relays,feed.supports]) {
    for(const block of blocks.values()) {
      if(!relayVisible(b,feed.bay,block)) continue;
      const base=block.layer*c.pitch;
      const stacked=occupied(feed,block.col,block.row,block.layer+1);
      intersect(block,0.4,block.support || stacked?c.pitch:c.height,base);
    }
  }
  const range=(0.063-config.eyeHeight)/slope;
  if(!hit && (slope>=0 || range>c.reach)) return;
  const col=hit?.col??Math.round((b.x+range*dx-feed.bay.x)/c.pitch);
  const row=hit?.row??Math.round((b.z+range*dz-feed.bay.z)/c.pitch);
  if(!inside(feed.bay,col,row) || onMachine(feed.bay,col,row)) return;
  if(feed.bay===core && row===-4 && col<=-4) return;
  const pillar=pillarAt(feed,col,row);
  const block=hit?.layer!=null?hit:undefined;
  if(!block && pillar && pillar.blocks<2) return;
  if(!block && !pillar && occupied(feed,col,row,0)) return;
  const layer=block?.layer??pillar?.blocks??0;
  const above=block?layer+1:layer;
  const covered=occupied(feed,col,row,above);
  return {feed,col,row,layer,block,id:key(col,row,layer),covered,
    placeLayer:above<c.layers && !covered?above:null};
}
export function buildAction(g,action) {
  const cell=targetCell(g);
  if(!cell) return;
  const {feed,col,row,id,block,covered,placeLayer}=cell;
  if(action==='priority') {
    if(feed.bay===core && feed.sources.includes(block)) {
      prioritize(feed,block);
      g.thunk=true;
    }
    return;
  }
  if(action==='rotate' && !block) {
    if(!g.supportMode) g.direction=((g.direction||0)+1)%steps.length;
    return;
  }
  if(action==='rotate' && !block.support) block.dir=(block.dir+1)%steps.length;
  else if(action==='remove' && block && !covered) {
    (block.support?feed.supports:feed.relays).delete(id);
  } else if(action==='place' && placeLayer!==null) {
    if(placeLayer && !occupied(feed,col,row,placeLayer-1)) return;
    if(g.supportMode) feed.supports.set(key(col,row,placeLayer),{col,row,layer:placeLayer,support:true});
    else put(feed,col,row,g.direction||0,placeLayer);
  } else return;
  routeGrid(feed);
  g.thunk=true;
}

import * as T from 'three';
import {box,label,batch} from './shapes.js';
import {machineWidth,bays,hardware,core,storage} from './layout.js';
import {share,allocation,delivered,free,focus} from './engineering.js';
import {targetCell,world,key,relayVisible} from './grid.js';
import {powered} from './power.js';
import {config} from './config.js';

const c=config.laser;
const steel='#28394e',dark='#0b1626';
function group(parent,p) {
  const obj=new T.Group();
  parent.add(obj);
  obj.position.set(p.x,0,p.z);
  obj.rotation.y=p.yaw||0;
  return obj;
}
function cylinder(parent,color,y,r,h,lit=false) {
  const Material=lit?T.MeshBasicMaterial:T.MeshLambertMaterial;
  const m=new T.Mesh(new T.CylinderGeometry(r,r,h,24),new Material({color}));
  parent.add(m);
  m.position.y=y;
  return m;
}
function beam(scene,color) {
  const line=new T.Group();
  scene.add(line);
  const center=box(line,color,0,0,0,1,1,1,true);
  const halos=[2,4,8].map((w,i)=>{
    const mesh=box(line,color,0,0,0,w,w,1,true);
    mesh.material=new T.MeshBasicMaterial({color,transparent:true,opacity:0.3/(i+1),blending:T.AdditiveBlending,depthWrite:false});
    return mesh;
  });
  const pulse=box(line,'#ffffff',0,0,0,1.18,1.18,0.09,true);
  const axis=new T.Vector3(0,0,1),direction=new T.Vector3();
  const start=new T.Vector3(),end=new T.Vector3();
  return (from,to,level,time,boost,cracked,layer=0,viewer)=>{
    const flicker=cracked?Math.sin(time*c.sputter)*Math.cos(time*c.sputter*0.6):1;
    line.visible=level>0 && flicker>-0.42;
    if(!line.visible) return;
    const y=gridConfig.beamY+layer*gridConfig.pitch;
    start.set(from.x,y,from.z);
    end.set(to.x,y,to.z);
    // Crew can walk through relay lanes. Thin eye-level beams at the camera.
    const dx=Math.max(0,Math.min(from.x,to.x)-viewer.x,viewer.x-Math.max(from.x,to.x));
    const dz=Math.max(0,Math.min(from.z,to.z)-viewer.z,viewer.z-Math.max(from.z,to.z));
    const fade=Math.min(1,Math.hypot(dx,dz,y-config.eyeHeight)/gridConfig.eyeClearance);
    const radius=fade*c.radius*Math.sqrt(level)*(boost?c.surge:1)*(cracked?0.68+0.4*flicker:1);
    line.position.lerpVectors(start,end,0.5);
    line.quaternion.setFromUnitVectors(axis,direction.subVectors(end,start).normalize());
    line.scale.set(radius,radius,start.distanceTo(end));
    pulse.position.z=(time*c.pulse)%1-0.5;
    center.visible=flicker>0;
    halos.forEach((m,i)=>m.material.opacity=(boost?0.47:0.28)*Math.min(1,level)/(i+1));
  };
}
function cubeMachine(base,bay) {
  const {layers,pitch,beamY}=gridConfig;
  const width=machineWidth(bay);
  box(base,dark,0,layers*pitch/2,0,width,layers*pitch,width);
  for(let i=0;i<4;i++) {
    const face=group(base,{x:0,z:0,yaw:i*Math.PI/2});
    for(let x=-1;x<=1;x++) for(let layer=0;layer<layers;layer++) {
      const y=layer*pitch+beamY;
      box(face,steel,x*pitch,y,width/2,0.92,0.9,0.04);
      box(face,dark,x*pitch,y,width/2+0.03,0.76,0.67,0.04);
      box(face,'#ffffff',x*pitch,y,width/2+0.06,0.55,0.25,0.04,true);
      box(face,'#ffffff',x*pitch,y+0.38,width/2+0.03,0.87,0.035,0.02,true);
    }
    batch(face);
  }
  const lights=base.children.filter(obj=>obj.isGroup).map(face=>face.children.find(m=>m.material.isMeshBasicMaterial));
  return (color,brightness=1)=>{
    for(const m of lights) m.material.color.set(color).multiplyScalar(brightness);
  };
}
function machine(scene,bay) {
  const obj=group(scene,bay);
  const {color,x,z}=bay;
  const width=machineWidth(bay);
  const base=group(scene,bay);
  let glow;
  if(bay.id==='Shields') glow=cubeMachine(base,bay);
  else {
    box(base,dark,0,0.46,0,width,0.9,width);
    for(const side of [-1,1]) {
      for(let i=-Math.floor(width/2);i<=Math.floor(width/2);i++) {
        const offset=i*gridConfig.pitch;
        box(base,steel,offset,0.5,side*width/2,0.86,0.77,0.03);
        box(base,steel,side*width/2,0.5,offset,0.03,0.77,0.86);
        box(base,color,offset,gridConfig.beamY,side*width/2,0.57,0.19,0.05,true);
        box(base,color,side*width/2,gridConfig.beamY,offset,0.05,0.19,0.57,true);
      }
    }
    batch(base);
    obj.scale.set(width/2.44,1,width/2.44);
    cylinder(obj,dark,0.12,1.22,0.24);
    cylinder(obj,steel,1.38,0.89,2.5);
    const light=cylinder(obj,color,1.63,0.96,1.26,true);
    for(const y of [0.28,0.89,2.31,2.69]) cylinder(obj,dark,y,1.06,0.14);
    for(let i=0;i<8;i++) {
      const a=i*Math.PI/4;
      box(obj,steel,Math.cos(a),1.45,Math.sin(a),0.19,2.5,0.19);
    }
    glow=(color,brightness)=>light.material.color.set(color).multiplyScalar(brightness);
  }
  const side=Math.sign(x);
  const door=group(scene,{x:side*6.93,z,yaw:-side*Math.PI/2});
  box(door,steel,0,3.53,0,3.55,0.92,0.27);
  label(door,bay.name.toUpperCase(),0,3.55,0.15,3.08,0.34,color);
  for(const s of [-1,1]) box(door,color,s*1.43,1.55,0,0.085,3.1,0.23,true);
  box(door,color,0,0.03,0,2.85,0.035,0.28,true);
  batch(door);
  const sign=label(base,bay.name.toUpperCase(),0,3.1,0,2.65,0.38,color);
  return (g,yaw)=>{
    sign.rotation.y=yaw;
    glow(color,delivered(g.home.net.feeds[bay.id])/c.slots);
  };
}
function device(scene,h,i) {
  const bay=bays.find(b=>b.id===h.id),color=bay.color;
  const obj=group(scene,h),wall=h.kind==='wall';

  const mount=wall?1.35:0.11;
  box(obj,dark,0,mount,0,wall?0.82:1,wall?2.65:0.22,wall?0.2:1);
  const blocks=[];
  if(wall) {
    box(obj,color,0,gridConfig.beamY,0.12,0.69,0.15,0.2,true);
  } else {
    for(const y of [0.68,1.64]) {
      const block=group(obj,{x:0,z:0});
      box(block,steel,0,y,0,0.88,0.9,0.88);
      box(block,dark,0,y,0,0.91,0.6,0.91);
      blocks.push(block);
    }
  }
  const emitter=box(obj,color,0,0,wall?0.14:0,wall?0.62:0.93,wall?2.3:0.24,wall?0.11:0.93,true);
  emitter.material=emitter.material.clone();
  const debris=new T.Group();
  obj.add(debris);
  for(let j=0;j<8;j++) {
    const tile=box(debris,j%2?steel:dark,Math.cos(j)*0.42,0.19+j%3*0.09,Math.sin(j)*0.42,0.4,0.24,0.38);
    tile.rotation.set(j*0.37,j,j*0.2);
  }
  batch(debris);
  const cracks=new T.Group();
  obj.add(cracks);
  for(let j=0;j<6;j++) {
    for(let k=0;k<(wall?1:4);k++) {
      const face=group(cracks,{x:0,z:0,yaw:k*Math.PI/2});
      box(face,'#ffae42',j%2?0.06:-0.06,1.08+j*0.24,wall?0.21:0.47,0.06,0.34,0.035,true).rotation.z=j%2?0.5:-0.5;
    }
  }
  const selected=box(obj,'#ffffff',0,wall?2.78:0.26,0,0.78,0.055,wall?0.14:1,true);
  return (g,aim)=>{
    const n=g.home.net,d=n.devices[i],time=g.time+i*0.17;
    const input=allocation(n.feeds[h.id]);
    const power=wall?(d.order && d.path.length?share(d):0):input*d.blocks/2*(d.cracked?0.5:1);
    const y=wall?mount:d.blocks*0.96+0.12;
    selected.visible=d===aim;
    blocks.forEach((m,j)=>m.visible=j<d.blocks);
    debris.visible=!d.blocks && !wall;
    emitter.visible=!!d.blocks;
    emitter.position.y=y;
    emitter.material.color.set(power?color:'#233046');
    if(power) emitter.material.color.multiplyScalar(wall?power:power/c.slots);
    if(g.time-d.flash<c.flash) emitter.material.color.set('#ffffff');
    cracks.visible=d.cracked;
    if(d.cracked) cracks.children.forEach((m,j)=>m.visible=Math.floor(j/(wall?1:4))>=d.progress*6);
  };
}
export function hazards(scene,hull,camera) {
  const tracks=new T.Group();
  scene.add(tracks);
  for(const bay of bays) {
    const side=Math.sign(bay.x);
    const [x,z]=bay.bank;
    const lane=bay.z<0?0.89:0.56;
    const path=bay.id==='Engines'?[[x,z],[2,16.5],[2,12],[7,12]]:
      [[x,z],[side*(bay.z<0?6.35:3.8),10],[side*lane,9],[side*lane,6.6],
       [side*(bay.z<0?5.8:4.8),6.6],[side*(bay.z<0?5.8:4.8),bay.z],[side*7,bay.z]];
    for(let i=1;i<path.length;i++) {
      const [ax,az]=path[i-1],[bx,bz]=path[i];
      const strip=box(tracks,bay.color,(ax+bx)/2,0.028,(az+bz)/2,0.075,0.012,Math.hypot(bx-ax,bz-az)+0.05,true);
      strip.rotation.y=Math.atan2(bx-ax,bz-az);
    }
  }
  batch(tracks);
  const monitor=powerMonitor(scene);
  const grids=[...bays,core].map(bay=>drawGrid(scene,bay));
  const devices=hardware.map((h,i)=>device(scene,h,i));
  const machines=bays.map(b=>machine(scene,b));
  const reactor=group(scene,core);
  const glow=cubeMachine(reactor,core);
  for(const b of bays) {
    const [x,z,yaw]=b.bank;
    label(scene,b.id.toUpperCase(),x,3.13,z,3,0.36,b.color,yaw);
  }
  const rack=group(scene,storage);
  box(rack,steel,0,0.72,0,2,1.44,0.83);
  for(const x of [-0.55,0,0.55]) box(rack,'#ffc664',x,1.68,0,0.46,0.46,0.46,true);
  label(rack,'BLOCKS',0,1,0.43,1.5,0.29,'#ffffff');
  const hand=group(camera,{x:0.3,z:-0.62});
  hand.position.y=-0.24;
  box(hand,steel,0,0,0,0.27,0.27,0.27);
  box(hand,'#ffc664',0,0,0,0.28,0.09,0.28,true);
  const counters=[];
  for(let i=0;i<4;i++) {
    const counter=group(reactor,{x:0,z:0,yaw:i*Math.PI/2});
    box(counter,dark,0,3.26,1.41,1.15,0.59,0.09);
    counters.push(Array.from({length:c.total+c.bonus+1},(_,j)=>label(counter,String(j),0,3.26,1.47,0.87,0.46,'#ffffff')));
  }
  return g=>{
    const yaw=-g.deck.bodies[g.deck.active].yaw;
    const aim=g.build?null:focus(g);
    const cell=targetCell(g);
    monitor(g);
    for(const grid of grids) grid(g,cell);
    const pool=free(g.home.net);
    for(const digits of counters) digits.forEach((m,i)=>m.visible=i===pool);
    glow(g.home.net.clocked?'#ff984c':'#70eaff');
    hand.visible=g.deck.active===2 && !!g.deck.bodies[2].carried;
    machines.forEach(update=>update(g,yaw));
    devices.forEach(update=>update(g,aim));
  };
}

function powerMonitor(scene) {
  const surface=document.createElement('canvas');
  surface.width=768;
  surface.height=512;
  const ctx=surface.getContext('2d');
  const map=new T.CanvasTexture(surface);
  map.colorSpace=T.SRGBColorSpace;
  const panel=group(scene,{x:-2.25,z:-12.43,yaw:0.1});
  box(panel,dark,0,1.92,0,1.46,1.42,0.09);
  box(panel,steel,0,1.09,0,0.18,0.43,0.12);
  const display=new T.Mesh(new T.PlaneGeometry(1.39,1.31),new T.MeshBasicMaterial({map}));
  display.position.set(0,1.92,0.052);
  panel.add(display);
  let last='';
  return g=>{
    const rows=bays.map(b=>[allocation(g.home.net.feeds[b.id]),powered(g.home,b.id)]);
    const state=rows.flat().join(',');
    if(state===last) return;
    last=state;
    ctx.fillStyle='#071423';
    ctx.fillRect(0,0,768,512);
    ctx.fillStyle='#c9e6fa';
    ctx.font='bold 32px monospace';
    ctx.fillText('SHIP POWER',32,56);
    ctx.fillText('IN   OUT',548,56);
    rows.forEach(([input,output],i)=>{
      const y=112+i*82;
      ctx.fillStyle='#12273b';
      ctx.fillRect(19,y-31,730,70);
      ctx.fillStyle=bays[i].color;
      ctx.fillText(bays[i].id.toUpperCase(),34,y+16);
      for(let j=0;j<c.slots;j++) {
        ctx.fillStyle='#364a5f';
        ctx.fillRect(291+j*54,y-9,48,28);
        ctx.fillStyle=bays[i].color;
        ctx.fillRect(291+j*54,y-9,48*Math.min(1,Math.max(0,output-j)),28);
      }
      ctx.fillStyle='#bcd5e8';
      ctx.fillText(String(input),548,y+16);
      ctx.fillStyle=output<input?'#ffae57':'#ffffff';
      ctx.fillText(String(Number(output.toFixed(2))),644,y+16,98);
    });
    map.needsUpdate=true;
  };
}

const gridConfig=config.grid;
function arrow(parent,color) {
  const tip=group(parent,{x:0,z:0});
  for(const side of [-1,1]) {
    box(tip,color,side*0.115,0,0,0.077,0.028,0.33,true).rotation.y=side*0.79;
  }
  return tip;
}
function relay(scene,color) {
  const body=new T.Group();
  scene.add(body);
  box(body,dark,0,0.23,0,0.77,0.42,0.77);
  const band=box(body,color,0,gridConfig.beamY,0,0.8,0.095,0.8,true);
  band.material=band.material.clone();
  box(body,steel,0,0.59,0,0.78,0.22,0.78);
  arrow(body,'#ffffff').position.y=gridConfig.height;
  box(body,color,0,0.61,-0.41,0.36,0.13,0.06,true);
  body.remove(band);
  batch(body);
  // Keep the live band independent from the static casing.
  body.add(band);
  const gap=gridConfig.pitch-gridConfig.height;
  const collar=box(body,steel,0,gridConfig.height+gap/2,0,0.74,gap+0.05,0.74);
  return {body,band,collar};
}
function supportFrame(scene) {
  const body=new T.Group();
  scene.add(body);
  const h=gridConfig.pitch;
  for(const y of [0.055,h-0.055]) box(body,steel,0,y,0,0.8,0.11,0.8);
  for(const x of [-0.32,0.32]) for(const z of [-0.32,0.32]) {
    box(body,steel,x,h/2,z,0.12,h,0.12);
    for(const y of [0.18,h-0.18]) box(body,'#edb559',x,y,z,0.13,0.065,0.13,true);
  }
  batch(body);
  return body;
}
function drawGrid(scene,bay) {
  const {edge,pitch,height}=gridConfig;
  const cols=bay.cols??edge,rows=bay.rows??edge;
  const floor=group(scene,bay);
  for(let x=-cols;x<=cols;x++) for(let z=-rows;z<=rows;z++) {
    box(floor,(x+z)%2?'#203246':'#24384e',x*pitch,0.033,z*pitch,pitch-0.035,0.06,pitch-0.035);
    for(const s of [-1,1]) box(floor,'#8095ac',x*pitch+s*0.39,0.068,z*pitch+0.39,0.075,0.008,0.04,true);
  }
  batch(floor);
  const selection=new T.Group();
  scene.add(selection);
  for(const side of [-1,1]) {
    box(selection,'#ffd26c',side*0.45,0,0,0.045,0.04,0.94,true);
    box(selection,'#ffd26c',0,0,side*0.45,0.94,0.04,0.045,true);
  }
  const outline=new T.Group();
  scene.add(outline);
  for(const a of [-1,1]) for(const b of [-1,1]) {
    box(outline,'#ffd26c',a*0.42,0,b*0.42,0.028,1,0.028,true);
    box(outline,'#ffd26c',a*0.42,b*0.5,0,0.028,0.028,0.86,true);
    box(outline,'#ffd26c',0,b*0.5,a*0.42,0.86,0.028,0.028,true);
  }
  batch(outline);
  const frames=[];
  const ghost=arrow(selection,'#ffd26c');
  const pool=[],lines=new Map();
  function rayFor(color) {
    if(!lines.has(color)) lines.set(color,{rays:[],used:0});
    const list=lines.get(color);
    return list.rays[list.used++]??=beam(scene,color);
  }
  const scorches=new Map();
  for(const col of [-cols,cols]) for(const row of [-rows,rows]) {
    const spark=new T.Group();
    scene.add(spark);
    for(let j=0;j<6;j++) box(spark,'#ff9c39',Math.cos(j)*0.2,j*0.09-0.17,Math.sin(j)*0.2,0.04,0.15,0.04,true);
    batch(spark);
    scorches.set(key(col,row),spark);
  }
  return (g,cell)=>{
    const viewer=g.deck.bodies[g.deck.active];
    const net=g.home.net;
    const feed=bay===core?net.reactor:net.feeds[bay.id];
    const energized=new Map();
    for(const list of lines.values()) list.used=0;
    function illuminate(path,color,level,cracked=false,boost=net.clocked) {
      for(const [i,{from,to}] of path.entries()) {
        energized.set(from,color);
        rayFor(color)(world(bay,from.col,from.row),to,level,g.time-i*0.45,boost,cracked,from.layer,viewer);
      }
    }
    if(bay===core) {
      for(const wall of feed.walls) if(wall.order) {
        illuminate(wall.path,net.feeds[wall.id].bay.color,share(wall),wall.cracked);
      }
      // A return circulates back into the same pool. Only disconnected
      // allocations supply stray beams that terminate against a wall.
      for(const path of feed.returns) illuminate(path,core.color,1);
      const missing=feed.walls.filter(w=>w.order && !w.path.length);
      for(let i=0;i<Math.min(missing.length,feed.openPaths.length);i++) {
        illuminate(feed.openPaths[i],net.feeds[missing[i].id].bay.color,share(missing[i]));
      }
    } else {
      const input=allocation(feed);
      for(const p of feed.pillars) {
        const level=input*share(p);
        const spark=scorches.get(key(p.col,p.row));
        spark.visible=!!(p.skew && input && p.path.length);
        if(spark.visible) {
          const first=p.path[0].from;
          const a=world(bay,first.col,first.row);
          const b={...a};
          if(Math.abs(first.col)===cols) b.x+=Math.sign(first.col)*0.72;
          else b.z+=Math.sign(first.row)*0.72;
          spark.position.set(b.x,gridConfig.beamY+first.layer*pitch,b.z);
          spark.rotation.y=g.time*4;
          energized.set(first,bay.color);
          rayFor(bay.color)(a,b,input*p.blocks/2,g.time,false,p.cracked,first.layer,viewer);
        }
        if(level) illuminate(p.path,bay.color,level,p.cracked,net.clocked || g.time-p.flash<c.flash);
      }
    }
    for(const {used,rays} of lines.values()) for(let i=used;i<rays.length;i++) rays[i](null,null,0);
    let index=0;
    for(const block of feed.relays.values()) {
      const {body,band,collar}=pool[index]??=relay(scene,bay.color);
      const above=key(block.col,block.row,block.layer+1);
      collar.visible=feed.relays.has(above) || feed.supports.has(above);
      const pos=world(bay,block.col,block.row);
      body.visible=relayVisible(viewer,bay,block);
      body.position.set(pos.x,block.layer*pitch,pos.z);
      body.rotation.y=-block.dir*Math.PI/2;
      band.material.color.set(energized.get(block)??'#34465a');
      index++;
    }
    for(;index<pool.length;index++) pool[index].body.visible=false;
    let count=0;
    for(const block of feed.supports.values()) {
      const frame=frames[count++]??=supportFrame(scene);
      const pos=world(bay,block.col,block.row);
      frame.position.set(pos.x,block.layer*pitch,pos.z);
      frame.visible=relayVisible(viewer,bay,block);
    }
    for(;count<frames.length;count++) frames[count].visible=false;
    const selected=cell?.feed===feed;
    outline.visible=selected && !!cell.block;
    selection.visible=selected && cell.placeLayer!==null;
    if(selected) {
      const pos=world(bay,cell.col,cell.row);
      const h=cell.block?.support || cell.covered?pitch:height;
      outline.scale.y=h;
      outline.position.set(pos.x,cell.layer*pitch+h/2,pos.z);
      selection.position.set(pos.x,cell.placeLayer*pitch+0.09,pos.z);
      ghost.visible=!cell.block && !g.supportMode;
      ghost.rotation.y=-(g.direction??0)*Math.PI/2;
    }
  };
}

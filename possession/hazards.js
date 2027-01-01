import * as T from 'three';
import {box,label,batch} from './shapes.js';
import {bays,hardware,core,storage} from './layout.js';
import {share,allocation,delivered,free,focus} from './engineering.js';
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
  return (start,end,level,time,boost,cracked)=>{
    const flicker=cracked?Math.sin(time*c.sputter)*Math.cos(time*c.sputter*0.6):1;
    line.visible=level>0 && flicker>-0.42;
    if(!line.visible) return;
    const radius=c.radius*Math.sqrt(level)*(boost?c.surge:1)*(cracked?0.68+0.4*flicker:1);
    line.position.lerpVectors(start,end,0.5);
    line.lookAt(end);
    line.scale.set(radius,radius,start.distanceTo(end));
    pulse.position.z=(time*c.pulse)%1-0.5;
    center.visible=flicker>0;
    halos.forEach((m,i)=>m.material.opacity=(boost?0.47:0.28)*Math.min(1,level)/(i+1));
  };
}
function machine(scene,bay) {
  const obj=group(scene,bay);
  const {color,x,z}=bay;
  cylinder(obj,dark,0.12,1.22,0.24);
  cylinder(obj,steel,1.38,0.89,2.5);
  const light=cylinder(obj,color,1.63,0.96,1.26,true);
  for(const y of [0.28,0.89,2.31,2.69]) cylinder(obj,dark,y,1.06,0.14);
  for(let i=0;i<8;i++) {
    const a=i*Math.PI/4;
    box(obj,steel,Math.cos(a),1.45,Math.sin(a),0.19,2.5,0.19);
  }
  const side=Math.sign(x);
  const door=group(scene,{x:side*6.93,z,yaw:-side*Math.PI/2});
  box(door,steel,0,3.53,0,3.55,0.92,0.27);
  label(door,bay.name.toUpperCase(),0,3.55,0.15,3.08,0.34,color);
  for(const s of [-1,1]) box(door,color,s*1.43,1.55,0,0.085,3.1,0.23,true);
  box(door,color,0,0.03,0,2.85,0.035,0.28,true);
  batch(door);
  const sign=label(obj,bay.name.toUpperCase(),0,3.1,0,3.4,0.38,color);
  return (g,yaw)=>{
    sign.rotation.y=yaw;
    light.material.color.set(color).multiplyScalar(delivered(g.home.net.feeds[bay.id])/c.slots);
  };
}
function device(scene,h,i) {
  const bay=bays.find(b=>b.id===h.id),color=bay.color;
  const obj=group(scene,h),wall=h.kind==='wall';
  const line=beam(scene,color);
  const start=new T.Vector3(),end=new T.Vector3();
  const mount=wall?1.72:0.11;
  box(obj,dark,0,mount,0,wall?0.82:1,wall?1.89:0.22,wall?0.2:1);
  const blocks=[];
  if(wall) {
    box(obj,color,0,0.65,0,0.69,0.08,0.2,true);
  } else {
    for(const y of [0.68,1.64]) {
      const block=group(obj,{x:0,z:0});
      box(block,steel,0,y,0,0.88,0.9,0.88);
      box(block,dark,0,y,0,0.91,0.6,0.91);
      blocks.push(block);
    }
  }
  const emitter=box(obj,color,0,0,wall?0.14:0,wall?0.62:0.93,wall?1.51:0.24,wall?0.11:0.93,true);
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
  const burn=group(scene,{x:h.x,z:h.z});
  if(!wall) {
    burn.position.x=h.x+(bay.x-h.x)*0.55;
    burn.position.z=h.z;
    cylinder(burn,'#180e0f',0.045,0.38,0.025);
    for(let j=0;j<6;j++) box(burn,'#ff9c39',Math.cos(j)*0.21,0,Math.sin(j)*0.21,0.04,0.16,0.04,true);
  }
  return (g,aim)=>{
    const n=g.home.net,d=n.devices[i],time=g.time+i*0.17;
    const input=allocation(n.feeds[h.id]);
    const power=wall?(d.order?share(d):0):input*d.blocks/2*(d.cracked?0.5:1);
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
    burn.visible=d.skew && !!power;
    if(burn.visible) burn.children.slice(1).forEach((m,j)=>m.position.y=0.15+(time*2+j*0.18)%0.7);
    if(wall) {
      start.set(core.x,2.12,core.z);
      end.set(d.x,y,d.z);
    } else {
      start.set(d.x,y,d.z);
      if(d.skew) end.copy(burn.position);
      else end.set(bay.x,1.64,bay.z);
    }
    if(d.kind==='pillar' && g.time-d.flash<c.flash) {
      const burst=1-(g.time-d.flash)/c.flash;
      line(start,end,power*(1+burst*c.surge),time,true,d.cracked);
    } else line(start,end,power,time,n.clocked,d.cracked);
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
  const devices=hardware.map((h,i)=>device(scene,h,i));
  const machines=bays.map(b=>machine(scene,b));
  const reactor=group(scene,core);
  cylinder(reactor,steel,2,0.67,4);
  const glow=cylinder(reactor,'#70eaff',2,0.72,3.2,true);
  for(const y of [0.25,0.54,1.12,2.82,3.43,3.78]) cylinder(reactor,dark,y,0.99,0.19);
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
  const counter=group(reactor,{x:0,z:0});
  box(counter,dark,0,1.78,0.76,1.15,0.73,0.09);
  const digits=Array.from({length:c.total+c.bonus+1},(_,i)=>label(counter,String(i),0,1.8,0.82,0.89,0.53,'#ffffff'));
  return g=>{
    const yaw=-g.deck.bodies[g.deck.active].yaw;
    const aim=focus(g);
    const pool=free(g.home.net);
    digits.forEach((m,i)=>m.visible=i===pool);
    counter.rotation.y=yaw;
    glow.material.color.set(g.home.net.clocked?'#ff984c':'#70eaff');
    hand.visible=g.deck.active===2 && !!g.deck.bodies[2].carried;
    machines.forEach(update=>update(g,yaw));
    devices.forEach(update=>update(g,aim));
  };
}

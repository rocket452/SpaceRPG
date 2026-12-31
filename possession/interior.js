import * as T from 'three';
import { config } from './config.js';
import { walls, fixtures } from './deck.js';
import { box, batch, label } from './shapes.js';

const panel = '#a5b5c3', trim = '#42536a', edge = '#223044', dark = '#101d2b';
const white = '#e3f9ff', gold = '#ffc456', mint = '#62e6db';
const height = 4;

function bulkhead(group, wall) {
  const {x1,x2,z1,z2} = wall;
  const x = (x1+x2)/2, z = (z1+z2)/2, w = x2-x1, d = z2-z1;
  const slab = (color,y,h,expand=0) => box(group,color,x,y,z,w+expand,h,d+expand);
  slab(panel,2,4);
  slab(trim,0.51,1.02,0.04);
  slab(edge,0.13,0.26,0.09);
  slab(edge,3.67,0.66,0.05);
  slab(trim,3.26,0.2,0.08);
  slab(edge,1.17,0.06,0.04);
  const count = Math.ceil(Math.max(w,d) / 2.8);
  for (let n=1; n<count; n++) {
    const t = n/count - 0.5;
    box(group,trim,x+(w>d?w*t:0),2,z+(w<d?d*t:0),
      w>d?0.026:w+0.03,3,w<d?0.026:d+0.03);
  }
}

function doorway(parent,x,z,width,angle,front,back,color) {
  const frame = new T.Group();
  frame.position.set(x,0,z);
  frame.rotation.y = angle;
  parent.add(frame);
  box(frame,edge,0,3.47,0,width+0.55,1.06,0.57);
  box(frame,color,0,2.95,0,width,0.055,0.61,true);
  for (const side of [1,-1]) {
    box(frame,trim,side*(width/2+0.1),1.48,0,0.2,2.96,0.55);
    box(frame,color,side*(width/2+0.1),1.44,0,0.09,2.48,0.57,true);
    label(frame,side===1?front:back,0,3.36,side*0.3,width-0.25,0.43,white,side===1?0:Math.PI);
  }
  batch(frame);
}

function bridgeWindow(g) {
  box(g,edge,0,0.39,-18,14,0.78,0.55);
  box(g,trim,0,0.8,-18,14,0.12,0.78);
  box(g,edge,0,3.8,-18,14,0.4,0.64);
  for (const s of [-1,1]) {
    box(g,trim,6.6*s,2,-18,0.86,4,0.55);
    box(g,edge,4.72*s,2.17,-18,0.24,3.48,0.53).rotation.z = -s*0.31;
    for (const z of [-16.6,-12.8,-9.1]) {
      box(g,edge,6.91*s,2,z,0.3,4,0.55);
      box(g,white,6.74*s,2.25,z,0.07,1.56,0.18,true);
    }
    box(g,edge,6.86*s,2.1,-14.7,0.3,1.5,2.66);
    label(g,s>0?'BRIDGE':'01   /   BRIDGE',6.69*s,2.1,-14.7,2.16,0.38,white,-s*Math.PI/2);
  }
}

function consoleAt(g,{role,x,z,w,d}) {
  const desk = new T.Group();
  desk.position.set(x,0,z);
  desk.rotation.y = -config.crew[role].yaw;
  if (role===0) desk.rotation.y = 0;
  g.add(desk);
  const color = config.crew[role].color;
  const depth = Math.min(w,d);
  box(desk,edge,0,0.47,0,2,0.94,depth*0.8);
  box(desk,trim,0,0.12,0,2.45,0.24,depth);
  box(desk,panel,0,0.87,0,2.5,0.25,depth-0.018);
  box(desk,color,0,0.66,depth*0.41,1.95,0.055,0.05,true);
  const screen = new T.Group();
  desk.add(screen);
  screen.position.set(0,1.04,0);
  screen.rotation.x = -1.18;
  box(screen,edge,0,0,0,2.43,0.85,0.1);
  box(screen,dark,0,0,0.06,2.27,0.72,0.025,true);
  label(screen,config.crew[role].name.toUpperCase(),-0.47,0.13,0.08,1.09,0.2,color);
  for(let i=0; i<8; i++) {
    box(screen,i<5?color:trim,-0.94+i*0.135,-0.16,0.08,0.11,0.07,0.01,true);
    box(screen,i%3?trim:color,0.19+i*0.12,0,0.08,0.066,0.13+(i*5%7)*0.05,0.01,true);
  }
  for (const s of [-1,1]) box(desk,trim,s*1.2,1.04,0,0.12,0.25,depth);
  batch(screen);
  batch(desk);
}

function roomSigns(g) {
  // Put the room name and the way back to the loop in sight from each station.
  box(g,edge,-2.45,2.07,17.92,4.25,1.28,0.18);
  label(g,'ENGINEERING',-2.45,2.23,17.81,3.6,0.5,white,Math.PI);
  label(g,'←   REACTOR',-2.45,1.78,17.81,2.4,0.26,config.crew[2].color,Math.PI);
  box(g,edge,3.33,1.84,-1.7,0.15,0.85,2.62);
  label(g,'ARMORY',3.23,1.96,-1.7,1.76,0.24,white,-Math.PI/2);
  label(g,'AIRLOCK   →',3.23,1.68,-1.7,1.26,0.16,config.crew[3].color,-Math.PI/2);
}

function equipment(g) {
  for (const obj of fixtures) {
    const {type,x,z,w,d} = obj;
    if (type==='console') consoleAt(g,obj);
    if (type==='locker') {
      box(g,trim,x,1.32,z,w,2.64,d);
      for (const y of [0.12,2.52]) box(g,edge,x,y,z,w+0.02,0.24,d+0.02);
      box(g,gold,x,1.9,z,w+0.025,0.07,d+0.025);
    }
    if (type==='core') {
      box(g,edge,x,2,z,w*0.73,4,d*0.73);
      for (const y of [0.3,1,3,3.7]) box(g,trim,x,y,z,w,0.52,d);
      for (const y of [1.45,1.81,2.17,2.53]) box(g,mint,x,y,z,w*0.86,0.21,d*0.86,true);
      label(g,'REACTOR',x,3,z-d/2-0.01,2,0.32,white,Math.PI);
    }
  }
}

export function buildInterior(scene) {
  const g = new T.Group();
  scene.add(g);
  walls.filter(w => w.z2 !== -18).forEach(w => bulkhead(g,w));
  bridgeWindow(g);
  equipment(g);
  roomSigns(g);
  box(g,'#364658',0,-0.08,0,14,0.16,36);
  box(g,trim,0,height+0.08,0,14,0.16,36);
  for(let z=-18; z<=18; z+=2) {
    box(g,edge,0,0.002,z,14,0.004,0.03);
    box(g,edge,0,3.97,z,14,0.06,0.11);
  }
  for(let x=-6; x<=6; x+=2) box(g,edge,x,0.002,0,0.03,0.004,36);
  for(const s of [-1,1]) {
    for(const x of [1.6,5.3]) {
      box(g,edge,s*x,3.91,0,0.65,0.15,36);
      for(let z=-16; z<=16; z+=4) box(g,white,s*x,3.82,z,0.32,0.05,3.55,true);
    }
    box(g,edge,s*5.3,0.005,0,2.35,0.01,13);
    box(g,gold,s*5.3,0.013,0,0.085,0.008,13);
    box(g,gold,0,0.013,s*6.5,10.65,0.01,0.085);
    box(g,mint,s*1.18,0.015,0,0.06,0.009,9.55);
    for (const z of [-10,10]) box(g,gold,s*1.18,0.015,z*0.92,0.06,0.009,5.4);
    for (const z of [-6.5,0,6.5]) {
      box(g,edge,s*6.93,2.1,z,0.2,0.84,3);
      label(g,s>0?'←  BRIDGE    /    ENG  →':'←  ENG    /    BRIDGE  →',s*6.81,2.1,z,2.8,0.27,gold,-s*Math.PI/2);
    }
  }
  doorway(g,0,-8,3.3,0,'BRIDGE','CORRIDOR',gold);
  doorway(g,0,8,3.3,0,'CORRIDOR','ENGINEERING','#ff9265');
  doorway(g,0,-4.8,2.9,0,'CORRIDOR','ARMORY','#bbabff');
  doorway(g,0,1.5,2.9,0,'ARMORY','AIRLOCK',mint);
  doorway(g,-3.55,-1.7,2.8,Math.PI/2,'CORRIDOR','ARMORY','#bbabff');
  doorway(g,3.55,3.25,2.7,Math.PI/2,'AIRLOCK','CORRIDOR',mint);
  box(g,edge,-3.36,1.56,3.18,0.1,3.12,2.4);
  for (const z of [2.62,3.74]) box(g,trim,-3.29,1.48,z,0.1,2.96,1.06);
  label(g,'AIRLOCK',-3.22,1.9,3.18,1.9,0.31,white,Math.PI/2);
  batch(g);
}

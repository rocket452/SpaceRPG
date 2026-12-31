import * as T from 'three';
import {box,label,batch} from './shapes.js';
import {points,problems} from './damage.js';
import {cables,engineer,sockets} from './engineering.js';
import {config} from './config.js';
import {roomAt} from './deck.js';
import {distance} from './navigation.js';

function layCables(scene) {
  const floor=new T.Group();
  scene.add(floor);
  Object.values(cables).forEach(({line,color,joints},level)=>{
    const y=0.028+level*0.004;
    for(let i=1;i<line.length;i++) {
      const a=line[i-1],b=line[i];
      const x=(a.x+b.x)/2,z=(a.z+b.z)/2;
      const angle=Math.atan2(b.x-a.x,b.z-a.z);
      box(floor,'#122434',x,y,z,0.145,0.022,distance(a,b)+0.12).rotation.y=angle;
      box(floor,color,x,y+0.014,z,0.057,0.008,distance(a,b)+0.05,true).rotation.y=angle;
    }
    for(const p of joints) {
      box(floor,'#152331',p.x,0.064,p.z,0.32,0.072,0.33);
      for(const s of [-1,1]) box(floor,color,p.x+0.1*s,0.103,p.z,0.04,0.01,0.22,true);
    }
  });
  batch(floor);
}

function stores(scene) {
  const x=5.06,z=config.engineering.storage.z;
  box(scene,'#122538',x,1.32,z,0.44,2.5,2.35);
  label(scene,'STORES',x-0.24,2.28,z,1.87,0.31,'#ffe1a6',-Math.PI/2);
  box(scene,'#e7593c',x-0.29,1.48,z-0.68,0.22,0.77,0.36);
  box(scene,'#f2f4e9',x-0.42,1.53,z-0.68,0.02,0.18,0.36,true);
  box(scene,'#232b37',x-0.29,1.94,z-0.68,0.2,0.15,0.48);
  label(scene,'T',x-0.25,0.85,z-0.68,0.3,0.23,'#fb856c',-Math.PI/2);
  label(scene,'F    SPARES',x-0.25,0.85,z+0.35,1.12,0.23,'#95efe0',-Math.PI/2);
  const units=Array.from({length:config.engineering.spares},(_,i)=>{
    const width=1.22/config.engineering.spares;
    return box(scene,'#80deca',x-0.28,1.52,z-0.26+(i+0.5)*width,0.24,0.73,width*0.76,true);
  });
  return stock=>units.forEach((u,i)=>u.visible=i<stock);
}

// A physical screen on the original engineering console. It reports circuits,
// rooms and supply count, leaving diagnosis to the crew.
function statusBoard(scene) {
  const canvas=document.createElement('canvas');
  canvas.width=832;
  canvas.height=390;
  const ctx=canvas.getContext('2d');
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  const screen=new T.Mesh(new T.PlaneGeometry(1.79,0.84),new T.MeshBasicMaterial({map:texture}));
  screen.position.set(-2.6,1.73,14.17);
  screen.rotation.y=Math.PI;
  scene.add(screen);
  box(scene,'#23384c',-2.6,1.73,14.24,1.89,0.94,0.13);
  let previous;
  return (g,jobs)=>{
    const rows=Object.entries(cables).map(([id,cable])=>{
      const part=g.home.parts[id],job=jobs.find(j=>j.id===id);
      const state=part.offline?'OFFLINE':part.fault?'CHECK':part.jury?'PATCHED':part.rerouted?'REROUTED':job?'CHECK':'READY';
      return [id,cable.color,job?.room || roomAt(points[id]),state];
    });
    const key=JSON.stringify([rows,g.engineering.stock]);
    if(key===previous) return;
    previous=key;
    ctx.fillStyle='#071724';
    ctx.fillRect(0,0,832,390);
    ctx.fillStyle='#ffbe82';
    ctx.font='bold 31px monospace';
    ctx.fillText('POWER DISTRIBUTION',29,49);
    ctx.fillText('SPARES   '+g.engineering.stock,610,49);
    rows.forEach(([id,color,room,state],i)=>{
      const y=110+i*60;
      ctx.fillStyle='#112736';
      ctx.fillRect(22,y-36,788,49);
      ctx.fillStyle=color;
      ctx.fillRect(22,y-36,10,49);
      ctx.fillText(id.toUpperCase(),51,y);
      ctx.fillStyle='#aeccdc';
      ctx.fillText(room,317,y);
      ctx.fillStyle=state==='READY'?'#80dfbd':'#ff9469';
      ctx.fillText(state,610,y);
    });
    texture.needsUpdate=true;
  };
}

function carriedTool(camera) {
  const tool=new T.Group();
  camera.add(tool);
  tool.position.set(0.28,-0.22,-0.52);
  tool.rotation.x=-0.25;
  const unit=box(tool,'#8cf6dd',0,0,0,0.16,0.25,0.11);
  unit.material=unit.material.clone();
  box(tool,'#1a2c3f',0,-0.04,0,0.18,0.068,0.13);
  const nozzle=box(tool,'#1d3347',-0.06,0.14,0,0.25,0.04,0.06);
  const spray=new T.Group();
  tool.add(spray);
  for(let i=0;i<10;i++) box(spray,'#e3ffff',0,0,0,0.026,0.026,0.04,true);
  return g=>{
    const item=engineer(g).carried;
    tool.visible=g.deck.active===2 && !!item && !g.deck.exterior;
    if(!tool.visible) return;
    unit.material.color.set(item==='Extinguisher'?'#ec573c':item==='Burnt'?'#473932':'#90edce');
    nozzle.visible=item==='Extinguisher';
    spray.visible=g.work?.action==='Extinguish';
    if(spray.visible) spray.children.forEach((m,i)=>{
      const t=(g.time*2+i*0.1)%1;
      m.position.set(-0.18-t*0.19,0.14+t*0.12*Math.cos(i),-t);
    });
  };
}

function marker(scene,hull,id,p) {
  const root=new T.Group();
  scene.add(root);
  const lamp=box(root,'#ff7745',0,3.46,0,0.7,0.23,0.7,true);
  const smoke=new T.Group();
  hull.add(smoke);
  for(let i=0;i<5;i++) box(smoke,i?'#525966':'#ff802d',0,0,0,1,1,1,!i);
  const scorch=box(root,'#251d20',0,0.12,0,0.94,0.027,0.77);
  const plume=new T.Group(),flame=new T.Group(),sparks=new T.Group();
  root.add(plume,flame,sparks);
  for(let i=0;i<7;i++) {
    box(sparks,i%2?'#fff9c3':'#ffb147',0,0,0,0.028,0.13,0.028,true);
    box(plume,i%2?'#555768':'#383847',0,0,0,1,1,1);
    box(flame,i%2?'#ff6229':'#ffcb49',Math.cos(i)*0.25,0,Math.sin(i)*0.25,0.25,1,0.25,true);
  }
  let sign,socket;
  if(id!=='Corridor') {
    sign=label(scene,id.toUpperCase(),p.x,2.65,p.z,1.9,0.31,cables[id].color);
    box(scene,'#172335',p.x,0.08,p.z,0.58,0.10,0.54);
    socket=box(scene,cables[id].color,p.x,0.15,p.z,0.39,0.07,0.36,true);
  }
  return (g,job,body)=>{
    if(sign) {
      sign.rotation.y=-body.yaw;
      socket.visible=!g.home.parts[id].empty;
    }
    smoke.visible=root.visible=!!job;
    if(!job) return;
    root.position.set(job.point.x,0,job.point.z);
    smoke.position.set(-job.point.z*0.57,1.85,job.point.x*0.88);
    const time=g.time;
    lamp.visible=Math.sin(time*9)>-0.3;
    sparks.visible=job.type==='Conduit';
    scorch.visible=job.type==='Component';
    flame.visible=job.type==='Fire';
    plume.visible=flame.visible || sparks.visible || (scorch.visible && !g.home.parts[id].empty);
    if(sparks.visible) sparks.children.forEach((m,i)=>{
      const t=(time*1.6+i*0.13)%1;
      m.position.set(Math.cos(i*2.4)*t,0.16+4*t-4*t*t,Math.sin(i*2.4)*t);
      m.rotation.z=6*t+i;
      m.visible=t<0.86;
    });
    if(flame.visible) flame.children.forEach((m,i)=>{
      m.scale.y=0.95+0.56*Math.sin(time*9+i*3);
      m.position.y=0.12+m.scale.y/2;
    });
    if(plume.visible) plume.children.forEach((m,i)=>{
      const t=(time*0.49+i/7)%1;
      m.position.set(Math.sin(i)*t*0.4,0.2+2.4*t,0.3*Math.cos(i)*t);
      m.scale.setScalar((sparks.visible?0.13:0.46)*(1-t*t));
      m.rotation.set(t,i,t);
    });
    smoke.children.forEach((m,i)=>{
      const t=(time+i*0.5)%2;
      m.position.set(t*0.4,i?t*2:0,i*0.2);
      m.scale.setScalar(i?1.6-t*0.6:1);
      if(!i) m.visible=flame.visible;
    });
  };
}

export function hazards(inside,hull,camera) {
  layCables(inside);
  const vapor=coolantEffects(inside);
  const board=statusBoard(inside),stock=stores(inside),tool=carriedTool(camera);
  const light=new T.PointLight('#ff5827',0,8);
  inside.add(light);
  const sites=Object.entries({...sockets,Corridor:config.engineering.hall})
    .map(([id,p])=>[id,marker(inside,hull,id,p)]);
  return g=>{
    const jobs=problems(g),body=g.deck.bodies[g.deck.active];
    const nearby=jobs.find(j=>j.room===roomAt(body));
    light.visible=!!nearby;
    if(nearby) {
      light.position.set(nearby.point.x,2.7,nearby.point.z);
      light.intensity=12+9*Math.sin(g.time*8)+3*Math.sin(g.time*19);
    }
    for(const [id,update] of sites) update(g,jobs.find(j=>j.id===id),body);
    vapor(g,body);
    board(g,jobs);
    stock(g.engineering.stock);
    tool(g);
  };
}

function coolantEffects(scene) {
  const cfg=config.engineering;
  const fog=new T.FogExp2('#b0c9d1',0);
  const valves=Object.entries(cfg.valves).map(([id,p])=>{
    const group=new T.Group();
    scene.add(group);
    group.position.set(p.x,0,p.z);
    box(group,'#334659',0,0.65,0,0.13,1.3,0.13);
    const wheel=new T.Mesh(new T.TorusGeometry(0.23,0.044,6,16),new T.MeshBasicMaterial({color:'#ffb42c',fog:false}));
    group.add(wheel);
    wheel.position.y=1.32;
    for(const angle of [0,Math.PI/2]) box(wheel,'#ffb42c',0,0,0,0.44,0.044,0.04,true).rotation.z=angle;
    const jet=new T.Group();
    group.add(jet);
    for(let i=0;i<8;i++) box(jet,'#c6dee6',0,0,0,1,1,1,true);
    return (g,body)=>{
      const part=g.home.parts[id];
      group.visible=part.fault==='Coolant leak';
      if(!group.visible) return;
      group.rotation.y=-body.yaw;
      jet.visible=!part.closed;
      wheel.material.color.set(part.closed?'#65e8c8':'#ffb42c');
      jet.children.forEach((m,i)=>{
        const t=(g.time+i/jet.children.length)%1;
        m.position.set(Math.sin(i)*t*0.45,1.65+t*1.7,0);
        m.scale.setScalar(t*0.54);
      });
    };
  });
  return (g,body)=>{
    fog.density=g.rooms[roomAt(body)].steam*cfg.fogDensity;
    scene.fog=fog.density?fog:null;
    valves.forEach(update=>update(g,body));
  };
}

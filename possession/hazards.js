import * as T from 'three';
import {box,label} from './shapes.js';
import {points,problems} from './damage.js';

export function hazards(inside,hull) {
  const markers={};
  for(const [id,p] of Object.entries({...points,Corridor:{x:0,z:-6.4}})) {
    const lamp=box(inside,'#ff7745',p.x,3.46,p.z,0.7,0.23,0.7,true);
    const sign=label(inside,id.toUpperCase(),p.x,2.65,p.z,1.9,0.31,'#fff3ba');
    const smoke=new T.Group();
    smoke.position.set(-p.z*0.57,1.85,p.x*0.88);
    hull.add(smoke);
    for(let i=0;i<5;i++) box(smoke,i?'#525966':'#ff802d',0,0,0,1,1,1,!i);
    const flame=box(inside,'#ff7339',p.x,0.45,p.z,0.42,0.9,0.45,true);
    const sparks=new T.Group();
    sparks.position.set(p.x,0.8,p.z);
    inside.add(sparks);
    for(let i=0;i<7;i++) box(sparks,i%2?'#fff0ca':'#ffb147',0,0,0,0.025,0.11,0.025,true);
    markers[id]={lamp,sign,smoke,flame,sparks};
  }
  return g=>{
    const jobs=problems(g);
    for(const [id,{lamp,sign,smoke,flame,sparks}] of Object.entries(markers)) {
      const job=jobs.find(j=>j.id===id);
      sign.rotation.y=-g.deck.bodies[g.deck.active].yaw;
      sign.visible=id!=='Corridor'||!!job;
      lamp.visible=smoke.visible=!!job;
      lamp.scale.y=0.24+0.15*Math.sin(g.time*9);
      flame.visible=job?.type==='Fire';
      flame.scale.y=1+0.4*Math.sin(g.time*18);
      sparks.visible=!!job && !g.deck.exterior;
      if(sparks.visible) sparks.children.forEach((p,i)=>{
        const t=(g.time*1.6+i*0.13)%1;
        p.position.set(Math.cos(i*2.4)*t,2*t-2.75*t*t,Math.sin(i*2.4)*t);
        p.rotation.z=6*t+i;
        p.visible=t<0.86;
      });
      smoke.children.forEach((p,i)=>{
        const t=(g.time+i*0.5)%2;
        p.position.set(t*0.4,i?t*2:0,i*0.2);
        p.scale.setScalar(i?1.6-t*0.6:flame.scale.y);
        if(!i) p.visible=flame.visible;
      });
    }
  };
}

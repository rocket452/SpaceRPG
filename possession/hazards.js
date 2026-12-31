import * as T from 'three';
import {box,label} from './shapes.js';
import {points,problems} from './damage.js';

export function hazards(inside,outside) {
  const markers={};
  for(const [id,p] of Object.entries({...points,Corridor:{x:0,z:-6.4}})) {
    const lamp=box(inside,'#ff7745',p.x,3.46,p.z,0.7,0.23,0.7,true);
    const sign=label(inside,id.toUpperCase(),p.x,2.65,p.z,1.9,0.31,'#fff3ba');
    const smoke=new T.Group();
    const local=new T.Vector3(-p.z*0.68,1.8,p.x).applyAxisAngle(new T.Vector3(0,1,0),1.15);
    smoke.position.copy(local).add(new T.Vector3(-4,-2,0));
    outside.add(smoke);
    for(let i=0;i<5;i++) box(smoke,i?'#525966':'#ff802d',0,0,0,1,1,1,!i);
    const flame=box(inside,'#ff7339',p.x,0.45,p.z,0.42,0.9,0.45,true);
    markers[id]={lamp,sign,smoke,flame};
  }
  return g=>{
    const jobs=problems(g);
    for(const [id,{lamp,sign,smoke,flame}] of Object.entries(markers)) {
      const job=jobs.find(j=>j.id===id);
      sign.rotation.y=-g.deck.bodies[g.deck.active].yaw;
      sign.visible=id!=='Corridor'||!!job;
      lamp.visible=smoke.visible=!!job;
      lamp.scale.y=0.24+0.15*Math.sin(g.time*9);
      flame.visible=job?.type==='Fire';
      flame.scale.y=1+0.4*Math.sin(g.time*18);
      smoke.children.forEach((p,i)=>{
        const t=(g.time+i*0.5)%2;
        p.position.set(t*0.4,i?t*2:0,i*0.2);
        p.scale.setScalar(i?1.6-t*0.6:flame.scale.y);
        if(!i) p.visible=flame.visible;
      });
    }
  };
}

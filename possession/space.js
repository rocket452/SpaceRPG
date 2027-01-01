import {config} from './config.js';
import * as T from 'three';
import { box, batch, light } from './shapes.js';

const armor = '#c1cbda', steel = '#65778c', shadow = '#29374c';
function ship(enemy) {
  const hull = new T.Group();
  const paint = enemy ? '#ed6745' : '#2795ad';
  const glow = enemy ? '#ffb775' : '#6ef1ff';
  // Local bow points along +X.
  box(hull, shadow, 0,0,0, 22,2.2,5);
  box(hull, armor, 1,0.8,0, 19,1.6,4.6);
  box(hull, steel, -2,-1,0, 15,1.4,3.8);
  box(hull, paint, -4,1.7,0, 7,1.4,4);
  box(hull, shadow, -4,2.7,0, 5,0.75,3);
  box(hull, armor, -4.3,3.15,0, 5.2,0.45,3.2);
  box(hull, paint, 10,0,0, 4,2.2,4);
  for (const side of [-1,1]) {
    box(hull, glow, -3.8,2.7,side*1.51, 4.4,0.22,0.1,true);
    box(hull, steel, -5,0,side*3.2, 9,1.5,4);
    box(hull, shadow, -5,0,side*4.8, 13,2.3,2.4);
    box(hull, paint, -5,0.6,side*4.8, 11,1.6,2.55);
    box(hull, armor, -4,1.5,side*4.8, 7,0.5,2);
    box(hull, glow, -11.55,0,side*4.8, 0.25,1.6,1.8,true);
    for (let i=0; i<6; i++) box(hull,glow, 1+i*1.35,0.5,side*2.51, 0.8,0.2,0.1,true);
    if (enemy) {
      box(hull, armor, 7,-0.25,side*2.85, 13,1.1,1.2);
      box(hull, paint, 11,0.48,side*2.85, 5,0.5,1.3);
    } else {
      box(hull, paint, 4.5,0,side*2.65, 3,2.8,0.6);
      box(hull, armor, 1,-0.3,side*3.7, 8,1,2);
    }
  }
  batch(hull);
  return hull;
}

export function addSpace(scene, outside) {
  light(scene);
  scene.background = new T.Color('#081326');
  const points = [];
  for (let i=0; i<4700; i++) {
    const v = new T.Vector3().randomDirection().multiplyScalar(190);
    points.push(v.x,v.y,v.z);
  }
  const stars = new T.BufferGeometry();
  stars.setAttribute('position',new T.Float32BufferAttribute(points,3));
  scene.add(new T.Points(stars,new T.PointsMaterial({color:'#b6d7ff',size:1.55,sizeAttenuation:false})));
  const planet = new T.Mesh(new T.SphereGeometry(43,48,32),
    new T.MeshLambertMaterial({color:'#296689',flatShading:true}));
  planet.position.set(47,-27,-117);
  scene.add(planet);
  const opponent = ship(true);
  opponent.position.set(-3,3,-59);
  opponent.rotation.y = -0.54;
  scene.add(opponent);
  let home;
  if (outside) {
    home = ship(false);
    home.position.set(-4,-2,0);
    home.rotation.y = 1.15;
    home.scale.setScalar(1.3);
    scene.add(home);
  }
  return [home,opponent];
}

function maneuver(hull,s,time,enemy) {
  const base=enemy?-0.54:1.15;
  const turn=Math.sin(Math.PI*s.turn/config.battle.turn);
  const weave=s.stance==='Evasive'?Math.sin(time*0.8):0;
  const side=s.stance==='Protect side'?0.28:0;
  const approach=s.stance==='Close'?6:-s.escape*8;
  const sign=enemy?-1:1;
  const desired=(enemy?-59:0)-sign*approach;
  const dt=Math.max(0,time-(hull.userData.lastTime??time));
  hull.userData.lastTime=time;
  hull.position.z=T.MathUtils.damp(hull.position.z,desired,0.85,dt);
  hull.position.x=(enemy?-3:-4)+sign*(turn*4+weave*1.75);
  hull.rotation.set(0.3*turn+weave*0.12,base+sign*(turn*0.65+weave*0.09+side),0,'YXZ');
}

export function weapons(scene, outside, hulls) {
  const endpoints=[new T.Vector3(-4,-2,0),new T.Vector3(-3,3,-59)];
  if (!outside) endpoints[0].set(-4,1,-19*config.deckScale);
  const pool=[];
  const flashes=endpoints.map((_,i)=>box(scene,i?'#ffceb3':'#cefaff',0,0,0,1,1,1,true));
  const bubbles=endpoints.map((p,i)=>{
    const mesh=new T.Mesh(new T.SphereGeometry(1,24,12),new T.MeshBasicMaterial({
      color:i?'#ff7354':'#5fdfff',transparent:true,depthWrite:false
    }));
    mesh.position.copy(p);
    mesh.scale.set(16,6,9);
    mesh.rotation.y=i?-0.54:1.15;
    scene.add(mesh);
    return mesh;
  });
  return g=>{
    bubbles.forEach((mesh,i)=>{
      const s=i?g.enemy:g.home;
      if(hulls[i]) {
        maneuver(hulls[i],s,g.time,i);
        endpoints[i].copy(hulls[i].position);
        mesh.position.copy(endpoints[i]);
        mesh.rotation.copy(hulls[i].rotation);
      }
      mesh.visible=s.shield>0 && (outside || i===1);
      mesh.material.opacity=0.055+Math.max(0,0.32-s.quiet);
    });
    for(const flash of flashes) flash.visible=false;
    for(const m of pool) m.visible=false;
    g.shots.forEach((shot,i)=>{
      const mesh=pool[i] ??= box(scene,'#fff',0,0,0,1,1,1,true);
      if(!mesh.userData.own) {
        mesh.material=mesh.material.clone();
        mesh.userData.own=true;
      }
      const from=shot.from===g.home?0:1;
      const start=endpoints[from],end=endpoints[1-from].clone();
      const age=(shot.torpedo?config.battle.travel:config.battle.beamTime)-shot.left;
      if(age<config.feedback.muzzle) {
        const flash=flashes[from];
        flash.visible=true;
        flash.position.lerpVectors(start,end,from?0.1:outside?0.17:0.04);
        flash.scale.setScalar(2.2*(1-age/config.feedback.muzzle));
      }
      if(shot.miss) end.y+=10;
      mesh.visible=true;
      mesh.material.color.set(shot.torpedo?'#fff49c':from?'#ff7247':'#81eeff');
      mesh.position.lerpVectors(start,end,shot.torpedo?1-shot.left/config.battle.travel:0.5);
      mesh.lookAt(end);
      const width=shot.torpedo?0.65:0.17;
      mesh.scale.set(width,width,shot.torpedo?2:start.distanceTo(end));
    });
  };
}

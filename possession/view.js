import {hazards} from './hazards.js';
import * as T from 'three';
import { config } from './config.js';
import { box, batch, label } from './shapes.js';
import { buildInterior } from './interior.js';
import { addSpace, weapons } from './space.js';

function crewModel({color, name}, index) {
  const group = new T.Group();
  const suit = '#27374c';
  const capsule = new T.Mesh(new T.CapsuleGeometry(0.29,0.91,5,12),
    new T.MeshLambertMaterial({color:suit,flatShading:true}));
  capsule.position.y = 0.75;
  group.add(capsule);
  box(group,color,0,1.15,0,0.63,0.41,0.46);
  box(group,suit,0,1.06,0.25,0.48,0.46,0.13);
  box(group,color,0,1.19,0.32,0.33,0.08,0.03,true);
  for(const s of [-1,1]) {
    box(group,suit,s*0.31,0.93,0,0.13,0.62,0.28);
    box(group,color,s*0.31,1.22,0,0.16,0.22,0.32);
    box(group,suit,s*0.14,0.23,-0.03,0.23,0.46,0.38);
  }
  box(group,'#ccd9de',0,1.6,0,0.45,0.44,0.48);
  box(group,'#122338',0,1.61,-0.07,0.47,0.2,0.4);
  box(group,color,0,1.6,-0.28,0.36,0.055,0.03,true);
  const tag = new T.Group();
  tag.position.y = 2.18;
  group.add(tag);
  box(tag,'#0c1929',0,0,0,1.16,0.27,0.008,true);
  label(tag,index<0?name:(index+1)+'   '+name,0,0,0.009,1.02,0.195,color);
  batch(group);
  return {group,tag};
}

export function createView(canvas) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true});
  const camera = new T.PerspectiveCamera(config.fieldOfView,1,0.04,300);
  const inside = new T.Scene(), outside = new T.Scene();
  const bridgeShips=addSpace(inside,false);
  const fleet=addSpace(outside,true);
  const deckModel=new T.Group();
  inside.add(deckModel);
  buildInterior(deckModel);
  const displayHazards=hazards(deckModel,fleet[0],camera);
  const bridgeFire=weapons(inside,false,bridgeShips), spaceFire=weapons(outside,true,fleet);
  const rifle=new T.Group();
  camera.add(rifle);
  inside.add(camera);
  rifle.position.set(0.26,-0.23,-0.46);
  box(rifle,'#223048',0,0,0,0.16,0.18,0.55);
  box(rifle,'#7893a0',0,0.04,-0.32,0.14,0.12,0.3);
  box(rifle,'#90f6ff',0,0.11,-0.02,0.04,0.025,0.15,true);
  const muzzle=box(rifle,'#ffd683',0,0.02,-0.58,0.17,0.14,0.22,true);
  box(deckModel,'#152337',-2.13,1.5,0.53,0.1,0.88,1.24);
  label(deckModel,'RIFLES',-2.06,1.67,0.53,1,0.25,'#ffe198',Math.PI/2);
  box(deckModel,'#adb8c1',-2.04,1.38,0.53,0.12,0.13,0.92);
  box(deckModel,'#adb8c1',-2.04,1.26,0.79,0.12,0.25,0.11);
  deckModel.scale.set(config.deckScale,1,config.deckScale);
  const crew = config.crew.map(crewModel);
  const hostiles=Array.from({length:config.boarding.maximum},()=>{
    const actor=crewModel({color:'#ff5037',name:'Boarder'},-1);
    inside.add(actor.group);
    return actor;
  });
  crew.forEach(({group}) => inside.add(group));

  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect = innerWidth/innerHeight;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize',resize);

  function impact(g) {
    if (g.lastHit===undefined) return;
    const age=g.time-g.lastHit;
    const amplitude=config.feedback.angle*Math.max(0,1-age/config.feedback.shake);
    camera.rotateX(amplitude*Math.sin(age*74));
    camera.rotateZ(amplitude*Math.sin(age*53));
  }

  return function draw(g) {
    const {deck}=g;
    displayHazards(g);
    if (deck.exterior) spaceFire(g);
    else bridgeFire(g);
    if (deck.exterior) {
      // Keep both hulls inside the frame, including on narrow screens.
      const distance = Math.max(52,50/camera.aspect);
      camera.position.set(distance*0.75,distance*0.53,distance*0.7-25);
      camera.lookAt(-3,0,-25);
      impact(g);
      // The camera carries the rifle inside. The exterior scene cannot update its parent.
      camera.updateMatrixWorld(true);
      renderer.render(outside,camera);
      return;
    }
    const active = deck.bodies[deck.active];
    camera.position.set(active.x*config.deckScale,config.eyeHeight,active.z*config.deckScale);
    camera.rotation.set(active.pitch,-active.yaw,0,'YXZ');
    crew.forEach(({group,tag},i) => {
      const body = deck.bodies[i];
      group.visible = i !== deck.active && body.hp>0;
      group.position.set(body.x*config.deckScale,0,body.z*config.deckScale);
      group.rotation.y = -body.yaw;
      tag.rotation.y = body.yaw-active.yaw;
    });
    hostiles.forEach(({group,tag},i)=>{
      const b=g.boarders[i];
      group.visible=!!b?.hp;
      if (!b) return;
      group.position.set(b.x*config.deckScale,0,b.z*config.deckScale);
      group.rotation.y=-b.yaw;
      group.scale.y=g.time-b.hit<0.15?0.88:1;
      tag.rotation.y=b.yaw-active.yaw;
    });
    rifle.visible=!!active.rifle;
    rifle.rotation.x=active.reload?-0.6:0;
    muzzle.visible=g.time-active.fired<0.1;
    rifle.position.z=muzzle.visible?-0.38:-0.46;
    impact(g);
    renderer.render(inside,camera);
  };
}

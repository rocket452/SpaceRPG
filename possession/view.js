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
  label(tag,(index+1)+'   '+name,0,0,0.009,1.02,0.195,color);
  batch(group);
  return {group,tag};
}

export function createView(canvas) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true});
  const camera = new T.PerspectiveCamera(config.fieldOfView,1,0.04,300);
  const inside = new T.Scene(), outside = new T.Scene();
  addSpace(inside,false);
  addSpace(outside,true);
  buildInterior(inside);
  const displayHazards=hazards(inside,outside);
  const bridgeFire=weapons(inside,false), spaceFire=weapons(outside,true);
  const crew = config.crew.map(crewModel);
  crew.forEach(({group}) => inside.add(group));

  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect = innerWidth/innerHeight;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize',resize);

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
      renderer.render(outside,camera);
      return;
    }
    const active = deck.bodies[deck.active];
    camera.position.set(active.x,config.eyeHeight,active.z);
    camera.rotation.set(active.pitch,-active.yaw,0,'YXZ');
    crew.forEach(({group,tag},i) => {
      const body = deck.bodies[i];
      group.visible = i !== deck.active;
      group.position.set(body.x,0,body.z);
      group.rotation.y = -body.yaw;
      tag.rotation.y = body.yaw-active.yaw;
    });
    renderer.render(inside,camera);
  };
}

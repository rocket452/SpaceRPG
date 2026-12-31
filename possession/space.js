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
  if (outside) {
    const home = ship(false);
    home.position.set(-4,-2,0);
    home.rotation.y = 1.15;
    home.scale.setScalar(1.3);
    scene.add(home);
  }
}

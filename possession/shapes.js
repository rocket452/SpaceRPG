import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const cube = new T.BoxGeometry();
const paints = new Map();
export function box(parent, color, x, y, z, w, h, d, lit = false) {
  const key = color + ':' + lit;
  if (!paints.has(key)) {
    const Material = lit ? T.MeshBasicMaterial : T.MeshLambertMaterial;
    paints.set(key, new Material({color}));
  }
  const mesh = new T.Mesh(cube, paints.get(key));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}

// Bake the stationary boxes into two vertex-coloured meshes for the whole deck.
export function batch(group) {
  const parts = [[], []];
  for (const child of [...group.children]) {
    if (child.geometry !== cube) continue;
    child.updateMatrix();
    const piece = cube.clone().applyMatrix4(child.matrix);
    const colors = new Float32Array(piece.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) child.material.color.toArray(colors, i);
    piece.setAttribute('color', new T.BufferAttribute(colors, 3));
    parts[child.material.isMeshBasicMaterial ? 1 : 0].push(piece);
    group.remove(child);
  }
  parts.forEach((list, i) => {
    if (!list.length) return;
    const Material = i ? T.MeshBasicMaterial : T.MeshLambertMaterial;
    group.add(new T.Mesh(mergeGeometries(list), new Material({vertexColors: true})));
    list.forEach(piece => piece.dispose());
  });
}

export function label(parent, text, x, y, z, width, height, color, yaw = 0) {
  const canvas = document.createElement('canvas');
  canvas.height = 128;
  canvas.width = Math.round(128 * width / height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.font = 'bold 92px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, 68, canvas.width - 8);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const sign = new T.Mesh(new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({map, transparent: true, depthWrite: false}));
  sign.position.set(x,y,z);
  sign.rotation.y = yaw;
  parent.add(sign);
  return sign;
}

export function light(scene) {
  scene.add(new T.HemisphereLight(0xf1f8ff, 0x9cb4d5, 1.8));
  const key = new T.DirectionalLight(0xfff5dc, 2);
  key.position.set(-4,7,3);
  scene.add(key);
  const fill = new T.DirectionalLight(0xa2d8ff, 0.7);
  fill.position.set(5,1,-4);
  scene.add(fill);
}

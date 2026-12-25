import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ShipModelBuilder } from '../game/shipModelBuilder';
import type { CarrierDesignId, Faction, ModelType } from '../types';

/**
 * Turning models for a row of ship cards. One renderer draws all of them and copies each picture to its card.
 * Returns the refs of the elements that hold the pictures. `ships` is only read once.
 */
export function useShipStages(ships: { model: ModelType; faction: Faction; design?: CarrierDesignId }[], chosen: number) {
  const stages = useRef<(HTMLDivElement | null)[]>([]);
  const first = useRef(ships);
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;

  useEffect(() => {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0x9fb6cc, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 2.8);
    sun.position.set(5, 9, 6);
    const rim = new THREE.DirectionalLight(0x4fc3ff, 1.2);
    rim.position.set(-5, -2, -7);
    scene.add(sun, rim);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const models = first.current.map(({ model: type, faction, design }) => {
      const model = ShipModelBuilder.createShipMesh(type, faction, undefined, design);
      return { model, parts: 0, reach: 1 };
    });
    const canvases = stages.current.map((stage) => {
      const canvas = document.createElement('canvas');
      Object.assign(canvas.style, { width: '100%', height: '100%', display: 'block' });
      stage?.appendChild(canvas);
      return canvas;
    });
    let frame = 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const time = still ? 1.2 : (performance.now() - start) / 1000;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      models.forEach((stand, i) => {
        const { model } = stand;
        let parts = 0;
        model.traverse(() => parts++);
        if (parts !== stand.parts) { // some hulls load later
          stand.parts = parts;
          model.rotation.y = 0;
          model.updateMatrixWorld(true);
          stand.reach = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).length() * 1.5;
        }
        const { reach } = stand;
        const stage = stages.current[i];
        const pen = canvases[i].getContext('2d');
        const width = Math.round((stage?.clientWidth ?? 0) * ratio);
        const height = Math.round((stage?.clientHeight ?? 0) * ratio);
        if (!pen || !width || !height) return;
        if (canvases[i].width !== width || canvases[i].height !== height) Object.assign(canvases[i], { width, height });
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        const near = reach / Math.min(1, camera.aspect * 0.8);
        camera.position.set(0, near * 0.52, near * 0.86);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        model.rotation.y = 0.6 + time * (chosenRef.current === i ? 0.5 : 0.18);
        scene.add(model);
        renderer.render(scene, camera);
        scene.remove(model);
        pen.clearRect(0, 0, width, height);
        pen.drawImage(renderer.domElement, 0, 0);
      });
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      canvases.forEach((canvas) => canvas.remove());
      models.forEach(({ model }) => model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          (Array.isArray(child.material) ? child.material : [child.material]).forEach((m) => m.dispose());
        }
      }));
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, []);
  return stages;
}

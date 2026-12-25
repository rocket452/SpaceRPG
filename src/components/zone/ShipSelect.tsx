import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ShipModelBuilder } from '../../game/shipModelBuilder';
import { PLAYABLE_SHIP_ARCHETYPES } from '../../game/ShipArchetypeDefinitions';
import { ZONE_SHIPS } from '../../game/zone/zoneData';
import type { ZoneProgress } from '../../game/zone/zoneProgress';

interface ShipSelectProps {
  progress: ZoneProgress | null;
  /** Set when a hunt is already running and can be returned to. */
  onClose?: () => void;
  onLaunch: (classId: string) => void;
  onStartOver: () => void;
  onLeave: () => void;
}

const KEYS: [string, string][] = [
  ['W A S D', 'fly'],
  ['Tab', 'pick a target'],
  ['Space', 'attack'],
  ['E', 'ship skill'],
  ['Q', 'special'],
  ['M', 'map'],
];

export const ShipSelect: React.FC<ShipSelectProps> = ({ progress, onClose, onLaunch, onStartOver, onLeave }) => {
  const [chosen, setChosen] = useState(progress?.classId ?? ZONE_SHIPS[0].classId);
  const [sure, setSure] = useState(false);
  const stages = useRef<(HTMLDivElement | null)[]>([]);
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;
  const isNew = !progress || (progress.level === 1 && progress.kills === 0);
  const best = Math.max(...ZONE_SHIPS.map((s) => s.hull + 4 * s.shield));
  const fastest = Math.max(...ZONE_SHIPS.map((s) => s.speed));
  const strength: Record<string, number> = { vanguard_brawler: 0.75, vector_dragoon: 1, sanctuary_support: 0.6 };

  // One renderer draws all three ships and copies each picture to its card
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
    const models = ZONE_SHIPS.map((s) => {
      const { modelType, faction } = PLAYABLE_SHIP_ARCHETYPES[s.classId as keyof typeof PLAYABLE_SHIP_ARCHETYPES];
      const model = ShipModelBuilder.createShipMesh(modelType, faction);
      const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).length();
      return { model, reach: size * 1.5 };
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
      models.forEach(({ model, reach }, i) => {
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
        model.rotation.y = 0.6 + time * (chosenRef.current === ZONE_SHIPS[i].classId ? 0.5 : 0.18);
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

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[#06131d]/95 text-slate-100">
      <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-center gap-5 px-5 py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-white">Haven Reach</h1>
            <p className="mt-1 text-slate-300">
              {isNew
                ? 'Open hunting grounds around a small outpost. Pick a ship and go at your own pace.'
                : `Level ${progress.level}, ${progress.credits.toLocaleString()} credits, ${progress.kills} kills. Your level and gear work in every ship.`}
            </p>
          </div>
          <div className="flex gap-2 text-sm">
            {onClose && <button onClick={onClose} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Back to the hunt</button>}
            <button onClick={onLeave} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Other missions</button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3" role="radiogroup" aria-label="Ship">
          {ZONE_SHIPS.map((ship, i) => {
            const on = ship.classId === chosen;
            const stats: [string, number][] = [
              ['Toughness', (ship.hull + 4 * ship.shield) / best], ['Speed', ship.speed / fastest], ['Damage', strength[ship.classId]],
            ];
            return (
              <button
                key={ship.classId}
                role="radio"
                aria-checked={on}
                onClick={() => setChosen(ship.classId)}
                onDoubleClick={() => onLaunch(ship.classId)}
                className={`flex flex-col rounded-2xl border text-left transition-colors ${on ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'}`}
              >
                <div ref={(el) => { stages.current[i] = el; }} className="h-44 w-full overflow-hidden rounded-t-2xl bg-[radial-gradient(ellipse_at_center,#15394a_0%,transparent_70%)]" />
                <div className="flex flex-1 flex-col gap-3 p-4 pt-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xl font-bold text-white">{ship.title}</span>
                    <span className="text-sm text-cyan-200">{ship.role}</span>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-300">{ship.pitch}</p>
                  <div className="space-y-1.5">
                    {stats.map(([label, share]) => (
                      <div key={label} className="grid grid-cols-[5.5rem_1fr] items-center gap-2 text-xs text-slate-300">
                        {label}
                        <span className="h-1.5 rounded-full bg-slate-800"><span className="block h-full rounded-full bg-cyan-300" style={{ width: `${share * 100}%` }} /></span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-auto space-y-1 text-xs text-slate-300">
                    <div><span className="font-semibold text-white">E {ship.skill.name}.</span> {ship.skill.hint}.</div>
                    <div><span className="font-semibold text-white">Q {ship.special.name}.</span> {ship.special.hint}.</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
            {KEYS.map(([key, what]) => <span key={key}><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-sans font-semibold text-white">{key}</kbd> {what}</span>)}
          </div>
          <div className="flex items-center gap-3">
            {!isNew && (
              <button
                onClick={() => (sure ? (setSure(false), onStartOver()) : setSure(true))}
                onBlur={() => setSure(false)}
                className={`rounded-lg px-3 py-2 text-sm ${sure ? 'bg-red-900/70 text-red-100' : 'text-slate-400 hover:text-slate-200'}`}
              >
                {sure ? 'Delete level and gear?' : 'Start over'}
              </button>
            )}
            <button onClick={() => onLaunch(chosen)} className="rounded-xl bg-cyan-300 px-8 py-3 text-lg font-bold text-slate-950 hover:bg-cyan-200">
              Launch {ZONE_SHIPS.find((s) => s.classId === chosen)!.title}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

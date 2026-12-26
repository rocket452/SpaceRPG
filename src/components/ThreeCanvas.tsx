import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';
import { SpaceCombatEngine, DRONE_CONTROL_RANGE } from '../game/spaceCombatEngine';
import { ShipModelBuilder } from '../game/shipModelBuilder';
import { FiringArc } from '../types';
import { FullscreenButton } from './FullscreenButton';
import { CombatEffects } from '../fx/CombatEffects';
import { PostFx } from '../fx/PostFx';
import { SpaceSky } from '../fx/SpaceSky';
import { createEmbers, createLane, createSector, lightZone } from '../fx/zones';
import { type BurningLane, GROUND_TUNING } from '../game/burningGround';
import { bears } from '../game/shipGuns';
import { mountWeapons } from '../game/weaponModels';
import { HollowSunRaid } from '../game/hollowSun/HollowSunRaid';
import { SunView } from '../game/hollowSun/view/SunView';
import { SingingStormRaid } from '../game/singingStorm/SingingStormRaid';
import { StormView } from '../game/singingStorm/view/StormView';
import { playerGuns } from '../game/gunnery';
import { setCourse } from '../game/helm';
import { WarController } from '../game/war/WarController';
import { WarView } from '../game/war/view/WarView';
import type { HuntingZoneController } from '../game/zone/HuntingZoneController';
import type { MapView } from '../game/mapView';
import { isCarrier } from './fleet/controls';
import { ZoneView } from '../game/zone/view/ZoneView';
import { FpsReadout } from './FpsReadout';
import { Pause } from './Pause';
import type { FlightState } from '../game/ShipFlightController';

interface ThreeCanvasProps {
  engine: SpaceCombatEngine;
  cameraMode: 'follow' | 'target' | 'isometric';
  selectedTargetId: string | null;
  onSelectShip: (id: string) => void;
  /** Where the frame rate and the camera button go. */
  cornerClass?: string;
}

/** The view from above starts with the Leviathan ahead of its attackers. */
/** The Leviathan is ahead at the start, seen from the own ship. */
const startYaw = ({ player, bossRaidController: raid }: SpaceCombatEngine) =>
  raid ? Math.atan2(player.position.x - raid.bossAnchor.x, player.position.z - raid.bossAnchor.z) : Math.PI / 4;

/** A bent arrow around the origin of the XY plane, in the middle of -Y. */
function bentArrow(radius: number, wide: number, half: number): THREE.Mesh {
  const shape = new THREE.Shape();
  const at = (r: number, a: number): [number, number] => [r * Math.cos(a - Math.PI / 2), r * Math.sin(a - Math.PI / 2)];
  const steps = 14;
  shape.moveTo(...at(radius - wide / 2, -half));
  for (let i = 0; i <= steps; i++) shape.lineTo(...at(radius + wide / 2, -half + (2 * half * i) / steps));
  shape.lineTo(...at(radius + wide * 1.5, half));
  shape.lineTo(...at(radius, half + (wide * 2.4) / radius));
  shape.lineTo(...at(radius - wide * 1.5, half));
  for (let i = steps; i >= 0; i--) shape.lineTo(...at(radius - wide / 2, -half + (2 * half * i) / steps));
  const look = new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  return new THREE.Mesh(new THREE.ShapeGeometry(shape), look);
}

/** Brightness of the weapon ranges in Haven Reach, whose bright dust needs more: out of combat, and in it. */
const ZONE_RANGES = { calm: 1.3, combat: 1.8 };

export const ThreeCanvas: React.FC<ThreeCanvasProps> = ({
  engine,
  cameraMode,
  selectedTargetId,
  onSelectShip,
  cornerClass = 'bottom-3 right-3',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const targetLightRef = useRef<THREE.PointLight | null>(null);
  const mineLightRef = useRef<THREE.PointLight | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

  // Ship mesh caches
  const shipMeshesRef = useRef<Map<string, THREE.Group>>(new Map());
  const effectsRef = useRef<CombatEffects | null>(null);
  const weaponArcMeshesRef = useRef<Map<string, THREE.Group>>(new Map());
  const droneRangeRingMeshesRef = useRef<Map<string, THREE.Group>>(new Map());
  const ordnanceMeshesRef = useRef<Map<string, THREE.Group>>(new Map());
  const asteroidGroupRef = useRef<THREE.Group | null>(null);
  const asteroidMeshesRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const mapViewRef = useRef<MapView | null>(null);

  // Keep refs for props used in animation loop to prevent stale closures
  const engineRef = useRef<SpaceCombatEngine>(engine);
  const cameraModeRef = useRef<'follow' | 'target' | 'isometric'>(cameraMode);
  const selectedTargetIdRef = useRef<string | null>(selectedTargetId);

  // Mouse & Touch interaction
  const isDraggingRef = useRef(false);
  const dragButtonRef = useRef<number>(0);
  const mouseDownPosRef = useRef({ x: 0, y: 0 });
  const previousMousePosition = useRef({ x: 0, y: 0 });
  const cameraOrbitAngleRef = useRef({ theta: 0, phi: 0.35 });
  const isoYawRef = useRef<number>(startYaw(engine));
  const isoPitchRef = useRef<number>(Math.atan2(0.85, 1.0));
  const cameraZoomLevelRef = useRef<number>(1.0);
  /** Where the own ship was round the Leviathan, so that the view can go round with it. */
  const roundRef = useRef<{ ship: string; bearing: number } | null>(null);
  const burningRef = useRef(new Map<BurningLane, THREE.Mesh>());
  const initialPinchDistRef = useRef<number>(0);
  const initialZoomLevelRef = useRef<number>(1.0);

  // Sync prop refs when they change
  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    selectedTargetIdRef.current = selectedTargetId;
  }, [selectedTargetId]);

  // Helper to dispose geometries and materials recursively
  const disposeObject3D = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && !child.userData.shared) {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m.dispose());
          } else {
            child.material.dispose();
          }
        }
      }
    });
  };

  // Handle engine instance changes (e.g., restart combat, select new ship/mission)
  useEffect(() => {
    const isNewEngine = engineRef.current !== engine;
    engineRef.current = engine;
    if (isNewEngine) {
      isoYawRef.current = startYaw(engine);
      roundRef.current = null;
    }

    if (isNewEngine && sceneRef.current) {
      const scene = sceneRef.current;

      // Clean up old ship meshes & shield visualizers
      shipMeshesRef.current.forEach((mesh) => {
        scene.remove(mesh);
        disposeObject3D(mesh);
      });
      shipMeshesRef.current.clear();
      weaponArcMeshesRef.current.clear();
      effectsRef.current?.reset();
      droneRangeRingMeshesRef.current.forEach((ring) => {
        scene.remove(ring);
        disposeObject3D(ring);
      });
      droneRangeRingMeshesRef.current.clear();

      // Clean up old ordnances
      ordnanceMeshesRef.current.forEach((mesh) => {
        scene.remove(mesh);
        disposeObject3D(mesh);
      });
      ordnanceMeshesRef.current.clear();

      // Clean up old asteroid meshes
      asteroidMeshesRef.current.forEach((mesh) => {
        if (asteroidGroupRef.current) {
          asteroidGroupRef.current.remove(mesh);
        }
        disposeObject3D(mesh);
      });
      asteroidMeshesRef.current.clear();

      mapViewRef.current?.dispose();
      mapViewRef.current = null;

      // Clean up Boss Raid telegraph overlay if present
      const existingTelegraph = scene.getObjectByName('boss_raid_telegraph_overlay');
      if (existingTelegraph) {
        scene.remove(existingTelegraph);
        disposeObject3D(existingTelegraph);
      }

      // Reset camera to focus on new player ship
      if (cameraRef.current) {
        const initPlayer = engine.player;
        const isPortrait = cameraRef.current.aspect < 1.0;
        const dist = isPortrait ? 15 : 28;
        const height = isPortrait ? 14 : 20;
        const { theta, phi } = cameraOrbitAngleRef.current;
        const horizDist = dist * Math.cos(phi);
        cameraRef.current.position.set(
          initPlayer.position.x - Math.sin(theta) * horizDist,
          initPlayer.position.y + height,
          initPlayer.position.z - Math.cos(theta) * horizDist
        );
        cameraRef.current.lookAt(initPlayer.position.x, initPlayer.position.y + 1.5, initPlayer.position.z);
      }
    }
  }, [engine]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Scene Setup
    sceneRef.current = null;
    shipMeshesRef.current.clear();
    weaponArcMeshesRef.current.clear();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x030712); // Deep space dark
    scene.fog = new THREE.FogExp2(0x030712, 0.00025); // Ultra-long render distance for MOBA arena
    sceneRef.current = scene;

    // 2. Camera Setup
    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 10000);
    // Position camera immediately near player so ship is instantly visible
    const initPlayer = engine.player;
    camera.position.set(
      initPlayer.position.x,
      initPlayer.position.y + 12,
      initPlayer.position.z - 22
    );
    camera.lookAt(
      initPlayer.position.x,
      initPlayer.position.y + 1.5,
      initPlayer.position.z
    );
    cameraRef.current = camera;

    // 3. Renderer Setup
    // PostFx draws the scene elsewhere first and smooths its edges, so the canvas itself needs no depth.
    // On laptops with two graphics chips this asks for the fast one.
    const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', depth: false });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // 4. Lighting
    const ambientLight = new THREE.AmbientLight(0x404050, 1.2);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 2.0);
    dirLight1.position.set(100, 150, 100);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x38bdf8, 0.8); // Blue nebular tint
    dirLight2.position.set(-100, -50, -100);
    scene.add(dirLight2);

    // 5. Deep Space Background (Starfield & Dust)
    const sky = new SpaceSky();
    scene.add(sky.group);
    createAsteroidBelt(scene);

    // One light for whichever ship is targeted and one for the newest mine. The number of lights must stay the same:
    // with every change all hull shaders compile again, which stops the game for a moment.
    const targetLight = new THREE.PointLight(0xffffff, 0, 120);
    const mineLight = new THREE.PointLight(0x00e5ff, 0, 35);
    scene.add(targetLight, mineLight);
    targetLightRef.current = targetLight;
    mineLightRef.current = mineLight;

    const effects = new CombatEffects(scene);
    effectsRef.current = effects;
    const postFx = new PostFx(renderer, scene, camera);

    // 6. Resize Observer
    let needsRedraw = true;
    let drawnEngine: SpaceCombatEngine | null = null;
    const restored = () => {
      sky.reset();
      drawnEngine = null;
    };
    renderer.domElement.addEventListener('webglcontextrestored', restored);
    const resizeObserver = new ResizeObserver(() => {
      if (!container || !renderer || !camera) return;
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width > 0 && height > 0) {
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
        postFx.setSize(width, height);
        needsRedraw = true;
      }
    });
    resizeObserver.observe(container);

    // Raycaster for Ship Clicking & Swarm Spatial Waypoints
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    // 7. Mouse & Touch Orbit & Zoom Controls
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (!container || mapViewRef.current || !isCarrier(engineRef.current.player)) return; // only the fighters of a carrier have a use for it

      // Ignore right-click waypoint if user was dragging to orbit camera
      const distDragged = Math.hypot(
        e.clientX - mouseDownPosRef.current.x,
        e.clientY - mouseDownPosRef.current.y
      );
      if (distDragged > 8) return;

      const currentEngine = engineRef.current;
      const player = currentEngine.player;
      if (!player || player.isDestroyed) return;

      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / container.clientWidth) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / container.clientHeight) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);

      // 1. Check if right-clicking directly on an enemy ship mesh
      const targetMeshes: THREE.Object3D[] = [];
      shipMeshesRef.current.forEach((mesh, id) => {
        if (id !== player.id) targetMeshes.push(mesh);
      });

      const intersects = raycaster.intersectObjects(targetMeshes, true);
      if (intersects.length > 0) {
        let curr: THREE.Object3D | null = intersects[0].object;
        while (curr && !curr.name.startsWith('ship_')) {
          curr = curr.parent;
        }
        if (curr && curr.userData.shipId) {
          const enemyShip = currentEngine.enemies.find((e) => e.id === curr.userData.shipId);
          if (enemyShip) {
            onSelectShip(enemyShip.id);
            currentEngine.setSwarmWaypoint(enemyShip.position.x, enemyShip.position.z, player, enemyShip.id);
            return;
          }
        }
      }

      // 2. Point on ground plane
      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hitPoint = new THREE.Vector3();

      if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
        currentEngine.setSwarmWaypoint(hitPoint.x, hitPoint.z, player);
      }
    };

    // The left and middle buttons turn the camera, the right one turns the nose to the mouse for as long as it is held
    const pointer = new THREE.Vector2();
    let pointing = false;
    const point = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      pointer.set(((e.clientX - rect.left) / container.clientWidth) * 2 - 1, 1 - ((e.clientY - rect.top) / container.clientHeight) * 2);
    };
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const stopPointing = () => {
      if (pointing) engineRef.current.helm.face = null;
      pointing = false;
    };
    const pointNose = () => {
      const { helm, player } = engineRef.current;
      raycaster.setFromCamera(pointer, camera);
      const { ray } = raycaster;
      // Above the horizon there is no ground to point at, but the direction is clear all the same
      const on = ray.intersectPlane(plane, new THREE.Vector3());
      const near = on && on.distanceTo(camera.position) < 600;
      const [x, z] = near ? [on.x - player.position.x, on.z - player.position.z] : [ray.direction.x, ray.direction.z];
      if (Math.hypot(x, z) > (near ? 3 : 0)) helm.face = Math.atan2(x, z);
    };

    const handleMouseDown = (e: MouseEvent) => {
      mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
      if (e.button > 0) e.preventDefault(); // no scrolling with the middle button
      const own = mapViewRef.current?.mouse;
      if (own) {
        const rect = container.getBoundingClientRect();
        if (own.press(e.button, e.clientX - rect.left, e.clientY - rect.top)) return;
      } else if (e.button === 2) {
        point(e);
        pointing = true;
        return;
      }
      isDraggingRef.current = true;
      dragButtonRef.current = e.button;
      previousMousePosition.current = { x: e.clientX, y: e.clientY };
    };

    /** The ship at a point of the screen, on a map with its own view. */
    const pickOnMap = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      return mapViewRef.current?.pick(e.clientX - rect.left, e.clientY - rect.top) ?? null;
    };

    const handleMouseMove = (e: MouseEvent) => {
      const mapView = mapViewRef.current;
      if (pointing) point(e);
      if (mapView?.mouse) {
        const rect = container.getBoundingClientRect();
        mapView.mouse.point(e.clientX - rect.left, e.clientY - rect.top);
      }
      if (mapView && !isDraggingRef.current) {
        mapView.hovered = e.target === domElem ? pickOnMap(e) : null;
        domElem.style.cursor = mapView.hovered ? 'pointer' : 'default';
      }
      if (isDraggingRef.current) {
        const deltaX = e.clientX - previousMousePosition.current.x;
        const deltaY = e.clientY - previousMousePosition.current.y;

        if (cameraModeRef.current === 'isometric' || cameraModeRef.current === 'target') {
          isoYawRef.current -= deltaX * 0.007;
          isoPitchRef.current = Math.max(
            0.05,
            Math.min(Math.PI / 2.05, isoPitchRef.current + deltaY * 0.007)
          );
        } else {
          cameraOrbitAngleRef.current.theta -= deltaX * 0.007;
          cameraOrbitAngleRef.current.phi = Math.max(
            0.05,
            Math.min(Math.PI / 2.1, cameraOrbitAngleRef.current.phi + deltaY * 0.007)
          );
        }

        previousMousePosition.current = { x: e.clientX, y: e.clientY };
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      mapViewRef.current?.mouse?.release(e.button);
      if (pointing && e.button === 2) stopPointing();
      else isDraggingRef.current = false;
    };

    const handleBlur = () => {
      isDraggingRef.current = false;
      stopPointing();
      [0, 1, 2].forEach((button) => mapViewRef.current?.mouse?.release(button));
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = Math.sign(e.deltaY);
      const zoomFactor = delta > 0 ? 1.12 : 0.88;
      cameraZoomLevelRef.current = Math.max(0.35, Math.min(3.5, cameraZoomLevelRef.current * zoomFactor));
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        isDraggingRef.current = true;
        previousMousePosition.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      } else if (e.touches.length === 2) {
        isDraggingRef.current = false;
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        initialPinchDistRef.current = dist;
        initialZoomLevelRef.current = cameraZoomLevelRef.current;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && initialPinchDistRef.current > 0) {
        if (e.cancelable) e.preventDefault();
        const currentDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        if (currentDist > 5) {
          const ratio = initialPinchDistRef.current / currentDist;
          cameraZoomLevelRef.current = Math.max(0.35, Math.min(3.5, initialZoomLevelRef.current * ratio));
        }
      } else if (isDraggingRef.current && e.touches.length === 1) {
        const deltaX = e.touches[0].clientX - previousMousePosition.current.x;
        const deltaY = e.touches[0].clientY - previousMousePosition.current.y;

        if (cameraModeRef.current === 'isometric' || cameraModeRef.current === 'target') {
          isoYawRef.current -= deltaX * 0.007;
          isoPitchRef.current = Math.max(
            0.05,
            Math.min(Math.PI / 2.05, isoPitchRef.current + deltaY * 0.007)
          );
        } else {
          cameraOrbitAngleRef.current.theta -= deltaX * 0.007;
          cameraOrbitAngleRef.current.phi = Math.max(
            0.05,
            Math.min(Math.PI / 2.1, cameraOrbitAngleRef.current.phi + deltaY * 0.007)
          );
        }

        previousMousePosition.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        initialPinchDistRef.current = 0;
      }
      if (e.touches.length === 0) {
        isDraggingRef.current = false;
      } else if (e.touches.length === 1) {
        isDraggingRef.current = true;
        previousMousePosition.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    };

    const handleDoubleClick = () => {
      if (mapViewRef.current) return; // there a second click attacks
      cameraOrbitAngleRef.current = { theta: 0, phi: 0.35 };
      isoYawRef.current = startYaw(engineRef.current);
      isoPitchRef.current = Math.atan2(0.85, 1.0);
      cameraZoomLevelRef.current = 1.0;
    };

    const domElem = renderer.domElement;
    domElem.addEventListener('contextmenu', handleContextMenu);
    domElem.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', handleBlur);
    domElem.addEventListener('wheel', handleWheel, { passive: false });
    domElem.addEventListener('touchstart', handleTouchStart, { passive: false });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd);
    domElem.addEventListener('dblclick', handleDoubleClick);

    /** A click on empty space: the ship flies there. */
    const flyHere = () => {
      const ground = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
      const { player } = engineRef.current;
      if (ground && ground.distanceTo(player.position as THREE.Vector3) < 900) setCourse(player, ground.x, ground.z);
    };

    const handleClick = (e: MouseEvent) => {
      if (!container) return;
      if (e.button !== 0 || mapViewRef.current?.mouse) return;
      // Ignore click if mouse moved more than 6px (was a camera drag operation)
      const distDragged = Math.hypot(
        e.clientX - mouseDownPosRef.current.x,
        e.clientY - mouseDownPosRef.current.y
      );
      if (distDragged > 6) return;
      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / container.clientWidth) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / container.clientHeight) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);

      if (mapViewRef.current) {
        const picked = pickOnMap(e);
        if (picked) onSelectShip(picked);
        else flyHere();
        return;
      }

      // Check intersections with enemy meshes
      const targetMeshes: THREE.Object3D[] = [];
      const currentEngine = engineRef.current;
      shipMeshesRef.current.forEach((mesh, id) => {
        if (id !== currentEngine.player.id) {
          targetMeshes.push(mesh);
        }
      });

      const intersects = raycaster.intersectObjects(targetMeshes, true);
      if (intersects.length > 0) {
        let curr: THREE.Object3D | null = intersects[0].object;
        while (curr && !curr.name.startsWith('ship_')) {
          curr = curr.parent;
        }
        if (curr) {
          const shipId = curr.userData.shipId;
          if (shipId) {
            onSelectShip(shipId);
            return;
          }
        }
      }

      flyHere();
    };

    domElem.addEventListener('click', handleClick);

    // 8. Animation Loop
    const view = new THREE.Frustum();
    const projection = new THREE.Matrix4();
    const cull = () => {
      camera.updateMatrixWorld();
      view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      mapViewRef.current?.cull?.(view);
      effects.shields.draw(view, shipMeshesRef.current);
    };

    let animationFrameId: number;
    let lastTime = performance.now();

    const animate = () => {
      const now = performance.now();
      const delta = (now - lastTime) / 1000;
      lastTime = now;

      const activeEngine = engineRef.current;

      // Keep the clock current while paused. The canvas retains the last frame until resized.
      if (activeEngine.still && drawnEngine === activeEngine) {
        if (needsRedraw) {
          cull();
          postFx.render(0);
        }
        needsRedraw = false;
        animationFrameId = requestAnimationFrame(animate);
        return;
      }

      // Tick Combat Engine Logic
      activeEngine.update(delta);

      // Render Scene Updates
      const { openMap, raid } = activeEngine;
      if (openMap && !mapViewRef.current) {
        mapViewRef.current = openMap instanceof WarController ? new WarView(scene, container, openMap) : new ZoneView(scene, container, openMap as HuntingZoneController, activeEngine);
      }
      if (raid instanceof HollowSunRaid && !mapViewRef.current) mapViewRef.current = new SunView(scene, container, raid);
      if (raid instanceof SingingStormRaid && !mapViewRef.current) mapViewRef.current = new StormView(scene, container, raid);
      const mapView = mapViewRef.current;
      sky.group.visible = !raid;
      if (sky.group.visible) sky.update(renderer, !!openMap);

      updateSceneFromEngine(
        scene,
        camera,
        activeEngine,
        cameraModeRef.current,
        selectedTargetIdRef.current,
        Math.min(delta, 0.1)
      );
      if (pointing) pointNose();
      mapView?.update(Math.min(delta, 0.1), camera);

      effects.update(delta, activeEngine, shipMeshesRef.current);
      effects.shakeCamera(camera);
      cull();
      postFx.prepare(activeEngine);
      postFx.render(delta);
      effects.steady(camera);
      drawnEngine = activeEngine;
      needsRedraw = false;
      animationFrameId = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextrestored', restored);
      domElem.removeEventListener('contextmenu', handleContextMenu);
      domElem.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', handleBlur);
      domElem.removeEventListener('wheel', handleWheel);
      domElem.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      domElem.removeEventListener('click', handleClick);
      domElem.removeEventListener('dblclick', handleDoubleClick);
      shipMeshesRef.current.forEach((mesh) => disposeObject3D(mesh));
      shipMeshesRef.current.clear();
      weaponArcMeshesRef.current.clear();
      droneRangeRingMeshesRef.current.forEach((ring) => disposeObject3D(ring));
      droneRangeRingMeshesRef.current.clear();

      mapViewRef.current?.dispose();
      mapViewRef.current = null;
      effects.dispose();
      effectsRef.current = null;
      sky.dispose();
      postFx.dispose();
      sceneRef.current = null;
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  // Update Scene 3D meshes based on game engine state
  const updateSceneFromEngine = (
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    combatEngine: SpaceCombatEngine,
    camMode: 'follow' | 'target' | 'isometric',
    targetId: string | null,
    delta: number
  ) => {
    const mapView = mapViewRef.current; // draws its own rocks
    // Sync Asteroid Meshes (Add missing ones, remove destroyed/stale ones)
    if (asteroidGroupRef.current && combatEngine.asteroids && !mapView) {
      const activeAstIds = new Set(combatEngine.asteroids.map((a) => a.id));

      // Remove destroyed or stale meshes
      asteroidMeshesRef.current.forEach((mesh, id) => {
        if (!activeAstIds.has(id)) {
          asteroidGroupRef.current?.remove(mesh);
          disposeObject3D(mesh);
          asteroidMeshesRef.current.delete(id);
        }
      });

      // Add missing 3D meshes for active asteroids
      combatEngine.asteroids.forEach((ast) => {
        if (!asteroidMeshesRef.current.has(ast.id)) {
          const mesh = ShipModelBuilder.createAsteroidMesh(ast.radius, ast.position.x + ast.position.z * 3);
          mesh.position.set(ast.position.x, ast.position.y, ast.position.z);
          asteroidGroupRef.current?.add(mesh);
          asteroidMeshesRef.current.set(ast.id, mesh);
        }
      });
    }

    const allShips = [combatEngine.player, ...combatEngine.enemies];

    // Clean up meshes of ships/drones that no longer exist or were removed
    const currentShipIds = new Set(allShips.map((s) => s.id));
    shipMeshesRef.current.forEach((mesh, id) => {
      if (!currentShipIds.has(id)) {
        if (mesh.parent) mesh.parent.remove(mesh);
        disposeObject3D(mesh);
        shipMeshesRef.current.delete(id);
        weaponArcMeshesRef.current.delete(id);
      }
    });

    droneRangeRingMeshesRef.current.forEach((ringGroup, id) => {
      if (!currentShipIds.has(id)) {
        if (ringGroup.parent) ringGroup.parent.remove(ringGroup);
        disposeObject3D(ringGroup);
        droneRangeRingMeshesRef.current.delete(id);
      }
    });

    // 1. Sync Ship Meshes
    if (targetLightRef.current) targetLightRef.current.intensity = 0;
    const flashFactor = (Math.sin(performance.now() * 0.007) + 1) / 2;
    allShips.forEach((ship) => {
      let shipGroup = shipMeshesRef.current.get(ship.id);
      const currentDesign = ship.carrierDesign || ship.shipClass.carrierDesign || 'solaris';

      const refitted = !!shipGroup && shipGroup.userData.refits !== ship.refits;
      if (!shipGroup || shipGroup.parent !== scene || shipGroup.userData.carrierDesign !== currentDesign || refitted) {
        if (shipGroup && shipGroup.parent) {
          shipGroup.parent.remove(shipGroup);
        }
        if (shipGroup) disposeObject3D(shipGroup);
        // Create 3D low-poly / model mesh
        shipGroup = ShipModelBuilder.createShipMesh(
          ship.shipClass.modelType,
          ship.faction,
          (ship.shipClass as any).assetModelPath,
          currentDesign
        );
        mountWeapons(shipGroup, ship.weapons);
        shipGroup.userData = { ...shipGroup.userData, shipId: ship.id, carrierDesign: currentDesign, refits: ship.refits };

        const isStation = ship.shipClass.modelType === 'station';
        if (isStation) {
          shipGroup.scale.set(4.0, 4.0, 4.0);
          // Add a high vertical beacon beam light so starbases stand out across the MOBA map
          const beaconGeo = new THREE.CylinderGeometry(0.3, 1.6, 60, 16, 12, true);
          const heights = beaconGeo.getAttribute('position');
          const fade = new Float32Array(heights.count * 3);
          for (let i = 0; i < heights.count; i++) fade.fill(((30 - heights.getY(i)) / 60) ** 2, i * 3, i * 3 + 3);
          beaconGeo.setAttribute('color', new THREE.BufferAttribute(fade, 3));
          const beaconMat = new THREE.MeshBasicMaterial({
            color: ship.faction === 'federation' ? 0x38bdf8 : 0xef4444,
            vertexColors: true,
            transparent: true,
            opacity: 0.35,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
          beaconMesh.position.y = 30;
          shipGroup.add(beaconMesh);

          // Add a bright point light for distant illumination
          const pLight = new THREE.PointLight(ship.faction === 'federation' ? 0x38bdf8 : 0xef4444, 4.0, 500);
          pLight.position.y = 15;
          shipGroup.add(pLight);
        } else if (ship.shipClass.modelType === 'boss_leviathan') {
          const bossLight = new THREE.PointLight(0xef4444, 5.5, 220);
          bossLight.position.set(0, 12, -8);
          shipGroup.add(bossLight);
        }

        scene.add(shipGroup);
        shipMeshesRef.current.set(ship.id, shipGroup);
        if (ship.mob || ship.craft || combatEngine.raid) {
          // Pose immediately, including the first frame after a reset.
          mapView?.pose(ship, shipGroup);
          return;
        }

        const shieldRadius = ShipModelBuilder.getShieldRadius(ship.shipClass.modelType);
        const sX = shipGroup.scale.x || 1.0;
        const sY = shipGroup.scale.y || 1.0;
        const sZ = shipGroup.scale.z || 1.0;

        // Never drawn, only there so that a click anywhere on the shield selects the ship
        const hitArea = new THREE.Mesh(new THREE.SphereGeometry(shieldRadius, 12, 8));
        hitArea.name = 'hit_area';
        hitArea.visible = false;
        hitArea.scale.set(1.0 / sX, 0.6 / sY, 1.0 / sZ);
        shipGroup.add(hitArea);

        // Add Weapon Firing Arcs Visualizer
        const weaponArcVisualizer = ShipModelBuilder.createWeaponArcVisualizer(ship.weapons, shieldRadius);
        weaponArcVisualizer.scale.set(1.0 / sX, 1.0 / sY, 1.0 / sZ);
        shipGroup.add(weaponArcVisualizer);
        weaponArcMeshesRef.current.set(ship.id, weaponArcVisualizer);
      }

      if (mapView?.pose(ship, shipGroup)) return;

      // 2. Drone Control Range Ring for Hive Carrier & Carrier Ships
      const isCarrier =
        ship.shipClass.modelType === 'carrier' ||
        ship.shipClass.id.includes('carrier') ||
        ship.shipClass.id.includes('aegis') ||
        ship.shipClass.id.includes('hive') ||
        ship.carrierDesign === 'vortex_hive' ||
        !!ship.hangarState;

      let ringGroup = droneRangeRingMeshesRef.current.get(ship.id);
      if (isCarrier) {
        if (!ringGroup || ringGroup.parent !== scene) {
          if (ringGroup && ringGroup.parent) ringGroup.parent.remove(ringGroup);

          ringGroup = new THREE.Group();
          ringGroup.name = `drone_range_ring_${ship.id}`;

          const isHive = ship.carrierDesign === 'vortex_hive' || ship.shipClass.id.includes('hive');
          const ringColor = isHive
            ? 0x10b981
            : (ship.faction === 'federation' ? 0x00f0ff : 0xf59e0b);

          // 1. Primary Outer Perimeter Ring
          const outerGeo = new THREE.RingGeometry(DRONE_CONTROL_RANGE - 1.2, DRONE_CONTROL_RANGE + 1.2, 128);
          outerGeo.rotateX(Math.PI / 2);
          const outerMat = new THREE.MeshBasicMaterial({
            color: ringColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.45,
            blending: THREE.AdditiveBlending,
          });
          const outerMesh = new THREE.Mesh(outerGeo, outerMat);
          outerMesh.name = 'outer_ring';
          ringGroup.add(outerMesh);

          // 2. Secondary Inner Dashed Ring
          const innerGeo = new THREE.RingGeometry(DRONE_CONTROL_RANGE - 3.5, DRONE_CONTROL_RANGE - 2.8, 128);
          innerGeo.rotateX(Math.PI / 2);
          const innerMat = new THREE.MeshBasicMaterial({
            color: ringColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.25,
            blending: THREE.AdditiveBlending,
          });
          const innerMesh = new THREE.Mesh(innerGeo, innerMat);
          innerMesh.name = 'inner_ring';
          ringGroup.add(innerMesh);

          // 3. 12 Cardinal Tick / Node Markers around perimeter
          for (let i = 0; i < 12; i++) {
            const angle = (i * Math.PI) / 6;
            const tickGeo = new THREE.BoxGeometry(1.2, 0.2, 3.5);
            const tickMat = new THREE.MeshBasicMaterial({
              color: ringColor,
              transparent: true,
              opacity: 0.8,
            });
            const tickMesh = new THREE.Mesh(tickGeo, tickMat);
            tickMesh.position.set(
              Math.sin(angle) * DRONE_CONTROL_RANGE,
              0,
              Math.cos(angle) * DRONE_CONTROL_RANGE
            );
            tickMesh.rotation.y = angle;
            ringGroup.add(tickMesh);
          }

          // 4. Subtle Area Field Tint Overlay
          const fieldGeo = new THREE.RingGeometry(0, DRONE_CONTROL_RANGE - 3.5, 96);
          fieldGeo.rotateX(Math.PI / 2);
          const fieldMat = new THREE.MeshBasicMaterial({
            color: ringColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.02,
          });
          const fieldMesh = new THREE.Mesh(fieldGeo, fieldMat);
          ringGroup.add(fieldMesh);

          scene.add(ringGroup);
          droneRangeRingMeshesRef.current.set(ship.id, ringGroup);
        }

        if (ship.isDestroyed) {
          ringGroup.visible = false;
        } else {
          ringGroup.visible = true;
          ringGroup.position.set(ship.position.x, 0.3, ship.position.z);
          ringGroup.rotation.y += 0.0015; // Slow ambient rotation
          const outerMesh = ringGroup.getObjectByName('outer_ring') as THREE.Mesh;
          if (outerMesh && outerMesh.material) {
            (outerMesh.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.15 * Math.sin(Date.now() * 0.003);
          }
        }
      } else if (ringGroup) {
        ringGroup.visible = false;
      }

      if (ship.isDestroyed) {
        shipGroup.rotation.z = 0;
        shipGroup.visible = !!effectsRef.current?.isBreakingUp(ship.id);
        return;
      }

      shipGroup.visible = true;

      // Update position & heading rotation
      shipGroup.position.set(ship.position.x, ship.position.y, ship.position.z);
      shipGroup.rotation.y = ship.rotation.y;

      // Only the hull banks. A stationary ship settles level at any compass heading.
      const flight = (ship as { flightState?: FlightState }).flightState;
      const rate = flight?.angularVelocity ?? 0;
      const bank = THREE.MathUtils.clamp(-0.3 * rate, -0.28, 0.28);
      shipGroup.rotation.z = THREE.MathUtils.damp(shipGroup.rotation.z, bank, 7, delta);

      const isTargeted = !!(targetId && ship.id === targetId && !ship.isDestroyed);
      const isStation = ship.shipClass.modelType === 'station';
      const isBoss = ship.shipClass.modelType === 'boss_leviathan' || ship.raidRole === 'boss';
      const playerTeam = combatEngine.player.team || 'alpha';
      const isAllyShip = (ship.team || (ship.isPlayer ? 'alpha' : 'beta')) === playerTeam;

      // 1. Target Highlight Light (PointLight that illuminates the ship brighter when targeted; disabled on Boss)
      const targetLight = targetLightRef.current;
      if (targetLight && isTargeted && !isBoss) {
        targetLight.color.setHex(isAllyShip ? 0x38bdf8 : 0xef4444);
        targetLight.distance = isStation ? 350 : 120;
        targetLight.intensity = (isStation ? 16.0 : 7.0) * (0.2 + 0.8 * flashFactor);
        shipGroup.localToWorld(targetLight.position.set(0, isStation ? 25 : 6, 0));
      }

      // 2. Modulate ship hull materials emissive glow when targeted (never flash the Boss hull)
      if (!isBoss && (isTargeted || shipGroup.userData.targeted !== false)) {
        // The first pass resets the builder's default. After that only the target pulses.
        shipGroup.userData.targeted = isTargeted;
        const tint = isAllyShip ? 0x38bdf8 : 0xf59e0b;
        const highlight = (material: THREE.Material) => {
          if (!(material instanceof THREE.MeshStandardMaterial)) return;
          material.emissive.setHex(isTargeted ? tint : 0);
          material.emissiveIntensity = isTargeted ? 0.1 + 0.8 * flashFactor : 0;
        };
        shipGroup.traverse((child) => {
          if (!(child instanceof THREE.Mesh) || child.name === 'border') return;
          if (Array.isArray(child.material)) child.material.forEach(highlight);
          else highlight(child.material);
        });
      }

      // Update Faint Weapon Firing Arcs Visualizer
      const weaponArcVisualizer = weaponArcMeshesRef.current.get(ship.id);
      if (weaponArcVisualizer) {
        const isHumanPlayer = ship.isPlayer && ship.id === combatEngine.player?.id;
        const showArcs = isHumanPlayer && !ship.isDestroyed;
        // In the duel also where the enemy's cannons reach, because that is the place to get out of
        const cannons = combatEngine.duel?.foe.ship === ship && !ship.isDestroyed ? ship.weapons.find((w) => w.isPulse) : undefined;

        weaponArcVisualizer.visible = showArcs || !!cannons;
        if (weaponArcVisualizer.visible) weaponArcVisualizer.rotation.z = -shipGroup.rotation.z;
        if (cannons) {
          const inside = bears(ship, combatEngine.player, cannons);
          weaponArcVisualizer.children.forEach((child) => {
            child.visible = child.userData.arcType === cannons.firingArc;
            if (child.visible) lightZone(child as THREE.Mesh, 0xff4a3d, inside ? 0.06 : 0.03, inside ? 0.3 : 0.13, false);
          });
        }

        if (showArcs) {
          // Out of combat the ranges stay in sight, only fainter
          const map = combatEngine.openMap;
          const wanted = !map ? 1 : map.calm ? ZONE_RANGES.calm : ZONE_RANGES.combat;
          const shown: number = weaponArcVisualizer.userData.shown ?? wanted;
          const rest = shown + (wanted - shown) * Math.min(1, delta * 4);
          weaponArcVisualizer.userData.shown = rest;

          const guns = combatEngine.raid ? [] : playerGuns(combatEngine);

          const currentTarget = allShips.find(
            (s) => s.id === selectedTargetIdRef.current && !s.isDestroyed
          );

          const targetDist = currentTarget
            ? Math.hypot(
                ship.position.x - currentTarget.position.x,
                (ship.position.y || 0) - (currentTarget.position.y || 0),
                ship.position.z - currentTarget.position.z
              )
            : Infinity;

          weaponArcVisualizer.children.forEach((child) => {
            if (child instanceof THREE.Mesh) {
              const arcType = child.userData.arcType as FiringArc;

              let isInArcAndRange = false;
              let isWeaponReady = true;

              if (ship.weapons && ship.weapons.length > 0) {
                const matchingWeapons = ship.weapons.filter((w) => w.firingArc === arcType);
                if (matchingWeapons.length > 0) {
                  isWeaponReady = matchingWeapons.some((w) => w.currentCooldown <= 0);
                }
              }

              const arcLabel = (child.userData.label || arcType) as string;
              if (currentTarget && !currentTarget.isDestroyed) {
                if (ship.weapons && ship.weapons.length > 0) {
                  const matchingWeapons = ship.weapons.filter(
                    (w) => w.firingArc === arcType || w.firingArc === arcLabel
                  );
                  if (matchingWeapons.length > 0) {
                    isInArcAndRange = matchingWeapons.some(
                      (w) =>
                        targetDist <= w.range &&
                        SpaceCombatEngine.isInFiringArc(
                          ship.position,
                          ship.rotation.y,
                          currentTarget.position,
                          w.firingArc,
                          w
                        )
                    );
                  } else {
                    const inArc = SpaceCombatEngine.isInFiringArc(
                      ship.position,
                      ship.rotation.y,
                      currentTarget.position,
                      arcLabel
                    );
                    const maxArcRange = ship.weapons.length > 0
                      ? Math.max(...ship.weapons.map((w) => w.range || 88))
                      : 88;
                    isInArcAndRange = inArc && targetDist <= maxArcRange;
                  }
                } else {
                  isInArcAndRange = SpaceCombatEngine.isInFiringArc(
                    ship.position,
                    ship.rotation.y,
                    currentTarget.position,
                    arcLabel
                  );
                }
              }

              const baseColor = child.userData.baseColor ?? 0x38bdf8;

              const isLane = !!child.userData.isTorpedoLine;
              const gun = guns.find((g) => g.weapon.firingArc === arcType);
              if (gun) {
                // The pilot fires: a lit arc means that a shot would hit, amber that this is a good moment
                const lit = gun.ready && !gun.held;
                const [fill, line] = lit ? [arcType === 'broadside_360' ? 0.03 : combatEngine.duel ? 0.15 : 0.28, child.userData.rim ? 1.4 : 0.8]
                  : gun.mark && combatEngine.duel ? [0.1, child.userData.rim ? 0.8 : 0.34] // on target, but still loading
                  : [0.05 * rest, (child.userData.rim ? 0.45 : 0.2) * rest];
                lightZone(child, lit && gun.open ? 0xffb52e : baseColor, fill, line, false);
              } else if (isInArcAndRange && isWeaponReady) {
                // Target in arc, in range and weapon ready: bright, with light running outwards
                if (combatEngine.duel) lightZone(child, baseColor, 0.12, child.userData.rim ? 0.9 : 0.34, false);
                else lightZone(child, baseColor, isLane ? 0.5 : 0.2, 0.85, true);
              } else {
                lightZone(child, baseColor, (isLane ? 0.12 : 0.05) * rest, (child.userData.rim ? 0.45 : 0.2) * rest, false);
              }
            }
          });
        }
      }
    });

    // 1.5. Render 3D Waypoint Marker Beacon if player has an active waypoint
    const playerShip = combatEngine.player;
    let waypointBeacon = scene.getObjectByName('player_waypoint_beacon') as THREE.Group;
    const waypoint = playerShip.waypoint;
    if (waypoint) {
      if (!waypointBeacon) {
        waypointBeacon = new THREE.Group();
        waypointBeacon.name = 'player_waypoint_beacon';

        // Cyan ring mesh
        const ringGeo = new THREE.RingGeometry(3.5, 4.5, 32);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI / 2;
        ringMesh.name = 'ring';
        waypointBeacon.add(ringMesh);

        // Vertical cyan beam
        const beamGeo = new THREE.CylinderGeometry(0.5, 2.5, 40, 16, 1, true);
        const beamMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.25, side: THREE.DoubleSide });
        const beamMesh = new THREE.Mesh(beamGeo, beamMat);
        beamMesh.position.y = 20;
        beamMesh.name = 'beam';
        waypointBeacon.add(beamMesh);

        scene.add(waypointBeacon);
      }

      waypointBeacon.position.set(waypoint.x, 0, waypoint.z);
      waypointBeacon.getObjectByName('beam')!.visible = !mapViewRef.current;
      waypointBeacon.visible = true;

      // Pulse and spin waypoint ring
      const ringMesh = waypointBeacon.getObjectByName('ring') as THREE.Mesh;
      if (ringMesh) {
        ringMesh.rotation.z += 0.02;
        const pulse = 0.7 + Math.sin(Date.now() * 0.005) * 0.3;
        (ringMesh.material as THREE.MeshBasicMaterial).opacity = pulse;
      }
    } else if (waypointBeacon) {
      waypointBeacon.visible = false;
    }

    // 1.6. Render 3D Swarm Spatial Waypoint Beacon
    const swarmWaypoint = playerShip.hangarState?.swarmWaypoint;
    let swarmBeacon = scene.getObjectByName('player_swarm_beacon') as THREE.Group;
    if (swarmWaypoint) {
      if (!swarmBeacon) {
        swarmBeacon = new THREE.Group();
        swarmBeacon.name = 'player_swarm_beacon';

        // Outer Hex/Circle ring mesh (Cyan/Amber)
        const ringGeo = new THREE.RingGeometry(4.0, 5.5, 32);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI / 2;
        ringMesh.name = 'ring';
        swarmBeacon.add(ringMesh);

        // Inner targeting crosshair ring
        const innerGeo = new THREE.RingGeometry(1.5, 2.2, 16);
        const innerMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
        const innerMesh = new THREE.Mesh(innerGeo, innerMat);
        innerMesh.rotation.x = Math.PI / 2;
        innerMesh.name = 'inner_ring';
        swarmBeacon.add(innerMesh);

        // Vertical cyan beacon pillar
        const beamGeo = new THREE.CylinderGeometry(0.6, 3.5, 45, 16, 1, true);
        const beamMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
        const beamMesh = new THREE.Mesh(beamGeo, beamMat);
        beamMesh.position.y = 22.5;
        beamMesh.name = 'beam';
        swarmBeacon.add(beamMesh);

        scene.add(swarmBeacon);
      }

      swarmBeacon.position.set(swarmWaypoint.x, 0, swarmWaypoint.z);
      swarmBeacon.visible = true;

      const ringMesh = swarmBeacon.getObjectByName('ring') as THREE.Mesh;
      if (ringMesh) {
        ringMesh.rotation.z -= 0.03;
      }
      const innerMesh = swarmBeacon.getObjectByName('inner_ring') as THREE.Mesh;
      if (innerMesh) {
        innerMesh.rotation.z += 0.04;
      }
    } else if (swarmBeacon) {
      swarmBeacon.visible = false;
    }

    // 2. Camera Positioning & Viewport Shift
    const player = combatEngine.player;
    const isPortrait = camera.aspect < 1.1;

    if (camera.view && camera.view.enabled) {
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
    }

    const zoomLevel = cameraZoomLevelRef.current;

    if (camMode === 'follow' && mapView) {
      mapView.moveCamera(delta, camera, cameraOrbitAngleRef.current, zoomLevel);
    } else if (camMode === 'follow') {
      const baseDist = isPortrait ? 17 : 30;
      const dist = baseDist * zoomLevel;

      const { theta, phi } = cameraOrbitAngleRef.current;
      const camYaw = theta;

      const horizDist = dist * Math.cos(phi);
      const vertHeight = (dist * Math.sin(phi) + (isPortrait ? 6 : 8)) * 1.5 * zoomLevel;

      const targetCamX = player.position.x - Math.sin(camYaw) * Math.max(2, horizDist);
      const targetCamY = player.position.y + Math.max(2.5, vertHeight);
      const targetCamZ = player.position.z - Math.cos(camYaw) * Math.max(2, horizDist);

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, 0.18);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, 0.18);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, 0.18);

      const targetLookX = player.position.x;
      const targetLookY = player.position.y + (isPortrait ? 2.5 : 1.5);
      const targetLookZ = player.position.z;

      camera.lookAt(targetLookX, targetLookY, targetLookZ);
    } else {
      // 'isometric' or 'target' Camera Mode
      const isSiege = !!combatEngine.siegeController;
      const boss = !!combatEngine.bossRaidController;
      const baseDist = isSiege ? (isPortrait ? 234 : 338) : isPortrait ? (boss ? 110 : 45.5) : 84.5;
      // The duel is framed so that both ships are in view, and comes closer when they do
      const foe = combatEngine.duel?.foe.ship;
      const reach = foe ? { x: foe.position.x - player.position.x, z: foe.position.z - player.position.z } : { x: 0, z: 0 };
      const gap = Math.min(110, Math.hypot(reach.x, reach.z));
      const lean = foe && gap ? (0.34 * gap) / Math.hypot(reach.x, reach.z) : 0;
      const isoDist = (foe ? (isPortrait ? 62 : 58) + gap * (isPortrait ? 0.8 : 0.55) : baseDist) * zoomLevel;

      if (camMode === 'target') {
        const activeTargetId = targetId || player.targetId;
        const targetShip =
          allShips.find((s) => s.id === activeTargetId && s.id !== player.id && !s.isDestroyed) ||
          combatEngine.enemies.find((e) => !e.isDestroyed);

        if (targetShip && !isDraggingRef.current) {
          // Calculate yaw so camera is behind player facing towards target
          const dx = player.position.x - targetShip.position.x;
          const dz = player.position.z - targetShip.position.z;
          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - isoYawRef.current;
          while (diff < -Math.PI) diff += Math.PI * 2;
          while (diff > Math.PI) diff -= Math.PI * 2;
          isoYawRef.current += diff * (combatEngine.duel ? 0.045 : 0.08);
        }
      }

      // The crew circles the Leviathan, so the view goes round with the own ship and keeps the boss ahead of it.
      // What the player turned the view by stays.
      if (boss) {
        const bearing = startYaw(combatEngine);
        const last = roundRef.current;
        if (last?.ship === player.id) isoYawRef.current += Math.atan2(Math.sin(bearing - last.bearing), Math.cos(bearing - last.bearing));
        else isoYawRef.current = bearing;
        roundRef.current = { ship: player.id, bearing };
      }

      // Rotatable Isometric Camera perspective (player centered in view)
      const horizRadius = isoDist * Math.cos(isoPitchRef.current);
      const offsetX = horizRadius * Math.sin(isoYawRef.current);
      const offsetZ = horizRadius * Math.cos(isoYawRef.current);
      const offsetY = isoDist * Math.sin(isoPitchRef.current);

      // The Leviathan would be under the display at the top, so there the view looks past the ship
      // and in the duel the ship would be under the one at the bottom
      const past = boss ? (isPortrait ? 0.1 : 0.24) * isoDist : foe ? -0.1 * isoDist : 0;
      const pastX = -Math.sin(isoYawRef.current) * past + reach.x * lean;
      const pastZ = -Math.cos(isoYawRef.current) * past + reach.z * lean;

      const targetCamX = player.position.x + offsetX + pastX;
      const targetCamY = player.position.y + offsetY;
      const targetCamZ = player.position.z + offsetZ + pastZ;

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, 0.18);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, 0.18);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, 0.18);

      camera.lookAt(player.position.x + pastX, player.position.y + (isPortrait ? 1.5 : 0.5), player.position.z + pastZ);
    }

    combatEngine.viewYaw = Math.atan2(player.position.x - camera.position.x, player.position.z - camera.position.z);

    // 3. Render Zoning Ordnance Field Barriers
    updateOrdnancesInScene(scene, combatEngine);

    // 4. Render Boss Raid warning ring & Tank cover lane
    updateBossRaidTelegraphInScene(scene, combatEngine);

    // 5. Mark the sides of the raid boss that have lost their shield
    updateBossOpenSidesInScene(scene, combatEngine);

    // 6. The ground that its beam set on fire
    updateBurningGroundInScene(scene, combatEngine);
  };

  const updateBurningGroundInScene = (scene: THREE.Scene, { bossRaidController: raid }: SpaceCombatEngine) => {
    const meshes = burningRef.current;
    const lanes = raid?.ground.lanes ?? [];
    meshes.forEach((mesh, lane) => {
      if (lanes.includes(lane)) return;
      scene.remove(mesh);
      disposeObject3D(mesh);
      meshes.delete(lane);
    });
    lanes.forEach((lane) => {
      let mesh = meshes.get(lane);
      if (!mesh) {
        mesh = createEmbers(2 * GROUND_TUNING.halfWidth, lane.to - lane.from, 0xff4a1c, lane.id);
        mesh.rotation.order = 'YXZ'; // laid flat first, then turned
        mesh.rotation.set(-Math.PI / 2, lane.bearing, 0);
        const middle = (lane.from + lane.to) / 2;
        mesh.position.set(raid!.bossAnchor.x + Math.sin(lane.bearing) * middle, 0.08, raid!.bossAnchor.z + Math.cos(lane.bearing) * middle);
        scene.add(mesh);
        meshes.set(lane, mesh);
      }
      const { delay, time } = GROUND_TUNING;
      const beat = 0.5 + 0.5 * Math.sin(performance.now() * 0.009);
      const burns = Math.min(1, Math.max(0, lane.age - delay)) * Math.min(1, (time - lane.age) / 3);
      if (lane.age < delay) lightZone(mesh, 0xff6a2c, 0.12 + 0.14 * beat, 0.35 + 0.55 * beat, false);
      else lightZone(mesh, 0xff4a1c, 0.12 + 0.88 * burns, 0.4 * burns, true);
    });
  };

  const updateBossOpenSidesInScene = (scene: THREE.Scene, combatEngine: SpaceCombatEngine) => {
    const raid = combatEngine.bossRaidController;
    let wedges = scene.getObjectByName('boss_open_sides') as THREE.Group | undefined;
    if (!raid) {
      if (wedges) wedges.visible = false;
      return;
    }

    if (!wedges) {
      wedges = new THREE.Group();
      wedges.name = 'boss_open_sides';
      raid.generators.forEach((g) => {
        // A quarter ring on the ground. Its angle 0 points along +X, a bearing of 0 along +Z.
        const wedge = createSector(26, 78, raid.sideBearing(g.arc) - raid.bossHeading - (Math.PI * 3) / 4, Math.PI / 2, 0xfbbf24);
        wedge.rotation.x = -Math.PI / 2;
        wedge.name = `open_side_${g.arc}`;
        wedges!.add(wedge);
      });
      // Which way it turns the open side
      const turn = new THREE.Group();
      turn.name = 'turn_arrow';
      const arrow = bentArrow(35, 2, 0.42);
      arrow.rotation.x = -Math.PI / 2;
      arrow.position.y = 0.15;
      turn.add(arrow);
      wedges.add(turn);
      scene.add(wedges);
    }

    wedges.visible = true;
    wedges.position.set(raid.bossAnchor.x, 0.15, raid.bossAnchor.z);
    wedges.rotation.y = raid.bossHeading;
    const side = raid.turningSide;
    const turn = wedges.getObjectByName('turn_arrow')!;
    turn.visible = !!side && !raid.bossShip.isDestroyed;
    if (side) {
      turn.rotation.y = raid.sideBearing(side.arc) - raid.bossHeading;
      turn.scale.x = raid.turnWay;
      const beat = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
      ((turn.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.4 * beat;
    }
    raid.generators.forEach((g) => {
      const wedge = wedges!.getObjectByName(`open_side_${g.arc}`) as THREE.Mesh;
      wedge.visible = g.state === 'open' && !raid.bossShip.isDestroyed;
      // Flickers faster in the last seconds before the shield returns
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * (g.timer < 4 ? 0.02 : 0.005));
      lightZone(wedge, 0xfbbf24, 0.13 + 0.1 * pulse, 0.45 + 0.35 * pulse, true);
    });
  };

  const updateBossRaidTelegraphInScene = (scene: THREE.Scene, combatEngine: SpaceCombatEngine) => {
    const raid = combatEngine.bossRaidController;
    let overlay = scene.getObjectByName('boss_raid_telegraph_overlay') as THREE.Group | undefined;

    if (!raid || !raid.isBossRaidActive || raid.targetedAttack.state !== 'charging') {
      if (overlay) {
        overlay.visible = false;
      }
      return;
    }

    if (!overlay) {
      overlay = new THREE.Group();
      overlay.name = 'boss_raid_telegraph_overlay';

      // Warning ring under the beam's target. The beam itself is drawn by CombatEffects.
      const ringMesh = createSector(7.2, 9.2, 0, Math.PI * 2, 0xef4444);
      ringMesh.name = 'beam_warning_ring';
      ringMesh.rotation.x = -Math.PI / 2;
      overlay.add(ringMesh);

      // Safe lane behind the Tank
      const coverMesh = createLane(18, 46, 0x10b981, true);
      coverMesh.name = 'tank_cover_corridor';
      coverMesh.rotation.order = 'YXZ'; // laid flat first, then turned
      coverMesh.rotation.x = -Math.PI / 2;
      overlay.add(coverMesh);

      scene.add(overlay);
    }

    overlay.visible = true;

    const { bossShip, tankShip, beamTarget, targetedAttack } = raid;
    const isCovered = targetedAttack.isIntercepted;
    const statusColor = isCovered ? 0x10b981 : 0xef4444;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.015);
    const chargeProgress = 1 - Math.max(0, targetedAttack.chargeTimer) / targetedAttack.maxChargeTime;

    // Update Warning Ring
    const ring = overlay.getObjectByName('beam_warning_ring') as THREE.Mesh;
    if (ring && !beamTarget.isDestroyed) {
      ring.visible = true;
      ring.position.set(beamTarget.position.x, 0.35, beamTarget.position.z);
      ring.scale.setScalar(1.9 - 0.9 * chargeProgress + 0.04 * pulse); // closes in as the shot charges
      lightZone(ring, statusColor, 0.7 + 0.5 * pulse, 0.9, false);
    } else if (ring) {
      ring.visible = false;
    }

    // Update Tank Cover Shadow Corridor behind Tank relative to Boss
    const cover = overlay.getObjectByName('tank_cover_corridor') as THREE.Mesh;
    if (cover && !tankShip.isDestroyed) {
      cover.visible = true;
      const btX = tankShip.position.x - bossShip.position.x;
      const btZ = tankShip.position.z - bossShip.position.z;
      const btLen = Math.hypot(btX, btZ) || 1;
      const ux = btX / btLen;
      const uz = btZ / btLen;
      // Place center of 46m-long corridor 30m behind Tank away from Boss
      cover.position.set(tankShip.position.x + ux * 30, 0.22, tankShip.position.z + uz * 30);
      cover.rotation.y = Math.atan2(ux, uz);
      lightZone(cover, 0x10b981, isCovered ? 0.5 : 0.3 + 0.2 * pulse, 0.7, !isCovered);
    } else if (cover) {
      cover.visible = false;
    }
  };

  // Helper: Inertial Magnetic Mine rendering (3D mine core, arming strobe light & 30m boundary hazard ring)
  const updateOrdnancesInScene = (scene: THREE.Scene, combatEngine: SpaceCombatEngine) => {
    const currentIds = new Set(combatEngine.ordnances.map((o) => o.id));

    // Remove despawned mine meshes
    ordnanceMeshesRef.current.forEach((group, id) => {
      if (!currentIds.has(id)) {
        scene.remove(group);
        disposeObject3D(group);
        ordnanceMeshesRef.current.delete(id);
      }
    });

    const mineLight = mineLightRef.current;
    if (mineLight) mineLight.intensity = 0;
    // Add / update current active Inertial Mines
    combatEngine.ordnances.forEach((ord) => {
      let group = ordnanceMeshesRef.current.get(ord.id);

      if (!group) {
        group = new THREE.Group();

        // 1. Heavy Mechanical Mine Core
        const mineGroup = new THREE.Group();
        mineGroup.name = 'mine_model';

        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          metalness: 0.9,
          roughness: 0.2,
        });
        const coreMat = new THREE.MeshStandardMaterial({
          color: 0x00e5ff,
          emissive: 0x0284c7,
          emissiveIntensity: 1.5,
          roughness: 0.1,
        });
        const warningMat = new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.9,
        });

        // Mine Hull (Icosahedron Core)
        const coreGeo = new THREE.IcosahedronGeometry(1.8, 1);
        const coreMesh = new THREE.Mesh(coreGeo, bodyMat);
        mineGroup.add(coreMesh);

        // Glowing Power Nucleus
        const nucleusGeo = new THREE.SphereGeometry(1.0, 16, 16);
        const nucleusMesh = new THREE.Mesh(nucleusGeo, coreMat);
        nucleusMesh.name = 'nucleus';
        mineGroup.add(nucleusMesh);

        // Arming / Warning Strobe Beacons (x6 pods)
        const beaconGroup = new THREE.Group();
        beaconGroup.name = 'beacons';
        for (let b = 0; b < 6; b++) {
          const beaconGeo = new THREE.SphereGeometry(0.3, 8, 8);
          const beaconMesh = new THREE.Mesh(beaconGeo, warningMat);
          const angle = (b * Math.PI * 2) / 6;
          beaconMesh.position.set(Math.cos(angle) * 2.0, b % 2 === 0 ? 0.6 : -0.6, Math.sin(angle) * 2.0);
          beaconGroup.add(beaconMesh);
        }
        mineGroup.add(beaconGroup);

        group.add(mineGroup);

        // 2. Physical 2.5m Area3D Skillshot Collider Lattice
        const latticeGeo = new THREE.IcosahedronGeometry(2.5, 1);
        const latticeMat = new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          wireframe: true,
          transparent: true,
          opacity: 0.35,
        });
        const latticeMesh = new THREE.Mesh(latticeGeo, latticeMat);
        latticeMesh.name = 'lattice';
        group.add(latticeMesh);

        // 3. Glowing 30m Boundary Hazard Area Ring (Projected on ground spatial grid)
        const hazardRadius = ord.hazardRadius || 30.0;
        const ringMesh = createSector(hazardRadius * 0.12, hazardRadius, 0, Math.PI * 2, 0x00e5ff);
        ringMesh.rotation.x = -Math.PI / 2;
        ringMesh.name = 'hazard_ring';
        group.add(ringMesh);

        scene.add(group);
        ordnanceMeshesRef.current.set(ord.id, group);
      }

      group.position.set(ord.position.x, ord.position.y, ord.position.z);

      const hazardRing = group.getObjectByName('hazard_ring') as THREE.Mesh | undefined;
      const lattice = group.getObjectByName('lattice');
      const beacons = group.getObjectByName('beacons');
      mineLight?.position.copy(group.position);

      if (!ord.isArmed) {
        // Arming phase (1.2s): pulse warning amber light, hide 30m hazard ring
        if (hazardRing) hazardRing.visible = false;
        if (lattice) lattice.rotation.y += 0.05;

        const warningBlink = Math.sin(Date.now() * 0.015) > 0;
        if (beacons) {
          beacons.visible = warningBlink;
        }
        if (mineLight) {
          mineLight.color.setHex(0xf59e0b);
          mineLight.intensity = warningBlink ? 3.0 : 0.5;
        }
      } else {
        // Armed phase (12s): display glowing 30m boundary hazard ring
        if (hazardRing) {
          hazardRing.visible = true;
          lightZone(hazardRing, 0x22c3ff, 0.12, 0.45 + 0.2 * Math.sin(Date.now() * 0.006), true);
        }
        if (lattice) {
          lattice.rotation.y += 0.02;
          lattice.rotation.x += 0.01;
        }
        if (beacons) {
          beacons.visible = true;
        }
        if (mineLight) {
          mineLight.color.setHex(0x00e5ff);
          mineLight.intensity = 3.5 + Math.sin(Date.now() * 0.008) * 1.5;
        }
      }
    });
  };

  // Create Asteroids Field matching combat engine obstacles
  const createAsteroidBelt = (scene: THREE.Scene) => {
    const asteroidGroup = new THREE.Group();
    asteroidGroupRef.current = asteroidGroup;
    asteroidMeshesRef.current.clear();

    if (!engine.raid && (!engine.asteroids || engine.asteroids.length === 0)) {
      engine.generateAsteroids(!!engine.siegeController);
    }

    if (!engine.openMap) engine.asteroids.forEach((ast) => {
      const mesh = ShipModelBuilder.createAsteroidMesh(ast.radius, ast.position.x + ast.position.z * 3);
      mesh.position.set(ast.position.x, ast.position.y, ast.position.z);
      asteroidGroup.add(mesh);
      asteroidMeshesRef.current.set(ast.id, mesh);
    });

    scene.add(asteroidGroup);
  };

  const resetCamera = () => {
    cameraOrbitAngleRef.current = { theta: 0, phi: 0.35 };
    isoYawRef.current = startYaw(engineRef.current);
    isoPitchRef.current = Math.atan2(0.85, 1.0);
    cameraZoomLevelRef.current = 1.0;
  };

  return (
    <div
      ref={mountRef}
      className="relative w-full h-full cursor-crosshair overflow-hidden bg-black select-none touch-none"
    >
      <div className={`absolute ${cornerClass} z-20 flex items-center gap-1.5`}>
        <FpsReadout engine={engine} />
        <button
          onClick={resetCamera}
          className="flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#071621]/80 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-[#12384a] cursor-pointer"
          title="Recenter View"
          aria-label="Recenter View"
        >
          <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
          <span className="max-sm:hidden">Recenter View</span>
        </button>
        <FullscreenButton className="rounded-lg bg-[#071621]/80 px-2 py-1.5 text-cyan-400 hover:bg-[#12384a] cursor-pointer" />
      </div>
      <Pause engine={engine} />
    </div>
  );
};

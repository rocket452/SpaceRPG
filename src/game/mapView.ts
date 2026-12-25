import type * as THREE from 'three';
import type { ShipEntity } from '../types';

/** Draws what only one map has, and moves the camera there. ThreeCanvas draws the ships and effects. */
export interface MapView {
  /** The ship under the mouse. */
  hovered: string | null;
  /** Poses a ship's model. Returns false for ships that the usual code takes care of. */
  pose(ship: ShipEntity, model: THREE.Group): boolean;
  update(dt: number, camera: THREE.PerspectiveCamera): void;
  /** `orbit` is what the player turned the view by. */
  moveCamera(dt: number, camera: THREE.PerspectiveCamera, orbit: { theta: number; phi: number }, zoom: number): void;
  /** The ship at a point of the screen. */
  pick(x: number, y: number): string | null;
  /** Its `press` also handles clicks, so there are no `clickGround` and no picked ships. */
  readonly ownClicks?: boolean;
  /** For a map that has its own use for the mouse. `press` returns false to let the camera turn as usual. */
  press?(button: number, x: number, y: number): boolean;
  release?(button: number): void;
  point?(x: number, y: number): void;
  /** A click on empty space, at a point of the plane where all ships fly. */
  clickGround?(x: number, z: number): void;
  dispose(): void;
}

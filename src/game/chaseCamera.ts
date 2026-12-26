import * as THREE from 'three';
import type { ShipEntity } from '../types';

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
/** A spot that it watches stays this close to the middle of the picture, in radians. */
const VIEW = 0.45;

/** The camera of the open maps: behind the ship and a little above it. `orbit` is what the player turned the view by. */
export class ChaseCamera {
  private yaw = 0;
  private started = false;
  private readonly goal = new THREE.Vector3();

  /** With `watch` it turns away from behind the ship, as far as it takes to keep that spot in view. */
  move(dt: number, camera: THREE.PerspectiveCamera, ship: ShipEntity, orbit: { theta: number; phi: number }, zoom: number, watch?: { x: number; z: number }) {
    let goal = ship.rotation.y;
    if (watch) {
      const off = wrap(Math.atan2(watch.x - ship.position.x, watch.z - ship.position.z) - goal);
      goal += Math.sign(off) * Math.max(0, Math.abs(off) - VIEW);
    }
    const turn = wrap(goal - this.yaw);
    this.yaw += this.started ? turn * (1 - Math.exp(-2.4 * dt)) : turn;
    const yaw = this.yaw + orbit.theta;
    const distance = 50 * zoom;
    const pitch = THREE.MathUtils.clamp(orbit.phi + 0.17, 0.12, 1.5);
    const speed = Math.min(1, Math.abs(ship.speed) / 45);
    const reach = distance * (1 + 0.1 * speed);
    this.goal.set(
      ship.position.x - Math.sin(yaw) * Math.cos(pitch) * reach,
      Math.sin(pitch) * reach,
      ship.position.z - Math.cos(yaw) * Math.cos(pitch) * reach
    );
    if (this.started && camera.position.distanceTo(this.goal) < 160) camera.position.lerp(this.goal, 1 - Math.exp(-9 * dt));
    else camera.position.copy(this.goal);
    this.started = true;
    // Looks past the ship, so that there is more to see ahead of it
    const ahead = Math.min(11, 0.2 * distance);
    camera.lookAt(ship.position.x + Math.sin(yaw) * ahead, 1, ship.position.z + Math.cos(yaw) * ahead);
  }
}

import * as THREE from 'three';
import { backOf, BALANCED, boostOf, flightOf, turnShare } from './flight';
import { ShipEntity } from '../types';

export enum SpeedStep {
  SLOW_REVERSE = -1, // Reverse (-25% Throttle)
  FULL_STOP = 0,     // 0% Throttle
  QUARTER_SPEED = 1, // 25% Throttle
  HALF_SPEED = 2,    // 50% Throttle
  FULL_SPEED = 3,    // 100% Throttle
}

export interface FlightState {
  mass: number;                // Heavy inertia scalar (kg / mass units)
  speedStep: SpeedStep;        // Discrete 4-step throttle
  linearVelocity: { x: number; y: number; z: number }; // World drift momentum vector
  angularVelocity: number;     // Current rotational velocity (rad/s)
  targetAngularVelocity: number;
  engineInhibitorTimer: number; // Stasis webifier / turn-rate slow debuff timer
  mineDropperCooldown: number;  // Rear EMP mine deployer timer
  /** The ship keeps its course while the nose turns. */
  sliding?: boolean;
  /** Seconds that a boost still pushes, and until the next one. */
  boost: number;
  boostWait: number;
  /** A jump to the side that is under way: its direction, its first speed and the seconds left. */
  jump?: { x: number; z: number; speed: number; left: number; time: number };
}

export class ShipFlightController {
  /**
   * Initializes flight physics parameters on a ship entity based on ship archetype mass
   */
  public static initFlightState(ship: ShipEntity): FlightState {
    const archetypeMass = ship.shipClass.mass || (
      ship.shipClass.modelType === 'dreadnought' ? 3500 :
      ship.shipClass.modelType === 'carrier' ? 2800 :
      ship.shipClass.modelType === 'shield_breaker' ? 1600 :
      ship.shipClass.modelType === 'interceptor' ? 800 :
      (ship.shipClass.modelType === 'micro_recon' || ship.shipClass.modelType === 'infrared_furtive') ? 400 : 1800
    );

    const state: FlightState = {
      mass: archetypeMass,
      speedStep: SpeedStep.FULL_STOP,
      linearVelocity: { x: 0, y: 0, z: 0 },
      angularVelocity: 0,
      targetAngularVelocity: 0,
      engineInhibitorTimer: 0,
      mineDropperCooldown: 0,
      boost: 0,
      boostWait: 0,
    };
    (ship as any).flightState = state;
    return state;
  }

  /**
   * Retrieves or initializes flight state for a ship entity
   */
  public static getFlightState(ship: ShipEntity): FlightState {
    if (!(ship as any).flightState) {
      return this.initFlightState(ship);
    }
    return (ship as any).flightState;
  }

  /**
   * Sets discrete speed step throttle (Reverse -25%, 0%, 25%, 50%, 100%)
   */
  public static setSpeedStep(ship: ShipEntity, step: SpeedStep) {
    const flight = this.getFlightState(ship);
    flight.speedStep = step;

    const maxSpeed = ship.shipClass.maxSpeed;
    switch (step) {
      case SpeedStep.SLOW_REVERSE:
        ship.targetSpeed = -maxSpeed * 0.25;
        break;
      case SpeedStep.FULL_STOP:
        ship.targetSpeed = 0;
        break;
      case SpeedStep.QUARTER_SPEED:
        ship.targetSpeed = maxSpeed * 0.25;
        break;
      case SpeedStep.HALF_SPEED:
        ship.targetSpeed = maxSpeed * 0.5;
        break;
      case SpeedStep.FULL_SPEED:
        ship.targetSpeed = maxSpeed;
        break;
    }
  }

  /**
   * Applies Stasis Webifier / Engine Inhibitor utility debuff
   * Reduces speed and turn rate by 60% for the specified duration (default 4s)
   */
  public static applyEngineInhibitor(ship: ShipEntity, durationSeconds: number = 4) {
    const flight = this.getFlightState(ship);
    flight.engineInhibitorTimer = Math.max(flight.engineInhibitorTimer, durationSeconds);
  }

  /**
   * Pushes along the nose for a moment. The speed setting stays as it was. Some engines jump instead, to the side that
   * `turn` says (1 is left) or straight back without one.
   */
  public static startBoost(ship: ShipEntity, turn = 0): boolean {
    const flight = this.getFlightState(ship);
    if (ship.isDestroyed || flight.boostWait > 0) return false;
    const { time, cooldown } = boostOf(ship);
    flight.boostWait = cooldown;
    const jump = ship.drive?.jump;
    if (jump) {
      const way = ship.rotation.y + (turn ? (Math.sign(turn) * Math.PI) / 2 : Math.PI);
      // It slows down evenly to nothing, so it starts at twice the mean speed
      flight.jump = { x: Math.sin(way), z: Math.cos(way), speed: (2 * jump.metres) / jump.time, left: jump.time, time: jump.time };
    } else flight.boost = time;
    return true;
  }

  /** Vector Burst: side thrusters push the ship over by about 16 metres, on top of the speed that it has. `way` is seen from the ship, +X is left. */
  public static executeVectorBurst(ship: ShipEntity, way: { x: number; z: number } = { x: 0, z: 1 }) {
    const { linearVelocity } = this.getFlightState(ship);
    const length = Math.hypot(way.x, way.z);
    const [x, z] = length > 0.01 ? [way.x / length, way.z / length] : [0, 1];
    const [sin, cos] = [Math.sin(ship.rotation.y), Math.cos(ship.rotation.y)];
    linearVelocity.x += (x * cos + z * sin) * 25;
    linearVelocity.z += (z * cos - x * sin) * 25;
  }

  /**
   * Core EVE-Style Momentum & Heavy Inertia Physics Tick
   * 
   * Physics Features:
   * 1. Linear Mass & Acceleration: Ships accelerate slowly based on mass-to-thrust ratio and drift on deceleration.
   * 2. Yaw Lerp & Rotational Inertia: Rotational speed smoothly ramps up/down.
   * 3. Overshoot Dynamics: High speed widens turn radius; 10-35% throttle gives maximum RCS turn rate.
   * 4. Speed Steps & Inhibitor Debuffs.
   */
  public static updateFlightPhysics(ship: ShipEntity, delta: number) {
    const flight = this.getFlightState(ship);

    if (
      ship.raidRole === 'boss' ||
      ship.shipClass.modelType === 'boss_leviathan' ||
      (ship.shipClass.maxSpeed === 0 && ship.shipClass.turnRate === 0)
    ) {
      ship.speed = 0;
      ship.targetSpeed = 0;
      ship.targetAngularVelocity = 0;
      ship.waypoint = null;
      flight.linearVelocity.x = 0;
      flight.linearVelocity.z = 0;
      flight.angularVelocity = 0;
      return;
    }

    // 1. Tick Utility Timers
    if (flight.engineInhibitorTimer > 0) {
      flight.engineInhibitorTimer = Math.max(0, flight.engineInhibitorTimer - delta);
    }
    if (flight.mineDropperCooldown > 0) {
      flight.mineDropperCooldown = Math.max(0, flight.mineDropperCooldown - delta);
    }

    flight.boostWait = Math.max(0, flight.boostWait - delta);
    flight.boost = Math.max(0, flight.boost - delta);
    const boosting = flight.boost > 0;

    const isInhibited = flight.engineInhibitorTimer > 0;
    const inhibitorMultiplier = isInhibited ? 0.4 : 1.0; // 60% penalty when engine inhibited

    // 2. Subsystem & Power Factors
    const pMods = ship.powerController ? ship.powerController.getModifiers() : null;
    const even = ship.evenPower ? BALANCED : null;
    const topSpeedPowerMult = pMods?.engineTopSpeedMult ?? even?.top ?? 0.5 + (ship.power.engines / 100) * 0.8;
    const accelPowerMult = pMods?.engineAccelMult ?? even?.accel ?? 1.0;
    const turnRatePowerMult = pMods?.engineTurnRateMult ?? even?.turn ?? 0.6 + (ship.power.engines / 100) * 0.5;

    const enginePowerFactor = topSpeedPowerMult * (ship.subsystems.engines / 100);

    const slowed = (ship.concussion ?? 0) > 0;
    if (slowed) ship.concussion = Math.max(0, ship.concussion! - delta);
    const effectiveMaxSpeed = Math.max(
      1,
      ship.shipClass.maxSpeed * enginePowerFactor * inhibitorMultiplier
    );

    const minReverseSpeed = effectiveMaxSpeed * backOf(ship);
    const boostNow = boostOf(ship);

    const targetSpeed = boosting
      ? Math.min(ship.shipClass.maxSpeed, effectiveMaxSpeed) * boostNow.top
      : Math.max(minReverseSpeed, Math.min(ship.targetSpeed, effectiveMaxSpeed));

    // 3. Acceleration & Mass Mechanics (Mass-dependent thrust lerp)
    const { push, brake, grip, turnPush } = flightOf({ ...ship.shipClass, mass: flight.mass }, { accel: inhibitorMultiplier * accelPowerMult, turn: 1 });

    if (ship.speed < targetSpeed) {
      ship.speed = Math.min(targetSpeed, ship.speed + push * delta);
    } else if (ship.speed > targetSpeed) {
      // Drags to stop or accelerates into reverse
      ship.speed = Math.max(targetSpeed, ship.speed - brake * delta);
    }

    // 4. Yaw / Rotational Speed Interpolation & Overshoot Dynamics
    const maxTurnRateRad = (ship.shipClass.turnRate * Math.PI) / 180;
    const speedRatio = Math.min(1.0, Math.max(0, Math.abs(ship.speed) / Math.max(1, effectiveMaxSpeed)));

    // Overshoot Dynamics: At 10%-35% speed, RCS maneuvering thrusters give highest turn rate.
    // At high linear speed (>50%), linear momentum widens turn radius (overshoot drift).
    const speedTurnFactor = turnShare(speedRatio);

    const turnRateMult = (boosting ? boostNow.turn : 1) * turnRatePowerMult * (ship.subsystems.engines / 100) * speedTurnFactor * inhibitorMultiplier;

    const clampedTargetAngular = Math.max(
      -maxTurnRateRad * turnRateMult,
      Math.min(maxTurnRateRad * turnRateMult, ship.targetAngularVelocity || 0)
    );

    // Rotational inertia smooth lerp (heavy ships turn deliberately)
    if (flight.angularVelocity < clampedTargetAngular) {
      flight.angularVelocity = Math.min(clampedTargetAngular, flight.angularVelocity + turnPush * delta);
    } else if (flight.angularVelocity > clampedTargetAngular) {
      flight.angularVelocity = Math.max(clampedTargetAngular, flight.angularVelocity - turnPush * delta);
    }

    // Apply Y-axis yaw rotation
    ship.rotation.y += flight.angularVelocity * delta;
    ship.rotation.y = Math.atan2(Math.sin(ship.rotation.y), Math.cos(ship.rotation.y));

    // 5. Drift Momentum Vector Integration
    const headingX = Math.sin(ship.rotation.y);
    const headingZ = Math.cos(ship.rotation.y);

    const targetVelX = headingX * ship.speed;
    const targetVelZ = headingZ * ship.speed;

    // Heavy inertia lateral slip lerp
    // While it slides, the engines hardly change where the ship is going, so the nose can turn freely
    const driftLerpRate = Math.min(1.0, grip * (boosting ? boostNow.grip : 1) * delta) * (flight.sliding ? 0.05 : 1);
    if ((ship as any).isMinion && ship.targetSpeed === 0) {
      ship.speed = 0;
      flight.linearVelocity.x = 0;
      flight.linearVelocity.z = 0;
    } else {
      flight.linearVelocity.x += (targetVelX - flight.linearVelocity.x) * driftLerpRate;
      flight.linearVelocity.z += (targetVelZ - flight.linearVelocity.z) * driftLerpRate;
    }

    // Update 3D world position
    // Concussion slows forward and reverse travel without changing the throttle or turn rate.
    const movement = slowed ? delta * 0.55 : delta;
    ship.position.x += flight.linearVelocity.x * movement;
    ship.position.z += flight.linearVelocity.z * movement;
    if (flight.jump) {
      const { x, z, speed, left, time } = flight.jump;
      ship.position.x += x * speed * (left / time) * delta;
      ship.position.z += z * speed * (left / time) * delta;
      flight.jump.left -= delta;
      if (flight.jump.left <= 0) flight.jump = undefined;
    }

    // World boundary containment ring
    const arenaLimit = 1500;
    const dist = Math.sqrt(ship.position.x * ship.position.x + ship.position.z * ship.position.z);
    if (dist > arenaLimit) {
      const angle = Math.atan2(ship.position.x, ship.position.z);
      ship.position.x = Math.sin(angle) * arenaLimit;
      ship.position.z = Math.cos(angle) * arenaLimit;
      flight.linearVelocity.x *= -0.2;
      flight.linearVelocity.z *= -0.2;
    }
  }

  /**
   * Model Mesh Loading & Transform Hierarchy Integration
   * 
   * Attaches 3D mesh instances (from assets/models/spaceships/ or procedural voxel geometry)
   * to the parent Three.js ship transform hierarchy.
   */
  public static attachShipMesh(
    parentGroup: THREE.Group,
    assetPath: string,
    modelType: string,
    meshInstance?: THREE.Object3D
  ) {
    if (meshInstance) {
      // Inline comment: Attach loaded OBJ model mesh instance directly to ship transform hierarchy
      // e.g. OBJLoader loads `assets/models/spaceships/${assetPath}`
      // Configure local transform offsets and scale
      meshInstance.name = `model_mesh_${modelType}`;
      meshInstance.position.set(0, 0, 0);
      meshInstance.rotation.set(0, 0, 0);
      parentGroup.add(meshInstance);
    }
  }
}


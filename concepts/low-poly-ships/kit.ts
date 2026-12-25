/** What a ship concept looks like. The shape tools live in the game. */
import type * as THREE from 'three';

export * from '../../src/game/lowPolyKit.ts';

export type Role = 'dps' | 'tank' | 'support';

export interface ShipConcept {
  id: string;
  name: string;
  role: Role;
  series: 'fleet' | 'starship' | 'arcade';
  /** Matching trio this ship belongs to, for the fleet series. */
  fleet?: string;
  /** Model type whose shield and hull radius this concept is sized for. */
  modelType: 'interceptor' | 'dreadnought' | 'support';
  pitch: string;
  colours: number[];
  build: () => THREE.Group;
}

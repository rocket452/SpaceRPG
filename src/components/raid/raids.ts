import { stormKit } from '../singingStorm/stormKit';
import { sunKit } from '../hollowSun/sunKit';
import type { RaidKit } from './raidKit';

/** All raids, newest first. */
export const RAIDS: RaidKit[] = [stormKit, sunKit];

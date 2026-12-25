import type React from 'react';
import type { LucideIcon } from 'lucide-react';
import type { Difficulty, PowerDef, Role } from '../../game/raid/crewData';
import type { Advice, RaidBattle } from '../../game/raid/RaidBattle';
import type { GearBonus } from '../../game/raid/raidRewards';
import type { RadarTools } from './Radar';

/** Everything that the shared screens need to know about one raid. */
export interface RaidKit<R extends RaidBattle<any, any> = any> {
  id: 'hollowSun' | 'singingStorm';
  title: string;
  /** Short name of the boss. */
  boss: string;
  intro: string;
  /** Colours of the menu. */
  look: { back: string; card: string; chosen: string; glow: string; stage: string };
  powers: Record<string, PowerDef>;
  icons: Record<string, LucideIcon>;
  /** Attacks explained in the menu. */
  cards: { power: string; note: string }[];
  /** Shown above these cards. */
  Rule?: React.FC;
  /** Tips before the fight, if those of the ship do not fit. */
  duties?: Record<Role, string[]>;
  phases: number;
  create: (role: Role, difficulty: Difficulty, gear: GearBonus) => R;
  /** What the F key does. */
  callHint: string;
  advise: (raid: R) => Advice | null;
  goodMoment: (raid: R, slot: number) => boolean;
  /** The boss at the top of the screen. */
  Panel: React.FC<{ raid: R }>;
  /** Above the abilities, and next to the middle of the screen. */
  Own?: React.FC<{ raid: R }>;
  paint: (raid: R, tools: RadarTools) => void;
  /** Colour of each shield side in the display, if the raid gives them one. */
  sideColors?: Record<string, string>;
  /** The most useful thing to do better next time. */
  lesson: (raid: R) => string;
  facts: (raid: R) => string[];
  won: string;
  /** Name of the parts that a victory gives, see RARITY in zoneData.ts. */
  reward: string;
}

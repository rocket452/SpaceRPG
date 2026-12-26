/** What the pause screen tells about the ship that the player flies right now, on every map. */
import { gunColor, gunsOf } from '../game/gunOrder';
import { gunName } from '../game/shipGuns';
import type { SpaceCombatEngine } from '../game/spaceCombatEngine';
import { HERO, tracksOf, upgradeOf } from '../game/war/heroes';
import { missileOf } from '../game/war/missiles';
import { WarController } from '../game/war/WarController';
import { SHIP_PART } from '../game/war/warShips';
import { THROUGH_SHIELD } from '../game/zone/hulls';
import { HuntingZoneController } from '../game/zone/HuntingZoneController';
import { fitOf } from '../game/zone/modules';
import { ZONE_SHIPS } from '../game/zone/zoneData';
import type { Weapon } from '../types';
import { buttonsOf, isCarrier } from './fleet/controls';

export interface GuideGun { key: string; color: string; name: string; arc: number; facing: number; /** The same arc on both sides of the ship. */ both?: boolean; damage: number; every: number; range: number; note?: string }
export interface GuideSkill { key: string; name: string; text: string; /** Why it does not work yet. */ later?: string }
export interface Guide { name: string; role: string; about: string; guns: GuideGun[]; skills: GuideSkill[]; keys: [string, string][] }

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const FLY: [string, string][] = [['W S', 'faster, slower'], ['A D', 'turn'], ['X', 'stop'], ['C', 'boost']];
const FIRE: [string, string][] = [['Space', 'fire everything that points at your target'], ['Tab', 'next target']];
const SHIELD: [string, string] = ['Arrow keys', 'one shield side takes strength from the others for 10 s'];

const percent = (share: number) => `${Math.round(share * 100)}%`;
const about = ({ shield, hull }: { shield: number; hull: number }) =>
  shield < hull ? `For bare hulls: a shield takes only ${percent(shield)} of it` : `For shields: a hull takes only ${percent(hull)} of it`;

const gunsFor = (weapons: Weapon[], damage: (w: Weapon) => number = (w) => w.baseDamage): GuideGun[] =>
  gunsOf(weapons).map(({ weapon: w }, i) => ({
    key: String(i + 1), color: gunColor(i), name: gunName(w), arc: w.arcAngleDegrees ?? 360, facing: w.localFacingAngle ?? 0, both: w.firingArc === 'broadside',
    damage: Math.round(damage(w)), every: Math.round(w.cooldown * 10) / 10, range: Math.round(w.range),
    note: w.disables ? `Knocks out ${w.disables} through an open side. A shield lets only ${Math.round(THROUGH_SHIELD * 100)}% through` : w.against ? about(w.against) + (w.bends ? `. Not closer than ${w.bends.least} m` : '') : w.pulseGap ? `${w.pulseCount} rounds in a row` : undefined,
  }));

function inWar(war: WarController): Guide {
  const { setup, ranks, ship, level, damage } = war.player;
  const held = { vector_dragoon: ['Hold E', 'Q'], tactical_kestrel: ['E', 'Hold Q'], carrier_osprey: ['E', 'Hold Q'] }[setup.classId] ?? ['E', 'Q'];
  const keys = { passive: 'Always', skill: held[0], special: held[1], ultimate: 'F' };
  const skills = tracksOf(setup).map((track, i): GuideSkill => {
    const { name, text } = upgradeOf(setup, track);
    const from = track === 'ultimate' ? HERO.ultimate[0] : 1;
    return { key: keys[track], name, text: text(Math.max(1, ranks[track])), later: ranks[track] ? undefined : level < from ? `From level ${from}` : `Learn it with ${6 + i}` };
  });
  if (war.player.works) {
    skills.unshift({ key: 'Always', name: 'Master Builder', text: `All hulls, shields and guns of your fleet are ${Math.round(war.commanders.tide.forge * 100)}% stronger because of you, and more with each of your levels` });
  }
  if (war.twinFangs) skills.unshift({ key: 'Always', name: 'Flagship', text: 'Warships within 90 m of you do 25% more damage and take 15% less' });
  const lead = upgradeOf(setup, 'rally');
  skills.splice(-1, 0, { key: 'R', name: lead.name, text: lead.text(Math.max(1, ranks.rally)), later: ranks.rally ? undefined : `From level ${HERO.leads[0]}` });
  return {
    name: setup.title, role: setup.role, about: SHIP_PART[setup.classId], guns: gunsFor(ship.weapons, (w) => w.baseDamage * damage), skills,
    keys: [...FLY, ...FIRE, ...(setup.plain ? [] : [['6 to 9', 'spend a point'] as [string, string]]), ['J', 'join the fleet'], ['K', 'fly home'], ['B', 'items'], ['M', 'map'], ...(setup.classId === 'drone_tender' ? [['T', 'recall the most damaged drone'] as [string, string]] : []), ...(missileOf(ship) ? [['V', 'camera follows the target or the ship'] as [string, string]] : []), SHIELD],
  };
}

function inZone(zone: HuntingZoneController): Guide {
  const { setup, ship } = zone.player;
  const parts = Object.values(fitOf(zone.progress)).filter((m) => m.costs);
  return {
    name: setup.title, role: setup.role, about: setup.pitch, guns: gunsFor(ship.weapons),
    skills: [
      { key: setup.classId === 'vector_dragoon' ? 'Hold E' : 'E', name: setup.skill.name, text: setup.skill.hint },
      { key: 'Q', name: setup.special.name, text: setup.special.hint },
      ...parts.map((m) => ({ key: upper(m.slot), name: m.name, text: `${upper(m.gives)}. ${upper(m.costs!)}` })),
    ],
    keys: [...FLY, ...FIRE, ['K', 'fly to the outpost'], ['B', 'parts of your ship'], ['M', 'map'], SHIELD],
  };
}

export function guideOf(engine: SpaceCombatEngine): Guide {
  const { player, openMap, raid, duel } = engine;
  if (openMap instanceof WarController) return inWar(openMap);
  if (openMap instanceof HuntingZoneController) return inZone(openMap);
  if (raid) {
    const { kit } = raid.player;
    return {
      name: kit.name, role: kit.roleName, about: kit.pitch,
      guns: [{ key: '', color: kit.guns.color, name: 'Guns, with Space', arc: 360, facing: 0, damage: kit.guns.damage, every: kit.guns.every, range: 0 }],
      skills: kit.abilities.map(({ key, name, hint }) => ({ key, name, text: hint })),
      keys: [['W A S D', 'fly, W is towards the boss'], ['Q E', 'turn'], ['Space', 'fire'], ['C', 'dash, nothing can hit you'], ['F', 'call a target'], kit.role === 'healer' ? ['Tab', 'choose who gets the beam'] : ['Tab', 'aim at the next small enemy, then the boss again'], SHIELD],
    };
  }
  const target = engine.enemies.find((e) => e.id === player.targetId) ?? null;
  const power: [string, string][] = duel ? [] : [['6 to 9', 'power to weapons, engines, shields or all']];
  return {
    name: player.shipClass.name, role: duel ? duel.me.loadout.name : '', about: duel ? duel.me.loadout.pitch : ZONE_SHIPS.find((s) => s.classId === player.shipClass.id)?.pitch ?? player.shipClass.description ?? '',
    guns: gunsFor(player.weapons),
    skills: buttonsOf(engine, target).map(({ hotkey, name, hint }) => ({ key: hotkey, name, text: hint })),
    keys: [...FLY, ...FIRE.slice(0, duel ? 1 : 2), ...power, SHIELD, ['Right click', isCarrier(player) ? 'fly there, fighters too' : 'fly there']],
  };
}

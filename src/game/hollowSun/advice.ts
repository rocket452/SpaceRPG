/** The one thing that the player should do now. Shown in the middle of the screen. */
import type { HollowSunRaid } from './HollowSunRaid';
import { FACE_NAME, POWERS, RAID, SIDE_NAME, SIDES, SKILL } from './raidData';
import { bearing, CENTRE, gap, sideToward, wrap } from './space';

export interface Advice {
  text: string;
  color: string;
  /** Seconds that are left for it. */
  left?: number;
  /** Something bad happens otherwise. */
  urgent?: boolean;
}

const SAFE = '#8fd0ff';

export function advise(raid: HollowSunRaid): Advice | null {
  const { player, eclipse } = raid;
  const { ship, kit } = player;
  const me = ship.position;
  if (player.down !== null || !raid.fighting) return null;
  const cast = (power: keyof typeof POWERS) => raid.casts.find((k) => k.power === power);
  const left = (k: { total: number; age: number }) => Math.max(0, k.total - k.age);

  if (eclipse) {
    const { warning, light } = RAID.eclipse;
    const until = eclipse.lit ? warning + light[eclipse.index] - eclipse.age : warning - eclipse.age;
    const cracking = raid.moons.find((m) => m.state === 'cracking');
    const safe = raid.shaded(me);
    if (cracking && gap(me, raid.moonAt(cracking)) < 45) return { text: 'This moon is breaking. Get to the other one', color: '#ff9a6b', left: Math.max(0, RAID.eclipse.crackTime - cracking.timer), urgent: true };
    if (!safe) return { text: 'Get behind the moon, into the blue shadow', color: SAFE, left: until, urgent: true };
    return { text: 'Safe here. Stay in the shadow, it moves', color: SAFE, left: until };
  }

  const cinder = cast('cinder');
  if (cinder?.marks.includes(player)) return { text: 'You are marked. Fly away from the others', color: '#ff8b7a', left: left(cinder), urgent: true };
  if (cinder?.marks.some((c) => gap(c.ship.position, me) < RAID.cinder.radius + 2)) return { text: 'Too close to a marked ship', color: '#ff8b7a', left: left(cinder), urgent: true };
  if (raid.burns.some((b) => gap(b, me) < RAID.cinder.burnRadius)) return { text: 'Out of the burning ground', color: '#ff8b7a', urgent: true };
  if (gap(me, CENTRE) > raid.edge) return { text: 'Back inside the edge', color: '#ff8b7a', urgent: true };

  const lance = cast('sunlance');
  if (lance && raid.focus === player) {
    const next = lance.total + lance.hits * RAID.sunlance.gap - lance.age;
    const side = sideToward(ship, CENTRE);
    if (player.scorch[side].stacks > 0) return { text: `Your ${SIDE_NAME[side]} side is scorched. Turn a fresh one to it`, color: '#ffc24d', left: next, urgent: true };
    if (kit.role === 'tank' && next < SKILL.brace.perfect && player.wait[1] <= 0) return { text: 'Brace now', color: '#fff0b8', left: next, urgent: true };
    return { text: kit.role === 'tank' ? 'Hold this side, brace when the ring closes' : 'Caldrith aims at you. Turn a fresh side to each hit', color: '#ffc24d', left: next };
  }
  if (lance && raid.inCone(me)) return { text: 'Out of the yellow cone', color: '#ffc24d', left: left(lance), urgent: true };

  const star = cast('starfall');
  if (star) {
    const inside = gap(me, star.spot) < RAID.starfall.radius;
    const enough = raid.soakers(star) >= Math.min(RAID.starfall.need, raid.alive().length);
    if (!inside && !enough && !cinder?.marks.length) return { text: 'Into the blue circle, more ships are needed', color: SAFE, left: left(star), urgent: true };
    if (inside) return { text: enough ? 'Enough ships. Stay inside' : 'Stay inside, others are coming', color: SAFE, left: left(star) };
  }
  const hands = cast('hands');
  if (hands) return { text: hands.acting ? 'Fly along with the beams, or dash through' : 'Two beams are coming. Get close and be ready to circle', color: '#ffe6a8', left: hands.acting ? undefined : left(hands) };

  if (kit.role === 'healer') {
    const lost = raid.crew.find((c) => c.down !== null);
    if (lost && player.wait[4] <= 0) return { text: `${lost.ship.name.split(' ')[0]} is lost. Rekindle brings them back`, color: '#7ef0b8' };
    const weak = raid.alive().filter((c) => raid.health(c) < 0.5).sort((a, b) => raid.health(a) - raid.health(b))[0];
    if (weak && raid.patient(player) !== weak) return { text: `${weak === player ? 'You are' : `${weak.ship.name.split(' ')[0]} is`} in trouble`, color: '#7ef0b8' };
  }
  const far = gap(me, CENTRE);
  if (kit.role === 'healer' ? !raid.alive().some((c) => c !== player && gap(c.ship.position, me) < SKILL.tether.reach) : far > SKILL.gunReach) {
    return { text: kit.role === 'healer' ? 'Too far away to heal. Fly to the others' : 'Too far away for your guns. Fly closer', color: '#ffd76a' };
  }
  if (raid.motes.some((m) => m.flying && gap(m.ship.position, CENTRE) < 60) && kit.role !== 'healer') return { text: kit.role === 'tank' ? 'Challenge pulls the motes to you' : 'Shoot the motes before they arrive', color: POWERS.motes.color };
  const open = SIDES.find((side) => raid.faces[side].broken && raid.faces[side].left > 1);
  if (open) {
    if (sideToward(raid.boss, me) !== open) return kit.role === 'dps' ? { text: `The ${FACE_NAME[open]} side is open. Get in front of it`, color: '#ffd76a', left: raid.faces[open].left } : null;
    if (kit.role === 'dps' && player.charge > 60) {
      const lined = Math.abs(wrap(bearing(me, CENTRE) - ship.rotation.y)) * far < RAID.bossRadius;
      return { text: lined ? 'Fire the Spear now' : 'Point your nose at the open side', color: '#ffd76a', left: raid.faces[open].left, urgent: lined };
    }
  }
  return null;
}

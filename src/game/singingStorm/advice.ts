/** The one thing that the player should do now. Shown in the middle of the screen. */
import { SIDES, SKILL } from '../raid/crewData';
import type { Advice } from '../raid/RaidBattle';
import { gap, sideToward } from '../raid/space';
import type { SingingStormRaid } from './SingingStormRaid';
import { OPPOSITE, PART_NAME, POWERS, STORM, TONE_COLOR, TONE_OF, TONE_TEXT } from './stormData';

const WATER = POWERS.breach.color;
const OPEN = '#ffd76a';

export function advise(raid: SingingStormRaid): Advice | null {
  const { player, deep, grounded } = raid;
  const { ship, kit } = player;
  const me = ship.position;
  if (player.down !== null || !raid.fighting) return null;
  const cast = (power: keyof typeof POWERS) => raid.casts.find((k) => k.power === power);

  if (deep) {
    const { hole, strike } = deep;
    if (strike !== null) return { text: 'It is coming up in the middle. Get ready', color: OPEN, left: STORM.deep.strike - strike };
    if (hole && gap(hole.at, me) < STORM.deep.radius) return { text: 'Leave the blue circle', color: WATER, left: hole.left, urgent: true };
    const beacon = raid.goalBeacon;
    if (!beacon) return null;
    const color = TONE_COLOR[beacon.tone];
    if (gap(me, raid.beaconAt(beacon)) > STORM.deep.near) return { text: 'Fly to the marked beacon', color };
    return raid.feeds(player, beacon) ? { text: 'It is charging. Stay like this', color } : { text: `Turn your ${TONE_TEXT[beacon.tone]} side to the beacon`, color, urgent: true };
  }

  const breach = cast('breach');
  if (breach) {
    const left = breach.total - breach.age;
    const inside = gap(breach.spot, me) < STORM.breach.radius;
    if (left < STORM.breach.lock) return inside ? { text: 'Leave the blue circle now', color: WATER, left, urgent: true } : { text: 'Ondrith comes up here. Its armour will be weak', color: WATER, left };
    if (breach.marks.includes(player)) return { text: 'It follows you. Lead it away from the others', color: WATER, left: left - STORM.breach.lock, urgent: true };
    if (inside) return { text: 'Away from the shadow', color: WATER, left, urgent: true };
  }

  const wire = cast('wire');
  const partner = wire?.marks.includes(player) ? wire.marks.find((c) => c !== player)! : null;
  const next = raid.coming(player, raid.lead(player))[0];
  if (next && !(partner && next.in > raid.lead(player) * 0.5)) {
    const fits = TONE_OF[sideToward(ship, next.from)] === next.tone;
    const color = TONE_COLOR[next.tone];
    if (next.bite && kit.role === 'tank' && fits && next.in < SKILL.brace.perfect && player.wait[1] <= 0) return { text: 'Brace now', color: '#fff0b8', left: next.in, urgent: true };
    if (fits) return { text: next.bite ? 'Right colour. Hold this side' : 'Right colour. Hold it', color, left: next.in };
    return { text: `${next.tone === 'gold' ? 'Gold' : 'Violet'}: turn your ${TONE_TEXT[next.tone]} side to it`, color, left: next.in, urgent: true };
  }
  if (cast('bite') && player !== raid.focus && raid.inJaws(me)) return { text: 'Away from its head', color: POWERS.bite.color, urgent: true };
  if (wire && partner) {
    const name = partner.ship.name.split(' ')[0];
    if (raid.crosses(wire)) return { text: 'The wire runs through Ondrith. Hold it', color: OPEN, left: STORM.wire.hold - wire.held };
    return { text: `Get Ondrith between you and ${name}`, color: POWERS.wire.color, left: wire.total - wire.age, urgent: wire.total - wire.age < 4 };
  }

  if (grounded > 0 && kit.role !== 'healer') return { text: kit.role === 'dps' && player.charge > 45 ? 'Stunned! Fire the Spear' : 'Stunned! Hit it with everything', color: OPEN, left: grounded };
  if (kit.role === 'healer') {
    const lost = raid.crew.find((c) => c.down !== null);
    if (lost && player.wait[4] <= 0) return { text: `${lost.ship.name.split(' ')[0]} is lost. Rekindle brings them back`, color: '#7ef0b8' };
    const weak = raid.alive().filter((c) => raid.health(c) < 0.5).sort((a, b) => raid.health(a) - raid.health(b))[0];
    if (weak && raid.patient(player) !== weak) return { text: `${weak === player ? 'You are' : `${weak.ship.name.split(' ')[0]} is`} in trouble`, color: '#7ef0b8' };
    if (!raid.alive().some((c) => c !== player && gap(c.ship.position, me) < SKILL.tether.reach)) return { text: 'Too far away to heal. Fly to the others', color: OPEN };
    return null;
  }
  if (!raid.gunTarget(player) && raid.bossDistance(me) > SKILL.gunReach) return { text: 'Too far away for your guns. Fly closer', color: OPEN };
  const near = raid.minions.some((m) => m.flying && !m.lured && gap(m.ship.position, me) < STORM.echoes.reach);
  if (near) return { text: kit.role === 'tank' ? 'Challenge pulls the echoes to you and silences them' : player.ship.targetId ? 'Shoot down the echoes' : 'Pick an echo with Tab and shoot it down', color: POWERS.echoes.color };
  const open = SIDES.find((side) => raid.faces[side].broken && !raid.faces[OPPOSITE[side]].broken);
  if (!open) return null;
  const goal = OPPOSITE[open];
  const { left } = raid.faces[open];
  if (kit.role === 'tank') return { text: `Hold it still. The crew breaks the ${PART_NAME[goal]}`, color: OPEN, left };
  return raid.bossSide(me) === goal ? { text: `Break the ${PART_NAME[goal]} to stun it`, color: OPEN, left } : { text: `Around to the ${PART_NAME[goal]}, on the other side`, color: OPEN, left };
}

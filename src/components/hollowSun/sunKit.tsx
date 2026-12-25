import React from 'react';
import { Flame, Orbit, Sparkles, Star, Sun } from 'lucide-react';
import { advise } from '../../game/hollowSun/advice';
import { HollowSunRaid } from '../../game/hollowSun/HollowSunRaid';
import { BOSS_NAME, FACE_NAME, FACES, Power, POWERS, RAID, SCRIPT } from '../../game/hollowSun/sunData';
import { Side, SIDES, SKILL } from '../../game/raid/crewData';
import { polar, sideToward } from '../../game/raid/space';
import { percent } from '../hudParts';
import { BossPanel, CastBar } from '../raid/BossPanel';
import type { RadarTools } from '../raid/Radar';
import type { RaidKit } from '../raid/raidKit';

const ICONS: Record<Power, typeof Sun> = { sunlance: Sun, cinder: Flame, starfall: Star, motes: Sparkles, hands: Orbit };

const Face: React.FC<{ raid: HollowSunRaid; side: Side }> = ({ raid, side }) => {
  const power = POWERS[FACES[side]];
  const Icon = ICONS[FACES[side]];
  const { current, max } = raid.boss.shields[side];
  const { broken, left } = raid.faces[side];
  const called = raid.called === side;
  const next = raid.mark === side && !broken;
  const casting = raid.casts.some((k) => k.side === side);
  const mine = sideToward(raid.boss, raid.player.ship.position) === side;
  return (
    <button
      onClick={() => raid.call(side)}
      title={`${power.name} comes from the ${FACE_NAME[side]} face. Click to call it for the crew`}
      className={`pointer-events-auto relative rounded-lg border px-2 py-1 text-left ${broken ? 'border-amber-200 bg-[#4a3a12]/90' : called ? 'bg-[#0f2a3a]/95' : 'border-transparent bg-black/45 hover:bg-[#12384a]/80'}`}
      style={called || (next && !broken) ? { borderColor: power.color } : undefined}
    >
      <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: broken ? '#ffe2a0' : power.color }}>
        <Icon size={13} className={casting ? 'animate-pulse' : ''} />
        <span className="truncate">{power.name}</span>
      </span>
      <span className="mt-1 block h-2 overflow-hidden rounded bg-black/60">
        <span className="block h-full" style={{ width: broken ? percent(left, RAID.exposed.time + RAID.exposed.bonus) : percent(current, max), background: broken ? '#ffd76a' : power.color }} />
      </span>
      <span className="mt-0.5 flex justify-between text-[11px] leading-tight">
        <span className={broken ? 'font-semibold text-amber-200' : 'text-slate-200'}>{broken ? `Open ${Math.ceil(left)} s` : `${Math.round((100 * current) / max)}%`}</span>
        <span className="text-slate-200">{called ? 'Your call' : next ? 'Next' : mine && !broken ? 'You face it' : ''}</span>
      </span>
    </button>
  );
};

const Panel: React.FC<{ raid: HollowSunRaid }> = ({ raid }) => (
  <BossPanel raid={raid} name={BOSS_NAME} gates={RAID.gates} gateHint="The light breaks out here" bar="linear-gradient(#e0a24a, #a8602a)" nameColor="#fef3c7"
    below={raid.casts.map((cast) => {
      const power = POWERS[cast.power];
      const total = cast.power === 'hands' ? RAID.hands.time : cast.power === 'sunlance' ? RAID.sunlance.gap * (RAID.sunlance.hits - 1) : 1;
      return (
        <CastBar key={cast.id} icon={ICONS[cast.power]} name={power.name} color={power.color} part={cast.acting ? 1 - (cast.age - cast.total) / total : cast.age / cast.total}>
          {cast.side && !cast.acting && <span className="font-medium">break the {FACE_NAME[cast.side]} face to stop it</span>}
          {cast.power === 'sunlance' && <span className="ml-auto">hit {Math.min(RAID.sunlance.hits, cast.hits + 1)} of {RAID.sunlance.hits}</span>}
        </CastBar>
      );
    })}
  >
    <div className="mt-2 grid grid-cols-4 gap-1.5">
      {(['starboard', 'front', 'port', 'back'] as Side[]).map((side) => <Face key={side} raid={raid} side={side} />)}
    </div>
  </BossPanel>
);

function paint(raid: HollowSunRaid, { pen, scale, put, angle, circle }: RadarTools) {
  const middle = { x: 0, z: 0 };
  circle(middle, raid.edge, raid.eclipse?.lit ? 'rgba(255, 170, 70, 0.28)' : 'rgba(40, 60, 84, 0.35)', raid.edge < RAID.arena - 1 ? '#ff6a3c' : '#6d5a44');

  if (raid.eclipse) {
    raid.moons.forEach((m) => {
      if (m.state !== 'whole' && m.state !== 'cracking') return;
      const [from, to] = [angle(m.angle + RAID.eclipse.shade), angle(m.angle - RAID.eclipse.shade)];
      pen.beginPath();
      pen.arc(0, 0, RAID.arena * scale, from, to);
      pen.arc(0, 0, RAID.moon.orbit * scale, to, from, true);
      pen.fillStyle = m.state === 'cracking' ? 'rgba(255, 120, 60, 0.6)' : 'rgba(90, 175, 255, 0.75)';
      pen.fill();
    });
  }
  raid.burns.forEach((b) => circle(b, RAID.cinder.burnRadius, 'rgba(255, 74, 28, 0.45)'));
  raid.casts.forEach((cast) => {
    if (cast.power === 'sunlance') {
      const nose = raid.boss.rotation.y;
      pen.beginPath();
      pen.moveTo(0, 0);
      pen.arc(0, 0, RAID.arena * scale, angle(nose + RAID.sunlance.half), angle(nose - RAID.sunlance.half));
      pen.fillStyle = 'rgba(255, 176, 46, 0.3)';
      pen.fill();
    }
    if (cast.power === 'cinder') cast.marks.forEach((c) => circle(c.ship.position, RAID.cinder.radius, 'rgba(255, 77, 61, 0.35)', '#ff7a6b'));
    if (cast.power === 'starfall') circle(cast.spot, RAID.starfall.radius, 'rgba(53, 200, 255, 0.35)', '#8fe0ff');
    if (cast.power === 'hands') {
      [0, Math.PI].forEach((turn) => {
        pen.beginPath();
        pen.moveTo(0, 0);
        pen.lineTo(...put(polar(cast.angle + turn, raid.handReach(cast.angle + turn))));
        pen.strokeStyle = '#ffe6a8';
        pen.lineWidth = cast.acting ? 3.5 : 1.5;
        pen.stroke();
      });
    }
  });
  raid.moons.forEach((m) => (m.state === 'whole' || m.state === 'cracking') && circle(raid.moonAt(m), RAID.moon.radius, m.state === 'cracking' ? '#ff9a5c' : '#a49db8'));

  if (raid.stage !== 'won') {
    circle(middle, 12, '#2c2440');
    SIDES.forEach((side) => {
      const face = raid.faces[side];
      pen.beginPath();
      pen.arc(0, 0, 18 * scale, angle(raid.faceBearing(side) + 0.66), angle(raid.faceBearing(side) - 0.66));
      pen.strokeStyle = face.broken ? '#ffe9b0' : POWERS[FACES[side]].color;
      pen.lineWidth = face.broken ? 1.5 : 4.5;
      pen.setLineDash(face.broken ? [2, 3] : []);
      pen.stroke();
      pen.setLineDash([]);
    });
  }
  raid.minions.forEach((m) => m.flying && circle(m.ship.position, 3.2, POWERS.motes.color));
}

/** The most useful thing to do better next time. */
function lesson(raid: HollowSunRaid): string {
  const { player, counts } = raid;
  const { tally } = player;
  const role = player.kit.role;
  if (counts.missed > 1) return 'Starfall was missed several times. Three ships in the blue circle are enough, so be one of them.';
  if (tally.avoidable > tally.taken * 0.45 && tally.avoidable > 1500) return 'Most of your damage came from marked ground. Leave the coloured shapes first, everything else can wait.';
  if (counts.fed > 2) return 'Motes mended Caldrith several times. The Storm of the Javelin and the Challenge of the Bulwark deal with them quickly.';
  if (counts.interrupted < 2) return 'Break a face while it is getting ready to attack. That stuns Caldrith and keeps the side open longer.';
  if (role === 'tank' && tally.perfect < 2) return 'Brace when the closing ring turns white. The hit then goes back to Caldrith.';
  if (role === 'dps' && tally.breaks < 2) return 'Fire the Breaker at the face that is called, then keep your charge for the open side.';
  if (role === 'healer' && tally.lost > 0) return 'Keep yourself alive first. Sanctuary halves the damage for everybody in it, including you.';
  return raid.stage === 'won' ? 'Well flown. Try the next difficulty, or another role.' : 'Hide behind a moon as soon as the light breaks out, its shadow keeps moving.';
}

/** Lights up an ability when it is a good moment for it. */
function goodMoment(raid: HollowSunRaid, slot: number): boolean {
  const { player } = raid;
  const { role } = player.kit;
  if (role === 'tank') {
    const lance = raid.casts.find((k) => k.power === 'sunlance');
    return slot === 1 && !!lance && raid.focus === player && lance.total + lance.hits * RAID.sunlance.gap - lance.age < SKILL.brace.perfect;
  }
  const face = raid.faces[raid.bossSide(player.ship.position)];
  if (role === 'dps') return slot === 1 ? face.broken && player.charge > 60 : slot === 4 && face.broken && face.left > 7;
  return slot === 4 && raid.crew.some((c) => c.down !== null);
}

export const sunKit: RaidKit<HollowSunRaid> = {
  id: 'hollowSun',
  title: 'The Hollow Sun',
  boss: 'Caldrith',
  intro: 'A raid for five ships. Caldrith swallowed a sun and hides behind four faces. Each face powers one attack: break it to stop the attack, then strike the open side.',
  look: { back: '#0a0812', card: '#120f1c', chosen: '#241b2c', glow: '#4a3320', stage: '#0a0812' },
  powers: POWERS,
  icons: ICONS,
  cards: SIDES.map((side) => ({ power: FACES[side], note: `${FACE_NAME[side]} face` })),
  phases: SCRIPT.length,
  create: (role, difficulty, gear) => new HollowSunRaid(role, difficulty, 'You', gear),
  callHint: 'call the face to break next',
  advise,
  goodMoment,
  Panel,
  paint,
  lesson,
  facts: (raid) => [`Faces broken: ${raid.counts.breaks}. Attacks stopped: ${raid.counts.interrupted}`],
  won: 'The sun is free',
  reward: 'Sunforged',
};

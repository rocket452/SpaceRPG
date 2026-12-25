import React from 'react';
import { BellRing, Cable, Fish, Music, Waves } from 'lucide-react';
import { Side, SIDES, SKILL } from '../../game/raid/crewData';
import { polar, sideToward } from '../../game/raid/space';
import { advise } from '../../game/singingStorm/advice';
import { SingingStormRaid } from '../../game/singingStorm/SingingStormRaid';
import { BOSS_NAME, OPPOSITE, PART_NAME, Power, POWERS, SCRIPT, STORM, TONE_COLOR, TONE_OF, TONE_SIDES, TONE_TEXT, Tone } from '../../game/singingStorm/stormData';
import { percent } from '../hudParts';
import { BossPanel, CastBar } from '../raid/BossPanel';
import type { RadarTools } from '../raid/Radar';
import type { RaidKit } from '../raid/raidKit';
import { ToneIcon } from './ToneIcon';

const ICONS: Record<Power, typeof Music> = { song: Music, bite: Fish, wire: Cable, breach: Waves, echoes: BellRing };
const PART_LABEL: Record<Side, string> = { front: 'Head', back: 'Tail', port: 'Torn fin', starboard: 'Long fin' };

/** One side of the harness. */
const Part: React.FC<{ raid: SingingStormRaid; side: Side }> = ({ raid, side }) => {
  const { current, max } = raid.boss.shields[side];
  const { broken, left } = raid.faces[side];
  const color = TONE_COLOR[TONE_OF[side]];
  const next = raid.mark === side && !broken;
  const mine = raid.bossSide(raid.player.ship.position) === side;
  return (
    <button
      onClick={() => raid.call(side)}
      title={`Click to call the ${PART_NAME[side]} for the crew`}
      className={`pointer-events-auto block w-full rounded-lg border px-2 py-1 text-left ${broken ? 'border-amber-200 bg-[#4a3a12]/90' : 'border-transparent bg-black/45 hover:bg-[#12384a]/80'}`}
      style={next ? { borderColor: color } : undefined}
    >
      <span className="flex justify-between gap-1 whitespace-nowrap text-xs">
        <span className="font-semibold" style={{ color: broken ? '#ffe2a0' : color }}>{PART_LABEL[side]}</span>
        <span className={broken ? 'font-semibold text-amber-200' : 'text-slate-200'}>{broken ? `Open ${Math.ceil(left)} s` : raid.called === side ? 'Your call' : next ? 'Next' : mine ? 'Here' : `${Math.round((100 * current) / max)}%`}</span>
      </span>
      <span className="mt-1 block h-2 overflow-hidden rounded bg-black/60">
        <span className="block h-full" style={{ width: broken ? percent(left, STORM.open) : percent(current, max), background: broken ? '#ffd76a' : color }} />
      </span>
    </button>
  );
};

/** Two opposite sides, which have to be open at the same time. */
const Pair: React.FC<{ raid: SingingStormRaid; tone: Tone }> = ({ raid, tone }) => {
  const [a, b] = TONE_SIDES[tone];
  const half = raid.faces[a].broken !== raid.faces[b].broken;
  return (
    <div className="grid grid-cols-[1fr_16px_1fr] items-center">
      <Part raid={raid} side={a} />
      <i className="mx-auto h-0.5 w-3 rounded" style={{ background: half ? '#ffd76a' : TONE_COLOR[tone] }} />
      <Part raid={raid} side={b} />
    </div>
  );
};

const Panel: React.FC<{ raid: SingingStormRaid }> = ({ raid }) => {
  const { deep, grounded } = raid;
  return (
    <BossPanel raid={raid} name={BOSS_NAME} gates={STORM.gates} gateHint="It dives into the deep here" bar="linear-gradient(#58b9c4, #2c7685)" nameColor="#d9f6f4"
      below={raid.casts.map((cast) => {
        const { name, color } = POWERS[cast.power];
        const notes = cast.power === 'song' || cast.power === 'bite';
        return (
          <CastBar key={cast.id} icon={ICONS[cast.power]} name={name} color={color} part={cast.acting ? 1 - cast.hits / Math.max(1, cast.tones.length) : cast.age / cast.total}>
            {notes && <span className="ml-auto flex items-center gap-1">{cast.tones.map((tone, i) => <ToneIcon key={i} tone={tone} size={20} dim={i < cast.hits} />)}</span>}
            {cast.power === 'wire' && <span className="font-medium">{cast.marks.map((c) => (c.human ? 'you' : c.ship.name.split(' ')[0])).join(' and ')}</span>}
          </CastBar>
        );
      })}
    >
      {deep ? (
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {raid.beacons.map((beacon, i) => (
            <div key={i} className="rounded-lg bg-black/45 px-2 py-1">
              <span className="flex justify-between text-xs"><span className="font-semibold" style={{ color: beacon.charge >= 1 ? '#8fe8ff' : TONE_COLOR[beacon.tone] }}>{raid.goalBeacon === beacon ? 'Your beacon' : 'Beacon'}</span><span>{Math.round(beacon.charge * 100)}%</span></span>
              <span className="mt-1 block h-2 overflow-hidden rounded bg-black/60"><span className="block h-full" style={{ width: percent(beacon.charge, 1), background: beacon.charge >= 1 ? '#8fe8ff' : TONE_COLOR[beacon.tone] }} /></span>
            </div>
          ))}
        </div>
      ) : grounded > 0 ? (
        <div className="relative mt-2 h-[38px] overflow-hidden rounded-lg bg-[#4a3a12]/90">
          <div className="h-full bg-amber-300/50" style={{ width: percent(grounded, STORM.grounded.time) }} />
          <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-amber-100">All sides open: {STORM.grounded.damage} times the damage for {Math.ceil(grounded)} s</span>
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Pair raid={raid} tone="gold" />
          <Pair raid={raid} tone="violet" />
        </div>
      )}
    </BossPanel>
  );
};

const LANE = 360;
/** What comes next for the own ship, running towards the line at the left, and how many it has caught in a row. */
const Own: React.FC<{ raid: SingingStormRaid }> = ({ raid }) => {
  if (!raid.fighting || raid.player.down !== null) return null;
  const { streak } = raid.tuneOf(raid.player);
  const ahead = Math.max(4.4, raid.lead(raid.player) + 1.4);
  const list = raid.coming(raid.player, ahead);
  const full = streak >= STORM.catch.most;
  return (
    <div className="flex w-full flex-col items-center gap-1.5">
      {list.length > 0 && (
        <div className="relative h-12 rounded-xl bg-[#071621]/80" style={{ width: LANE }} role="img" aria-label="Colours that reach you next">
          <i className="absolute inset-y-1 left-6 w-0.5 rounded bg-white/80" />
          {list.map((note, i) => {
            const fits = TONE_OF[sideToward(raid.player.ship, note.from)] === note.tone;
            return (
              <span key={note.id} className="absolute top-1/2" style={{ left: 24 + (note.in / ahead) * (LANE - 48), transform: `translate(-50%, -50%) scale(${i ? 0.82 : 1})`, zIndex: 9 - i }}>
                <ToneIcon tone={note.tone} size={40} dim={i > 0} />
                {i === 0 && note.in < raid.lead(raid.player) && <b className={`absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-[#071621] ${fits ? 'bg-emerald-300' : 'bg-red-500'}`} />}
              </span>
            );
          })}
        </div>
      )}
      <div className="flex items-center gap-2 rounded-md bg-[#071621]/80 px-2.5 py-1 text-[13px]" title="Waves caught in a row. Each one adds 5% damage and healing. From the fifth on they are thrown back at Ondrith">
        <span className="text-slate-200">Harmony</span>
        <span className="flex gap-1">{Array.from({ length: STORM.catch.most }, (_, i) => <i key={i} className={`h-2.5 w-4 rounded-sm ${i < streak ? (full ? 'bg-amber-300' : 'bg-cyan-300') : 'bg-slate-700'}`} />)}</span>
        <b className={full ? 'text-amber-200' : 'text-white'}>{full ? 'Throws waves back' : `+${Math.round(streak * STORM.catch.boost * 100)}%`}</b>
      </div>
    </div>
  );
};

const Rule: React.FC = () => (
  <div className="grid gap-2 text-sm sm:grid-cols-2">
    {(['gold', 'violet'] as Tone[]).map((tone) => (
      <div key={tone} className="flex items-center gap-3 rounded-xl border bg-[#0d1b26] px-3 py-2" style={{ borderColor: `${TONE_COLOR[tone]}88` }}>
        <ToneIcon tone={tone} size={44} />
        <span className="text-slate-200"><b style={{ color: TONE_COLOR[tone] }}>{tone === 'gold' ? 'Gold wave.' : 'Violet wave.'}</b> Turn the {TONE_TEXT[tone]} of your ship to it. The shield there catches the wave and refills.</span>
      </div>
    ))}
  </div>
);

function paint(raid: SingingStormRaid, { pen, scale, put, angle, circle }: RadarTools) {
  const { boss, deep } = raid;
  circle({ x: 0, z: 0 }, raid.edge, 'rgba(34, 74, 90, 0.4)', '#5f98a5');
  raid.waves.forEach((w) => circle(w, Math.min(w.radius, w.reach), undefined, TONE_COLOR[w.tone], 2.5));
  raid.beacons.forEach((beacon) => {
    const at = raid.beaconAt(beacon);
    if (!deep) return circle(at, 2.4, '#7f97a0');
    circle(at, STORM.deep.near, `${TONE_COLOR[beacon.tone]}55`, beacon.charge >= 1 ? '#8fe8ff' : TONE_COLOR[beacon.tone], raid.goalBeacon === beacon ? 3 : 1.2);
  });
  raid.casts.forEach((cast) => {
    if (cast.power === 'bite') {
      const nose = boss.rotation.y;
      pen.beginPath();
      pen.moveTo(...put(boss.position));
      pen.arc(...put(boss.position), STORM.bite.reach * scale, angle(nose + STORM.bite.half), angle(nose - STORM.bite.half));
      pen.fillStyle = `${TONE_COLOR[cast.tones[cast.hits] ?? 'gold']}66`;
      pen.fill();
    }
    if (cast.power === 'breach') circle(cast.spot, STORM.breach.radius, 'rgba(79, 184, 255, 0.4)', '#9fdcff');
    if (cast.power === 'wire') {
      pen.beginPath();
      pen.moveTo(...put(cast.marks[0].ship.position));
      pen.lineTo(...put(cast.marks[1].ship.position));
      pen.strokeStyle = POWERS.wire.color;
      pen.lineWidth = 2;
      pen.stroke();
    }
  });
  if (deep?.hole) circle(deep.hole.at, STORM.deep.radius, 'rgba(79, 184, 255, 0.4)', '#9fdcff');

  if (raid.stage !== 'won') {
    pen.save();
    pen.translate(...put(boss.position));
    pen.rotate(-(boss.rotation.y - raid.viewYaw));
    pen.globalAlpha = raid.depth > 0.5 ? 0.45 : 1;
    pen.beginPath();
    pen.ellipse(0, 0, 9 * scale, 33 * scale, 0, 0, Math.PI * 2);
    pen.moveTo(0, -4 * scale);
    pen.lineTo(24 * scale, 13 * scale);
    pen.lineTo(0, 10 * scale);
    pen.lineTo(-24 * scale, 13 * scale);
    pen.closePath();
    pen.fillStyle = '#3d8794';
    pen.fill();
    if (raid.depth < 0.5) {
      const way: Record<Side, number> = { front: -Math.PI / 2, port: Math.PI, back: Math.PI / 2, starboard: 0 };
      SIDES.forEach((side) => {
        const { broken } = raid.faces[side];
        pen.beginPath();
        pen.ellipse(0, 0, 25 * scale, 41 * scale, 0, way[side] - 0.6, way[side] + 0.6);
        pen.strokeStyle = broken ? '#ffe9b0' : TONE_COLOR[TONE_OF[side]];
        pen.lineWidth = broken ? 1.5 : raid.mark === side ? 5 : 3;
        pen.setLineDash(broken ? [2, 3] : []);
        pen.stroke();
      });
      pen.setLineDash([]);
    }
    pen.restore();
  }
  raid.minions.forEach((m) => {
    if (!m.flying) return;
    circle(m.ship.position, STORM.echoes.reach, undefined, '#c9b4ff55', 1);
    circle(m.ship.position, 3.2, POWERS.echoes.color);
  });
}

/** The most useful thing to do better next time. */
function lesson(raid: SingingStormRaid): string {
  const { player, counts } = raid;
  const { tally } = player;
  const { role } = player.kit;
  const { caught, missed } = raid.tuneOf(player);
  if (missed > 4 && missed > caught * 0.4) return 'Many waves met the wrong colour. Watch the arc that closes in on your ship: turn until a side of the same colour is in front of it.';
  if (counts.breached > 3) return 'The breach hit ships several times. The circle stops moving shortly before the jump, that is the moment to leave it.';
  if (counts.zapped > counts.shocks) return 'The live wire hurt your crew. Fly to the other side of Ondrith from your partner, so that the wire runs through it.';
  if (role === 'tank' && tally.perfect < 3) return 'Brace right before a bite with the matching side turned to it. The bite then goes back to Ondrith.';
  if (role === 'dps' && counts.grounded < 5) return 'After a side breaks, go straight to the opposite one. With both open Ondrith is stunned, and that is the time for the Spear.';
  if (role === 'healer' && tally.lost > 0) return 'Keep yourself alive first. A caught wave refills your own shield too.';
  return raid.stage === 'won' ? 'Well flown. Try the next difficulty, or another role.' : 'The last phase gets louder with time. Save Overdrive and Rekindle for when Ondrith is stunned.';
}

/** Lights up an ability when it is a good moment for it. */
function goodMoment(raid: SingingStormRaid, slot: number): boolean {
  const { player, grounded } = raid;
  const { role } = player.kit;
  if (role === 'tank') {
    const next = raid.coming(player, SKILL.brace.perfect)[0];
    return slot === 1 && !!next?.bite && TONE_OF[sideToward(player.ship, next.from)] === next.tone;
  }
  if (role === 'dps') return slot === 1 ? grounded > 0 && player.charge > 45 : slot === 4 ? grounded > 6 : slot === 3 && raid.minions.some((m) => m.flying);
  return slot === 4 && (grounded > 7 || raid.crew.some((c) => c.down !== null));
}

export const stormKit: RaidKit<SingingStormRaid> = {
  id: 'singingStorm',
  title: 'The Singing Storm',
  boss: 'Ondrith',
  intro: 'A raid for five ships in the eye of a storm. Ondrith, a creature of the sky, was forced into a war harness. Its song is made of gold and violet waves, and your shields carry both colours. Break two opposite sides of the harness to stun it.',
  look: { back: '#06131b', card: '#0c1c26', chosen: '#143040', glow: '#1f5a66', stage: '#06131b' },
  powers: POWERS,
  icons: ICONS,
  cards: (['bite', 'wire', 'breach', 'echoes'] as Power[]).map((power) => ({ power, note: { bite: 'for the tank', wire: 'for two ships', breach: 'from below', echoes: 'later' }[power as string] ?? '' })),
  Rule,
  duties: {
    tank: ['Every bite has a colour. Turn a side of that colour to Ondrith', 'Brace right before a bite to throw it back', 'It follows you. Stay near the middle, so that the others can reach its sides'],
    healer: ['Click a crew member, or press Tab, to choose who is healed', 'Turn to the waves too. Each one that you catch refills your shield', 'Bring lost ships back with Rekindle'],
    dps: ['Break the marked side, then fly around to the opposite one', 'Save your charge for the moment when Ondrith is stunned', 'Turn to the waves, then the nose back to Ondrith'],
  },
  phases: SCRIPT.length,
  create: (role, difficulty, gear) => new SingingStormRaid(role, difficulty, 'You', gear),
  callHint: 'call the side to break next',
  advise,
  goodMoment,
  Panel,
  Own,
  paint,
  sideColors: Object.fromEntries(SIDES.map((side) => [side, TONE_COLOR[TONE_OF[side]]])),
  lesson,
  facts: (raid) => {
    const { caught, missed } = raid.tuneOf(raid.player);
    return [`Waves caught: ${caught} of ${caught + missed}`, `Stuns: ${raid.counts.grounded}`];
  },
  won: 'The singer is free',
  reward: 'Stormforged',
};

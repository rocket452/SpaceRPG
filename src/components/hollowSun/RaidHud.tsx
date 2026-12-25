import React from 'react';
import { Crosshair, Eye, Flame, Hand, Heart, Menu, MousePointer2, Orbit, Shield, Sparkles, Star, Sun, Volume2, VolumeX } from 'lucide-react';
import { advise } from '../../game/hollowSun/advice';
import type { Crew, HollowSunRaid } from '../../game/hollowSun/HollowSunRaid';
import { BOSS_NAME, DASH, FACE_NAME, FACES, Power, POWERS, RAID, Role, Side, SIDES, SKILL } from '../../game/hollowSun/raidData';
import { bearing, CENTRE, sideToward, wrap } from '../../game/hollowSun/space';
import { Bar, PANEL, percent, Slot } from '../hudParts';
import { ShieldArcs } from '../ShieldArcs';
import { Radar } from './Radar';

export const POWER_ICONS: Record<Power, typeof Sun> = { sunlance: Sun, cinder: Flame, starfall: Star, motes: Sparkles, hands: Orbit };
export const ROLE_ICONS: Record<Role, typeof Sun> = { tank: Shield, healer: Heart, dps: Crosshair };
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const KEY = 'rounded bg-black/50 px-1.5 py-0.5 font-semibold text-white';

interface RaidHudProps {
  raid: HollowSunRaid;
  isMuted: boolean;
  onToggleMute: () => void;
  onMenu: () => void;
  onSteer: () => void;
}

const scorchOf = (c: Crew) => Object.fromEntries(SIDES.map((side) => [side, c.scorch[side].stacks])) as Record<Side, number>;

const CrewFrame: React.FC<{ raid: HollowSunRaid; c: Crew }> = ({ raid, c }) => {
  const Icon = ROLE_ICONS[c.kit.role];
  const { ship } = c;
  const healing = raid.player.kit.role === 'healer';
  const chosen = healing && raid.player.friend === ship.id;
  const helped = healing && !chosen && raid.fighting && raid.patient(raid.player) === c;
  const share = ship.hull / ship.maxHull;
  const lost = c.down !== null;
  const marked = raid.casts.some((k) => k.marks.includes(c));
  return (
    <button
      onClick={() => raid.choose(chosen ? null : ship.id)}
      disabled={!healing}
      title={healing ? (chosen ? 'Let the beam choose by itself again' : `Heal ${c.human ? 'your own ship' : ship.name}`) : undefined}
      className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left ${chosen ? 'border-emerald-300 bg-[#0d3a33]/90' : helped ? 'border-emerald-300/50 bg-[#071621]/80' : marked ? 'border-red-400 bg-[#33120f]/90' : 'border-transparent bg-[#071621]/80'} ${healing ? 'hover:border-emerald-200' : ''}`}
    >
      <ShieldArcs ship={ship} small scorch={scorchOf(c)} className={`h-10 w-10 shrink-0 ${lost ? 'opacity-30' : ''}`} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: c.color }}>
          <Icon size={13} className="shrink-0" />
          <span className="truncate">{ship.name}</span>
          {raid.focus === c && raid.fighting && <Eye size={13} className="ml-auto shrink-0 text-amber-300" aria-label="Caldrith is after this ship" />}
        </span>
        {lost
          ? <span className="text-xs text-red-300">{raid.willReturn(c) ? `Back in ${Math.max(1, Math.ceil(RAID.comeback - c.down!))} s` : 'Lost'}</span>
          : <Bar part={ship.hull} whole={ship.maxHull} color={share > 0.6 ? '#2f9a63' : share > 0.3 ? '#c98a2b' : '#d2564a'} high="h-2.5" />}
      </span>
    </button>
  );
};

const Face: React.FC<{ raid: HollowSunRaid; side: Side }> = ({ raid, side }) => {
  const power = POWERS[FACES[side]];
  const Icon = POWER_ICONS[FACES[side]];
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

export const RaidHud: React.FC<RaidHudProps> = ({ raid, isMuted, onToggleMute, onMenu, onSteer }) => {
  const { player, boss, stage } = raid;
  const { ship, kit } = player;
  const role = kit.role;
  const advice = advise(raid);
  const toward = (-wrap(bearing(ship.position, CENTRE) - ship.rotation.y) * 180) / Math.PI;
  const lance = raid.casts.find((k) => k.power === 'sunlance');
  const nextHit = lance ? lance.total + lance.hits * RAID.sunlance.gap - lance.age : 9;
  const facing = sideToward(boss, ship.position);
  const good = (slot: number) => {
    if (role === 'tank') return slot === 1 && raid.focus === player && nextHit < SKILL.brace.perfect;
    if (role === 'dps') return slot === 1 ? raid.faces[facing].broken && player.charge > 60 : slot === 4 && raid.faces[facing].broken && raid.faces[facing].left > 7;
    return slot === 4 && raid.crew.some((c) => c.down !== null);
  };
  const icon = 'rounded-lg bg-[#071621]/80 p-2 text-slate-200 hover:bg-[#12384a]';
  const low = player.down === null && raid.fighting ? Math.max(0, 1 - ship.hull / ship.maxHull - 0.45) * 1.6 : 0;
  const steering = raid.view?.alwaysSteer;
  const said = raid.chat.filter((line) => raid.time - line.at < 9).slice(-3);

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none font-sans">
      <div className="absolute inset-0 transition-opacity" style={{ opacity: Math.min(1, low), background: 'radial-gradient(ellipse at center, transparent 55%, rgba(190, 30, 20, 0.55))' }} />

      {/* Crew */}
      <div className="pointer-events-auto absolute left-3 top-3 w-52 space-y-1.5">
        {raid.crew.map((c) => <CrewFrame key={c.ship.id} raid={raid} c={c} />)}
        <div className="flex items-center gap-1.5 px-1 pt-0.5 text-xs text-slate-200" title="A lost ship comes back as long as there are cores">
          {Array.from({ length: Math.max(RAID.cores[raid.difficulty], raid.cores) }, (_, i) => <i key={i} className={`h-2.5 w-2.5 rotate-45 ${i < raid.cores ? 'bg-cyan-300' : 'bg-slate-700'}`} />)}
          <span className="ml-1">{raid.cores === 1 ? '1 spare core' : `${raid.cores} spare cores`}</span>
        </div>
      </div>

      {/* Caldrith */}
      {stage !== 'won' && (
        <div className="absolute left-1/2 top-3 w-[min(600px,calc(100vw-500px))] min-w-[380px] -translate-x-1/2">
          <div className={`${PANEL} px-3 pb-2.5 pt-2`}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-bold text-amber-100">{BOSS_NAME}</span>
              <span className="tabular-nums text-slate-200">{raid.eclipse ? 'Cannot be hurt' : `${Math.max(0, (100 * boss.hull) / boss.maxHull).toFixed(1)}%`}</span>
            </div>
            <div className="relative mt-1 h-4 overflow-hidden rounded bg-black/60">
              <div className="h-full" style={{ width: percent(boss.hull, boss.maxHull), background: raid.eclipse ? '#7d7690' : 'linear-gradient(#e0a24a, #a8602a)' }} />
              {RAID.gates.map((gate) => <i key={gate} className="absolute inset-y-0 w-0.5 bg-white/70" style={{ left: `${gate * 100}%` }} title="The light breaks out here" />)}
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {(['starboard', 'front', 'port', 'back'] as Side[]).map((side) => <Face key={side} raid={raid} side={side} />)}
            </div>
          </div>
          <div className="mx-auto mt-1.5 max-w-[420px] space-y-1">
            {raid.casts.map((cast) => {
              const power = POWERS[cast.power];
              const Icon = POWER_ICONS[cast.power];
              const total = cast.power === 'hands' ? RAID.hands.time : cast.power === 'sunlance' ? RAID.sunlance.gap * (RAID.sunlance.hits - 1) : 1;
              const part = cast.acting ? 1 - (cast.age - cast.total) / total : cast.age / cast.total;
              return (
                <div key={cast.id} className="relative h-6 overflow-hidden rounded-md bg-black/70">
                  <div className="h-full opacity-75" style={{ width: percent(part, 1), background: power.color }} />
                  <span className="absolute inset-0 flex items-center gap-2 px-2.5 text-[13px] font-bold text-white [text-shadow:0_1px_3px_#000]">
                    <Icon size={14} />{power.name}
                    {cast.side && !cast.acting && <span className="font-medium">break the {FACE_NAME[cast.side]} face to stop it</span>}
                    {cast.power === 'sunlance' && <span className="ml-auto">hit {Math.min(RAID.sunlance.hits, cast.hits + 1)} of {RAID.sunlance.hits}</span>}
                  </span>
                </div>
              );
            })}
            {raid.stagger > 0 && <div className="rounded-md bg-[#4a3a12]/90 py-1 text-center text-sm font-bold text-amber-200">Stunned</div>}
          </div>
          {/* What to do now */}
          {advice && !raid.banner && (
            <div className="mt-1.5 text-center">
              <span className={`inline-block rounded-lg bg-[#050d15]/75 px-4 py-1 font-bold ${advice.urgent ? 'text-xl' : 'text-base'}`} style={{ color: advice.color }}>
                {advice.text}
                {advice.left !== undefined && <span className="ml-2.5 inline-block w-[2.2em] text-left tabular-nums text-white">{advice.left.toFixed(1)}</span>}
              </span>
            </div>
          )}
        </div>
      )}

      {raid.banner && player.down === null && (
        <div key={raid.banner.id} className="absolute left-1/2 top-[29%] w-full -translate-x-1/2 text-center [text-shadow:0_2px_10px_#000,0_0_4px_#000]">
          <div className="text-4xl font-bold" style={{ color: raid.banner.color }}>{raid.banner.title}</div>
          <div className="mt-1 text-lg text-white">{raid.banner.detail}</div>
        </div>
      )}

      {/* Arena and what comes next */}
      <div className="absolute right-3 top-3 flex w-[190px] flex-col items-end gap-2">
        <div className="flex w-full items-center justify-between">
          <span className="rounded-lg bg-[#071621]/80 px-2.5 py-1.5 text-sm font-semibold tabular-nums text-white">{clock(raid.elapsed)}</span>
          <div className="pointer-events-auto flex gap-1">
            <button onClick={onSteer} title={`${steering ? 'The nose follows the mouse' : 'Hold the right mouse button to turn the nose'} (X changes it)`} aria-label="Nose follows the mouse" aria-pressed={steering}
              className={`${icon} ${steering ? 'text-cyan-300' : ''}`}><MousePointer2 size={16} /></button>
            <button onClick={onToggleMute} title={isMuted ? 'Sound on' : 'Sound off'} aria-label={isMuted ? 'Sound on' : 'Sound off'} className={icon}>{isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
            <button onClick={onMenu} title="Pause (Esc)" aria-label="Pause" className={icon}><Menu size={16} /></button>
          </div>
        </div>
        <Radar raid={raid} size={184} />
        {stage === 'fight' && (
          <div className={`${PANEL} w-full space-y-1 p-2.5`}>
            <div className="text-xs font-semibold text-slate-300">Coming up</div>
            {raid.upcoming(3).map((event) => (
              <div key={event.id} className="flex items-start justify-between gap-2 text-[13px]">
                <span>
                  {event.powers.map(({ power, silent }) => {
                    const Icon = POWER_ICONS[power];
                    return <span key={power} className={`flex items-center gap-1.5 font-semibold ${silent ? 'line-through opacity-50' : ''}`} style={{ color: POWERS[power].color }}><Icon size={13} />{POWERS[power].name}</span>;
                  })}
                </span>
                <span className="tabular-nums text-slate-200">{Math.ceil(event.in)} s</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Crew talk */}
      <div className="absolute bottom-3 left-3 w-64 space-y-0.5 text-[13px] leading-snug [text-shadow:0_1px_2px_#000,0_0_3px_#000] max-[1240px]:bottom-[232px]">
        {said.map((line) => <div key={line.id} className="text-white"><span style={{ color: line.color }}>{line.who}: </span>{line.text}</div>)}
      </div>

      {/* First time that an attack is seen */}
      {raid.lesson && raid.fighting && (
        <div className={`${PANEL} absolute left-3 top-[356px] flex w-60 items-start gap-2.5 px-3 py-2.5`}>
          {React.createElement(POWER_ICONS[raid.lesson.power], { size: 18, color: POWERS[raid.lesson.power].color, className: 'mt-0.5 shrink-0' })}
          <span className="text-sm leading-snug"><b style={{ color: POWERS[raid.lesson.power].color }}>{POWERS[raid.lesson.power].name}.</b> {POWERS[raid.lesson.power].about}</span>
        </div>
      )}

      {/* Own ship */}
      {stage !== 'won' && stage !== 'lost' && (
        <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-end gap-2.5">
          <div className={`${PANEL} h-[196px] w-[172px] shrink-0 p-2.5`}>
            <ShieldArcs ship={ship} scorch={scorchOf(player)} toward={toward} className="mx-auto h-[152px] w-[152px]" />
            <div className="mt-1.5">
              <Bar part={ship.hull} whole={ship.maxHull} color={ship.hull / ship.maxHull > 0.3 ? '#2f9a63' : '#d2564a'} label={`Hull ${Math.ceil(ship.hull)} / ${ship.maxHull}`} />
            </div>
          </div>
          <div className="flex flex-col items-center gap-2 pb-0.5">
            {role === 'dps' && (
              <div className="w-full">
                <div className="relative h-5 overflow-hidden rounded bg-black/60">
                  <div className="h-full" style={{ width: percent(player.charge, 100), background: player.charge >= 100 ? '#d6fbff' : '#4fc3e8' }} />
                  <i className="absolute inset-y-0 w-px bg-white/60" style={{ left: `${SKILL.spear.least}%` }} />
                  <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white [text-shadow:0_1px_2px_#000]">Charge {Math.round(player.charge)}</span>
                </div>
              </div>
            )}
            {role === 'healer' && raid.fighting && (
              <div className="rounded-md bg-[#071621]/80 px-2.5 py-1 text-[13px] text-emerald-200">
                {player.friend ? 'Healing' : 'Healing whoever needs it:'} <b className="text-white">{raid.patient(player)?.human ? 'yourself' : raid.patient(player)?.ship.name ?? 'nobody'}</b>
              </div>
            )}
            <div className="pointer-events-auto flex gap-1.5">
              <Slot wide="w-[74px]" hotkey="Space" name={DASH.name} hint={DASH.hint} wait={player.wait[0]} total={DASH.cooldown} active={player.dash.left > 0} onDown={() => raid.press(0)} />
              {kit.abilities.map((ability, i) => (
                <Slot key={ability.key} wide="w-[92px]" hotkey={i ? ability.key : 'Click or 1'} name={ability.name} hint={ability.hint} wait={player.wait[i + 1]} total={ability.cooldown} now={good(i + 1) && player.wait[i + 1] <= 0}
                  active={(role === 'tank' && ((i === 0 && !!player.brace) || (i === 3 && !!raid.wall))) || (role === 'healer' && i === 2 && !!raid.dome) || (role === 'dps' && i === 3 && player.overdrive > 0)} onDown={() => raid.press(i + 1)} />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Before the fight */}
      {(stage === 'staging' || stage === 'countdown') && (
        <div className="absolute left-1/2 top-[30%] w-[min(620px,94vw)] -translate-x-1/2 text-center">
          {stage === 'countdown'
            ? <div className="text-7xl font-bold text-amber-100 [text-shadow:0_2px_12px_#000]">{Math.max(1, Math.ceil(raid.countdown))}</div>
            : (
              <div className={`${PANEL} pointer-events-auto space-y-3 p-4 text-left`}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm text-slate-200 max-sm:grid-cols-1">
                  <span><kbd className={KEY}>W A S D</kbd> fly, W is towards Caldrith</span>
                  <span><kbd className={KEY}>Q</kbd> <kbd className={KEY}>E</kbd> or <kbd className={KEY}>hold right mouse</kbd> turn</span>
                  <span><kbd className={KEY}>Click</kbd> or <kbd className={KEY}>1</kbd> {kit.abilities[0].name}, <kbd className={KEY}>2 3 4</kbd> the rest</span>
                  <span><kbd className={KEY}>Space</kbd> dash, nothing can hit you</span>
                  <span><kbd className={KEY}>F</kbd> call the face to break next</span>
                  <span>{role === 'healer' ? <><kbd className={KEY}>Tab</kbd> choose who to heal</> : <><kbd className={KEY}>C</kbd> camera behind the ship</>}</span>
                </div>
                <ul className="space-y-1 text-sm">
                  {kit.duties.map((duty) => <li key={duty} className="flex gap-2"><Hand size={15} className="mt-0.5 shrink-0 text-amber-300" />{duty}</li>)}
                </ul>
                <button onClick={() => raid.start()} className="w-full rounded-lg bg-amber-300 py-2.5 text-base font-bold text-slate-950 hover:bg-amber-200">Ready (R)</button>
              </div>
            )}
        </div>
      )}
      {player.down !== null && raid.fighting && (
        <div className="absolute inset-x-0 top-[34%] text-center [text-shadow:0_2px_8px_#000]">
          <div className="text-3xl font-bold text-white">Your ship was lost</div>
          <div className="mt-1 text-lg text-slate-200">{raid.willReturn(player) ? `Back in ${Math.max(1, Math.ceil(RAID.comeback - player.down))}` : 'No spare cores left. The healer can still bring you back'}</div>
        </div>
      )}
    </div>
  );
};

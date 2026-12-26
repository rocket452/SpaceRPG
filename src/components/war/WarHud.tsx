import { Kestrel, MODES, ROUTE } from '../../game/war/kestrel';
import { Aegis, DRONES } from '../../game/war/aegis';
import { AIR, type Hangar } from '../../game/war/osprey';
import React from 'react';
import { Crosshair, Map as MapIcon, Navigation, ShoppingBag, Volume2, VolumeX, X } from 'lucide-react';
import { setCourse } from '../../game/helm';
import { clearOfRock } from '../../game/war/belts';
import { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import { canRaise, type Hero, HERO, MOST, type Track, upgradeOf, xpToNext } from '../../game/war/heroes';
import { COLOSSUS, COLOSSUS_DEF, WILD } from '../../game/war/campData';
import { gapTo, health } from '../../game/war/craft';
import { GATHER } from '../../game/war/gathering';
import { GRADES, itemById, ITEMS, priceOf, ROOM } from '../../game/war/items';
import { INTENT_COLORS } from '../../game/war/intents';
import type { Work } from '../../game/war/mason';
import { followers, LEAD } from '../../game/war/rally';
import { relicById } from '../../game/war/relics';
import { bountyOn, prizeFor, REWARD, worthFor } from '../../game/war/rewards';
import { HELP, patientFor } from '../../game/war/support';
import { ultimateStatus, ULTIMATES } from '../../game/war/ultimates';
import type { Moon, WarController } from '../../game/war/WarController';
import { CRAFT, FLEETS, HOME, type Side, WAR } from '../../game/war/warData';
import { FlightPanel } from '../FlightPanel';
import { Bar, FireSlot, GunKeys, JumpBar, NEWS_SPOT, PANEL, percent, RIGHT_SIDE, Slot, TARGET_SPOT } from '../hudParts';
import { ShieldArcs, shieldColor } from '../ShieldArcs';
import { CrystalBar } from './CrystalBar';
import { OrderCard } from './OrderCard';
import { WarMap } from './WarMap';

export const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const nf = (n: number) => Math.floor(n).toLocaleString('en-US');

interface WarHudProps {
  war: WarController;
  engine: SpaceCombatEngine;
  isMuted: boolean;
  showMap: boolean;
  onToggleMap: () => void;
  onToggleMute: () => void;
  onShop: () => void;
  onLeave: () => void;
  onFire: (gun?: number) => void;
  onSkillDown: () => void;
  onSkillUp: () => void;
  onSpecial: () => void;
  onRally: () => void;
  onUltimate: () => void;
  onJoin: () => void;
  onRaise: (track: Track) => void;
}

/** One side of the war: how much is left of its command station, and what it has. */
const Camp: React.FC<{ war: WarController; side: Side }> = ({ war, side }) => {
  const base = war.command[side];
  const { name, color } = FLEETS[side];
  const ours = side === 'tide';
  const ships = war.commanders[side].armed.length;
  const moons = war.moons.filter((m) => m.refinery?.craft!.side === side && m.left > 0).length;
  const { light } = war.camps;
  const { weakness } = war.siege;
  const stand = Math.ceil(war.siege.stands(side));
  return (
    <div className={`w-48 ${ours ? '' : 'text-right'}`} title={`Command station of the ${name}. The war is over when it falls.`}>
      <div className="flex justify-between text-[13px] font-bold" style={{ color, flexDirection: ours ? 'row' : 'row-reverse' }}>
        {name}<span className="tabular-nums text-white">{base ? `${Math.max(1, Math.ceil((base.hull / base.maxHull) * 100))}%` : 'Lost'}</span>
      </div>
      <div className="mt-1 flex h-2 overflow-hidden rounded bg-black/60" style={{ justifyContent: ours ? 'flex-end' : 'flex-start' }}>
        <div style={{ width: percent(base?.hull ?? 0, base?.maxHull ?? 1), background: color }} />
      </div>
      <div className="mt-1 text-xs tabular-nums text-slate-300">
        {stand > 0 ? <b className="text-amber-300" title="It loses half as much, and the ships around it fight harder">Last stand, {stand} s</b> : light?.side === side ? <b style={{ color: WILD.color }} title={`From the Glass Colossus: ${COLOSSUS.light.damage * 100}% more damage, ${COLOSSUS.light.shelter * 100}% less taken`}>{COLOSSUS.light.name} for {Math.max(0, Math.ceil(light.until - war.time))} s</b>
          : <>{ships} {ships === 1 ? 'warship' : 'warships'}, {weakness === 1 && `${moons} ${moons === 1 ? 'moon' : 'moons'}`}{weakness > 1 && <span className="text-amber-300" title="Command stations grow weak late in a war: they take this much more damage and do not recharge"> station hit ×{weakness.toFixed(1)}</span>}</>}
      </div>
    </div>
  );
};

/** What the fleet has to wait for if the Mason builds this now. */
function costNote(war: WarController, kind: Work): { text: string; good: boolean } | undefined {
  const fleet = war.commanders.tide;
  const works = war.player.works!;
  if (works.order || typeof works.siteFor(kind) === 'string') return undefined;
  const cost = works.priceOf(kind);
  if (fleet.crystal < cost) return { text: `${Math.ceil(cost - fleet.crystal)} missing`, good: false };
  const late = fleet.delayOf(cost);
  return late ? { text: `${late.what} +${late.seconds} s`, good: false } : { text: 'Delays nothing', good: true };
}

/** The Glass Colossus: how long until it wakes, then what is left of it. */
const Countdown: React.FC<{ war: WarController }> = ({ war }) => {
  const { colossus, due } = war.camps;
  const soon = !colossus && due <= GATHER.call;
  return (
    <div className={`mt-0.5 flex items-center justify-center gap-1 text-xs ${soon ? 'animate-pulse' : ''}`} style={{ color: COLOSSUS.color }} title={colossus ? 'What is left of the Glass Colossus. Whoever hits it last gets its light' : 'Until the Glass Colossus wakes in the middle of the map'}>
      <svg viewBox="-10 -10 20 20" className="h-3 w-3 shrink-0" fill="currentColor" aria-hidden>
        {[0, 90, 180, 270].map((turn) => <path key={turn} d="M0-10 4.2-4.2 0-1.2-4.2-4.2Z" transform={`rotate(${turn})`} />)}
      </svg>
      {colossus ? `${Math.max(1, Math.ceil(health(colossus) * 100))}%` : minutes(Math.ceil(due))}
    </div>
  );
};

/** The same for a Mason, who has other things to learn. */
function workHint(war: WarController): string | null {
  const { works, points, level, calm, ship } = war.player;
  const far = (m: Moon) => Math.hypot(m.def.x - ship.position.x, m.def.z - ship.position.z);
  const { crystal } = war.commanders.tide;
  if (!works || works.order || works.digging) return null;
  if (works.full && !works.brought) return 'Your hold is full. Fly close to a refinery or your command station, and it unloads by itself.';
  if (works.full && war.time < 420) return 'Unload at a refinery, or fly it to a shipyard or laboratory that is at work: that one is done sooner.';
  if (!works.brought) return works.moonNear() ? 'Press E to mine. At the bright seam you get much more.' : `Fly to the moon ${war.moons.filter((m) => m.refinery?.craft!.side === 'tide' && m.left > 0).sort((a, b) => far(a) - far(b))[0]?.def.name ?? 'next to your base'} and press E beside it to mine crystal.`;
  if (points > 0) return 'You have an upgrade to spend: press 6 to 9.';
  if (!works.built && crystal >= works.priceOf('turret')) return 'Q builds a turret in front of you, R a refinery beside a moon. Your fleet pays for them.';
  const next = level < 6 && calm && works.load < 10 && war.commanders.tide.nextMoon();
  return next && !war.camps.guardsOf(next) ? `${next.def.name} has no refinery yet. Fly there and press R.` : null;
}

/** What the player should do next, until they know their way around. */
function hintOf(war: WarController): string | null {
  const hero = war.player;
  if (hero.ship.isDestroyed) return null;
  if (hero.calm && !hero.docked && !hero.joining && !hero.ship.waypoint && hero.ship.hull < hero.ship.maxHull * 0.5) return 'Your hull does not repair itself. Press K to fly home for repairs.';
  if (war.time > 900) return null;
  if (hero.works && (hero.items.length || !war.canBuy())) return workHint(war);
  if (hero.points > 0 && hero.level === 1) return 'You have an upgrade to spend: press 6, 7 or 8.';
  if (canRaise(hero, 'ultimate')) return `Press 9 to learn ${upgradeOf(hero.setup, 'ultimate').name}, your ultimate.`;
  if (hero.ranks.ultimate && !hero.ult.used && !hero.ult.wait) return `F uses ${upgradeOf(hero.setup, 'ultimate').name}. Keep it for a big fight.`;
  if (!hero.items.length && war.canBuy()) return `You have ${nf(hero.credits)} credits: press B to buy an item.`;
  const { muster, army } = war.commanders.tide;
  if (hero.ranks.rally && !hero.rallied && (muster || army)) return hero.joining ? 'You are on the way to your fleet. Rally with R once the ships are around you.' : followers(war, hero).length >= LEAD.worth ? 'Press R as soon as the fight begins: every warship around you goes for your target.' : 'You lead this attack: press J to fly to the fleet.';
  if (hero.air && hero.level === 1) {
    if (!hero.calm || hero.air.sorties) return null;
    return 'Pick an enemy with Tab. E sends interceptors. Hold Q to aim, release to bomb. T recalls both.';
  }
  if (hero.setup.classId === 'sanctuary_support' && !hero.mended && war.time < 420) return 'Stay close behind your fleet. E repairs the ship with the green ring, Q everybody around you. You earn experience and credits for it.';
  if (hero.points > 0) return 'You have an upgrade to spend: press 6 to 9.';
  const tip = hero.tricks?.hint();
  if (tip && war.time < 420) return tip;
  if (hero.level < 4 && war.time < 240 && !hero.hunted && hero.calm && war.camps.clearing) return `Violet triangles on the map are camps. The one at ${war.moon(war.camps.clearing.def.moon!).def.name} keeps your fleet from mining there.`;
  if (hero.calm && !hero.docked && hero.items.length < ROOM && ITEMS.some((i) => (priceOf(hero.items, i) ?? 1e9) <= hero.credits - 150)) return 'You can afford a new item: press K to fly home, then B.';
  return null;
}

function rivalText(foe: Hero): string {
  const { name } = ULTIMATES[foe.setup.classId];
  const ult = foe.ranks.ultimate ? (foe.ult.left > 0 ? `${name} is running.` : foe.ult.wait > 0 ? `${name} is used up for now.` : `${name} is ready, be careful.`) : 'The enemy captain, by the same rules as you.';
  return bountyOn(foe) ? `${ult} There is a bounty of ${bountyOn(foe) * REWARD.bounty.credits} credits on this ship.` : ult;
}

export const WarHud: React.FC<WarHudProps> = (props) => {
  const { war, engine, showMap } = props;
  const hero = war.player;
  const { ship, setup, level, ranks, jump } = hero;
  const target = war.find(ship.targetId);
  const foe = target && war.heroOf(target);
  const mob = target?.mob;
  const advice = mob && war.camps.advice(target);
  const alert = war.camps.alert();
  const craft = target?.craft;
  const enemy = !!target && target.team !== ship.team;
  const aim = hero.air?.aim;
  const face = aim && SpaceCombatEngine.calculateShieldArcHit(aim.target.position, aim.target.rotation.y, {
    x: aim.target.position.x - Math.sin(aim.heading) * 30, y: 0, z: aim.target.position.z - Math.cos(aim.heading) * 30,
  });
  const facing = face ?? (target && war.struckSide(ship, target));
  const range = target && gapTo(target, ship.position);
  const grounded = !!hero.air && (!enemy || (range ?? Infinity) > hero.air.reach);
  /** Ships fly to a spot beside the rock, not into it. */
  const fly = (goal: { x: number; z: number }) => {
    const to = clearOfRock(goal, 12);
    setCourse(ship, to.x, to.z);
  };
  const guns = war.guns();
  const charge = ship.plasmaCharge?.isCharging ? ship.plasmaCharge.chargeTime / ship.plasmaCharge.maxChargeTime : 0;
  const { plan, intents } = war.commanders.tide;
  const atTop = level >= HERO.maxLevel;
  const order = war.commanders.tide.opening?.card();
  const pirates = !!order && !order.steps[0].done && !war.commanders.tide.muster && !war.commanders.tide.army;
  const hint = order ? null : hintOf(war);
  const crew = (war.twinFangs || ranks.rally) && !hero.works && !ship.isDestroyed ? followers(war, hero).length : 0;
  const { tricks } = hero;
  const reactor = tricks instanceof Kestrel ? tricks : undefined;
  const aimer = hero.air ?? reactor;
  const messages = war.messages.filter((m) => war.time - m.at < 14).slice(-4);
  const status = ship.isDestroyed ? 'Lost' : jump.running ? 'Jumping' : hero.docked ? (war.time - hero.lastHit > 1.5 ? 'At your base, repairing' : 'At your base') : !hero.calm ? 'In combat' : hero.hidden ? 'Hidden by the rocks' : 'All quiet';
  const icon = 'rounded-lg bg-[#071621]/80 p-2 text-slate-200 hover:bg-[#12384a]';
  const narrow = window.innerWidth <= 1520; // the messages share the room above the controls with the plans
  const map = window.innerHeight < 660 ? (order ? 108 : 130) : narrow && window.innerHeight < 800 ? 150 : 184;
  const room = !narrow ? 3 : window.innerHeight < 660 ? (order ? 0 : 1) : window.innerHeight < 800 && order ? 1 : 2;
  /** No room for both: the order says what the plan is. */
  const folded = !!order && !war.banner && narrow && window.innerHeight < 800 && !plan.alarm;
  const ways = (
    <div className="pointer-events-auto mt-1.5 grid grid-cols-2 gap-1.5 text-xs font-semibold">
      <button disabled={!plan.at} onClick={props.onJoin} title={pirates ? 'Flies you to the pirates' : 'Flies you to your fleet, wherever it goes, and stays with it until you take the controls'} className={`flex items-center justify-center gap-1 rounded-md py-1.5 disabled:opacity-50 ${hero.joining ? 'bg-cyan-300 text-slate-950' : 'bg-[#12384a] text-white hover:bg-[#1b4f66]'}`}><Navigation size={12} /> {hero.joining ? 'Joining (J)' : pirates ? 'Fly there (J)' : 'Join (J)'}</button>
      <button onClick={() => setCourse(ship, HOME.tide.x, HOME.tide.z + 60)} className="rounded-md bg-[#12384a] py-1.5 text-white hover:bg-[#1b4f66]">Home (K)</button>
    </div>
  );
  const isWisp = setup.classId === 'vector_dragoon';
  const { works } = hero;
  const ultimate = ULTIMATES[setup.classId];
  const doing = ultimateStatus(hero) ?? works?.status() ?? hero.tricks?.status();
  const isSolace = setup.classId === 'sanctuary_support';
  const patient = isSolace && !ship.isDestroyed ? patientFor(war, hero) : null;
  const patientName = !patient ? 'E' : patient === ship ? 'E, yourself' : `E, ${patient.craft?.def.name.toLowerCase() ?? 'captain'}`;

  /** An ability with its upgrades above it. */
  const ability = (track: Track | 'rally', key: string, button: React.ReactNode) => {
    const can = track !== 'rally' && canRaise(hero, track);
    const upgrade = upgradeOf(setup, track);
    const rank = ranks[track];
    return (
      <div className="flex w-28 flex-col items-stretch gap-1">
        {can ? (
          <button onClick={() => props.onRaise(track as Track)} title={`${upgrade.name}, level ${rank + 1}: ${upgrade.text(rank + 1)}`}
            className="h-[22px] truncate rounded-md bg-amber-300 text-xs font-bold text-slate-950 hover:bg-amber-200">+ {upgrade.name} ({key})</button>
        ) : (
          <div className="flex h-[22px] items-center justify-center gap-1" title={track === 'rally' ? `${upgrade.name} gets stronger by itself, at levels ${(works ? HERO.founds : HERO.leads).join(', ')}` : rank ? `${upgrade.name}, level ${rank}: ${upgrade.text(rank)}` : `${upgrade.name}: ${upgrade.text(1)}`}>
            {Array.from({ length: track === 'rally' ? 3 : MOST[track] }, (_, i) => <i key={i} className={`h-1.5 w-4 rounded-full ${i < rank ? 'bg-amber-300' : 'bg-white/20'}`} />)}
          </div>
        )}
        {button}
      </div>
    );
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none font-sans">
      {/* Your ship */}
      <div className={`${PANEL} absolute left-3 top-3 w-60 px-3 py-2.5`}>
        <div className="flex items-baseline justify-between">
          <span className="font-bold text-white">{setup.title}</span>
          {war.twinFangs && <span className="text-xs text-teal-200" title="Warships within 90 m deal 25% more damage and take 15% less">Boosting {crew}</span>}
          <span className="text-sm text-amber-200">Level {level}</span>
        </div>
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span>{status}</span>
          <span className="font-semibold tabular-nums text-amber-100">{nf(hero.credits)} credits</span>
        </div>
        <button onClick={props.onShop} title="Items for your ship (B)" className="pointer-events-auto mt-2 grid w-full grid-cols-2 gap-1 rounded-md hover:brightness-125">
          {Array.from({ length: ROOM }, (_, i) => {
            const own = hero.items[i];
            return <span key={i} className={`overflow-hidden whitespace-nowrap rounded bg-black/40 px-1.5 py-0.5 text-left text-[11px] ${own ? 'font-semibold text-cyan-200' : 'text-slate-400'}`}>{own ? `${itemById(own.id).name} ${GRADES[own.grade - 1]}` : 'Empty'}</span>;
          })}
          {hero.relic && <span className="col-span-2 overflow-hidden whitespace-nowrap rounded bg-[#2a1d4a]/70 px-1.5 py-0.5 text-left text-[11px] font-semibold text-violet-200" title={relicById(hero.relic).text}>{relicById(hero.relic).name}</span>}
        </button>
        <button onClick={props.onShop} className={`pointer-events-auto mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-md py-1 text-xs font-semibold ${war.canBuy() ? 'bg-cyan-300 text-slate-950 hover:bg-cyan-200' : 'bg-[#12384a] text-slate-200 hover:bg-[#1b4f66]'}`}>
          <ShoppingBag size={13} /> {war.canBuy() ? 'Shop (B)' : 'Items (B), sold at your base'}
        </button>
      </div>

      {/* The war */}
      <div className="absolute left-1/2 top-3 flex -translate-x-1/2 flex-col items-center gap-2">
        <div className={`${PANEL} relative z-10 space-y-1.5 px-3 pb-1.5 pt-2`}>
          <div className="flex items-center gap-3">
            <Camp war={war} side="tide" />
            <div className="w-14 text-center text-sm font-semibold tabular-nums text-slate-200">
              <span title="How long the war has lasted">{minutes(war.time)}</span>
              <Countdown war={war} />
            </div>
            <Camp war={war} side="cinder" />
          </div>
          <CrystalBar war={war} />
        </div>
      </div>

      {/* Map and the plan of the fleet */}
      <div className={RIGHT_SIDE}>
        <div className="flex w-max min-w-52 items-center justify-between gap-2">
          <span className="rounded-lg bg-[#071621]/80 px-2.5 py-1.5 text-sm font-semibold text-white">{war.placeOf(ship.position)}</span>
          <div className="pointer-events-auto flex gap-1">
            <button onClick={props.onToggleMap} title="Map (M)" aria-label="Map" className={icon}><MapIcon size={16} /></button>
            <button onClick={props.onToggleMute} title={props.isMuted ? 'Sound on' : 'Sound off'} aria-label={props.isMuted ? 'Sound on' : 'Sound off'} className={icon}>
              {props.isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <button onClick={props.onLeave} title="Leave the war" aria-label="Leave the war" className={icon}><X size={16} /></button>
          </div>
        </div>
        <div className="pointer-events-auto rounded-full border border-slate-500/70">
          <WarMap war={war} size={map} onFly={(x, z) => fly({ x, z })} />
        </div>
        {!folded && <div className={`${PANEL} w-52 shrink-0 p-2.5 ${plan.alarm ? '!bg-[#3a1210]/90' : ''}`}>
          <div className={`text-xs ${plan.alarm ? 'font-semibold text-red-200' : 'text-slate-300'}`}>{plan.alarm ? 'Under attack' : intents.length ? 'Plans of your fleet' : 'Your fleet'}</div>
          {!room ? null : !intents.length && <div className="text-sm font-semibold leading-snug text-white">{plan.text}</div>}
          {intents.slice(0, room).map((i) => (
            <button key={i.id} onClick={() => fly(i.to)} title="Fly there" className="pointer-events-auto -mx-1 flex w-[calc(100%+0.5rem)] items-start gap-2 rounded px-1 py-[3px] text-left text-[13px] font-semibold leading-snug text-white hover:bg-white/10">
              <i className={`mt-[4px] h-2.5 w-2.5 shrink-0 border-2 ${i.kind === 'expand' || i.kind === 'build' ? 'rotate-45' : 'rounded-full'}`} style={{ borderColor: INTENT_COLORS[i.kind], background: i.soon ? 'transparent' : INTENT_COLORS[i.kind] }} />
              <span>{i.text}</span>
            </button>
          ))}
          {ways}
        </div>}

        {/* What the commander says, and what to do */}
        <div className={NEWS_SPOT}>
          <div className="flex min-h-0 flex-col justify-end gap-1 overflow-hidden pt-4 text-[13px] [mask-image:linear-gradient(transparent,#000_16px)] leading-snug [text-shadow:0_1px_2px_#000,0_0_3px_#000]" aria-live="off">
            {messages.map((m) => (
              <div key={m.id} style={{ color: m.important ? '#ffb4a4' : '#d5e6ef', opacity: Math.min(1, (14 - (war.time - m.at)) / 3) }}><span className="text-[#7ce9dc]">{m.who}: </span>{m.text}</div>
            ))}
          </div>
          {order && !aim && !reactor?.aiming && !war.banner && <OrderCard war={war}>{folded && ways}</OrderCard>}
          {hint && !aim && !reactor?.aiming && !war.banner && (
            <div className={`${PANEL} flex shrink-0 items-center gap-2.5 px-3 py-1.5 text-sm`}>
              <Crosshair size={17} className="shrink-0 text-amber-300" />{hint}
            </div>
          )}
        </div>
      </div>

      {/* The target */}
      {target && (
        <div className={`${PANEL} ${TARGET_SPOT} flex items-center gap-3 p-2.5`}>
          <ShieldArcs ship={target} small className="h-14 w-14 shrink-0" marked={facing} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="font-bold leading-tight" style={{ color: mob ? WILD.color : FLEETS[enemy ? 'cinder' : 'tide'].color }}>{foe ? target.name.replace('Captain ', '') : craft!.def.name}</span>
              <span className="whitespace-nowrap text-sm tabular-nums text-slate-200">{(foe || mob) && `Level ${foe ? foe.level : mob!.level}, `}{Math.round(range!)} m</span>
            </div>
            <div className="mt-1 space-y-1">
              <Bar part={target.shields[facing!].current} whole={target.shields[facing!].max} color={shieldColor(target.shields[facing!].current / (target.shields[facing!].max || 1))} high="h-1.5" />
              <Bar part={target.hull} whole={target.maxHull} color={enemy ? '#d2564a' : '#3fb979'} high="h-3.5" label={`${nf(Math.ceil(target.hull))} / ${nf(target.maxHull)}`} />
            </div>
            <div className="mt-1 text-xs leading-snug text-slate-300">
              {face ? <b>Bravo · {face} · release Q to attack</b> : advice ? <b className={`font-semibold ${advice.good ? 'text-emerald-300' : mob.cast ? 'text-amber-300' : 'text-slate-200'}`}>{advice.text}</b> : mob?.mode === 'return' ? 'Going back to its camp'
                : foe ? (enemy ? rivalText(foe) : 'Fights for your fleet while you mine and build.') : craft!.built < 1 ? 'Under construction: it takes more damage and cannot do anything yet.'
                : !enemy && setup.classId === 'sanctuary_support' && !craft!.station ? `On your side. E repairs it, and it does ${Math.round(HELP.lift[ranks.skill] * 100)}% more damage for a while.` : craft!.def.tip}
            </div>
          </div>
        </div>
      )}

      {/* Shields, abilities and engines */}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-end gap-2.5">
        <div className={`${PANEL} h-[196px] w-[172px] shrink-0 p-2.5`}>
          <ShieldArcs ship={ship} shift={ship.recharge} threats={war.camps.incoming().map((r) => r.from)} className="mx-auto h-[152px] w-[152px]" />
          <div className="mt-1.5">
            <Bar part={ship.hull} whole={ship.maxHull} color={ship.hull / ship.maxHull > 0.3 ? '#2f9a63' : '#d2564a'} label={`Hull ${nf(Math.ceil(ship.hull))} / ${nf(ship.maxHull)}`} />
          </div>
        </div>
        <div className="flex flex-col items-center gap-2">
          {!ship.isDestroyed && <JumpBar jump={jump} />}
          {doing && !alert ? <div className={`whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-semibold ${works?.order && !works.order.station ? 'bg-[#2a1f05]/85 text-amber-200' : 'bg-[#062b28]/85 text-[#8ff7e0]'}`}>{doing}</div>
            : hero.rally > 0 ? <div className="rounded-md bg-[#062b28]/85 px-2.5 py-1 text-sm font-semibold text-[#8ff7e0]">{crew} {crew === 1 ? 'warship follows' : 'warships follow'} you for {Math.ceil(hero.rally)} s{enemy && target ? `, all on the ${foe ? 'enemy hero' : craft!.def.name.toLowerCase()}` : ': pick a target'}</div>
            : alert ? <div className={`whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-semibold ${alert.good ? 'bg-[#062318]/85 text-emerald-300' : 'bg-[#2a1405]/85 text-orange-300'}`}>{alert.text}</div>
            : war.aim && !ship.isDestroyed && <div className="rounded-md bg-[#071621]/80 px-2.5 py-1 text-sm font-semibold text-amber-300">{war.aim}</div>}
          <div className="flex items-center gap-2">
            <GunKeys guns={guns} keys onFire={props.onFire} />
            {reactor && <Reactor system={reactor} hero={hero} />}
            {hero.air && <FlightDeck air={hero.air} face={face} />}
            {tricks instanceof Aegis && <DroneDeck aegis={tricks} />}
          </div>
          <div className="pointer-events-auto flex gap-2">
            {setup.plain ? <div className="flex w-28 flex-col justify-end"><FireSlot guns={guns} onFire={props.onFire} /></div> : <>
            {ability('passive', '6', <FireSlot guns={guns} onFire={props.onFire} />)}
            {ability('skill', '7', works ? <Slot hotkey={`E, ${Math.floor(works.load)} of ${works.hold}`} name={setup.skill.name} hint={upgradeOf(setup, 'skill').text(ranks.skill)} wait={0} total={1} charge={Math.min(1, works.load / works.hold)} fill={works.load > works.hold + 1 ? 'bg-[#8a5a1c]' : 'bg-[#1f6a72]'} active={!!works.digging} dim={!works.digging && (works.load >= works.brim - 0.01 || !works.moonNear())} onDown={props.onSkillDown} />
              : tricks ? (() => {
                const { key, active, dim, charge: part, fill } = tricks.button();
                return <Slot hotkey={key} name={setup.skill.name} hint={upgradeOf(setup, 'skill').text(ranks.skill)} wait={active ? 0 : war.skillWait()} total={war.skillTotal()} charge={part} fill={fill} active={active} dim={dim} onDown={props.onSkillDown} />;
              })()
              : <Slot hotkey={isWisp ? 'Hold E' : isSolace ? patientName : 'E'} dim={grounded || (isSolace && !patient)} name={setup.skill.name} hint={upgradeOf(setup, 'skill').text(ranks.skill)} wait={war.skillWait()} total={war.skillTotal()} charge={charge} active={charge > 0} onDown={props.onSkillDown} onUp={props.onSkillUp} />)}
            {ability('special', '8', works ? <Slot hotkey={`Q, ${works.priceOf('turret')} crystal`} name={`Turret ${works.turrets}/${works.mostTurrets}`} hint={upgradeOf(setup, 'special').text(ranks.special)} wait={war.specialWait()} total={war.specialTotal()} note={costNote(war, 'turret')} active={works.order?.kind === 'turret'} dim={typeof works.siteFor('turret') === 'string'} onDown={props.onSpecial} />
              : <Slot hotkey={reactor ? "Hold Q" : "Q"} dim={grounded || (tricks instanceof Aegis && !tricks.crew.length)} name={setup.special.name} hint={upgradeOf(setup, 'special').text(ranks.special)} wait={war.specialWait()} total={war.specialTotal()} onDown={aimer ? () => aimer.beginAim() : props.onSpecial} onUp={aimer ? () => aimer.releaseAim() : undefined} />)}
            {ability('ultimate', '9', <Slot hotkey={ranks.ultimate ? 'F' : level < HERO.ultimate[0] ? `From level ${HERO.ultimate[0]}` : 'Learn it with 9'} name={ultimate.name} hint={ultimate.text(Math.max(1, ranks.ultimate))} wait={hero.ult.left > 0 ? 0 : hero.ult.wait} total={hero.ult.full}
              dim={!ranks.ultimate} active={hero.ult.left > 0} now={!!ranks.ultimate && !hero.ult.wait && !hero.calm} onDown={props.onUltimate} />)}
            </>}
            {ability('rally', '', works ? <Slot hotkey={`R, ${works.priceOf('refinery')} crystal`} name="Refinery" hint={upgradeOf(setup, 'rally').text(ranks.rally)} wait={war.specialWait()} total={war.specialTotal()} note={costNote(war, 'refinery')} active={works.order?.kind === 'refinery'} dim={typeof works.siteFor('refinery') === 'string'} onDown={props.onRally} />
              : <Slot hotkey={ranks.rally ? `R, ${crew} ${crew === 1 ? 'ship' : 'ships'}` : 'From level 3'} now={crew >= LEAD.worth && !hero.rallyWait && !hero.calm} name="Rally" hint={upgradeOf(setup, 'rally').text(Math.max(1, ranks.rally))} wait={hero.rallyWait} total={war.rallyTotal()} dim={!ranks.rally || (!crew && !hero.rallyWait)} active={hero.rally > 0} onDown={props.onRally} />)}
          </div>
          <div className="w-full">
            <Bar part={atTop ? 1 : hero.xp} whole={atTop ? 1 : xpToNext(level)} color="#8d6bd6" high="h-3.5" label={atTop ? `Level ${level}, the highest` : `${hero.xp} / ${xpToNext(level)} XP to level ${level + 1}`} />
          </div>
        </div>
        <div className={`${PANEL} pointer-events-auto h-[196px] w-[154px] shrink-0 p-3`}>
          <FlightPanel engine={engine} status={jump.running ? 'Jump' : jump.wound > 0.1 ? 'Charging' : undefined} />
        </div>
      </div>

      {/* News */}
      {war.banner && !ship.isDestroyed && !war.result && (
        <div key={war.banner.id} className="absolute left-1/2 top-[max(27%,13rem)] -translate-x-1/2 text-center [text-shadow:0_2px_8px_#000,0_0_3px_#000]">
          <div className="text-3xl font-bold" style={{ color: war.banner.color }}>{war.banner.title}</div>
          <div className="mt-1 text-lg text-white">{war.banner.detail}</div>
        </div>
      )}
      {ship.isDestroyed && !war.result && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#10060a]/45 text-center">
          <div className="text-3xl font-bold text-white">Your ship was lost</div>
          <div className="mt-2 text-lg text-slate-200">You launch again in {Math.max(1, Math.ceil(war.respawnTime(hero) - hero.gone))}. You keep your level and your items.</div>
          <button onClick={props.onShop} className="pointer-events-auto mt-4 rounded-lg bg-cyan-300 px-5 py-2 font-bold text-slate-950 hover:bg-cyan-200">Shop (B)</button>
        </div>
      )}

      {showMap && <BigMap war={war} onClose={props.onToggleMap} />}
    </div>
  );
};

/** What each thing that a hero can do is worth at the moment, in experience. */
function pays(war: WarController): [string, string][] {
  const [me, rival] = [war.player, war.heroes[1]];
  const mult = 1 + me.effects.learn;
  const xp = (n: number) => `${Math.round(n * mult)} XP`;
  const camp = war.camps.sites.filter((s) => s.mobs.length && s.def.kind !== 'great').map((s) => s.mobs.reduce((sum, m) => sum + m.craft!.def.xp * worthFor(me, m.mob!.level), 0));
  return [
    ['A camp', camp.length ? `up to ${xp(Math.max(...camp))}` : 'none left'],
    ['An enemy miner', xp(CRAFT.miner.xp)], ['An enemy cruiser', xp(CRAFT.cruiser.xp)], ['The same near your station', xp(CRAFT.cruiser.xp * (1 + REWARD.defence.more))],
    ['An enemy refinery', xp(CRAFT.refinery.xp)], ['The enemy captain', xp(prizeFor(me, rival, true).xp)], ['The Glass Colossus', xp(COLOSSUS_DEF.xp * WILD.worth)],
  ];
}

/** The whole war at a glance: the map and what both fleets have. */
const BigMap: React.FC<{ war: WarController; onClose: () => void }> = ({ war, onClose }) => {
  const size = Math.min(640, window.innerHeight - 90, window.innerWidth - 300);
  const count = (side: Side, kind: 'miner') => war.commanders[side].all(kind).length;
  const rows: [string, (side: Side) => React.ReactNode][] = [
    ['Warships', (s) => war.commanders[s].armed.length],
    ['Moons', (s) => war.moons.filter((m) => m.refinery?.craft!.side === s && m.left > 0).length],
    ['Miners', (s) => count(s, 'miner')],
    ['Crystal mined', (s) => nf(war.commanders[s].mined)],
    ['Gun level', (s) => war.commanders[s].guns + 1],
    ['Armour level', (s) => war.commanders[s].armour + 1],
    ['Hero level', (s) => s === 'tide' ? war.player.level : war.rivals.map(h => h.level).join(' / ')],
    ['Camps cleared', (s) => war.camps.taken[s]],
    ['Hero victories', (s) => s === 'tide' ? war.player.kills : war.rivals.map(h => h.kills).join(' / ')],
  ];
  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className={`${PANEL} !bg-[#071621]/95 p-3`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-bold text-white">{war.twinFangs ? 'Twin Fangs · 1 vs 2' : 'Glass Moons'}</span>
          <span className="text-sm text-slate-300">Click to fly there</span>
          <button onClick={onClose} aria-label="Close map" className="rounded p-1 text-slate-200 hover:bg-slate-700"><X size={16} /></button>
        </div>
        <div className="flex gap-4">
          <WarMap war={war} size={size} whole onFly={(x, z) => { const to = clearOfRock({ x, z }, 12); setCourse(war.player.ship, to.x, to.z); onClose(); }} />
          <div className="w-52 text-sm">
            <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 gap-y-1.5">
              <span />
              <b style={{ color: FLEETS.tide.color }}>Tide</b>
              <b style={{ color: FLEETS.cinder.color }}>Cinder</b>
              {rows.map(([name, value]) => (
                <React.Fragment key={name}>
                  <span className="text-slate-300">{name}</span>
                  <span className="text-right tabular-nums text-white">{value('tide')}</span>
                  <span className="text-right tabular-nums text-white">{value('cinder')}</span>
                </React.Fragment>
              ))}
            </div>
            {!!war.player.works?.founded.length && (
              <div className="mt-3 text-xs">
                <div className="font-semibold text-white">Your refineries</div>
                {war.player.works.founded.map((r) => <div key={r.id} className="mt-0.5 flex justify-between gap-2 text-slate-300"><span>{war.moon(r.craft!.moon!).def.name}</span><span className="tabular-nums text-[#8ff7e0]">{nf(r.craft!.earned)} crystal</span></div>)}
              </div>
            )}
            <div className="mt-3 text-xs font-semibold text-white">What teaches your captain most</div>
            <div className="mt-1 space-y-0.5 text-xs text-slate-300">
              {pays(war).map(([what, xp]) => <div key={what} className="flex justify-between gap-2"><span>{what}</span><span className="whitespace-nowrap tabular-nums text-[#c9a7ff]">{xp}</span></div>)}
            </div>
            <div className="mt-3 space-y-1 text-xs text-slate-300">
              <div className="flex items-center gap-2"><i className="h-2.5 w-2.5 rotate-45 bg-slate-200" />Station</div>
              <div className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-slate-200" />Ship</div>
              <div className="flex items-center gap-2"><i className="h-3 w-3 rounded-full border-2 border-white bg-[#ff4a3a]" />{war.twinFangs ? war.rivals.map(h => h.setup.title).join(' / ') : 'Enemy hero'}</div>
              <div className="flex items-center gap-2"><i className="h-2.5 w-3 [clip-path:polygon(50%_0,100%_100%,0_100%)]" style={{ background: WILD.color }} />Camp, hollow once it is cleared</div>
              <div className="flex items-center gap-2"><i className="h-3 w-3 [clip-path:polygon(50%_0,62%_38%,100%_50%,62%_62%,50%_100%,38%_62%,0_50%,38%_38%)]" style={{ background: COLOSSUS.color }} />Glass Colossus, last hit wins</div>
              <div className="flex items-center gap-2"><i className="h-0 w-4 border-t-2 border-dashed border-[#ffd05c]" />Plans of your fleet</div>
              <div className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full border-2 border-[#ffe08a]" />Relic Keepers, they drop a relic</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function Reactor({ system, hero }: { system: Kestrel; hero: Hero }) {
  const rank = hero.ranks.skill;
  const details = {
    Weapons: `+${ROUTE.reload[rank]}% reload · +8% damage · −35% recharge`,
    Shields: `+${ROUTE.recharge[rank]}% recharge · −10% incoming · −15% reload`,
    Engines: `+${ROUTE.speed[rank]}% speed · +25% thrust/turn · −20% damage`,
  };
  const tint = { Weapons: '#ff9062', Shields: '#69cdff', Engines: '#ffda65' };
  return <div className="pointer-events-auto w-[292px] rounded-lg border border-slate-600 bg-[#071621]/95 p-1.5 text-[11px] text-slate-200">
    <div className="mb-1 grid grid-cols-3 gap-1">
      {MODES.map(mode => <button key={mode} title={details[mode]} aria-pressed={system.overdrive || system.mode === mode}
        className="rounded border border-slate-700 py-0.5 font-semibold hover:bg-slate-700"
        style={system.overdrive || system.mode === mode ? { background: system.overdrive ? 'white' : tint[mode], color: '#071621' } : {}}
        disabled={hero.ship.isDestroyed || system.overdrive || system.skillLeft > 0} onClick={() => system.route(mode)}>{mode}</button>)}
    </div>
    <div className="text-center">{system.overdrive ? 'All systems · no penalties' : details[system.mode]}</div>
    <div className="flex items-center justify-between px-1 tabular-nums">
      <span>Fire Control</span>
      <span className="flex gap-1">{[1,2,3,4,5].map(n => <i key={n} className={`h-1.5 w-4 rounded-sm ${system.stacks >= n ? 'bg-amber-300' : 'bg-slate-600'}`} />)}</span>
      <span>{hero.ranks.passive ? `+${system.bonus}% · ${Math.ceil(system.focusLeft)}s` : 'Learn 6'}</span>
    </div>
  </div>;
}

/** The three charges of an Aegis, its drones in space, and the button that calls the most damaged one back. */
function DroneDeck({ aegis }: { aegis: Aegis }) {
  const { stock, drones, worst } = aegis;
  const back = !!worst && stock < DRONES.charges;
  const box = 'relative h-4 overflow-hidden rounded-[3px] bg-black/50';
  return (
    <div className="pointer-events-auto flex h-11 items-center gap-3 rounded-lg border border-cyan-200/25 bg-[#061823]/95 px-2.5 text-[11px] text-slate-300">
      <div title={`Drone charges. A new one takes ${Math.round(aegis.buildTime)} s`}>
        <div className="mb-0.5 leading-none">Charges</div>
        <div className="flex gap-1">
          {Array.from({ length: DRONES.charges }, (_, i) => {
            const part = Math.min(1, Math.max(0, stock - i));
            return <span key={i} className={`${box} w-7`}><i className={`absolute inset-y-0 left-0 ${part >= 1 ? 'bg-cyan-300' : 'bg-cyan-700'}`} style={{ width: percent(part, 1) }} /></span>;
          })}
        </div>
      </div>
      <div title="Your drones in space and their hulls">
        <div className="mb-0.5 leading-none">Drones</div>
        <div className="flex gap-1">
          {Array.from({ length: DRONES.most }, (_, i) => {
            const d = drones[i];
            const left = d ? d.hp / d.most : 0;
            return <span key={i} className={`${box} w-4 ${d && d === worst && back ? 'ring-1 ring-white/80' : ''}`}><i className={`absolute inset-x-0 bottom-0 ${left > 0.66 ? 'bg-emerald-400' : left > 0.33 ? 'bg-amber-300' : 'bg-red-500'} ${d?.job === 'home' ? 'opacity-40' : ''}`} style={{ height: percent(left, 1) }} /></span>;
          })}
        </div>
      </div>
      <button onClick={() => aegis.recall()} title={`Calls your most damaged drone back. When it lands you get ${DRONES.back * 100}% of a charge`}
        className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold ${back ? 'bg-[#1f6a72] text-white hover:bg-[#2a8590]' : 'bg-[#12384a] text-slate-400'}`}>
        <b className="text-amber-200">T</b>Recall
      </button>
    </div>
  );
}

function FlightDeck({ air, face }: { air: Hangar; face?: string }) {
  const flying = [...air.airborne()].length;
  const danger = air.flights.some(f => f.planes.some(p => p.state === 'out' && p.hp < AIR[f.kind].hp / 3));
  return (
    <div className="pointer-events-auto rounded-lg border border-cyan-200/25 bg-[#061823]/95 px-2.5 py-1 text-xs tabular-nums text-slate-200">
      {air.flights.map((f) => {
        const alpha = f === air.alpha;
        const key = alpha ? 'E' : 'Q';
        const out = f.planes.filter(p => p.state === 'out').length;
        const repairs = f.planes.filter(p => p.state === 'docked' && p.service);
        const repair = Math.ceil(Math.max(0, ...repairs.map(p => p.service)) / (1 + air.hero.effects.nanites));
        const status = !alpha && face ? `Release · ${face}` : f.target?.name ?? (out ? 'Orbiting' :
          f.planes.some(p => p.state === 'returning') ? 'Returning' : repair ? `Repair · ${repair}s` :
          f.planes.every(p => p.state === 'lost') ? 'Rebuilding' : 'Docked');
        return <div key={key} className="flex items-center gap-2">
          <b className={alpha ? 'w-16 text-cyan-200' : 'w-16 text-amber-200'}>{key} {alpha ? 'Alpha' : 'Bravo'}</b>
          <span className="w-7">{out}/{f.planes.length}</span>
          <span className="flex w-28 gap-0.5">
            {f.planes.map((p, i) => <i key={i}
              title={p.state === 'lost' ? 'Replacement queued' : `${p.state} · ${Math.ceil(p.hp)} hull · ${Math.ceil(p.shield)} shield`}
              className={`h-2 w-1.5 rounded-sm ${p.reserve ? 'ring-1 ring-violet-300' : ''} ${p.state === 'lost' ? 'bg-slate-600' :
                p.state === 'docked' && !p.service ? 'bg-sky-400' : p.hp < AIR[f.kind].hp / 3 ? 'bg-red-500' :
                p.hp < AIR[f.kind].hp || p.service ? 'bg-amber-300' : 'bg-emerald-400'}`} />)}
          </span>
          <span className={`w-28 truncate ${!alpha && face ? 'text-amber-300' : ''}`} title={status}>{status}</span>
          <button className="text-sky-200 hover:text-white disabled:opacity-40" disabled={!out} onClick={() => air.recall(f.kind)}>Shift+{key}</button>
        </div>;
      })}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-cyan-200">{Math.round(air.reach)} m · auto-return {Math.round(air.leash)} m</span>
        <span className="text-amber-200">{air.queue.length ? `Build ${air.queue.slice(0, 2).map(p => Math.ceil(p.service) + 's').join(' / ')}${air.queue.length > 2 ? ' +' + (air.queue.length - 2) : ''}` : 'Bays ready'}</span>
        <button disabled={!flying} className={`rounded px-1.5 disabled:opacity-50 ${danger ? 'bg-red-700' : 'bg-slate-700'}`} onClick={() => air.recall()}>T Recall all</button>
      </div>
    </div>
  );
}

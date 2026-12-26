import React, { useState } from 'react';
import { Camera, Keyboard, Map as MapIcon, RefreshCw, Rocket, Volume2, VolumeX, X } from 'lucide-react';
import { adviseLeviathan } from '../../game/leviathanAdvice';
import { fireGuns, playerGuns } from '../../game/gunnery';
import { Bar, FireSlot, GunKeys, NEWS_SPOT, PANEL, RIGHT_SIDE, Slot, TARGET_SPOT } from '../hudParts';
import { clock } from '../raid/RaidHud';
import { ShieldArcs } from '../ShieldArcs';
import { FlightPanel } from '../FlightPanel';
import { aimHint, buttonsOf, flyTo, isCarrier } from './controls';
import { FleetRadar } from './FleetRadar';
import { CrewList, LeviathanPanel } from './LeviathanPanel';
import { CameraMode, Fighters, FleetHudProps, news, POWER, POWER_KEY, Starbases, Target, VIEWS } from './parts';

const KEY = 'rounded bg-black/50 px-1.5 py-0.5 font-sans font-semibold text-white';

const Keys: React.FC<{ onClose: () => void; onLayout: () => void; carrier: boolean; duel: boolean }> = ({ onClose, onLayout, carrier, duel }) => (
  <div className={`${PANEL} pointer-events-auto absolute left-1/2 top-[24%] w-[min(560px,94vw)] -translate-x-1/2 space-y-1.5 p-4 text-sm text-slate-200`}>
    <div className="flex items-center justify-between">
      <b className="text-base text-white">Controls</b>
      <button onClick={onClose} aria-label="Close" className="rounded p-1 hover:bg-[#12384a]"><X size={16} /></button>
    </div>
    <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 max-sm:grid-cols-1">
      <span><kbd className={KEY}>W</kbd> <kbd className={KEY}>S</kbd> faster and slower, <kbd className={KEY}>X</kbd> stop</span>
      <span><kbd className={KEY}>A</kbd> <kbd className={KEY}>D</kbd> turn, <kbd className={KEY}>Shift</kbd> slide on while turning</span>
      <span><kbd className={KEY}>Space</kbd> fires every gun that points at your target, <kbd className={KEY}>1</kbd> <kbd className={KEY}>2</kbd> <kbd className={KEY}>3</kbd> one gun</span>
      <span><kbd className={KEY}>C</kbd> boost for 3 seconds{!duel && <>, <kbd className={KEY}>Tab</kbd> next target</>}</span>
      <span>{!duel && <><kbd className={KEY}>6</kbd> to <kbd className={KEY}>9</kbd> power, </>}<kbd className={KEY}>5</kbd> stops moving shields</span>
      <span className="col-span-full"><kbd className={KEY}>Arrow keys</kbd> let one shield side take strength from the other three for 10 seconds. It works again 20 seconds later</span>
      <span className="col-span-full">A right click in space or a click on the radar flies the ship there.{carrier && ' The fighters go there too.'} <kbd className={KEY}>P</kbd> pauses. The other keys are on the buttons.</span>
      <button onClick={onLayout} className="col-span-full w-fit text-cyan-300 hover:text-cyan-100">Show buttons for a touch screen</button>
    </div>
  </div>
);

/** Display of the Leviathan fight and the older missions, with the look of the raids and Haven Reach. */
export const FleetHud: React.FC<FleetHudProps> = (props) => {
  const { engine, mission, target, cameraMode, isMuted } = props;
  const { player, bossRaidController: raid, siegeController: siege, duel } = engine;
  const [showKeys, setShowKeys] = useState(false);
  const [showLog, setShowLog] = useState(true);
  const select = (id: string) => (player.targetId = id);
  const carrier = isCarrier(player);
  const buttons = buttonsOf(engine, target);
  const guns = playerGuns(engine);
  const fire = (gun?: number) => fireGuns(engine, gun);
  const crowded = buttons.length > 5;
  const wide = (main?: boolean) => (crowded ? (main ? 'w-[82px]' : 'w-[70px]') : main ? 'w-[92px]' : 'w-[78px]');
  const advice = raid ? adviseLeviathan(raid, player) : duel?.advice();
  const aim = aimHint(engine, target);
  const profile = player.powerController?.getActiveProfile() ?? player.powerPreset;
  const enemies = engine.enemies.filter((e) => !e.isDestroyed && e.team !== player.team);
  const icon = 'rounded-lg bg-[#071621]/80 p-2 text-slate-200 hover:bg-[#12384a]';
  const views = Object.keys(VIEWS) as CameraMode[];

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none font-sans">
      {/* Crew, or the own ship and the task */}
      <div className="pointer-events-auto absolute left-3 top-3 w-56 space-y-1.5">
        {raid ? <CrewList raid={raid} me={player} onSelect={select} onTakeOver={props.onTakeOver} /> : (
          <div className={`${PANEL} px-3 py-2.5`}>
            <div className="font-bold leading-tight text-white">{player.shipClass.name.replace(/^The /, '')}</div>
            <div className="mt-0.5 text-xs text-slate-300">{mission.title}</div>
            {duel && <div className="mt-1 text-xs text-slate-200">{duel.me.loadout.name}, {clock(duel.time)}</div>}
            {!siege && !duel && <div className="mt-1 text-xs text-slate-200">{enemies.length === 1 ? '1 enemy left' : `${enemies.length} enemies left`}</div>}
          </div>
        )}
        {siege && <Starbases engine={engine} onSelect={select} />}
        {carrier && <Fighters ship={player} />}
      </div>

      {/* The boss, and what to do now */}
      <div className="absolute left-1/2 top-3 w-[min(600px,calc(100vw-520px))] min-w-[360px] -translate-x-1/2">
        {raid && <LeviathanPanel raid={raid} targetId={player.targetId} onSelect={select} />}
        {advice && (
          <div className="mt-1.5 text-center">
            <span className={`inline-block rounded-lg bg-[#050d15]/75 px-4 py-1 font-bold ${advice.urgent ? 'text-xl max-[1180px]:text-base' : 'text-base'}`} style={{ color: advice.color }}>
              {advice.text}
              {advice.left !== undefined && <span className="ml-2.5 inline-block w-[2.2em] text-left tabular-nums text-white">{advice.left.toFixed(1)}</span>}
            </span>
          </div>
        )}
      </div>

      {/* Menu and radar */}
      <div className={RIGHT_SIDE}>
        <div className="pointer-events-auto flex w-[212px] justify-between">
          <button onClick={props.onShips} title={duel ? 'Change weapons' : 'Change ship'} aria-label={duel ? 'Change weapons' : 'Change ship'} className={icon}><Rocket size={16} /></button>
          <button onClick={props.onMissions} title="Other missions" aria-label="Other missions" className={icon}><MapIcon size={16} /></button>
          <button onClick={props.onRestart} title="Start again" aria-label="Start again" className={icon}><RefreshCw size={16} /></button>
          <button onClick={() => props.onCamera(views[(views.indexOf(cameraMode) + 1) % views.length])} title={`Camera: ${VIEWS[cameraMode]}. Click for the next view`} aria-label="Change camera" className={icon}><Camera size={16} /></button>
          <button onClick={() => setShowKeys(!showKeys)} title="Controls" aria-label="Controls" aria-pressed={showKeys} className={`${icon} ${showKeys ? 'text-cyan-300' : ''}`}><Keyboard size={16} /></button>
          <button onClick={props.onMute} title={isMuted ? 'Sound on' : 'Sound off'} aria-label={isMuted ? 'Sound on' : 'Sound off'} className={icon}>{isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
        </div>
        <div className="pointer-events-auto relative">
          <FleetRadar engine={engine} size={184} onSelect={select} onFly={(x, z) => flyTo(engine, x, z)} />
        </div>
        {raid && <span className="rounded-lg bg-[#071621]/80 px-2.5 py-1 text-sm font-semibold tabular-nums text-white">{clock(raid.elapsedTime)}</span>}

        {/* The frame rate and its buttons are here, see App.tsx */}
        <div className={`${raid ? 'h-7' : 'h-16'} w-full shrink-0`} />

        {/* What happened */}
        <div className={`${NEWS_SPOT} items-start !gap-0`}>
          {showLog && (
            <div className="flex h-24 min-h-0 shrink flex-col justify-end overflow-hidden text-[13px] leading-snug text-[#b9d6e3] [mask-image:linear-gradient(transparent,#000_30%)] [text-shadow:0_1px_2px_#000,0_0_3px_#000]" aria-live="off">
              {news(engine).slice(0, 4).reverse().map((line) => <div key={line.id} style={line.type === 'kill' ? { color: '#ffe2a0' } : undefined}>{line.text}</div>)}
            </div>
          )}
          <button onClick={() => setShowLog(!showLog)} className="pointer-events-auto mt-1 text-xs text-slate-300 hover:text-white">{showLog ? 'Hide messages' : 'Show messages'}</button>
        </div>
      </div>

      {/* The target */}
      {!raid && target && <Target target={target} player={player} note={duel?.foe.loadout.name} className={TARGET_SPOT} />}

      {/* Shields, weapons and engines */}
      {!player.isDestroyed && (
        <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-end gap-2.5">
          <div className={`${PANEL} h-[196px] w-[172px] shrink-0 p-2.5`}>
            <ShieldArcs ship={player} shift={player.recharge} toward={duel?.toward(duel.me)} className="mx-auto h-[152px] w-[152px]" />
            <div className="mt-1.5">
              <Bar part={player.hull} whole={player.maxHull} color={player.hull / player.maxHull > 0.3 ? '#2f9a63' : '#d2564a'} label={`Hull ${Math.ceil(player.hull)} / ${player.maxHull}`} />
            </div>
          </div>
          <div className="flex flex-col items-center gap-2 pb-0.5">
            {aim && !(duel && advice) && <div className={`rounded-md bg-[#071621]/80 px-2.5 py-1 text-sm font-semibold ${aim.urgent ? 'text-red-300' : 'text-amber-300'}`}>{aim.text}</div>}
            <GunKeys guns={guns} keys onFire={fire} />
            <div className="pointer-events-auto flex gap-1.5">
              <FireSlot guns={guns} wide={wide(true)} onFire={() => fire()} />
              {buttons.map(({ id, main, ...button }) => <Slot key={id} wide={wide(main)} {...button} />)}
            </div>
            <div className="pointer-events-auto flex items-center gap-1 rounded-lg bg-[#071621]/80 p-1 text-xs">
              {duel ? <span className="px-1.5 text-slate-200"><kbd className="font-sans font-semibold text-white">Arrow keys</kbd> move shield strength to one side</span> : <span className="px-1.5 text-slate-300">Power</span>}
              {!duel && POWER.map(({ preset, name, hint }, i) => (
                <button key={preset} onClick={() => engine.setPowerPreset(player, preset)} title={`${hint} (${i + POWER_KEY})`} aria-pressed={profile === preset}
                  className={`whitespace-nowrap rounded-md px-2 py-1 font-semibold ${profile === preset ? 'bg-amber-300 text-slate-950' : 'bg-[#12384a] text-white hover:bg-[#1b4f66]'}`}>
                  <span className={`mr-1 font-normal ${profile === preset ? 'text-slate-800' : 'text-slate-300'}`}>{i + POWER_KEY}</span>{name}
                </button>
              ))}
              <button onClick={() => engine.rechargeSide(null)} title="Stops moving shield strength to one side (5)" className="ml-1 whitespace-nowrap rounded-md bg-[#12384a] px-2 py-1 font-semibold text-white hover:bg-[#1b4f66]"><span className="mr-1 font-normal text-slate-300">5</span>Stop shift</button>
            </div>
          </div>
          <div className={`${PANEL} pointer-events-auto h-[196px] w-[154px] shrink-0 p-3`}>
            <FlightPanel engine={engine} />
          </div>
        </div>
      )}

      {showKeys && <Keys carrier={carrier} duel={!!duel} onLayout={props.onLayout} onClose={() => setShowKeys(false)} />}
    </div>
  );
};

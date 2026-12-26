/** What a commander is about to do and is doing: for the list beside the map, and as marks on it. */
import { COLOSSUS } from './campData';
import { gap, type Spot } from './craft';
import type { Commander } from './Commander';
import type { WarController } from './WarController';
import { CRAFT, HOME } from './warData';

export type IntentKind = 'defend' | 'attack' | 'clear' | 'raid' | 'gather' | 'expand' | 'build' | 'retreat';
export interface Intent {
  id: string;
  kind: IntentKind;
  /** For the list. */
  text: string;
  /** For the mark on the big map. */
  label: string;
  /** The ships that do it. */
  from: Spot | null;
  to: Spot;
  /** It has not started yet. */
  soon: boolean;
}

export const INTENT_COLORS: Record<IntentKind, string> = {
  defend: '#ff6a5a', attack: '#ffd05c', raid: '#ffd05c', clear: '#cfa8ff', gather: COLOSSUS.color, expand: '#7dffb8', build: '#7dffb8', retreat: '#9fb4c6',
};
/** The most important ones first. */
const ORDER: IntentKind[] = ['defend', 'attack', 'gather', 'retreat', 'clear', 'raid', 'expand', 'build'];

/** What the fleet waits for in front of the Colossus. */
function stand(war: WarController, { gathering }: Commander): string {
  const { due } = war.camps;
  if (gathering.stand === 'ambush') return due ? `Ambush at the Colossus, it wakes in ${Math.ceil(due)} s` : 'In ambush, until they are busy with the Colossus';
  return due ? `Gathering for the Colossus, it wakes in ${Math.ceil(due)} s` : 'On the way to the Colossus';
}

export function intentsOf(war: WarController, c: Commander): Intent[] {
  const list: Intent[] = [];
  const add = (id: string, kind: IntentKind, text: string, label: string, from: Spot | null, to: Spot, soon = false) =>
    list.push({ id, kind, text, label, from: from && { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, soon });
  const { threat, muster, army, clear, clearing, raid, jobs, claim } = c;

  if (threat) add('defend', 'defend', `Defend the ${war.describe(threat.at)}`, 'Defend', c.guard.ships.length ? c.guard.centre() : null, threat.at.position);
  const alarm = c.side === 'tide' ? war.player.works?.alarm : null;
  if (alarm && alarm.at !== threat?.at) add('alarm', 'defend', `${alarm.ships} raiders ${alarm.seconds ? `${alarm.seconds} s from` : 'at'} your ${war.describe(alarm.at)}`, 'Raiders', null, alarm.at.position, true);
  if (muster) {
    const left = Math.max(1, Math.ceil(muster.at - war.time));
    const waits = war.time >= muster.at;
    add('attack', 'attack', waits ? 'The fleet waits for you to lead the attack' : `Attack in ${left} s, on the ${war.goalName(muster.target)}`, waits ? 'Waits for you' : `Attack in ${left} s`, c.guard.centre(), muster.target.position, true);
  }
  if (army?.ships.length) {
    if (army.prize && army.mode !== 'home') add('attack', 'attack', `${army.mode === 'fight' ? 'Fighting at' : 'On the way to'} the ${war.goalName(army.prize)}`, 'Attack', army.centre(), army.prize.position);
    else if (army.post) add('gather', 'gather', stand(war, c), c.gathering.stand === 'ambush' ? 'In ambush' : 'Gathers here', army.centre(), army.post, true);
    else if (army.mode === 'home') add('attack', 'retreat', 'The fleet falls back', 'Falls back', army.centre(), army.goal);
  }
  if (c.gathering.busy && !army) add('gather', 'gather', stand(war, c), c.gathering.stand === 'ambush' ? 'Ambush' : 'Gathers here', c.guard.centre(), c.gathering.post, true);
  if (clear?.ships.length && clear.mode !== 'home') {
    const to = clear.prize?.position ?? clear.goal;
    add('clear', 'clear', `Clearing the guards at ${war.placeOf(to)}`, 'Clear guards', clear.centre(), to);
  } else if (clearing) {
    add('clear', 'clear', clearing === c.opening?.guards ? `Your order: clear the pirates at ${war.moon(clearing.def.moon!).def.name}` : `${war.moon(clearing.def.moon!).def.name} is next, its guards have to go`, clearing === c.opening?.guards ? 'Your order' : 'Guards in the way', null, clearing.def, true);
  }
  if (raid?.ships.length && raid.prize && raid.mode !== 'home') add('raid', 'raid', `Frigates hunt miners at the ${war.describe(raid.prize)}`, 'Hunt miners', raid.centre(), raid.prize.position);

  jobs.forEach(({ kind, at, moon, builder, station }, i) => {
    const near = station ? null : builder.position;
    const part = station ? `${Math.round(station.craft!.built * 100)}%` : c.opening?.holds(builder) ? 'once the pirates are gone' : 'builder on its way';
    const { name } = CRAFT[kind];
    if (moon) add(`job${i}`, 'expand', `New refinery at ${war.moon(moon).def.name}, ${part}`, 'New refinery', near, at);
    else if (gap(at, HOME[c.side]) > 180) add(`job${i}`, 'build', `New ${name.toLowerCase()} at ${war.placeOf(at)}, ${part}`, `New ${name.toLowerCase()}`, near, at);
    else add(`job${i}`, 'build', `New ${name.toLowerCase()} at home, ${part}`, `New ${name.toLowerCase()}`, near, at);
  });
  if (claim) add('claim', 'expand', `${claim.moon.def.name} is next, saving for a refinery`, 'Next refinery', null, claim.at, true);
  return list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

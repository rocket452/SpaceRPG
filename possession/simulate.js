import {config} from './config.js';
import {createGame, tick, target, launch, order, atConsole} from './battle.js';
import {prioritize} from './power.js';
import {possess} from './deck.js';
import {rifleOrder,rack} from './boarding.js';
import {route,clear,distance} from './navigation.js';
import {problems} from './damage.js';
import {interaction} from './engineering.js';

const c=config.simulation;
const policy=process.argv[2]||'ai';
const runs=Number(process.argv[3]||c.runs);
if(!['ai','captain','idle'].includes(policy) || !Number.isInteger(runs) || runs<1) {
  throw new Error('Usage: node simulate.js [ai|captain|idle] [positive duel count]');
}

// The home bot uses the same crew transfer, collision and rifle rules as a player.
// Captain and idle are stationary control groups, with no voluntary transfers.
function defend(g,keys) {
  const body=g.deck.bodies[3];
  if(!body.rifle) rifleOrder(g,'KeyE');
  const nearest=g.boarders.reduce((best,b)=>distance(body,b)<distance(body,best)?b:best);
  const goal=body.rifle?nearest:rack;
  if(body.rifle && !body.ammo) rifleOrder(g,'KeyL');
  if(body.rifle && clear(body,goal)) {
    body.yaw=Math.atan2(goal.x-body.x,body.z-goal.z);
    body.pitch=Math.atan2(config.boarding.height/2-config.eyeHeight,distance(body,goal));
    rifleOrder(g,'Shoot');
  } else {
    const next=route(body,goal)[0];
    if(!next) return;
    body.yaw=Math.atan2(next.x-body.x,body.z-next.z);
    keys.add('KeyW');
  }
}

function crewOrders(g,keys) {
  const {deck,home}=g;
  if(deck.transfer) return;
  if(g.boarders.length && deck.bodies[3].hp) {
    if(deck.active!==3) possess(deck,3);
    else defend(g,keys);
    return;
  }
  // Leave tool runs and unfinished sockets to the AI Engineer. Take over
  // for a single patch only when the actual repair prompt is available.
  const repair=interaction(g,problems(g));
  if(deck.bodies[2].hp && repair?.job && repair.job.type!=='Damage') {
    if(deck.active!==2) possess(deck,2);
    else keys.add('KeyJ');
    return;
  }
  if(deck.bodies[1].hp && !home.modWait && !home.modulation && !home.scanned && home.shield) {
    if(deck.active!==1) possess(deck,1);
    else if(atConsole(deck,1)) {
      order(g,'KeyQ');
      order(g,'KeyE');
    } else possess(deck,0);
    return;
  }
  if(deck.active!==0) possess(deck,0);
  else if(g.enemy.charge>=c.dodgeAt && !home.turnWait) order(g,'KeyE');
}

function fight(seed) {
  const random=()=>{
    seed=(1664525*seed+1013904223)>>>0;
    return seed/4294967296;
  };
  const g=createGame({random});
  g.autoplay=policy==='ai';
  const {home,enemy}=g;
  let lead=0,changes=0;
  if(policy==='captain') {
    target(home,'Reactor');
    order(g,'KeyF');
    prioritize(home,0);
    prioritize(home,0);
  }
  while(!g.result && g.time<c.limit) {
    if(policy==='captain' && atConsole(g.deck,0) && enemy.shield<config.battle.torpedoDamage) launch(g,home);
    const keys=new Set();
    if(g.autoplay) crewOrders(g,keys);
    tick(g,g.autoplay && g.boarders.length ? c.reaction:c.sample,keys);
    const current=Math.sign(home.hull/home.maxHull-enemy.hull/enemy.maxHull);
    if(current && lead && current!==lead) changes++;
    if(current) lead=current;
  }
  return {result:g.result||'Unresolved',time:g.time,changes};
}

const results=Array.from({length:runs},(_,i)=>fight(c.seed+i));
const count=predicate=>results.filter(predicate).length;
const outcomes=[...new Set(results.map(r=>r.result))];
console.log(policy,runs,'duels',Object.fromEntries(outcomes.map(outcome=>[outcome,count(r=>r.result===outcome)])));
console.log('Home win rate',(100*count(r=>r.result==='Victory')/runs).toFixed(1)+'%');
console.log('Mean duration', (results.reduce((sum,r)=>sum+r.time,0)/runs).toFixed(1),'seconds');
console.log('Duels with a hull lead change',count(r=>r.changes>0));
console.log('Duels lasting 3–6 minutes',count(r=>r.time>=180 && r.time<=360));

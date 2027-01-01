import {distance,route} from './navigation.js';
import {rack,patient} from './boarding.js';
import {activeBay,targetCell} from './grid.js';
import {focus,limit,damaged} from './engineering.js';
import {rooms,closeTo} from './damage.js';
import {bays} from './layout.js';
import {roomAt} from './deck.js';
import {circuits,powered} from './power.js';
import {config} from './config.js';
import {systems, atConsole, fraction, online} from './battle.js';

export const find = selector => document.querySelector(selector);
export const percent = n => Math.round(100*n)+'%';
export const clock = n => Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
export function show(selector,content) {
  const el=find(selector);
  if (el.last!==content) {
    el.innerHTML=content;
    el.last=content;
  }
}
export function key(letter,title,value='') {
  return '<div class="command"><kbd>'+letter+'</kbd>'+title+'<b>'+value+'</b></div>';
}
function bars(g,s) {
  const mine=s===g.home;
  const visible=mine || g.home.scanned;
  const parts=(mine?bays.map(b=>b.id):systems).map((id,i)=>{
    if(mine) {
      const output=powered(s,id);
      return '<span style="color:'+bays[i].color+'">'+['WPN','SHD','ENG','LIF','SNS'][i]+' '+Number(output.toFixed(2))+'</span>';
    }
    const hp=fraction(s,id);
    const cut=circuits.includes(id) && !powered(s,id);
    const status=!online(s,id) || cut?'down':hp<0.55?'hurt':'';
    const abbr=['WPN','SHD','ENG','PWR','LIF'][i];
    const selected=(mine?g.enemy:g.home).target===id;
    return '<span class="'+status+(selected?' aimed':'')+'">'+abbr+' '+(status==='down'?'×':visible?Math.ceil(hp*100):'·')+'</span>';
  });
  return '<section class="'+(mine?'ally':'enemy')+'"><div class="line"><strong>'+(mine?'Our ship':'Enemy')+
    '</strong><span>'+(mine?'':(powered(s,'Weapons')?s.mode+' '+percent(s.charge):'Offline')+' · ')+
    (s.turn?'Turning':s.modulation?'Modulating':s.stance)+'</span></div>'+meter('Hull',s.hull,s.maxHull,'#73dfb6')+
    meter('Shield',s.shield,s.maxShield,'#59baff')+'<div class="parts">'+parts.join('')+'</div></section>';
}
export function meter(label,n,max,color) {
  return '<div class="meter">'+label+'<div><i style="width:'+percent(n/max)+';background:'+color+'"></i></div>'+Math.ceil(n-1e-9)+'</div>';
}
function commands(g) {
  const {deck,home:s}=g;
  if (deck.exterior) return key('V','Return to crew');
  if (deck.active===2) {
    const kit=deck.bodies[2].carried?'▣　Pillar block':'';
    if(!activeBay(g)) return kit;
    if(!g.build) return key('B','Laser grid')+kit;
    return key('B','Close grid')+key('F','Block',g.supportMode?'Support':'Laser')+' '+key('Click','Place','∞')+key('R','Rotate')+key('RMB','Remove');
  }
  if (deck.active===3 && atConsole(deck,3)) return key('T','Room',rooms[g.ventRoom])+key('E','Vent room','Hazard');
  if (deck.active>1) return 'Security · Vent at console';
  if (!atConsole(deck)) return 'Return to the bridge console';
  const role=deck.active===0 ?
    key('Q','Stance',s.stance)+key('E','Emergency turn',s.turnWait?Math.ceil(s.turnWait)+'s':'Ready'):
    key('C','Terminal')+key('Q','Scan',s.scanned?g.weak:'Ready')+key('E','Modulate',s.modWait?Math.ceil(s.modWait)+'s':'Ready');
  return role+key('T','Target',s.target)+key('F','Mode',s.mode)+key('G','Torpedo',s.tube?Math.ceil(s.tube)+'s':s.torpedoes+' left');
}
export function combatHud(g) {
  const s=g.home;
  show('#ships',bars(g,s)+'<time>'+clock(g.time)+'</time>'+bars(g,g.enemy));
  show('#orders',commands(g));
  show('#plant',grid(g));
  damageHud(g);
  const impact=find('#impact');
  const age=g.time-g.lastHit;
  impact.hidden=!g.hitFrom || age>=config.feedback.marker || g.deck.exterior;
  if(!impact.hidden) {
    const body=g.deck.bodies[g.deck.active];
    const angle=Math.atan2(g.hitFrom.x-body.x,body.z-g.hitFrom.z)-body.yaw;
    impact.style.transform='translate(-50%,-50%) rotate('+angle+'rad)';
    impact.style.opacity=1-age/config.feedback.marker;
  }
  const incoming=g.shots.find(shot=>shot.torpedo && shot.from===g.enemy);
  const focus=s.stance==='Retreat'?'Escape '+percent(s.escape):powered(s,'Weapons')?s.mode+' · '+percent(s.charge):'Weapons offline';
  show('#telemetry','<b>'+s.target+'</b> · Lock '+percent(s.lock)+'　'+focus+'　Torps '+s.torpedoes);
  show('#notice',incoming?'Incoming torpedo · '+incoming.left.toFixed(1)+'s':g.time<g.noticeUntil?g.notice:'');
}
export function endScreen(g,restart) {
  const c=config.battle;
  const control=(id,label)=>'<label>'+label+' <input type="number" id="'+id+'" min="'+c.minDifficulty+'" max="'+c.maxDifficulty+
    '" step="'+c.difficultyStep+'" value="'+g.settings[id]+'" required> ×</label>';
  show('#end','<form><h1>'+g.result+'</h1><p>'+clock(g.time)+' · Enemy hull '+Math.ceil(g.enemy.hull)+'</p>'+
    control('damage','Enemy damage')+control('hp','Enemy HP')+'<button>Restart duel</button></form>');
  find('#end').hidden=false;
  find('#end form').onsubmit=e=>{
    e.preventDefault();
    restart({damage:find('#damage').valueAsNumber,hp:find('#hp').valueAsNumber});
  };
}

function grid(g) {
  const n=g.home.net;
  return '<div class="line"><strong>Reactor</strong>'+(n.clocked?'Overclock':'Online')+'</div>'+
    (g.build && activeBay(g)===n.reactor?'<div class="line">Core lasers <strong>'+n.reactor.routes.length+' / '+limit(n)+'</strong></div>':'')+
    meter('Heat',n.heat,config.laser.cap,n.heat>=config.laser.hot?'#ff6b48':'#57e9ff');
}
function damageHud(g) {
  const {active,bodies,exterior}=g.deck;
  const body=bodies[active];
  bodies.forEach((b,i)=>{
    const slot=find('nav button:nth-child('+(i+1)+')');
    slot.disabled=!b.hp;
    const task=!b.hp?'Lost':i===active?'You':b.task;
    show('nav button:nth-child('+(i+1)+') small',roomAt(b)+' · '+Math.ceil(b.hp)+' HP<br>'+task);
  });
  const air=g.rooms[roomAt(body)].oxygen;
  const jobs=g.home.net.devices.filter(damaged);
  function direction(point) {
    if(exterior) return '';
    const path=route(body,point);
    const next=path[0]||point;
    const angle=Math.atan2(next.x-body.x,body.z-next.z)-body.yaw;
    const arrow='↑↗→↘↓↙←↖'[(Math.round(angle*4/Math.PI)%8+8)%8];
    const metres=path.reduce((sum,p,i)=>sum+distance(p,path[i-1]||body),0);
    return '　'+arrow+' '+Math.ceil(metres||distance(body,point))+' m';
  }
  const list=[...new Set(jobs.map(d=>d.id))].map(id=>'<div><b>'+id+' failing!</b></div>');
  if(!body.rifle && (active===3 || g.boarders.length)) list.unshift('<div>Rifle rack · Armory'+direction(rack)+'</div>');
  const counter=g.terminal.counter;
  if(counter) list.unshift('Purge '+counter.id+' · '+Math.ceil(counter.left)+'s<br>Engineer · hold C at system');
  if(g.boarders.length) {
    const nearest=g.boarders.reduce((a,b)=>distance(body,a)<distance(body,b)?a:b);
    list.unshift('<div><b>Boarders · '+g.boarders.length+'</b><br>'+roomAt(nearest)+direction(nearest)+'</div>');
  }
  if(g.enemy.outage) list.push('Enemy weapons down · '+Math.ceil(g.enemy.outage)+'s');
  if(g.home.siphon) list.push('Siphon · '+Math.ceil(g.home.siphon)+'s');
  if(air<1) list.unshift('Oxygen '+percent(air));
  show('#alerts',list.join(''));

  let prompt='';
  if(g.work) prompt='<strong>'+g.work.action+' · '+g.work.id+'　'+percent(g.work.progress)+'</strong>'+
    '<div class="workbar"><i style="width:'+percent(g.work.progress)+'"></i></div>';
  else if(active===2) prompt=workPrompt(g);
  if(!body.rifle && closeTo(body,rack)) prompt='E · Take rifle';
  if(active===3 && (g.patient || patient(g.deck))) prompt=g.patient?'Escorting · Release F to stop':'Hold F · Heal and escort';
  if(counter?.reset) prompt='Resetting '+counter.id+' · '+percent(counter.reset/config.terminal.resetTime);
  show('#near',exterior?'':prompt);
  show('#ammo',body.rifle && !exterior?(body.reload?'Reloading…':body.ammo+' / '+config.boarding.magazine+'　L · Reload'):'');
}

function workPrompt(g) {
  if(g.build && activeBay(g)) {
    const cell=targetCell(g);
    if(!cell) return 'Aim at a block or floor tile';
    const {block,placeLayer,covered}=cell;
    const actions=[];
    if(block) {
      const bearing=(block.dir??0)*Math.PI/2-g.deck.bodies[2].yaw;
      const arrow='↑↗→↘↓↙←↖'[Math.round(bearing*4/Math.PI)&7];
      actions.push((block.support?'Support':'Laser '+arrow)+' · '+(block.layer+1));
    }
    if(placeLayer!==null) actions.push('Click　'+(placeLayer?'Stack ':'Place ')+(g.supportMode?'support':'laser'));
    if(block?!block.support:!g.supportMode) actions.push('R　Rotate');
    if(block) actions.push(covered?'Remove top first':'RMB　Remove');
    const hint=actions.join('　·　');
    const feed=cell.feed;
    if(!block || block.support || feed!==g.home.net.reactor) return hint;
    const route=feed.flow.get(block);
    const index=feed.sources.indexOf(block);
    const waiting=index>=feed.capacity;
    const state=route?(route.receiver?route.receiver.id+(route.receiver.blocks?'':' · Destroyed'):
      route.connected?'Back to core':route.loop?'Loop':'Blank wall'):
      waiting?'Waiting · Core at capacity':'No incoming beam';
    const donor=feed.routes[feed.capacity-1]?.receiver;
    const displaced=donor?.blocks?' · replaces '+donor.id+' beam':'';
    const control=index>=0 && feed.sources.length>feed.capacity?
      (waiting?'　E　Prioritize'+displaced:'　E　Yield power'):'';
    return hint+'<br><span style="color:'+(route?'#9cf5e4':'#ffb750')+'">'+state+control+'</span>';
  }
  const d=focus(g);
  if(!d) return '';
  const carrying=g.deck.bodies[2].carried;
  if(d.kind==='storage') return carrying?'E　Return block':'E　Take block';
  if(d.kind==='core') return g.home.net.clocked?'E　Cool down':'E　Overclock';
  if(d.kind==='pillar' && d.blocks<2) return carrying?'E　Place block':'▣　Engineering storage';
  if(damaged(d)) return d.skew?'Hold E　Realign':'Hold E　Repair';
  if(d.kind==='wall') return d.path.length?'Receiving power':'No incoming beam';
  return '';
}

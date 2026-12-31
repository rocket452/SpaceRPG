import {distance,route} from './navigation.js';
import {rack,patient} from './boarding.js';
import {interaction,panelOptions,atPanel,engineer} from './engineering.js';
import {canAssist,problems,rooms,closestJob,closeTo} from './damage.js';
import {roomAt} from './deck.js';
import {capacity,total,circuits,effective,powered} from './power.js';
import {config} from './config.js';
import {nearCore, systems, atConsole, fraction, online} from './battle.js';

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
  const parts=systems.map((id,i)=>{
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
    const tool=engineer(g).carried;
    const air=g.rooms[roomAt(engineer(g))].oxygen;
    const panel=panelOptions(g);
    return '<div class="line"><strong>Engineering</strong>O₂ '+percent(air)+'</div>'+
      '<div class="kit">'+(tool==='Burnt'?'Burnt unit':tool||'Hands free')+'<span>'+g.engineering.stock+' spares</span></div>'+
      (atPanel(g)?key('U','Limiter',s.power.bypass?percent(config.engineering.bypass):'Safe')+
      key('O','Reactor',s.power.coreBoost?percent(config.engineering.coreBoost):'Normal'):'')+
      key('P','Power grid')+(nearCore(deck)?key('Z','Vent reactor',s.power.vent?Math.ceil(s.power.vent)+'s':''):'')+
      (panel.length && atPanel(g)?key('Y','Cycle feed',panel.length):'')+
      '<small>Stores · Engineering<br>Beside the reactor</small>';
  }
  if (deck.active===3 && atConsole(deck,3)) return key('T','Room',rooms[g.ventRoom])+key('E','Vent room','Hazard');
  if (deck.active>1) return 'Security · Vent at console';
  if (!atConsole(deck)) return 'Return to the bridge console';
  const role=deck.active===0 ?
    key('Q','Stance',s.stance)+key('E','Emergency turn',s.turnWait?Math.ceil(s.turnWait)+'s':'Ready'):
    key('C','Terminal')+key('Q','Scan',s.scanned?g.weak:'Ready')+key('E','Modulate',s.modWait?Math.ceil(s.modWait)+'s':'Ready');
  return role+(deck.active===0?key('P','Power grid'):'')+key('T','Target',s.target)+key('F','Mode',s.mode)+key('G','Torpedo',s.tube?Math.ceil(s.tube)+'s':s.torpedoes+' left');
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
  const {home:s,deck}=g,p=s.power,c=config.power;
  const levels=effective(s);
  const summary='<div class="line"><b>Power '+total(levels)+' / '+capacity(s)+'</b><span>Heat '+Math.round(p.heat)+'%</span></div>'+
    meter('Heat',p.heat,c.cap,p.heat>=c.warn?'#ff795c':'#ffbf50');
  if (!g.panel && !(atConsole(deck,2) && !deck.transfer)) return summary+'<div class="pips">'+levels.map((v,i)=>['W','S','E','L'][i]+' '+Number(powered(s,circuits[i]).toFixed(1))).join('　')+'</div>';
  const lines=circuits.map((name,i)=>{
    const part=s.parts[name];
    const heat=Math.max(part.temperature||0,part.lineHeat||0);
    const thermal=deck.active===2 && heat?' <span style="color:#ffad76">Heat '+percent(heat/config.engineering.thermalLimit)+'</span>':'';
    const row=name+(p.bypass===name?' ↑':'')+(i===p.priority?' ★':'')+(!powered(s,name)?' ×':p.boostTime && i===p.boost?' +'+c.extra:'');
    return '<div class="line gridrow '+(i===p.selected?'selected':'')+'">'+row+'<b>'+
      '▮'.repeat(levels[i])+'·'.repeat(c.maximum-levels[i])+' '+p.demand[i]+'</b></div>'+thermal;
  });
  return summary+lines.join('')+'<div>Safe '+c.safe+' · Reserved '+c.reserved+(p.spool?' · Spooling':'')+'</div>'+
    key('↑ ↓','Select')+key('← →','Allocate')+key('B','Prioritize')+
    (deck.active===2?key('X','Overclock',p.boostWait?Math.ceil(p.boostWait)+'s':'Ready'):'');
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
  const jobs=problems(g);
  function direction(point) {
    if(exterior) return '';
    const path=route(body,point);
    const next=path[0]||point;
    const angle=Math.atan2(next.x-body.x,body.z-next.z)-body.yaw;
    const arrow='↑↗→↘↓↙←↖'[(Math.round(angle*4/Math.PI)%8+8)%8];
    const metres=path.reduce((sum,p,i)=>sum+distance(p,path[i-1]||body),0);
    return '　'+arrow+' '+Math.ceil(metres||distance(body,point))+' m';
  }
  const list=jobs.map(j=>{
    const part=g.home.parts[j.id];
    const label=part?.jury?' · Patched':part?.rerouted?' · Rerouted':'';
    return '<div class="alarm"><b>'+j.id+'</b> '+j.room+label+'</div>';
  });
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
  const job=closestJob(g,body);
  let prompt='';
  if(g.work) prompt='<strong>'+g.work.action+' · '+g.work.id+'　'+percent(g.work.progress)+'</strong>'+
    '<div class="workbar"><i style="width:'+percent(g.work.progress)+'"></i></div>';
  else if(active===2) prompt=workPrompt(g,jobs);
  else if(job && canAssist(job)) prompt=job.id+' · Hold R for proper repair';
  if(!body.rifle && closeTo(body,rack)) prompt='E · Take rifle';
  if(active===3 && (g.patient || patient(g.deck))) prompt=g.patient?'Escorting · Release F to stop':'Hold F · Heal and escort';
  if(counter?.reset) prompt='Resetting '+counter.id+' · '+percent(counter.reset/config.terminal.resetTime);
  show('#near',exterior?'':prompt);
  show('#ammo',body.rifle && !exterior?(body.reload?'Reloading…':body.ammo+' / '+config.boarding.magazine+'　L · Reload'):'');
}

function workPrompt(g,jobs) {
  const task=interaction(g,jobs);
  if(!task) {
    if(g.rooms[roomAt(engineer(g))].steam) return 'Find the amber valve · Hold F';
    if(panelOptions(g).length) return 'Alternate feed available at the Engineering panel';
    if(atPanel(g)) return 'Inspect equipment and follow the colored floor cables';
    return '';
  }
  if(g.home.power.vent) return 'Venting · '+Math.ceil(g.home.power.vent)+'s';
  if(task.storage) return '<strong>Engineering stores</strong><br>'+
    (g.engineering.stock?'F　Take spare':'No spares')+'　 T　Extinguisher　 G　Stow / discard';
  const title='<strong>'+task.id+'</strong>　';
  if(task.need==='Donor') return title+'No spares · Hold F at a working system to strip it';
  if(task.need==='Empty hands') return title+'Stow your item at Engineering stores · G';
  if(task.need) return title+'Fetch from Engineering stores · '+task.need;
  if(task.action==='Close valve') return title+'Hold F　Close valve · '+task.seconds+'s';
  if(task.seconds) return title+'Hold F　'+(task.action==='Salvage'?'Strip component · disables system':'Pull burnt unit')+'　'+task.seconds+'s';
  const factor=task.job.remote?config.engineering.rerouteEfficiency:1;
  const patch=task.job.type==='Damage' && g.home.parts[task.id]?.jury;
  const choices=(patch?'':'J　Jury-rig '+percent(config.damage.partial*factor)+' · '+task.quick.toFixed(1)+'s　　 ')+
    'R　Proper '+percent(factor)+' · '+task.proper.toFixed(1)+'s';
  return title+task.action+(task.job.type==='Conduit' && !task.job.remote?' or reroute at panel':'')+
    '<br><small>Hold　'+choices+'</small>';
}

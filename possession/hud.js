import {capacity,total,circuits,effective} from './power.js';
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
    const status=!online(s,id)?'down':hp<0.55?'hurt':'';
    const abbr=['WPN','SHD','ENG','PWR','LIF'][i];
    const selected=(mine?g.enemy:g.home).target===id;
    return '<span class="'+status+(selected?' aimed':'')+'">'+abbr+' '+(visible?Math.ceil(hp*100):status==='down'?'×':'·')+'</span>';
  });
  return '<section class="'+(mine?'ally':'enemy')+'"><div class="line"><strong>'+(mine?'Our ship':'Enemy')+
    '</strong><span>'+s.stance+'</span></div>'+meter('Hull',s.hull,s.maxHull,'#73dfb6')+
    meter('Shield',s.shield,s.maxShield,'#59baff')+'<div class="parts">'+parts.join('')+'</div></section>';
}
export function meter(label,n,max,color) {
  return '<div class="meter">'+label+'<div><i style="width:'+percent(n/max)+';background:'+color+'"></i></div>'+Math.ceil(n)+'</div>';
}
function commands(g) {
  const {deck,home:s}=g;
  if (deck.exterior) return key('V','Return to crew');
  if (deck.active===2) return key('P','Power grid')+(nearCore(deck)?key('Z','Vent reactor',s.power.vent?Math.ceil(s.power.vent)+'s':''):'Vent at reactor');
  if (deck.active>1) return '';
  if (!atConsole(deck)) return 'Return to the bridge console';
  const role=deck.active===0 ?
    key('Q','Stance',s.stance)+key('E','Emergency turn',s.turnWait?Math.ceil(s.turnWait)+'s':'Ready'):
    key('Q','Scan',s.scanned?g.weak:'Ready')+key('E','Modulate',s.modWait?Math.ceil(s.modWait)+'s':'Ready');
  return role+(deck.active===0?key('P','Power grid'):'')+key('T','Target',s.target)+key('F','Mode',s.mode)+key('G','Torpedo',s.tube?Math.ceil(s.tube)+'s':s.torpedoes+' left');
}
export function combatHud(g) {
  const s=g.home;
  show('#ships',bars(g,s)+'<time>'+clock(g.time)+'</time>'+bars(g,g.enemy));
  show('#orders',commands(g));
  show('#plant',grid(g));
  const incoming=g.shots.find(shot=>shot.torpedo && shot.from===g.enemy);
  const focus=s.stance==='Retreat'?'Escape '+percent(s.escape):s.mode+' · '+percent(s.charge);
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
  if (!g.panel && !(atConsole(deck,2) && !deck.transfer)) return summary+'<div class="pips">'+levels.map((v,i)=>['W','S','E','L'][i]+' '+v).join('　')+'</div>';
  const lines=circuits.map((name,i)=>{
    const row=name+(i===p.priority?' ★':'')+(p.boostTime && i===p.boost?' +'+c.extra:'');
    return '<div class="line gridrow '+(i===p.selected?'selected':'')+'">'+row+'<b>'+
      '▮'.repeat(levels[i])+'·'.repeat(c.maximum-levels[i])+' '+p.demand[i]+'</b></div>';
  });
  return summary+lines.join('')+'<div>Safe '+c.safe+' · Reserved '+c.reserved+(p.spool?' · Spooling':'')+'</div>'+
    key('↑ ↓','Select')+key('← →','Allocate')+key('B','Prioritize')+
    (deck.active===2?key('X','Overclock',p.boostWait?Math.ceil(p.boostWait)+'s':'Ready'):'');
}

import {config} from './config.js';
import {points,fault,closeTo} from './damage.js';

const c=config.terminal;
const names=Object.keys(points);
const words=id=>id.toLowerCase().split(' ').join('');
const instructions=['help','ls','status','scan','spoof','inject','mask','exec','purge','disconnect'];
const payloads=['overheat','siphon'];
const commands=['scan weapons','scan reactor','spoof auth','inject overheat weapons','inject siphon reactor',
  'mask trace','exec','exec --delay 5','status','disconnect','purge trace','help','ls'];
export function completion(line) {
  const choices=commands.concat(names.flatMap(id=>['scan '+words(id),'purge '+words(id)]));
  return choices.find(s=>s.startsWith(line.toLowerCase())) || line;
}
function lookup(list,word) {
  if (!word) return;
  const matches=list.filter(item=>words(item).startsWith(word));
  if(matches.length===1) return matches[0];
}
export function terminalState() {
  return {open:false,channel:null,auth:false,trace:0,firewall:1,cooldown:0,mask:0,
    upload:null,pending:null,counter:null,ai:c.aiCommand,log:['Tactical online. Type help or ls.']};
}
function log(t,text) {
  t.log.push(text);
  if(t.log.length>c.logSize) t.log.shift();
}
function disconnect(t) {
  t.channel=null;
  t.upload=null;
  t.auth=false;
}
function traced(g) {
  const t=g.terminal;
  disconnect(t);
  t.firewall+=c.firewallStep;
  t.trace=0;
  t.cooldown=c.cooldown;
  t.counter={id:names[Math.floor(g.random()*names.length)],left:c.counterTime,reset:0};
  g.alarm=true;
  log(t,'Trace full. Firewall reinforced. Purge '+words(t.counter.id)+' before the timer expires.');
}
function trigger(g,payload) {
  const t=g.terminal;
  if(payload==='overheat') g.enemy.primed=c.enemyPurge;
  else {
    g.enemy.siphon=c.siphonTime;
    g.home.siphon=c.siphonTime;
  }
  t.cooldown=c.cooldown;
  t.pending=null;
  log(t,payload==='overheat'?'Overheat armed for next enemy volley.':'Reactor diversion active for '+c.siphonTime+'s.');
}

export function command(g,text,ai=false) {
  const t=g.terminal;
  const line=text.toLowerCase().trim().replace(/life support/g,'lifesupport');
  const [word,a,b,extra]=line.split(/\s+/);
  const verb=lookup(instructions,word);
  log(t,(ai?'AI › ':'› ')+line);
  function reject(reason) {
    log(t,reason);
    t.trace+=c.penalty;
    if(t.trace>=c.cap) traced(g);
    return false;
  }
  if(!verb || extra) return reject('Unknown or ambiguous command. Type help.');
  if (verb==='help') {
    log(t,'scan weapons → spoof auth → inject overheat weapons → exec');
    log(t,'Or scan reactor and inject siphon reactor. Wait for upload before exec.');
    log(t,'ls · status · mask trace · exec --delay N · purge trace · purge <system> · disconnect');
  } else if (verb==='ls') {
    log(t,names.map(id=>words(id)+' '+(g.enemy.parts[id].port?'OPEN':'closed')).join('  /  '));
  } else if (verb==='status') {
    log(t,'Channel '+(t.channel||'closed')+' · Auth '+(t.auth?'yes':'no')+' · Firewall ×'+t.firewall.toFixed(1));
  } else if (verb==='disconnect') {
    disconnect(t);
    log(t,'Channel closed.');
  } else if (verb==='purge') {
    if (a==='trace' && !b) {
      disconnect(t);
      t.trace=0;
      log(t,'Trace cleared. Channel closed.');
    } else if (t.counter && lookup(names,a)===t.counter.id && !b) {
      t.counter=null;
      log(t,'Counter-script removed.');
    } else return reject('Use purge trace or purge the infected system.');
  } else if (verb==='mask') {
    if (a!=='trace' || b || t.mask>0) return reject('Use mask trace when mask has cooled.');
    t.trace=Math.max(0,t.trace-c.mask);
    t.mask=c.maskCooldown;
    log(t,'Trace reduced.');
  } else if (verb==='scan') {
    const id=lookup(names,a);
    if(!id || b) return reject('Scan one system. Type ls.');
    if(t.cooldown || t.pending) return reject('Channel busy. Check timer.');
    g.home.scanned=config.battle.scanTime;
    if(!g.enemy.parts[id].port) return reject('Port closed. Type ls.');
    disconnect(t);
    t.channel=id;
    log(t,id+' open · '+Math.ceil(g.enemy.parts[id].hp)+' HP · Weak point '+g.weak);
  } else if (!t.channel) return reject('Scan an open port first.');
  else if (verb==='spoof') {
    if(a!=='auth' || b) return reject('Use spoof auth.');
    t.auth=true;
    log(t,'Authorized.');
  } else if(!t.auth) return reject('Auth required. Use spoof auth.');
  else if(verb==='inject') {
    const payload=lookup(payloads,a);
    const id=lookup(names,b);
    if(!payload || t.channel!==id || id!==(payload==='siphon'?'Reactor':'Weapons')) return reject('Use overheat on Weapons or siphon on Reactor. Scan that system first.');
    if(g.home.lock<c.minLock) return reject('No sensor lock. Wait for '+Math.ceil(c.minLock*100)+'%.');
    t.upload={payload,progress:0};
    log(t,'Uploading '+payload+'…');
  } else if(verb==='exec') {
    if(!t.upload || t.upload.progress<1) return reject('Upload incomplete.');
    const delay=Number(b);
    if(a && (a!=='--delay'||!Number.isInteger(delay)||delay<0||delay>c.maxDelay)) return reject('Use exec or exec --delay 0–'+c.maxDelay);
    const payload=t.upload.payload;
    disconnect(t);
    if(delay>0) {
      t.pending={payload,left:delay};
      log(t,'Queued for '+delay+'s. Enemy purge in '+c.enemyPurge+'s.');
    } else trigger(g,payload);
  }
  return true;
}

function aiType(g) {
  const t=g.terminal;
  if(t.counter) return command(g,'purge '+words(t.counter.id),true);
  if(t.cooldown || t.pending) return;
  if(t.trace>c.cap-c.penalty*2) return command(g,'purge trace',true);
  if(!t.channel) return command(g,'scan weapons',true);
  if(t.channel!=='Weapons' && t.channel!=='Reactor') return command(g,'disconnect',true);
  if(!t.auth) return command(g,'spoof auth',true);
  if(!t.upload && g.home.lock>=c.minLock) return command(g,t.channel==='Reactor'?'inject siphon reactor':'inject overheat weapons',true);
  if(t.upload?.progress===1) command(g,'exec',true);
}

export function terminalTick(g,dt,keys) {
  const t=g.terminal,deck=g.deck;
  const ai=deck.active!==1 && deck.bodies[1].hp>0;
  t.mask=Math.max(0,t.mask-dt);
  t.cooldown=Math.max(0,t.cooldown-dt);
  if(t.channel) {
    t.trace+=dt*c.trace*t.firewall;
    if(t.trace>=c.cap) traced(g);
  }
  if(t.upload && t.upload.progress<1 && (t.open || ai)) {
    t.upload.progress=Math.min(1,t.upload.progress+dt/(ai?c.aiUpload:c.upload));
    if(t.upload.progress===1) log(t,'Ready. Type exec.');
  }
  if(t.pending) {
    const job=t.pending;
    job.age=(job.age||0)+dt;
    job.left-=dt;
    if(job.age>=c.enemyPurge) {
      log(t,'Enemy purged the queued payload.');
      t.pending=null;
    } else if(job.left<=0) trigger(g,job.payload);
  }
  if(t.counter) {
    const task=t.counter;
    const resetting=deck.active===2 && !deck.transfer && !deck.exterior && closeTo(deck.bodies[2],points[task.id]) && keys.has('KeyC');
    task.reset=resetting?task.reset+dt:0;
    if(task.reset>=c.resetTime) {
      t.counter=null;
      log(t,'Engineer reset the console.');
    } else if((task.left-=dt)<=0) {
      fault(g,g.home,task.id,'Conduit');
      t.counter=null;
      log(t,'Counter-script cut power to '+task.id);
    }
  }
  for(const ship of [g.home,g.enemy]) {
    for(const id of ['primed','outage','siphon']) ship[id]=Math.max(0,(ship[id]||0)-dt);
  }
  if(ai && (t.ai-=dt)<=0) {
    t.ai=c.aiCommand;
    aiType(g);
  }
}

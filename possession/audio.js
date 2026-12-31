// Browser audio starts only after a user gesture.
let audio;
export function enableAudio() {
  if (!window.AudioContext) return;
  audio ??= new AudioContext();
  audio.resume();
}
export function tone(hz,end,duration,level=0.05) {
  if (!audio || audio.state!=='running') return;
  const osc=audio.createOscillator(), gain=audio.createGain(), t=audio.currentTime;
  osc.frequency.setValueAtTime(hz,t);
  osc.frequency.exponentialRampToValueAtTime(end,t+duration);
  gain.gain.setValueAtTime(0,t);
  gain.gain.linearRampToValueAtTime(level,t+0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001,t+duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t+duration);
}

import {config} from './config.js';
import {problems} from './damage.js';
import {sockets} from './engineering.js';
import {distance} from './navigation.js';
import {powered} from './power.js';
import {roomAt} from './deck.js';

let hum;
const c=config.engineering;
export function damageAudio(g) {
  if(!audio) return;
  const b=g.deck.bodies[g.deck.active];
  const audible=!g.deck.paused && !g.result && !g.deck.exterior;
  const volume=p=>roomAt(p)===roomAt(b)?Math.max(0,1-distance(p,b)/c.audioRange):0;
  const alarms=g.engineering.alarms;
  for(const type of alarms) {
    const cue=c.sounds[type];
    if(cue) tone(...cue.alarm,c.alarmVolume);
  }
  alarms.length=0;
  // A quiet, continuous motor hum follows live equipment. Failed equipment
  // falls silent, with separate incidental sounds at the damaged site.
  if(!hum) {
    const osc=audio.createOscillator();
    hum=audio.createGain();
    hum.gain.value=0;
    osc.frequency.value=c.humHz;
    osc.connect(hum).connect(audio.destination);
    osc.start();
  }
  let level=0;
  if(audible) {
    for(const [id,p] of Object.entries(sockets)) {
      const part=g.home.parts[id];
      if(!part.offline && !part.fault && (id==='Reactor' || powered(g.home,id))) level=Math.max(level,volume(p));
    }
    for(const job of problems(g)) {
      const cue=c.sounds[job.type];
      const source=g.home.parts[job.id] || g.rooms.Corridor;
      if(!cue || !volume(job.point) || source.nextSound>g.time || source.empty || source.closed) continue;
      const [start,end,length]=cue.local;
      tone(start*(1+Math.random()*c.pitchVariation),end,length,c.ambientVolume*volume(job.point));
      source.nextSound=g.time+cue.period;
    }
  }
  hum.gain.setTargetAtTime(level*c.humVolume,audio.currentTime,c.humFade);
}

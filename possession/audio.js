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
import {distance} from './navigation.js';
import {allocation,delivered} from './engineering.js';
import {core} from './layout.js';

let hum,gain;
export function damageAudio(g) {
  if(!audio) return;
  const c=config.laser,n=g.home.net,b=g.deck.bodies[g.deck.active];
  if(!hum) {
    hum=audio.createOscillator();
    gain=audio.createGain();
    gain.gain.value=0;
    hum.connect(gain).connect(audio.destination);
    hum.start();
  }
  const audible=!g.deck.paused && !g.deck.exterior && !g.result;
  const near=d=>Math.max(0,1-distance(b,d)/c.audioRange);
  let level=0;
  for(const feed of Object.values(n.feeds)) {
    level+=near(core)*allocation(feed)/c.total;
    for(const d of feed.pillars) level+=near(d)*delivered(feed)/feed.pillars.length;
    if(audible && allocation(feed)) {
      for(const d of [...feed.pillars,...feed.walls]) {
        if(!d.cracked || !near(d) || d.nextSound>g.time) continue;
        const [from,to,length,volume]=c.spark;
        tone(from,to,length,near(d)*volume);
        d.nextSound=g.time+c.crackle;
      }
    }
  }
  hum.frequency.setTargetAtTime(c.hum+level*c.pitch,audio.currentTime,c.soundFade);
  gain.gain.setTargetAtTime(audible?level*c.volume:0,audio.currentTime,c.soundFade);
  if(g.thunk) {tone(...c.thunk);g.thunk=false;}
}

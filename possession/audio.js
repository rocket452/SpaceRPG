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

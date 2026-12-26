import { hold } from '../game/hold';

// Web Audio API Sound Synthesizer for Space Combat
class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  /** Set while something happens too far away to be heard. */
  public outOfEarshot = false;

  private getContext(): AudioContext | null {
    if (this.isMuted || this.outOfEarshot) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && !hold.on) {
      this.ctx.resume();
    }
    return this.ctx;
  }

  /** Sounds stop where they are while the game is paused. */
  public hold(on: boolean) {
    if (on) this.ctx?.suspend();
    else this.ctx?.resume();
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    return this.isMuted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  // Phaser Beam Sound
  public playPhaserBeam(color: string = '#3b82f6') {
    const ctx = this.getContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(color === '#ef4444' ? 650 : 880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.35);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(45, ctx.currentTime);
    lfoGain.gain.setValueAtTime(150, ctx.currentTime);

    lfo.connect(osc.frequency);

    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    lfo.start();
    osc.stop(ctx.currentTime + 0.35);
    lfo.stop(ctx.currentTime + 0.35);
  }

  // Torpedo Launch Sound
  public playTorpedoLaunch(isQuantum: boolean = false) {
    const ctx = this.getContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = isQuantum ? 'triangle' : 'sine';
    
    // Pitch whistle
    const startFreq = isQuantum ? 1200 : 900;
    const endFreq = isQuantum ? 300 : 200;

    osc.frequency.setValueAtTime(startFreq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + 0.4);

    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.25, ctx.currentTime + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.4);

    // Add punchy noise hit
    this.playThump(isQuantum ? 150 : 100, 0.15);
  }

  // Shield Hit Zap
  public playShieldHit() {
    const ctx = this.getContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(1400, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 0.15);

    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  }

  // Hull Impact Explosion Thump
  public playHullImpact() {
    const ctx = this.getContext();
    if (!ctx) return;

    // Sub bass thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(30, ctx.currentTime + 0.3);

    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.3);

    // Short noise blast
    this.playNoise(0.2, 0.2);
  }

  // Major Ship Explosion
  public playExplosion() {
    const ctx = this.getContext();
    if (!ctx) return;

    // Heavy low noise blast
    this.playNoise(1.2, 0.45);

    // Deep sub drop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(20, ctx.currentTime + 1.2);

    gain.gain.setValueAtTime(0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 1.2);
  }

  /** One of the small blasts while a giant breaks apart. */
  public playBreakup() {
    this.playNoise(0.4, 0.16);
  }

  /** The end of a boss: a long, deep blast that rolls away. */
  public playGiantExplosion() {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playNoise(3.6, 0.8);
    this.playNoise(0.5, 0.35);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(24, ctx.currentTime + 2.4);
    gain.gain.setValueAtTime(0.55, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 3);
  }

  // Tactical Ability Use Chime
  public playAbilityUse() {
    const ctx = this.getContext();
    if (!ctx) return;

    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.05);

      gain.gain.setValueAtTime(0.08, ctx.currentTime + idx * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.05 + 0.3);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime + idx * 0.05);
      osc.stop(ctx.currentTime + idx * 0.05 + 0.3);
    });
  }

  /** Short run of notes: [frequency, start in seconds]. */
  private playNotes(notes: [number, number][], volume: number, length: number) {
    const ctx = this.getContext();
    if (!ctx) return;
    notes.forEach(([frequency, at]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + length);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + length);
    });
  }

  public playPickup() {
    this.playNotes([[880, 0], [1318.5, 0.06]], 0.05, 0.16);
  }

  public playContractDone() {
    this.playNotes([[587.3, 0], [880, 0.11], [1174.7, 0.22]], 0.07, 0.4);
  }

  public playLevelUp() {
    this.playNotes([[392, 0], [523.3, 0.1], [659.3, 0.2], [784, 0.3], [1046.5, 0.42]], 0.09, 0.7);
  }

  /** One gliding tone: from one frequency to another, with a soft start. */
  private playGlide(type: OscillatorType, from: number, to: number, volume: number, length: number, at = 0) {
    const ctx = this.getContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + at;
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.08, length * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + length);
  }

  // Hollow Sun raid

  /** Two deep horns: something big begins. */
  public playHorn() {
    this.playGlide('sawtooth', 73, 71, 0.13, 1.7);
    this.playGlide('sawtooth', 110, 107, 0.09, 1.7, 0.06);
    this.playGlide('sine', 55, 41, 0.3, 1.9);
  }

  /** Louder and higher when the attack concerns the player. */
  public playCastWarning(mine: boolean) {
    if (mine) this.playNotes([[494, 0], [494, 0.16], [740, 0.32]], 0.09, 0.22);
    else this.playNotes([[330, 0], [294, 0.14]], 0.045, 0.24);
  }

  public playSunlance() {
    this.playGlide('sawtooth', 320, 62, 0.2, 0.6);
    this.playGlide('sine', 130, 34, 0.42, 0.75);
    this.playNoise(0.45, 0.22);
  }

  /** A shield face of the boss shatters. */
  public playFaceBreak() {
    [2093, 1760, 1480, 1175, 880].forEach((note, i) => this.playGlide('triangle', note * 1.06, note * 0.7, 0.07, 0.32, i * 0.045));
    this.playGlide('sine', 150, 36, 0.4, 0.8);
    this.playNoise(0.6, 0.28);
  }

  /** The jump drive winds up: a step higher every time, `share` of the way done. */
  public playJumpCharge(share: number) {
    const note = 110 * 2 ** (share * 2);
    this.playGlide('triangle', note, note * 1.12, 0.05 + 0.05 * share, 0.42);
    this.playGlide('sine', note * 2, note * 2.24, 0.02 + 0.04 * share, 0.34);
  }

  public playJump() {
    this.playGlide('sine', 160, 880, 0.2, 0.5);
    this.playGlide('sawtooth', 90, 38, 0.12, 0.9, 0.08);
    this.playNoise(0.7, 0.2);
  }

  /** A hit broke the jump off. */
  public playJumpBroken() {
    this.playGlide('sawtooth', 520, 90, 0.13, 0.45);
    this.playNotes([[392, 0.05], [277, 0.18]], 0.09, 0.3);
    this.playNoise(0.2, 0.16);
  }

  public playInterrupted() {
    this.playNotes([[523.3, 0.12], [784, 0.2], [1046.5, 0.28], [1568, 0.38]], 0.1, 0.55);
  }

  /** A hit thrown back at the last moment. */
  public playPerfect() {
    this.playNotes([[1175, 0], [1760, 0.05], [2349, 0.1]], 0.12, 0.6);
    this.playGlide('sine', 220, 70, 0.3, 0.4);
  }

  /** One note of the storm singer. Gold rises, violet falls, so that the two can be told apart by ear. */
  public playTone(gold: boolean, quiet: boolean) {
    const volume = quiet ? 0.05 : 0.13;
    const [from, to] = gold ? [262, 415] : [277, 165];
    this.playGlide('sine', from, to, volume * 1.5, 1.1);
    this.playGlide('triangle', from * 1.5, to * 1.5, volume * 0.45, 0.9, 0.05);
    this.playGlide('sine', from / 2, to / 2, volume, 1.3);
  }

  /** A wave caught with the right side. Each one in a row is a step higher. */
  public playCatch(streak: number) {
    const note = [523.3, 587.3, 659.3, 784, 880, 1046.5][Math.min(5, streak)];
    this.playNotes([[note, 0], [note * 1.5, 0.05]], 0.09, 0.32);
  }

  public playDiscord() {
    this.playGlide('sawtooth', 196, 92, 0.1, 0.4);
    this.playGlide('sawtooth', 207, 98, 0.1, 0.4);
  }

  public playSnap() {
    this.playGlide('triangle', 420, 58, 0.34, 0.2);
    this.playNoise(0.16, 0.3);
  }

  /** Something huge comes out of the clouds. */
  public playBreach() {
    this.playGlide('sine', 48, 120, 0.4, 0.7);
    this.playGlide('sine', 130, 34, 0.42, 1.3, 0.25);
    this.playNoise(1.3, 0.34);
  }

  public playThunder() {
    this.playNoise(0.14, 0.4);
    this.playGlide('sine', 92, 28, 0.4, 1.5, 0.05);
    this.playNoise(1.7, 0.2);
  }

  /** A low roar for as long as the light burns. */
  public playEclipse(seconds: number) {
    this.playGlide('sawtooth', 55, 82, 0.09, seconds);
    this.playGlide('sine', 41, 62, 0.22, seconds);
    this.playNoise(Math.min(3, seconds), 0.22);
  }

  // Power preset sound
  public playPowerPreset() {
    const ctx = this.getContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.15);

    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  }

  // Tactical Alert Beep
  public playAlertBeep() {
    const ctx = this.getContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(800, ctx.currentTime);

    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  }

  // Error / Out-of-Arc Warning Buzz
  public playErrorAlert() {
    const ctx = this.getContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, ctx.currentTime);
    osc.frequency.setValueAtTime(140, ctx.currentTime + 0.08);

    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  }

  // Helper thump
  private playThump(freq: number, duration: number) {
    const ctx = this.getContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(20, ctx.currentTime + duration);

    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  // Helper noise
  private playNoise(duration: number, volume: number) {
    const ctx = this.getContext();
    if (!ctx) return;

    const bufferSize = ctx.sampleRate * duration;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(800, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start();
    noise.stop(ctx.currentTime + duration);
  }
}

export const soundManager = new SoundManager();

import { KNOCK_MS } from "./loop";
import { live } from "./live";

/** All sound is synthesised, so there are no audio files to load. Off until asked for. */
const ROOT = [98, 73.4, 82.4, 110, 65.4, 87.3, 73.4];
class Sound {
  ctx: AudioContext | null = null;
  on = false;
  private out!: GainNode;
  private drone: { osc: OscillatorNode[]; gain: GainNode } | null = null;
  private creakGain!: GainNode;
  private creakFilter!: BiquadFilterNode;
  private noise!: AudioBuffer;

  set(on: boolean) {
    this.on = on;
    if (on && !this.ctx) this.start();
    if (!this.ctx) return;
    if (on) void this.ctx.resume();
    this.out.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.15);
  }
  private start() {
    const c = (this.ctx = new AudioContext());
    this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    this.creakFilter = c.createBiquadFilter(); this.creakFilter.type = "bandpass"; this.creakFilter.Q.value = 14;
    this.creakGain = c.createGain(); this.creakGain.gain.value = 0;
    src.connect(this.creakFilter).connect(this.creakGain).connect(this.out); src.start();
    this.room(live.wall);
  }
  room(wall: number) {
    const c = this.ctx; if (!c) return;
    const old = this.drone;
    if (old) { old.gain.gain.setTargetAtTime(0, c.currentTime, 0.8); old.osc.forEach((o) => o.stop(c.currentTime + 5)); }
    const gain = c.createGain(); gain.gain.value = 0; gain.gain.setTargetAtTime(0.05, c.currentTime, 1.5); gain.connect(this.out);
    const osc = [1, 1.5, 2.01].map((m, i) => {
      const o = c.createOscillator(); o.type = i === 2 ? "triangle" : "sine"; o.frequency.value = ROOT[wall - 1] * m; o.connect(gain); o.start(); return o;
    });
    this.drone = { osc, gain };
  }
  /** Called every frame: the door creaks as fast as it moves and hums as both people line up. */
  frame() {
    const c = this.ctx; if (!c || !this.on) return;
    const v = Math.min(1, Math.abs(live.doorV) * 1.6 + live.strain * 0.35);
    this.creakGain.gain.setTargetAtTime(v * 0.5, c.currentTime, 0.05);
    this.creakFilter.frequency.setTargetAtTime(180 + live.door * 420 + Math.random() * 60, c.currentTime, 0.04);
    this.drone?.gain.gain.setTargetAtTime(0.05 + live.sync * 0.08, c.currentTime, 0.3);
  }
  thump(when = 0, vol = 1) {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.09);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.3);
    const n = c.createBufferSource(), f = c.createBiquadFilter(), ng = c.createGain();
    n.buffer = this.noise; f.type = "lowpass"; f.frequency.value = 900;
    ng.gain.setValueAtTime(vol * 0.5, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    n.connect(f).connect(ng).connect(this.out); n.start(t, Math.random()); n.stop(t + 0.06);
  }
  knock(vol = 1) { KNOCK_MS.forEach((ms) => this.thump(ms / 1000, vol)); }
  chord(wall: number) {
    const c = this.ctx; if (!c || !this.on) return;
    [2, 2.5, 3, 4, 5].forEach((m, i) => {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.05;
      o.type = "triangle"; o.frequency.value = ROOT[wall - 1] * m;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
      o.connect(g).connect(this.out); o.start(t); o.stop(t + 3.6);
    });
  }
  /** The simulated partner's "voice" is a hum shaped by its waveform. */
  hum(peaks: number[]) {
    this.set(true);
    const c = this.ctx!, g = c.createGain(), o = c.createOscillator(), t = c.currentTime + 0.05;
    o.type = "triangle"; g.gain.value = 0;
    peaks.forEach((p, i) => { g.gain.linearRampToValueAtTime(p * 0.35, t + i * 0.07); o.frequency.linearRampToValueAtTime(190 + p * 130, t + i * 0.07); });
    g.gain.linearRampToValueAtTime(0, t + peaks.length * 0.07 + 0.1);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + peaks.length * 0.07 + 0.2);
    return peaks.length * 70;
  }
}
export const sound = new Sound();

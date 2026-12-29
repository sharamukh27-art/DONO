import type { Design, Motion } from "./schema";

/** knock, knock, pause, knock. Used everywhere, so the rhythm can never differ. */
export const KNOCK_MS = [0, 420, 1250] as const;
export const KNOCK_END = KNOCK_MS[2];
export const SAMPLE_MS = 100;
const MAX = 600;
const IDLE = 10;

/** ax, ay, bx, by (-100..100) then progress of A and B (0..100) */
export type Sample = [number, number, number, number, number, number];

export class Recorder {
  samples: Sample[] = [];
  k = -1;
  private still = 0;
  add(raw: Sample) {
    const s = raw.map(Math.round) as Sample;
    const last = this.samples.at(-1);
    this.still = last && last.every((v, i) => Math.abs(v - s[i]) < 1) ? this.still + 1 : 0;
    if (this.still > IDLE || this.samples.length >= MAX) return;
    this.samples.push(s);
  }
  markKnock() { if (this.k < 0) this.k = Math.max(0, this.samples.length - 1); }
}

export function encode(samples: Sample[], k: number): Motion {
  let prev: number[] = [0, 0, 0, 0, 0, 0];
  const d: number[] = [];
  for (const s of samples.slice(0, MAX)) { s.forEach((v, i) => d.push(v - prev[i])); prev = s; }
  return { v: 1, k: Math.max(0, k), d };
}

export function decode(m: Motion): Sample[] {
  const out: Sample[] = [];
  let prev: Sample = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i + 5 < m.d.length; i += 6) out.push(prev = prev.map((v, j) => v + m.d[i + j]) as Sample);
  return out;
}

/** Where the recorded lights were `ms` after the recording began, smoothed between samples. */
export function at(samples: Sample[], ms: number): Sample {
  const f = Math.min(Math.max(ms / SAMPLE_MS, 0), samples.length - 1);
  const i = Math.floor(f), a = samples[i], b = samples[Math.min(i + 1, samples.length - 1)];
  return a.map((v, j) => v + (b[j] - v) * (f - i)) as Sample;
}

/** The start of a flinch: a small recoil that fades within a second. */
export const flinch = (sinceMs: number) =>
  sinceMs < 0 || sinceMs > 1200 ? 0 : Math.exp(-sinceMs / 260) * Math.sin(sinceMs / 45) * 0.45;

/** Stand-in for a missing recording. The interface never says this one is theirs. */
export function authored(): Motion {
  const s: Sample[] = [];
  for (let i = 0; i < 110; i++) {
    const f = flinch((i - 40) * SAMPLE_MS) * 100, w = Math.min(1, i / 25);
    s.push([-130 + 95 * w + Math.sin(i / 9) * 6 - f, Math.sin(i / 7) * 14 + f, 130 - 95 * w + Math.cos(i / 8) * 6 + f, Math.cos(i / 6) * 14 + f, 0, 0]
      .map(Math.round) as Sample);
  }
  return encode(s, 40);
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Turns a recording into one particular door. Same recording, same door. */
export function design(m: Motion): Design {
  const s = decode(m);
  const steps = (i: number, j: number) => s.slice(1).map((v, n) => Math.abs(v[i] - s[n][i]) + Math.abs(v[j] - s[n][j]));
  const a = steps(0, 1), b = steps(2, 3);
  const mean = (x: number[]) => x.reduce((p, c) => p + c, 0) / Math.max(1, x.length);
  const bursts = (x: number[]) => x.filter((v, i) => v > mean(x) && (x[i - 1] ?? 0) <= mean(x)).length;
  const moving = s.filter((v) => v[4] + v[5] > 0 && v[4] + v[5] < 200);
  const apart = mean(moving.map((v) => Math.abs(v[4] - v[5]) / 100));
  const rows = Array.from({ length: 24 }, (_, i) => {
    const part = b.slice(Math.floor((i * b.length) / 24), Math.max(Math.floor((i * b.length) / 24) + 1, Math.floor(((i + 1) * b.length) / 24)));
    return Math.round(clamp(mean(part) / (mean(b) * 2 + 0.01)) * 1000) / 1000;
  });
  const r = (v: number) => Math.round(clamp(v) * 1000) / 1000;
  return {
    round: r(mean(a) / 12), tall: r(bursts(a) / 40), steps: 1 + (bursts(a) % 5),
    bars: 3 + (bursts(b) % 12), tilt: Math.max(-1, Math.min(1, Math.round(mean(s.map((v) => v[2] / 100)) * 1000) / 1000)),
    rows, glow: r(1 - apart * 2),
  };
}

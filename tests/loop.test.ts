import { expect, test } from "vitest";
import { at, authored, decode, design, encode, Recorder, type Sample } from "../lib/loop";
import { designSchema, motionSchema } from "../lib/schema";
import { wallOf } from "../lib/steps";

const walk = (n: number, seed: number) => Array.from({ length: n }, (_, i): Sample =>
  [Math.sin(i / 5 + seed) * 90, Math.cos(i / 3) * 40, Math.sin(i / 7) * 80, seed * 9, i / 6, Math.min(100, i / 5)].map((v) => Math.round(v) + 0) as Sample);

test("a replay is exactly what was recorded", () => {
  const r = new Recorder(), s = walk(300, 2);
  s.forEach((x, i) => { r.add(x); if (i === 80) r.markKnock(); });
  const m = motionSchema.parse(JSON.parse(JSON.stringify(encode(r.samples, r.k))));
  expect(decode(m)).toEqual(s);
  expect(m.k).toBe(80);
  s.forEach((x, i) => expect(at(decode(m), i * 100)).toEqual(x));
});
test("recordings stop at 60 seconds, skip idling, and fit the server limit", () => {
  const r = new Recorder(); walk(2000, 1).forEach((x) => r.add(x));
  expect(r.samples).toHaveLength(600);
  expect(JSON.stringify(encode(r.samples, 0)).length).toBeLessThan(40000);
  const q = new Recorder(); for (let i = 0; i < 100; i++) q.add([1, 1, 1, 1, 0, 0]);
  expect(q.samples.length).toBeLessThan(15);
});
test("one recording always makes one door, and different recordings differ", () => {
  const a = design(encode(walk(200, 1), 0));
  expect(design(encode(walk(200, 1), 0))).toEqual(a);
  expect(design(encode(walk(260, 5), 0))).not.toEqual(a);
  designSchema.parse(a); designSchema.parse(design(authored())); designSchema.parse(design(encode([], 0)));
});
test("each step faces the right wall", () => {
  expect(Array.from({ length: 14 }, (_, s) => wallOf(s))).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
});

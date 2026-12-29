import { z } from "zod";

export type Slot = "A" | "B";
export const other = (s: Slot): Slot => (s === "A" ? "B" : "A");

const unit = z.number().min(0).max(1);
const signed = z.number().min(-1.5).max(1.5);
export const starSchema = z.object({ s: z.enum(["A", "B"]), x: unit, y: unit });
export type Star = z.infer<typeof starSchema>;

/** Everything two phones say to each other directly. Anything else is dropped. */
export const msgSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("p"), p: unit, x: signed, y: signed }),
  z.object({ t: z.literal("sync") }),
  z.object({ t: z.literal("hello") }),
  z.object({ t: z.literal("stars"), stars: z.array(starSchema).max(12) }),
  z.object({ t: z.literal("tap") }),
  z.object({ t: z.literal("place"), same: z.boolean(), left: z.enum(["A", "B"]).optional() }),
  z.object({ t: z.literal("hold"), on: z.boolean() }),
]);
export type Msg = z.infer<typeof msgSchema>;

export const answerSchema = z.object({
  text: z.string().max(200).optional(),
  strokes: z.array(z.array(z.tuple([unit, unit])).max(400)).max(60).optional(),
  peaks: z.array(unit).max(64).optional(),
  audio: z.string().startsWith("data:audio/").optional(),
  path: z.string().nullish(),
  stars: z.array(starSchema).max(12).optional(),
  name: z.string().max(30).optional(),
});
export type Answer = z.infer<typeof answerSchema>;
export type Pair<T> = Record<Slot, T>;

export const motionSchema = z.object({ v: z.literal(1), k: z.number().int().min(0), d: z.array(z.number().int()).max(3600) });
export type Motion = z.infer<typeof motionSchema>;

const slots = z.array(z.enum(["A", "B"]));
export const stateSchema = z.object({
  step: z.number().int(), me: z.enum(["A", "B"]),
  names: z.object({ A: z.string().optional(), B: z.string().optional() }),
  ready: slots, submitted: slots,
  words: z.object({ A: z.string().optional(), B: z.string().optional() }).nullish(),
  motion: motionSchema.nullish(),
  keepsake: z.object({ slug: z.string(), A: z.boolean(), B: z.boolean() }).nullish(),
});
export type State = z.infer<typeof stateSchema>;

export const designSchema = z.object({
  round: unit, tall: unit, steps: z.number().int().min(1).max(5),
  bars: z.number().int().min(3).max(14), tilt: z.number().min(-1).max(1), rows: z.array(unit).length(24), glow: unit,
});
export type Design = z.infer<typeof designSchema>;

/** Values that change every frame. Kept out of React on purpose. */
export const live = {
  wall: 1, landing: true, land: 0,
  mine: 0, theirs: 0, theirsTo: 0, door: 0, doorV: 0, strain: 0, sync: 0,
  through: 0, flash: 0, lift: 0, ring: 0, shrink: 0,
  rest: 0, // 1 inside a room: the next door dims so it does not compete with the text
  me: { x: -0.4, y: 0 }, them: { x: 0.4, y: 0 }, themTo: { x: 0.4, y: 0 },
  slot: "A" as "A" | "B", present: false, hideLights: false,
  under: null as null | [number, number, number, number], // lights under the door
  flinchAt: -1e9, knockAt: -1e9, calm: false,
};
export function resetLive() {
  Object.assign(live, { wall: 1, landing: false, land: 1, mine: 0, theirs: 0, theirsTo: 0, door: 0, doorV: 0, strain: 0, sync: 0,
    through: 0, flash: 0, lift: 0, ring: 0, shrink: 0, rest: 0, present: false, hideLights: false, under: null, flinchAt: -1e9, knockAt: -1e9 });
}
/** Colour-coded light position for a slot. */
export const lightOf = (s: "A" | "B") => (s === live.slot ? live.me : live.them);
if (typeof window !== "undefined") (window as unknown as { __dono: typeof live }).__dono = live;

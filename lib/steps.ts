/** 0 lobby, odd = door, even = room, 11 last door, 12 knock, 13 end. */
export const isDoor = (s: number) => s % 2 === 1 && s <= 11;
export const roomOf = (s: number) => (s >= 2 && s <= 10 && s % 2 === 0 ? s / 2 : 0);
/** Which wall the camera is facing. 7 is the back of door 1. */
export const wallOf = (s: number) => (s <= 1 ? 1 : s >= 12 ? 7 : isDoor(s) ? (s + 1) / 2 : s / 2 + 1);

export const OUTSIDE = "#a79d8e";
export const ROOMS = ["#96321d", "#0e6266", "#d8901c", "#262e6e", "#e8e0cf"] as const;
/** wall colour, colour behind it */
export const wallColours = (w: number): [string, string] =>
  w === 1 ? [OUTSIDE, ROOMS[0]] : w === 7 ? [ROOMS[0], OUTSIDE] : w === 6 ? [ROOMS[4], ROOMS[0]] : [ROOMS[w - 2], ROOMS[w - 1]];
/** Text colour that reads on each wall. */
export const inkOf = (w: number) => (w === 1 || w === 4 || w === 6 ? "#1a1410" : "#fbf4e8");
export const COBALT = "#2f5bff";
export const CORAL = "#ff6a4d";

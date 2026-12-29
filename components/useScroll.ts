"use client";
import { useEffect } from "react";

/** Turns wheel, touch and keys into one 0..1 push. The page itself never scrolls, so nothing can jump. */
export function useScroll(active: boolean, push: (delta: number) => void) {
  useEffect(() => {
    if (!active) return;
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && t.closest("input,textarea,button,a");
    let y: number | null = null;
    const wheel = (e: WheelEvent) => push(Math.max(-140, Math.min(140, e.deltaMode ? e.deltaY * 30 : e.deltaY)) / 2600);
    const start = (e: TouchEvent) => { y = e.touches[0].clientY; };
    const move = (e: TouchEvent) => { if (y === null) return; const n = e.touches[0].clientY; push((y - n) / (window.innerHeight * 1.7)); y = n; };
    const key = (e: KeyboardEvent) => {
      const d = ({ ArrowDown: 0.04, PageDown: 0.12, " ": 0.08, ArrowUp: -0.04, PageUp: -0.12 } as Record<string, number>)[e.key];
      if (!d || (typing(e.target) && e.key === " ")) return;
      e.preventDefault(); push(d);
    };
    addEventListener("wheel", wheel, { passive: true }); addEventListener("touchstart", start, { passive: true });
    addEventListener("touchmove", move, { passive: true }); addEventListener("keydown", key);
    return () => { removeEventListener("wheel", wheel); removeEventListener("touchstart", start); removeEventListener("touchmove", move); removeEventListener("keydown", key); };
  }, [active, push]);
}

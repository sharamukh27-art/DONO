"use client";
import { useEffect, useRef } from "react";
import { live, lightOf } from "@/lib/live";
import { COBALT, CORAL, ROOMS, wallColours } from "@/lib/steps";

/** The same doors drawn in 2D, for browsers where WebGL is off. Everything else works as usual. */
export default function FlatScene() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, g = c.getContext("2d")!;
    let raf = 0;
    const orb = (x: number, y: number, r: number, col: string, a = 1) => {
      const f = g.createRadialGradient(x, y, 0, x, y, r);
      f.addColorStop(0, "#fff"); f.addColorStop(0.18, col); f.addColorStop(1, `${col}00`);
      g.globalAlpha = a; g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1;
    };
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const w = innerWidth, h = innerHeight;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const [near, far] = wallColours(live.wall), cx = w / 2;
      if (live.ring > 0) { // the five rooms as one closed ring
        g.fillStyle = "#5a1d10"; g.fillRect(0, 0, w, h);
        const r = Math.min(w, h) * 0.3 * (1 - live.shrink);
        g.lineWidth = r * 0.45;
        ROOMS.forEach((col, i) => { const a = live.ring * 1.6 + (i * Math.PI * 2) / 5; g.strokeStyle = col; g.beginPath(); g.arc(cx, h / 2, Math.max(1, r), a, a + (Math.PI * 2) / 5 - 0.03); g.stroke(); });
        return;
      }
      const t = live.through, zoom = (live.landing ? 0.7 + 0.3 * live.land : 1) * (1 + live.door * 0.12) * (1 + (t * t) * 9);
      const dh = h * 0.52 * zoom, dw = dh * 0.36, base = h * 0.78 + dh * t * 0.35, top = base - dh, shake = live.calm ? 0 : live.strain * Math.sin(performance.now() / 16) * 2;
      g.fillStyle = near; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(0,0,0,.14)"; g.fillRect(0, base, w, h);
      g.fillStyle = far; g.fillRect(cx - dw / 2, top, dw, dh);                      // the next room
      const open = Math.min(1, live.door * 0.45 + t * 2);
      g.fillStyle = `rgba(255,242,220,${0.75 * open})`;                             // its light on the floor
      g.beginPath(); g.moveTo(cx + dw / 2, base); g.lineTo(cx + dw / 2 - dw * open, base); g.lineTo(cx + dw / 2 - dw * open * 0.6, base + dh); g.lineTo(cx + dw / 2 + dw * open, base + dh); g.fill();
      const leaf = dw * (1 - open * 0.92), skew = dh * 0.05 * open;                  // the door itself
      g.fillStyle = near; g.beginPath(); g.moveTo(cx - dw / 2, top); g.lineTo(cx - dw / 2 + leaf, top + skew + shake); g.lineTo(cx - dw / 2 + leaf, base - skew - 4); g.lineTo(cx - dw / 2, base - 4); g.fill();
      g.fillStyle = "rgba(0,0,0,.2)"; g.fill();
      if (live.under) { orb(cx + live.under[0] * dw * 0.45, base, dh * 0.09, COBALT, 0.8); orb(cx + live.under[2] * dw * 0.45, base, dh * 0.09, CORAL, 0.8); }
      if (!live.hideLights && !live.landing) for (const s of ["A", "B"] as const) if (s === live.slot || live.present) {
        const l = lightOf(s); orb(cx + l.x * Math.min(w * 0.4, 300) * (1 - t), h * 0.74 + l.y * 60, 46, s === "A" ? COBALT : CORAL);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} aria-hidden style={{ position: "fixed", inset: 0 }} />;
}

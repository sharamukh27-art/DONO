"use client";
import { useEffect, useRef } from "react";
import type { Design } from "@/lib/schema";
import { COBALT, CORAL } from "@/lib/steps";

/** Draws one door from one pair's data. */
export function draw(c: HTMLCanvasElement, d: Design, words: string[] | null) {
  const g = c.getContext("2d")!, w = (c.width = 1080), h = (c.height = 1350);
  g.fillStyle = "#e8e0cf"; g.fillRect(0, 0, w, h);
  const dw = 380, top = 330 - d.tall * 130, base = 1110, cx = w / 2, rad = dw / 2;
  const path = (grow: number) => {
    const hw = rad + grow, spring = top + rad * (0.25 + d.round * 0.75), t = top - grow, k = 0.3 + d.round * 0.7, r = hw / d.steps;
    g.beginPath(); g.moveTo(cx - hw, base); g.lineTo(cx - hw, spring);
    if (d.steps === 1) g.bezierCurveTo(cx - hw, spring - (spring - t) * 1.33 * k, cx + hw, spring - (spring - t) * 1.33 * k, cx + hw, spring);
    else { // a stepped arch, one step per burst of movement
      const up = (spring - t) / d.steps;
      for (let i = 0; i < d.steps; i++) { g.lineTo(cx - hw + r * i, spring - up * (i + 1)); g.lineTo(cx - hw + r * (i + 1), spring - up * (i + 1)); }
      for (let i = d.steps - 1; i >= 0; i--) { g.lineTo(cx + hw - r * i, spring - up * (i + 1)); g.lineTo(cx + hw - r * i, spring - up * i); }
    }
    g.lineTo(cx + hw, base); g.closePath();
  };
  // floor light: the closer they stayed, the further it reaches
  const reach = 60 + d.glow * 170, l = g.createLinearGradient(0, base, 0, base + reach);
  l.addColorStop(0, `rgba(216,144,28,${0.35 + d.glow * 0.6})`); l.addColorStop(1, "rgba(216,144,28,0)");
  g.fillStyle = l; g.beginPath(); g.moveTo(cx - rad, base); g.lineTo(cx + rad, base); g.lineTo(cx + rad + reach, base + reach); g.lineTo(cx - rad - reach, base + reach); g.fill();
  g.save(); g.shadowColor = `rgba(216,144,28,${d.glow})`; g.shadowBlur = 20 + d.glow * 120; path(26); g.fillStyle = "#96321d"; g.fill(); g.restore();
  path(0); g.fillStyle = "#262e6e"; g.fill();
  g.save(); path(0); g.clip();
  const rowH = (base - top) / d.rows.length, bw = dw / d.bars;
  d.rows.forEach((v, y) => {
    for (let x = -1; x <= d.bars; x++) {
      const s = (x + y) % 2 === 0, xx = cx - rad + x * bw + d.tilt * bw * y * 0.5;
      g.fillStyle = s ? "#d8901c" : "#0e6266"; g.globalAlpha = 0.25 + v * 0.75;
      const m = bw * (0.12 + v * 0.76), px = cx - rad + (((xx - cx + rad) % (dw + bw)) + dw + bw) % (dw + bw) - bw;
      g.fillRect(px + (bw - m) / 2, top + y * rowH + 2, m, rowH - 4);
    }
  });
  g.globalAlpha = 1; g.restore();
  g.globalCompositeOperation = "multiply";
  const gap = 24 + (1 - d.glow) * 70;
  for (const [x, col] of [[cx - gap, COBALT], [cx + gap, CORAL]] as const) { g.fillStyle = col; g.beginPath(); g.arc(x, base + 52, 34, 0, 7); g.fill(); }
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "#1a1410"; g.textAlign = "center";
  if (words) {
    g.font = '150px "Six Caps", Impact, sans-serif';
    g.fillText(words[0].toUpperCase(), 175, 640, 270); g.fillText(words[1].toUpperCase(), w - 175, 640, 270);
  }
  g.font = '96px "Six Caps", Impact, sans-serif'; g.fillText("DONO", cx, 1300);
}
export default function KeepsakeArt({ design, words, canvas }: { design: Design; words: string[] | null; canvas?: React.RefObject<HTMLCanvasElement | null> }) {
  const own = useRef<HTMLCanvasElement>(null), ref = canvas ?? own;
  useEffect(() => {
    let live = true;
    void document.fonts.load('96px "Six Caps"').finally(() => { if (live && ref.current) draw(ref.current, design, words); });
    return () => { live = false; };
  }, [design, words, ref]);
  return <canvas ref={ref} style={{ width: "min(78vw, 42vh)", aspectRatio: "4 / 5" }} role="img" aria-label={`A patterned door unlike any other${words ? `, with the words ${words.join(" and ")}` : ""}`} />;
}

"use client";
import { useEffect, useRef } from "react";
import { preview } from "@/lib/backend";
import { live } from "@/lib/live";

type Manifest = Record<string, { desktop: number; mobile: number }>;
let manifest: Promise<Manifest> | null = null;
const load = () => (manifest ??= preview ? Promise.resolve<Manifest>({}) : fetch("/sequences/manifest.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})) as Promise<Manifest>);

/** Plays a filmed door over the 3D one, if you've added frames for it. Scroll moves through the first 40%, the walk plays the rest. */
export default function Sequence({ wall }: { wall: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let stop = false, raf = 0;
    const kind = matchMedia("(max-width: 760px)").matches ? "mobile" : "desktop";
    const c = ref.current!; c.style.opacity = "0";
    const src = (w: number, i: number) => `/sequences/door-${w}/${kind}/${String(i + 1).padStart(4, "0")}.webp`;
    void load().then(async (m) => {
      const n = m[`door-${wall}`]?.[kind];
      if (!n || stop || live.calm) return;
      const img: HTMLImageElement[] = [];
      const get = (i: number) => new Promise<void>((ok) => { const x = new Image(); x.onload = () => { img[i] = x; ok(); }; x.onerror = () => ok(); x.src = src(wall, i); });
      await get(0);
      // coarse frames first, so scrubbing works before everything has arrived
      void (async () => { for (const s of [8, 4, 2, 1]) for (let i = 0; i < n && !stop; i += s) if (!img[i]) await get(i);
        if (!stop && m[`door-${wall + 1}`]) new Image().src = src(wall + 1, 0); })();
      const g = c.getContext("2d")!; let last = -1;
      const frame = () => {
        raf = requestAnimationFrame(frame);
        let i = Math.round((live.through > 0 ? 0.4 + live.through * 0.6 : live.door * 0.4) * (n - 1));
        while (i > 0 && !img[i]) i--;
        const x = img[i]; if (!x) return;
        if (c.width !== innerWidth || c.height !== innerHeight) { c.width = innerWidth; c.height = innerHeight; last = -1; }
        c.style.opacity = String(1 - Math.max(0, live.through - 0.9) * 10);
        if (i === last) return; last = i;
        const s = Math.max(c.width / x.width, c.height / x.height);
        g.drawImage(x, (c.width - x.width * s) / 2, (c.height - x.height * s) / 2, x.width * s, x.height * s);
      };
      frame();
    });
    return () => { stop = true; cancelAnimationFrame(raf); };
  }, [wall]);
  return <canvas ref={ref} aria-hidden style={{ position: "fixed", inset: 0, opacity: 0 }} />;
}

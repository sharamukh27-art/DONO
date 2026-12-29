"use client";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { hasServer, preview, LiveBackend, LocalBackend, SoloBackend } from "@/lib/backend";
import { live, resetLive } from "@/lib/live";
import { sound } from "@/lib/sound";
import { useScroll } from "./useScroll";

const Scene = dynamic(() => import("./World"), { ssr: false });

export default function Landing() {
  const router = useRouter();
  const [stuck, setStuck] = useState(false);
  const [mode, setMode] = useState<null | "pair" | "solo">(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const to = useRef(0), left = useRef<HTMLSpanElement>(null), right = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    resetLive(); live.landing = true; live.land = 0; live.hideLights = true;
    live.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (live.calm) to.current = 1;
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      live.land += (to.current - live.land) * (live.calm ? 1 : 0.09);
      const p = live.land, open = Math.min(1, Math.max(0, (p - 0.45) / 0.5)) * 0.1;
      live.doorV = (open - live.door) * 60; live.door = open;
      // It catches at 10%, and strains if you keep pushing.
      live.strain = p > 0.97 && over.current > 0 ? over.current : 0; over.current *= 0.92;
      const slide = p * 42;
      if (left.current && right.current) {
        left.current.style.transform = `translateX(${-slide}vw)`; right.current.style.transform = `translateX(${slide}vw)`;
        left.current.style.opacity = right.current.style.opacity = String(1 - Math.max(0, p - 0.45) * 2);
      }
      sound.frame();
      setStuck(p > 0.93);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  const over = useRef(0);
  const push = useCallback((d: number) => {
    if (to.current >= 1 && d > 0) over.current = Math.min(1, over.current + d * 6);
    to.current = Math.min(1, Math.max(0, to.current + d * 1.5));
  }, []);
  useScroll(!mode, push);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim(); if (!n || busy) return;
    setBusy(true); setError("");
    try {
      let hash = "solo";
      if (mode === "solo") SoloBackend.start(n);
      else {
        hash = hasServer ? await LiveBackend.create(n) : `local-${LocalBackend.create(n)}`;
        sessionStorage.setItem("dono:host", hash);
      }
      sessionStorage.setItem(`dono:name:${hash}`, n);
      router.push(`/r#${hash}`);
    } catch (x) {
      setBusy(false);
      setError(String(x).includes("slow_down") ? "That's a lot of doors. Try again in an hour." : "The door couldn't be made. Check your connection and try again.");
    }
  }
  return (
    <>
      <Scene />
      <main className="stage" style={{ ["--fg" as string]: "#1a1410" }}>
        {!mode && <h1 className="title display" aria-label="DONO"><span ref={left} aria-hidden>do</span><span ref={right} aria-hidden>no</span></h1>}
        {!mode && (
          <div className="foot">
            {stuck ? (
              <div className="in" style={{ display: "contents" }}>
                <p className="line">It needs one more person.</p>
                <div className="row">
                  {!preview && <button className="btn" onClick={() => setMode("pair")}>Bring someone</button>}
                  <button className="btn light" onClick={() => setMode("solo")}>Try it alone</button>
                </div>
              </div>
            ) : <p className="line">Scroll to open the door</p>}
          </div>
        )}
        {!mode && !preview && <header className="corner"><span /><nav><a className="quiet" style={{ display: "inline-flex", alignItems: "center" }} href="https://github.com/sharamukh27-art/DONO">View the code</a></nav></header>}
        {mode && (
          <form className="panel in" onSubmit={go}>
            <h2 className="display">Who&apos;s knocking?</h2>
            {mode === "solo" && <p>You&apos;ll open the doors with Mira. She&apos;s a simulated partner, not a real person.</p>}
            {mode === "pair" && !hasServer && <p>No server is connected yet, so this room only works between two windows of this browser.</p>}
            <input className="field" aria-label="Your first name" placeholder="Your first name" maxLength={24} autoFocus autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
            {error && <p className="error" role="alert">{error}</p>}
            <div className="row">
              <button className="btn" disabled={!name.trim() || busy}>{mode === "solo" ? "Start with Mira" : "Make a private link"}</button>
              <button className="btn light" type="button" onClick={() => setMode(null)}>Back</button>
            </div>
          </form>
        )}
      </main>
    </>
  );
}

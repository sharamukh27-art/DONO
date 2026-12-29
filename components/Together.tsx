"use client";
import { useEffect, useRef, useState } from "react";
import type { Backend } from "@/lib/backend";
import { other, type Slot, type State } from "@/lib/schema";
import { sound } from "@/lib/sound";
import { COBALT, CORAL } from "@/lib/steps";
import type { Bus } from "./Experience";

const col = (s: Slot) => (s === "A" ? COBALT : CORAL);

export default function Together({ b, srv, bus, onEnd }: { b: Backend; srv: State; bus: Bus; onEnd: () => void }) {
  const [mode, setMode] = useState<"ask" | "side" | "both" | "apart">(b.mode === "solo" ? "apart" : "ask");
  const [left, setLeft] = useState<Slot>("A");
  const me = srv.me;
  useEffect(() => bus.on((m) => { if (m.t === "place") { if (!m.same) setMode("apart"); else if (m.left) { setLeft(m.left); setMode("both"); } else setMode("side"); } }), [bus]);
  const choose = (same: boolean) => { b.send({ t: "place", same }); setMode(same ? "side" : "apart"); };
  const pick = (l: Slot) => { b.send({ t: "place", same: true, left: l }); setLeft(l); setMode("both"); };

  if (mode === "ask") return (
    <div className="half stage"><div className="panel in"><h2 className="display">Are you in the same place?</h2>
      <div className="row"><button className="btn light" onClick={() => choose(true)}>Yes</button><button className="btn light" onClick={() => choose(false)}>No</button></div></div></div>
  );
  if (mode === "side") return (
    <div className="half stage"><div className="panel in"><h2 className="display">Put your phones next to each other</h2>
      {me === "A" ? <><p>Which side is yours?</p><div className="row"><button className="btn light" onClick={() => pick("A")}>Left</button><button className="btn light" onClick={() => pick("B")}>Right</button></div></>
        : <p>{srv.names.A} is choosing a side.</p>}</div></div>
  );
  if (mode === "both") return <Halves b={b} leftSide={left === me} onEnd={onEnd} />;
  return <Hold b={b} srv={srv} bus={bus} onEnd={onEnd} />;
}

/** One door across two screens. Both draw from the same clock, so a light leaves one and enters the other. */
function Halves({ b, leftSide, onEnd }: { b: Backend; leftSide: boolean; onEnd: () => void }) {
  const a = useRef<HTMLDivElement>(null), z = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const t = (b.now() % 1e7) / 1000;
      [a, z].forEach((r, i) => {
        // -1..1 spans both screens; 0 is where the phones touch
        const u = Math.sin(t * 0.8 + i * Math.PI) * 0.8, x = leftSide ? (u + 1) * 100 : u * 100;
        if (r.current) { r.current.style.left = `${x}%`; r.current.style.top = `${50 + Math.sin(t * 1.6 + i) * 9}%`; }
      });
    };
    raf = requestAnimationFrame(frame); return () => cancelAnimationFrame(raf);
  }, [b, leftSide]);
  return (
    <div className="half stage"><div className="door" style={leftSide ? { right: 0 } : { left: 0 }} />
      <div ref={a} className="orb" style={{ ["--c" as string]: COBALT }} /><div ref={z} className="orb" style={{ ["--c" as string]: CORAL }} />
      <div className="foot"><button className="btn light" onClick={onEnd}>Back to our door</button></div></div>
  );
}

function Hold({ b, srv, bus, onEnd }: { b: Backend; srv: State; bus: Bus; onEnd: () => void }) {
  const [mine, setMine] = useState(false), [theirs, setTheirs] = useState(false), [done, setDone] = useState(false);
  const el = useRef<HTMLButtonElement>(null), them = other(srv.me);
  useEffect(() => bus.on((m) => { if (m.t === "hold") setTheirs(m.on); }), [bus]);
  useEffect(() => {
    if (done) return;
    let raf = 0, last = performance.now(), w = Number(el.current?.style.getPropertyValue("--w") || 0);
    const frame = (t: number) => {
      const dt = (t - last) / 1000; last = t; w = Math.min(1, Math.max(0, w + (mine && theirs ? dt / 3 : -dt)));
      el.current?.style.setProperty("--w", w.toFixed(3));
      if (w >= 1) { setDone(true); sound.chord(6); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame); return () => cancelAnimationFrame(raf);
  }, [mine, theirs, done]);
  const press = (on: boolean) => { if (on !== mine) { setMine(on); b.send({ t: "hold", on }); } };
  return (
    <>
      <button ref={el} className="solid" style={{ ["--c" as string]: col(them), ["--w" as string]: done ? 1 : 0 }} onContextMenu={(e) => e.preventDefault()}
        onPointerDown={() => press(true)} onPointerUp={() => press(false)} onPointerCancel={() => press(false)} onPointerLeave={() => press(false)}
        onKeyDown={(e) => { if (e.key === " " && !e.repeat) press(true); }} onKeyUp={(e) => { if (e.key === " ") press(false); }}>
        <span className="line" style={{ display: "block", margin: "0 auto" }}>{done ? "There you are." : mine && !theirs ? `Waiting for ${srv.names[them]}` : `This is ${srv.names[them]}'s light. Hold it together for three seconds.`}</span>
      </button>
      <div className="foot" style={{ zIndex: 6 }}><button className="btn" onClick={onEnd}>Back to our door</button></div>
    </>
  );
}

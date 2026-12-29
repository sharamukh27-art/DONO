"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { hasServer, LiveBackend, LocalBackend, SoloBackend, type Backend } from "@/lib/backend";
import { live, resetLive } from "@/lib/live";
import Experience from "./Experience";

const Scene = dynamic(() => import("./Scene"), { ssr: false });
type View = { k: "loading" } | { k: "name" } | { k: "message"; title: string; body: string } | { k: "in"; b: Backend };

export default function Enter() {
  const [view, setView] = useState<View>({ k: "loading" });
  const [name, setName] = useState("");
  const [hash, setHash] = useState("");
  const once = useRef(false);

  const open = useCallback(async (h: string, n: string) => {
    try {
      if (h === "solo") {
        const b = SoloBackend.resume();
        return setView(b ? { k: "in", b } : { k: "message", title: "This room is closed", body: "Start a new one from the first door." });
      }
      if (!n) return setView({ k: "name" });
      const b = h.startsWith("local-") ? await LocalBackend.open(h.slice(6), n) : hasServer ? await LiveBackend.open(h, n) : "gone";
      if (b === "full") return setView({ k: "message", title: "Two is enough", body: "Two people are already behind this door. You can make one of your own." });
      if (b === "gone") return setView({ k: "message", title: "This door is gone", body: "The link has expired, or the room was deleted." });
      sessionStorage.setItem(`dono:name:${h}`, n);
      setView({ k: "in", b });
    } catch {
      setView({ k: "message", title: "The door is stuck", body: "Check your connection, then reload this page." });
    }
  }, []);
  useEffect(() => {
    if (once.current) return; // joining twice would take both places
    once.current = true;
    resetLive(); live.hideLights = true; live.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const h = location.hash.slice(1);
    setHash(h);
    void open(h, sessionStorage.getItem(`dono:name:${h}`) ?? "");
  }, [open]);
  useEffect(() => { if (view.k === "in") { const b = view.b; return () => b.close(); } }, [view]);

  return (
    <>
      <Scene />
      {view.k === "in" ? <Experience backend={view.b} hash={hash} /> : (
        <main className="stage">
          {view.k === "name" && (
            <form className="panel in" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { setView({ k: "loading" }); void open(hash, name.trim()); } }}>
              <h1 className="display">Someone is waiting for you</h1>
              <input className="field" style={{ ["--me" as string]: "var(--coral)" }} aria-label="Your first name" placeholder="Your first name" maxLength={24} autoFocus autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn" disabled={!name.trim()}>Go to the door</button>
            </form>
          )}
          {view.k === "message" && (
            <div className="panel in"><h1 className="display">{view.title}</h1><p>{view.body}</p>
              <a className="btn" style={{ display: "grid", placeItems: "center" }} href="/">Go to the first door</a></div>
          )}
          {view.k === "loading" && <div className="foot"><p className="line" role="status">Finding your door…</p></div>}
        </main>
      )}
    </>
  );
}

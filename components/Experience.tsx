"use client";
import gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Backend } from "@/lib/backend";
import { live, lightOf } from "@/lib/live";
import { decode, encode, flinch, KNOCK_END, KNOCK_MS, Recorder, SAMPLE_MS, type Sample } from "@/lib/loop";
import { other, type Msg, type Slot, type State } from "@/lib/schema";
import { sound } from "@/lib/sound";
import { COBALT, CORAL, inkOf, isDoor, roomOf, wallOf } from "@/lib/steps";
import Finale from "./Finale";
import Rooms from "./Rooms";
import Sequence from "./Sequence";
import { useScroll } from "./useScroll";

gsap.ticker.lagSmoothing(0); // follow real time even on slow phones, so both people arrive together

export const colour = (s: Slot) => (s === "A" ? COBALT : CORAL);
export type Bus = { on: (f: (m: Msg) => void) => () => void };

export default function Experience({ backend: b, hash }: { backend: Backend; hash: string }) {
  const [srv, setSrv] = useState<State | null>(null);
  const [shown, setShown] = useState(-1);
  const [here, setHere] = useState(false);
  const [everHere, setEverHere] = useState(false);
  const [muted, setMuted] = useState(true);
  const [closed, setClosed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [offline, setOffline] = useState(false);
  const [hint, setHint] = useState("");
  const [caption, setCaption] = useState("");
  const [ripples, setRipples] = useState<number[]>([]);
  const flash = useRef<HTMLDivElement>(null), fade = useRef<HTMLDivElement>(null), head = useRef<HTMLElement>(null);
  const shownRef = useRef(-1), srvRef = useRef<State | null>(null), walking = useRef(false), rec = useRef<Recorder | null>(null);
  const listeners = useRef(new Set<(m: Msg) => void>());
  const bus = useMemo<Bus>(() => ({ on: (f) => { listeners.current.add(f); return () => { listeners.current.delete(f); }; } }), []);

  const show = useCallback((step: number) => {
    shownRef.current = step; setShown(step);
    const w = wallOf(step);
    if (live.wall !== w) sound.room(w);
    Object.assign(live, { wall: w, landing: false, land: 1, mine: 0, theirs: 0, theirsTo: 0, door: 0, doorV: 0, through: 0, flash: 0, strain: 0, sync: 0, hideLights: step >= 12 });
  }, []);

  /** The exact same knock, wherever it is heard. */
  const knock = useCallback((vol = 1, onLast?: () => void) => {
    sound.knock(vol);
    KNOCK_MS.forEach((ms, i) => setTimeout(() => {
      live.knockAt = performance.now();
      setRipples((r) => [...r.slice(-5), performance.now()]);
      if (i === 2) onLast?.();
    }, ms));
    setCaption(vol < 0.5 ? "a faint knock" : "knock, knock… knock");
    setTimeout(() => setCaption(""), KNOCK_END + 1800);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await b.state();
      srvRef.current = s; setSrv(s); setOffline(false); live.slot = s.me;
    } catch (e) {
      if (/not_in_session/.test(String(e))) setClosed(true); else setOffline(true);
    }
  }, [b]);

  useEffect(() => {
    let queued = false;
    b.onMsg = (m) => {
      if (m.t === "p") { live.theirsTo = m.p; live.themTo.x = m.x; live.themTo.y = m.y; }
      else if (m.t === "sync") { if (!queued) { queued = true; queueMicrotask(() => { queued = false; void refresh(); }); } }
      listeners.current.forEach((f) => f(m));
    };
    b.onPresence = (on) => { live.present = on; setHere(on); if (on) { setEverHere(true); void refresh(); b.send({ t: "hello" }); } };
    if (b.here) b.onPresence(true);
    void refresh();
    const poll = setInterval(() => { void refresh(); b.send({ t: "p", p: live.mine, x: live.me.x, y: live.me.y }); }, b.mode === "live" ? 5000 : 1000);
    addEventListener("online", refresh);
    return () => { clearInterval(poll); removeEventListener("online", refresh); };
  }, [b, refresh]);

  // Follow the server. Leaving a door is a walk, everything else is a cut.
  const step = srv?.step ?? -1;
  useEffect(() => {
    if (step < 0 || walking.current) return;
    const from = shownRef.current;
    if (from === step) return;
    if (from < 0 || !isDoor(from) || step !== from + 1) return show(step);
    walking.current = true;
    setHint(""); sound.chord(wallOf(from)); navigator.vibrate?.([20, 40, 60]);
    live.mine = 1;
    const done = () => { walking.current = false; show(step); void refresh(); };
    if (live.calm) gsap.timeline({ onComplete: done }).to(fade.current, { opacity: 1, duration: 0.5 }).add(() => { live.through = 1; }).to(fade.current, { opacity: 0, duration: 0.5, delay: 0.1 });
    else gsap.to(live, { through: 1, duration: from === 11 ? 4.6 : 3.6, ease: "none", onComplete: done });
  }, [step, shown, show, refresh]);

  const push = useCallback((d: number) => { if (!walking.current && live.present) live.mine = Math.min(1, Math.max(0, live.mine + d)); }, []);
  useScroll(isDoor(shown), push);

  // Your light follows your finger or pointer.
  useEffect(() => {
    const move = (e: PointerEvent) => { live.me.x = (e.clientX / innerWidth) * 2 - 1; live.me.y = (e.clientY / innerHeight) * 2 - 1; };
    live.me.x = b.mode === "solo" || srvRef.current?.me === "A" ? -0.4 : 0.4;
    addEventListener("pointermove", move, { passive: true }); addEventListener("pointerdown", move, { passive: true });
    return () => { removeEventListener("pointermove", move); removeEventListener("pointerdown", move); };
  }, [b]);

  // One loop for springs, sending, recording and hints.
  useEffect(() => {
    let raf = 0, last = performance.now(), sent = 0, sampled = 0, asked = 0, was = "", savedAt = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const s = shownRef.current, door = isDoor(s);
      live.theirs += (live.theirsTo - live.theirs) * Math.min(1, dt * 12);
      if (live.theirsTo === 1 && live.theirs > 0.995) live.theirs = 1;
      live.them.x += (live.themTo.x - live.them.x) * Math.min(1, dt * 9);
      live.them.y += (live.themTo.y - live.them.y) * Math.min(1, dt * 9);

      if (door && !walking.current) {
        const goal = Math.min(live.mine, live.theirs), diff = live.mine - live.theirs;
        live.doorV += ((goal - live.door) * 90 - live.doorV * 17) * dt; // critically damped-ish spring
        live.door = Math.min(1, Math.max(0, live.door + live.doorV * dt));
        const strain = Math.min(1, Math.max(0, (Math.abs(diff) - 0.12) * 3));
        live.strain += (strain - live.strain) * Math.min(1, dt * 6);
        const together = goal > 0.03 && Math.abs(diff) < 0.12 ? goal : 0;
        live.sync += (together - live.sync) * Math.min(1, dt * 2.5);
        const h = !live.present ? "" : diff > 0.12 ? "wait" : diff < -0.12 ? "behind" : goal > 0.08 ? "together" : "";
        setHint(h);
        if (live.mine >= 1 && live.theirsTo >= 1 && now - asked > 1500) { asked = now; void b.ready(s).catch(() => {}); }
      }
      live.rest += ((roomOf(s) ? 1 : 0) - live.rest) * Math.min(1, dt * 3);
      if (head.current) head.current.style.opacity = String(walking.current ? 1 - Math.min(1, live.through * 8) : 1);
      sound.frame();

      const f = flinch(now - live.flinchAt);
      if (now - sent > 66) {
        const me = { t: "p" as const, p: Math.round(live.mine * 1000) / 1000, x: Math.round(live.me.x * 100) / 100, y: Math.round(live.me.y * 100) / 100 };
        const k = JSON.stringify(me);
        if (k !== was || now - sent > 1000) { b.send(me); was = k; sent = now; }
      }
      const r = rec.current;
      if (r && (s === 0 || s === 1) && now - sampled >= SAMPLE_MS) {
        sampled = now;
        const a = lightOf("A"), z = lightOf("B"), mineA = live.slot === "A";
        r.add([(a.x - f) * 100, (a.y - f) * 100, (z.x + f) * 100, (z.y - f) * 100, (mineA ? live.mine : live.theirs) * 100, (mineA ? live.theirs : live.mine) * 100] as Sample);
        if (now - savedAt > 1000) { savedAt = now; try { sessionStorage.setItem(`dono:rec:${hash}`, JSON.stringify(encode(r.samples, r.k))); } catch { /* storage full */ } }
      }
      if (flash.current) flash.current.style.opacity = String(live.flash);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [b, hash]);

  // Save the recording once, as the first door opens.
  useEffect(() => {
    if (step === 2 && rec.current?.samples.length) { const r = rec.current; rec.current = null; void b.saveMotion(encode(r.samples, r.k)).catch(() => {}); }
  }, [step, b]);
  useEffect(() => {
    if ((shown === 0 || shown === 1) && here && !rec.current) {
      const r = (rec.current = new Recorder()), old = sessionStorage.getItem(`dono:rec:${hash}`);
      if (old) try { const m = JSON.parse(old); r.samples = decode(m); r.k = m.k; } catch { /* start over */ }
    }
  }, [shown, here, hash]);

  // Rooms 2 and 4: something knocks, very faintly, once.
  useEffect(() => {
    if (shown !== 4 && shown !== 8) return;
    const t = setTimeout(() => knock(0.16), 6000);
    return () => clearTimeout(t);
  }, [shown, knock]);

  const toggle = () => { sound.set(muted); setMuted(!muted); };
  const remove = async () => {
    try { await b.remove(); setClosed(true); } catch { setOffline(true); }
  };

  if (closed) return (
    <main className="stage"><div className="panel in"><h1 className="display">This room is closed</h1><p>It was deleted, or its week ran out.</p>
      <a className="btn" style={{ display: "grid", placeItems: "center" }} href="/">Go to the first door</a></div></main>
  );
  if (!srv || shown < 0) return <main className="stage"><div className="foot"><p className="line" role="status">{offline ? "No connection. Trying again…" : "Finding your door…"}</p></div></main>;

  const me = srv.me, them = other(me), theirName = srv.names[them];
  return (
    <main className="stage" style={{ ["--fg" as string]: inkOf(live.wall), ["--me" as string]: colour(me) }}>
      <Sequence wall={wallOf(shown)} />
      <div ref={flash} className="flash" /><div ref={fade} className="fade" />
      {ripples.map((r) => <span key={r} className="ripple" aria-hidden />)}

      {shown === 0 && <Lobby b={b} srv={srv} here={here} hash={hash} knock={knock} onKnocked={() => { rec.current?.markKnock(); live.flinchAt = performance.now(); }} />}
      {isDoor(shown) && (
        <div className="foot" aria-live="polite">
          {!here ? <p className="line">{everHere ? "They stepped away" : `Waiting for ${theirName ?? "them"}`}</p>
            : hint === "wait" ? <p className="line">Wait for {theirName}</p>
            : hint === "behind" ? <p className="line">{theirName} is ahead. Keep up</p>
            : hint === "together" ? <p className="line">Together</p>
            : shown === 11 ? null : step === shown ? <p className="line">Scroll together</p> : null}
        </div>
      )}
      {roomOf(shown) > 0 && <Rooms key={shown} b={b} srv={srv} room={roomOf(shown)} bus={bus} />}
      {shown >= 12 && <Finale b={b} srv={srv} shown={shown} bus={bus} knock={knock} fade={fade} />}

      <header ref={head} className="corner">
        <div className="who">
          {(["A", "B"] as const).map((s) => srv.names[s] && (
            <span key={s} data-away={s !== me && !here} style={{ ["--c" as string]: colour(s) }}><i />{srv.names[s]}{s === me ? " (you)" : b.mode === "solo" ? " (simulated)" : here ? "" : " (away)"}</span>
          ))}
        </div>
        <nav>
          <button className="quiet" onClick={toggle} aria-pressed={!muted}>{muted ? "Sound on" : "Mute"}</button>
          <button className="quiet" onClick={() => setAsking(true)}>Delete our room</button>
        </nav>
      </header>
      {asking && (
        <div className="half" role="alertdialog" aria-modal="true" aria-label="Delete our room" style={{ background: "#1a1410", color: "#fbf4e8", pointerEvents: "auto" }}>
          <div className="panel"><h2 className="display">Delete our room?</h2><p>Your answers, voice notes and lights are erased for both of you. This can&apos;t be undone.</p>
            <div className="row"><button className="btn light" onClick={() => { setAsking(false); void remove(); }}>Delete it</button><button className="btn light" autoFocus onClick={() => setAsking(false)}>Keep it</button></div></div>
        </div>
      )}
      {offline && <p className="caption" role="status">No connection. Trying again…</p>}
      {caption && !offline && <p className="caption" role="status">{caption}</p>}
    </main>
  );
}

function Lobby({ b, srv, here, hash, knock, onKnocked }: { b: Backend; srv: State; here: boolean; hash: string; knock: (v?: number, last?: () => void) => void; onKnocked: () => void }) {
  const [asked, setAsked] = useState(Boolean(srv.words?.A || srv.words?.B));
  const [word, setWord] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState("");
  const heard = useRef(false), link = typeof location === "undefined" ? "" : `${location.origin}/r#${hash}`;
  const mine = srv.words?.[srv.me], both = Boolean(srv.words?.A && srv.words?.B);
  const invite = b.mode !== "solo" && srv.me === "A" && !srv.names.B;

  useEffect(() => { if (invite) void import("qrcode").then((q) => q.toDataURL(link, { margin: 1, width: 320, color: { dark: "#1a1410", light: "#fbf4e8" } })).then(setQr); }, [invite, link]);
  // Both are here: two lights appear under the door, then something knocks from inside.
  useEffect(() => {
    if (!here || heard.current) return;
    heard.current = true;
    const lights = { o: 2.2 };
    const glow = gsap.to(lights, { o: 0.42, duration: 2.2, delay: 1.2, ease: "power2.out", onUpdate: () => { live.under = [-lights.o, 0, lights.o, 0]; } });
    const k = setTimeout(() => knock(1, onKnocked), 3600), a = setTimeout(() => setAsked(true), 3600 + KNOCK_END + 1500);
    return () => { glow.kill(); clearTimeout(k); clearTimeout(a); heard.current = false; };
  }, [here, knock]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { live.under = null; }, []);
  useEffect(() => {
    if (!both) return;
    live.flinchAt = performance.now();
    const t = setTimeout(() => void b.ready(0).catch(() => {}), 1600), again = setInterval(() => void b.ready(0).catch(() => {}), 4000);
    return () => { clearTimeout(t); clearInterval(again); };
  }, [both, b]);

  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError("Copying is blocked here. Press and hold the link instead."); } };
  const share = () => void navigator.share({ title: "DONO", text: "This door needs two people. Open it with me.", url: link }).catch(() => {});
  if (invite) return (
    <div className="panel in">
      <h1 className="display">Bring someone</h1>
      <p>Send this link to one person. It works for a week, and only two people fit.</p>
      {qr && b.mode === "live" && <img src={qr} alt="QR code for your private link" width={170} height={170} />}
      <input className="field" readOnly value={link} aria-label="Your private link" onFocus={(e) => e.target.select()} />
      {b.mode === "local" && <p>Open it in a second window of this browser.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button className="btn" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
        {typeof navigator !== "undefined" && "share" in navigator && <button className="btn light" onClick={share}>Share</button>}</div>
    </div>
  );
  if (!here) return <div className="foot"><p className="line">{srv.names[other(srv.me)] ? `Waiting for ${srv.names[other(srv.me)]}` : "Your light is at the door"}</p></div>;
  if (!asked) return null;
  return (
    <div className="foot in">
      <p className="line">Someone is already inside. Say one word to them.</p>
      {mine ? <p>{both ? "They heard you." : `You said “${mine}”. Waiting for ${srv.names[other(srv.me)]}.`}</p> : (
        <form className="row" onSubmit={async (e) => { e.preventDefault(); try { await b.setWord(word); } catch { setError("That didn't go through. Try again."); } }}>
          <input className="field" style={{ width: 210 }} aria-label="One word" maxLength={20} autoComplete="off" value={word} onChange={(e) => setWord(e.target.value.replace(/\s/g, ""))} />
          <button className="btn" disabled={!word}>Say it</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

"use client";
import gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { preview, type Backend } from "@/lib/backend";
import { live } from "@/lib/live";
import { at, authored, decode, design, SAMPLE_MS } from "@/lib/loop";
import { other, type Motion, type State } from "@/lib/schema";
import { sound } from "@/lib/sound";
import { COBALT, CORAL } from "@/lib/steps";
import type { Bus } from "./Experience";
import KeepsakeArt from "./KeepsakeArt";
import Together from "./Together";

type P = { b: Backend; srv: State; shown: number; bus: Bus; knock: (v?: number, last?: () => void) => void; fade: React.RefObject<HTMLDivElement | null> };

/** The back of the first door. Your own lights are waiting on the other side. */
export default function Finale({ b, srv, shown, bus, knock, fade }: P) {
  const raw = JSON.stringify(srv.motion ?? null); // state is refetched often; only react if it really changed
  const motion = useMemo<Motion>(() => JSON.parse(raw) ?? authored(), [raw]);
  const [stage, setStage] = useState<"arrive" | "words" | "silence" | "knock" | "said" | "ring" | "keep">("arrive");
  const [tapped, setTapped] = useState(false);
  const them = srv.names[other(srv.me)];
  const ready = useCallback(() => void b.ready(12).catch(() => {}), [b]);

  // Replay the lights. Before the knock they arrive and wait; after it they do exactly what they did.
  const from = useRef<{ t: number; ms: number } | null>(null);
  useEffect(() => {
    const s = decode(motion), hold = motion.k * SAMPLE_MS, begin = performance.now();
    // Start late enough that arriving never takes more than six seconds.
    const start = Math.max(0, hold - 6000);
    if (!s.length) return;
    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const ms = from.current ? from.current.ms + now - from.current.t : Math.min(hold, start + now - begin);
      const v = at(s, ms), near = shown === 13 ? 1 : Math.min(1, (now - begin) / 2500), far = (1 - near) ** 2 * 1.6;
      live.under = [v[0] / 100 - far, v[1] / 100, v[2] / 100 + far, v[3] / 100]; // same positions, seen as they were
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); live.under = null; };
  }, [motion, shown]);

  useEffect(() => {
    if (shown !== 12) return;
    const t = [setTimeout(() => setStage("words"), 4200), setTimeout(() => setStage("silence"), 9200), setTimeout(() => setStage("knock"), 12200)];
    return () => t.forEach(clearTimeout);
  }, [shown]);
  useEffect(() => bus.on((m) => { if (m.t === "tap") { live.knockAt = performance.now(); sound.thump(0, 0.4); } }), [bus]);
  const tap = () => { live.knockAt = performance.now(); sound.thump(0, 0.4); navigator.vibrate?.(18); b.send({ t: "tap" }); setTapped(true); ready(); };
  useEffect(() => { if (!tapped || shown !== 12) return; const t = setInterval(ready, 3000); return () => clearInterval(t); }, [tapped, shown, ready]);

  // Both have knocked. Now it sounds, in the rhythm they heard at the very beginning.
  useEffect(() => {
    if (shown !== 13) return;
    setStage("arrive");
    const tl = gsap.timeline(), calm = live.calm;
    tl.add(() => knock(1, () => { from.current = { t: performance.now(), ms: motion.k * SAMPLE_MS }; }), 0.9)
      .add(() => setStage("said"), 4.4)
      .add(() => setStage("ring"), 9.2);
    if (calm) tl.to(fade.current, { opacity: 1, duration: 0.8 }, 9.2);
    else tl.to(live, { lift: 1, duration: 3, ease: "power2.in" }, 9.2).to(fade.current, { opacity: 1, duration: 0.8 }, 11.4);
    tl.add(() => { live.lift = 0; live.ring = 0.001; sound.chord(1); }).to(fade.current, { opacity: 0, duration: 1 })
      .to(live, { ring: 1, duration: calm ? 0.1 : 6, ease: "power1.out" }, "<").to(live, { shrink: calm ? 0 : 1, duration: 1.4, ease: "power3.in" }, calm ? "+=4" : ">")
      .add(() => setStage("keep"));
    return () => { tl.kill(); live.ring = live.shrink = live.lift = 0; if (fade.current) fade.current.style.opacity = "0"; };
  }, [shown, motion, knock, fade]);

  const words = srv.words;
  if (stage === "keep") return <Keepsake b={b} srv={srv} bus={bus} plan={design(motion)} real={!!srv.motion} />;
  return (
    <>
      {(stage === "words" || stage === "silence" || stage === "knock") && shown === 12 && words && (
        <div className="words display"><span style={{ ["--c" as string]: COBALT }}>{words.A}</span><span style={{ ["--c" as string]: CORAL }}>{words.B}</span></div>
      )}
      {stage === "knock" && shown === 12 && (
        <><button className="knockpad" aria-label="Knock" onClick={tap} />
          <div className="foot"><p className="line display" style={{ fontSize: "clamp(70px, 13vh, 120px)" }}>Knock</p>{tapped && <p role="status">Waiting for {them} to knock too</p>}</div></>
      )}
      {stage === "said" && <div className="foot in"><p className="line display" style={{ fontSize: "clamp(56px, 11vh, 108px)", maxWidth: "none" }}>It was always you two.</p></div>}
    </>
  );
}

function Keepsake({ b, srv, bus, plan, real }: { b: Backend; srv: State; bus: Bus; plan: ReturnType<typeof design>; real: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [withWords, setWith] = useState(true), [error, setError] = useState(""), [copied, setCopied] = useState(false), [touch, setTouch] = useState(false);
  const k = srv.keepsake, me = srv.me, them = srv.names[other(me)], live2 = b.mode === "live";
  const words = useMemo(() => (withWords && srv.words?.A && srv.words?.B ? [srv.words.A, srv.words.B] : null), [withWords, srv.words]);
  const design = useMemo(() => plan, [JSON.stringify(plan)]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = () => canvas.current?.toBlob((blob) => { if (!blob) return; const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "our-door.png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
  const approve = () => b.approve(design, withWords).catch(() => setError("That didn't go through. Try again."));
  const copy = async () => { try { await navigator.clipboard.writeText(`${location.origin}/k/${k!.slug}`); setCopied(true); } catch { setError("Copying is blocked in this browser."); } };
  if (touch) return <Together b={b} srv={srv} bus={bus} onEnd={() => setTouch(false)} />;
  return (
    <div className="panel in" style={{ background: "#262e6e", color: "#fbf4e8" }}>
      <KeepsakeArt canvas={canvas} design={design} words={words} />
      <p>{real ? "This door is drawn from how the two of you moved. Nobody else's looks like it." : "A door to keep."}{preview && " Take a screenshot to keep it."}</p>
      <label style={{ display: "flex", gap: 10, alignItems: "center", minHeight: 44 }}><input type="checkbox" checked={withWords} onChange={(e) => setWith(e.target.checked)} style={{ width: 20, height: 20 }} />Include your two words</label>
      <div className="row">
        {!preview && <button className="btn light" onClick={save}>Save the picture</button>}
        <button className="btn" onClick={() => setTouch(true)}>One last thing</button>
        {live2 && !(k?.A && k?.B) && <button className="btn" disabled={k?.[me]} onClick={approve}>{k?.[me] ? `Waiting for ${them}` : k?.[other(me)] ? `${them} wants to share it. Agree` : "Make a public link"}</button>}
        {live2 && k?.A && k?.B && <button className="btn" onClick={copy}>{copied ? "Copied" : "Copy public link"}</button>}
      </div>
      {live2 && !(k?.A && k?.B) && <p style={{ fontSize: 15 }}>A public link only works if you both agree. Your words appear only if you both tick the box.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

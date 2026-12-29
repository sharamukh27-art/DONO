"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { preview, type Backend } from "@/lib/backend";
import { other, type Answer, type Pair, type Slot, type Star, type State } from "@/lib/schema";
import { sound } from "@/lib/sound";
import { COBALT, CORAL } from "@/lib/steps";
import type { Bus } from "./Experience";

const col = (s: Slot) => (s === "A" ? COBALT : CORAL);
const css = (s: Slot) => ({ ["--c" as string]: col(s) });
type P = { b: Backend; srv: State; room: number; bus: Bus };

export default function Rooms({ b, srv, room, bus }: P) {
  const [pair, setPair] = useState<Pair<Answer> | null>(null);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const me = srv.me, them = srv.names[other(me)] ?? "them";
  const done = sent || srv.submitted.includes(me), both = srv.submitted.length === 2 || srv.step > room * 2;
  const iAmReady = srv.ready.includes(me);

  useEffect(() => {
    if (!both || pair) return;
    let stop = false;
    const get = () => b.answers(room).then((a) => { if (!stop && a) setPair(a); }).catch(() => {});
    void get(); const t = setInterval(get, 1500);
    return () => { stop = true; clearInterval(t); };
  }, [both, pair, b, room]);

  const submit = useCallback(async (a: Answer, audio?: Blob) => {
    setError(""); setSent(true);
    try { await b.submit(room, a, audio); } catch { setSent(false); setError("That didn't go through. Try again."); }
  }, [b, room]);

  const names = (s: Slot) => (s === me ? "You" : srv.names[s]);
  return (
    <div className="panel in">
      {pair ? <Reveal {...{ b, pair, room, me, names }} /> : done ? (
        <><h2 className="display">{room === 2 ? "Now the other half" : "Listen"}</h2><p className="line" role="status">Waiting for {them}</p></>
      ) : room === 1 ? <Write q="What sound feels like home?" note={`${them} is answering too. You'll see both at the same moment.`} max={80} go="Answer" submit={submit} />
        : room === 2 ? <Draw me={me} submit={submit} />
        : room === 3 ? <Echo submit={submit} them={them} />
        : room === 4 ? <Sky b={b} me={me} bus={bus} them={them} submit={submit} />
        : <Write q="One line you never sent" note={`To anyone. ${them} sees it only after writing one too.`} max={200} long go="Leave it here" submit={submit} />}
      {error && <p className="error" role="alert">{error}</p>}
      {pair && (iAmReady ? <p className="line" role="status">Waiting for {them}</p>
        : <button className="btn light" onClick={() => b.ready(room * 2).catch(() => setError("That didn't go through. Try again."))}>Go to the next door</button>)}
    </div>
  );
}

function Write({ q, note, max, long, go, submit }: { q: string; note: string; max: number; long?: boolean; go: string; submit: (a: Answer) => void }) {
  const [v, setV] = useState("");
  const p = { className: "field", maxLength: max, value: v, "aria-label": q, autoComplete: "off", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV(e.target.value) };
  return (
    <form style={{ display: "contents" }} onSubmit={(e) => { e.preventDefault(); if (v.trim()) submit({ text: v.trim() }); }}>
      <h2 className="display">{q}</h2><p>{note}</p>
      {long ? <textarea {...p} /> : <input {...p} />}
      <button className="btn light" disabled={!v.trim()}>{go}</button>
    </form>
  );
}

// room 2 ---------------------------------------------------------------------------
type Stroke = [number, number][];
function ink(g: CanvasRenderingContext2D, strokes: Stroke[], size: number) {
  g.strokeStyle = "#1a1410"; g.lineWidth = size / 62; g.lineCap = g.lineJoin = "round";
  for (const s of strokes) { g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(x * size, y * size) : g.moveTo(x * size, y * size))); if (s.length === 1) g.lineTo(s[0][0] * size + 0.1, s[0][1] * size); g.stroke(); }
}
function Draw({ me, submit }: { me: Slot; submit: (a: Answer) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), strokes = useRef<Stroke[]>([]), down = useRef(false);
  const [n, setN] = useState(0);
  const top = me === "A";
  const paint = useCallback(() => {
    const c = ref.current!, g = c.getContext("2d")!, s = c.width;
    g.fillStyle = "#fbf4e8"; g.fillRect(0, 0, s, s);
    g.fillStyle = "rgba(26,20,16,.14)"; g.fillRect(0, top ? s / 2 : 0, s, s / 2);
    g.fillStyle = col(me); for (const x of [0.26, 0.74]) g.fillRect(x * s - 3, s / 2 - 16, 6, 32); // where the halves must meet
    ink(g, strokes.current, s);
  }, [me, top]);
  useEffect(paint, [paint]);
  const add = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect(), c = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)) * 1000) / 1000;
    const s = strokes.current.at(-1); if (!s || s.length >= 400) return;
    s.push([c((e.clientX - r.left) / r.width, 0, 1), c((e.clientY - r.top) / r.height, top ? 0 : 0.5, top ? 0.5 : 1)]); paint();
  };
  return (
    <>
      <h2 className="display">{top ? "Draw its head" : "Draw its legs"}</h2>
      <p>You only get the {top ? "top" : "bottom"} half of a creature. Join it to the two marks.</p>
      <canvas ref={ref} className="pad sheet" width={880} height={880} aria-label={`Drawing area for the ${top ? "top" : "bottom"} half`}
        onPointerDown={(e) => { if (strokes.current.length >= 60) return; e.currentTarget.setPointerCapture(e.pointerId); down.current = true; strokes.current.push([]); add(e); setN(strokes.current.length); }}
        onPointerMove={(e) => down.current && add(e)} onPointerUp={() => (down.current = false)} onPointerCancel={() => (down.current = false)} />
      <div className="row">
        <button className="btn light" disabled={!n} onClick={() => submit({ strokes: strokes.current })}>It&apos;s done</button>
        <button className="btn" disabled={!n} onClick={() => { strokes.current.pop(); setN(strokes.current.length); paint(); }}>Undo</button>
      </div>
    </>
  );
}
function Creature({ pair }: { pair: Pair<Answer> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext("2d")!; let raf = 0; const t0 = performance.now(), quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = (t: number) => { // the halves slide together and meet in the middle
      const p = quick ? 1 : Math.min(1, (t - t0) / 1100), off = (1 - p) ** 3 * 440;
      g.fillStyle = "#fbf4e8"; g.fillRect(0, 0, 880, 880);
      for (const [s, d] of [["A", -off], ["B", off]] as const) { g.save(); g.translate(d, 0); ink(g, pair[s].strokes ?? [], 880); g.restore(); }
      if (p < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame); return () => cancelAnimationFrame(raf);
  }, [pair]);
  return <canvas ref={ref} className="pad sheet" style={{ cursor: "default" }} width={880} height={880} role="img" aria-label="The creature you drew together" />;
}

// room 3 ---------------------------------------------------------------------------
async function peaksOf(blob: Blob) {
  const c = new AudioContext(), d = (await c.decodeAudioData(await blob.arrayBuffer())).getChannelData(0); void c.close();
  const n = 48, raw = Array.from({ length: n }, (_, i) => { let m = 0; for (let j = Math.floor((i * d.length) / n); j < ((i + 1) * d.length) / n; j += 8) m = Math.max(m, Math.abs(d[j])); return m; });
  const top = Math.max(0.01, ...raw); return raw.map((v) => Math.round((v / top) * 1000) / 1000);
}
function Echo({ submit, them }: { submit: (a: Answer, b?: Blob) => void; them: string }) {
  const [state, setState] = useState<"idle" | "rec" | "have" | "text">(preview ? "text" : "idle");
  const [note, setNote] = useState(""), [text, setText] = useState("");
  const rec = useRef<MediaRecorder | null>(null), got = useRef<{ blob: Blob; peaks: number[]; url: string } | null>(null);
  useEffect(() => () => { if (rec.current?.state === "recording") rec.current.stop(); rec.current?.stream.getTracks().forEach((t) => t.stop()); if (got.current) URL.revokeObjectURL(got.current.url); }, []);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = (rec.current = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 48000 })), bits: Blob[] = [];
      r.ondataavailable = (e) => bits.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        try { const blob = new Blob(bits, { type: r.mimeType.split(";")[0] }); got.current = { blob, peaks: await peaksOf(blob), url: URL.createObjectURL(blob) }; setState("have"); }
        catch { setNote("That recording didn't work. Try again, or write instead."); setState("idle"); }
      };
      r.start(); setState("rec"); setNote(""); setTimeout(() => r.state === "recording" && r.stop(), 10000);
    } catch { setNote("The microphone is blocked. You can write something instead."); setState("text"); }
  };
  return (
    <>
      <h2 className="display">Leave an echo</h2>
      <p>{preview ? `Write a sound you remember. ${them} gets it as a shape.` : `Ten seconds, or less. A hum, a word, the room you're in. ${them} gets it as something they can play.`}</p>
      {note && <p className="error" role="status">{note}</p>}
      {state === "text" ? (
        <><input className="field" aria-label="Your echo in words" maxLength={140} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn light" disabled={!text.trim()} onClick={() => submit({ text: text.trim(), peaks: Array.from({ length: 48 }, (_, i) => (text.charCodeAt(i % text.length) % 60) / 60) })}>Leave it</button></>
      ) : state === "have" ? (
        <><Bars peaks={got.current!.peaks} />
          <div className="row"><button className="btn light" onClick={() => submit({ peaks: got.current!.peaks }, got.current!.blob)}>Leave it</button>
            <button className="btn" onClick={() => void new Audio(got.current!.url).play()}>Hear it</button><button className="btn" onClick={start}>Again</button></div></>
      ) : (
        <div className="row"><button className="btn light" onClick={() => (state === "rec" ? rec.current?.stop() : void start())}>{state === "rec" ? "Stop" : "Record"}</button>
          {state === "idle" && <button className="btn" onClick={() => setState("text")}>Write instead</button>}</div>
      )}
      {state === "rec" && <p role="status">Recording</p>}
    </>
  );
}
const Bars = ({ peaks, play }: { peaks: number[]; play?: boolean }) => (
  <div className="bars" data-play={!!play} aria-hidden>{peaks.map((p, i) => <i key={i} style={{ ["--p" as string]: p, ["--i" as string]: i }} />)}</div>
);
function Sculpture({ b, a, who, slot, solo }: { b: Backend; a: Answer; who: string; slot: Slot; solo: boolean }) {
  const [play, setPlay] = useState(false), [error, setError] = useState("");
  const hasSound = Boolean(a.path || a.audio || solo);
  const go = async () => {
    setError("");
    try {
      const u = await b.audioUrl(a); setPlay(true);
      if (u) { const x = new Audio(u); x.onended = () => setPlay(false); await x.play(); } else setTimeout(() => setPlay(false), sound.hum(a.peaks ?? []));
    } catch { setPlay(false); setError("It wouldn't play. Try once more."); }
  };
  return (
    <div style={{ ...css(slot), display: "contents" }}>
      <Bars peaks={a.peaks ?? []} play={play} />
      {a.text && <p className="line">“{a.text}”</p>}
      {hasSound && <button className="btn light" onClick={go}>Play {who}&apos;s echo</button>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

// room 4 ---------------------------------------------------------------------------
function Map({ stars }: { stars: Star[] }) {
  return (
    <>
      {stars.slice(1).map((s, i) => <line key={i} x1={stars[i].x * 100} y1={stars[i].y * 100} x2={s.x * 100} y2={s.y * 100} stroke="#fbf4e8" strokeOpacity=".45" strokeWidth=".35" />)}
      {stars.map((s, i) => <g key={i}><circle cx={s.x * 100} cy={s.y * 100} r="3.2" fill={col(s.s)} opacity=".35" /><circle cx={s.x * 100} cy={s.y * 100} r="1.3" fill="#fff" /></g>)}
    </>
  );
}
function Sky({ b, me, bus, them, submit }: { b: Backend; me: Slot; bus: Bus; them: string; submit: (a: Answer) => void }) {
  const [stars, setStars] = useState<Star[]>([]), [name, setName] = useState("");
  const ref = useRef(stars), cursor = useRef({ x: 0.5, y: 0.5 }), [cur, setCur] = useState<null | { x: number; y: number }>(null);
  const put = useCallback((s: Star[]) => { ref.current = s; setStars(s); }, []);
  useEffect(() => bus.on((m) => {
    if (m.t === "stars" && m.stars.length > ref.current.length) put(m.stars);
    if (m.t === "hello" && ref.current.length) b.send({ t: "stars", stars: ref.current }); // they came back: catch them up
  }), [bus, b, put]);
  useEffect(() => { b.send({ t: "hello" }); }, [b]);
  const mine = (stars.length % 2 === 0 ? "A" : "B") === me, full = stars.length >= 12;
  const place = (x: number, y: number) => {
    if (!mine || full) return;
    const c = (v: number) => Math.round(Math.min(0.96, Math.max(0.04, v)) * 1000) / 1000, next = [...ref.current, { s: me, x: c(x), y: c(y) }];
    put(next); b.send({ t: "stars", stars: next });
  };
  const key = (e: React.KeyboardEvent) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key], c = cursor.current;
    if (d) { e.preventDefault(); c.x = Math.min(0.96, Math.max(0.04, c.x + d[0] * 0.05)); c.y = Math.min(0.96, Math.max(0.04, c.y + d[1] * 0.05)); setCur({ ...c }); }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); place(c.x, c.y); }
  };
  return (
    <>
      <h2 className="display">{full ? "Name it" : "Twelve stars"}</h2>
      <p role="status">{full ? "You each give it a name." : mine ? "Your turn. Tap the sky." : `${them}'s turn`}</p>
      <svg className="sky" viewBox="0 0 100 100" tabIndex={0} role="application" aria-label={`Sky with ${stars.length} of 12 stars. Move with the arrow keys, place with Enter.`} onKeyDown={key}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); place((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }}>
        <Map stars={stars} />{cur && !full && <circle cx={cur.x * 100} cy={cur.y * 100} r="3" fill="none" stroke="#fff" strokeWidth=".5" />}
      </svg>
      {full && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) submit({ stars, name: name.trim() }); }}>
          <input className="field" style={{ width: 240 }} aria-label="Name this constellation" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn light" disabled={!name.trim()}>Name it</button>
        </form>
      )}
    </>
  );
}

function Reveal({ b, pair, room, me, names }: { b: Backend; pair: Pair<Answer>; room: number; me: Slot; names: (s: Slot) => string | undefined }) {
  const them = other(me);
  const lines = (f: (a: Answer) => string | undefined) => <div className="pair">{(["A", "B"] as const).map((s) => <div key={s} style={css(s)}><small>{names(s)}</small>{f(pair[s])}</div>)}</div>;
  if (room === 1) return <><h2 className="display">{pair.A.text?.trim().toLowerCase() === pair.B.text?.trim().toLowerCase() ? "The same answer" : "Home sounds like"}</h2>{lines((a) => a.text)}</>;
  if (room === 2) return <><h2 className="display">It lives</h2><Creature pair={pair} /></>;
  if (room === 3) return <><h2 className="display">{names(them)}&apos;s echo</h2><Sculpture b={b} a={pair[them]} who={names(them)!} slot={them} solo={b.mode === "solo"} /></>;
  if (room === 4) return <><h2 className="display">One sky, two names</h2><svg className="sky" style={{ width: "min(80vw, 40vh, 440px)", cursor: "default" }} viewBox="0 0 100 100" role="img" aria-label="Your constellation"><Map stars={pair[me].stars ?? []} /></svg>{lines((a) => a.name)}</>;
  return <><h2 className="display">Unsent</h2>{lines((a) => a.text)}</>;
}

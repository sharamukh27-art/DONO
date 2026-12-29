import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { answerSchema, msgSchema, other, stateSchema, type Answer, type Design, type Motion, type Msg, type Pair, type Slot, type State } from "./schema";
import { isDoor, roomOf } from "./steps";

export interface Backend {
  mode: "solo" | "local" | "live";
  state(): Promise<State>;
  setWord(w: string): Promise<void>;
  saveMotion(m: Motion): Promise<void>;
  ready(step: number): Promise<void>;
  submit(room: number, a: Answer, audio?: Blob): Promise<void>;
  answers(room: number): Promise<Pair<Answer> | null>;
  audioUrl(a: Answer): Promise<string | null>;
  approve(d: Design, words: boolean): Promise<void>;
  remove(): Promise<void>;
  send(m: Msg): void;
  /** Milliseconds shared by both phones. */
  now(): number;
  onMsg: (m: Msg) => void;
  onPresence: (here: boolean) => void;
  /** Last known presence, for a screen that starts listening late. */
  here: boolean;
  close(): void;
}

// two windows in one browser, no server ------------------------------------------

interface Room {
  step: number; names: Partial<Pair<string>>; words: Partial<Pair<string>>; motion: Motion | null;
  ready: Slot[]; answers: Record<number, Partial<Pair<Answer>>>;
}
const key = (id: string) => `dono:${id}`;
const fresh = (name: string): Room => ({ step: 0, names: { A: name }, words: {}, motion: null, ready: [], answers: {} });
const toDataUrl = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b);
});

export class LocalBackend implements Backend {
  mode: "solo" | "local" = "local";
  onMsg = (_: Msg) => {};
  onPresence = (_: boolean) => {};
  protected store: Storage = localStorage;
  private bc: BroadcastChannel | null = null;
  private seen = 0;
  here = false;
  private timer = 0;
  constructor(readonly id: string, readonly me: Slot) {}

  static create(name: string) {
    const id = crypto.randomUUID();
    localStorage.setItem(key(id), JSON.stringify(fresh(name)));
    sessionStorage.setItem(`${key(id)}:me`, "A");
    return id;
  }
  static async open(id: string, name: string): Promise<LocalBackend | "full" | "gone"> {
    const mine = sessionStorage.getItem(`${key(id)}:me`) as Slot | null;
    const raw = localStorage.getItem(key(id));
    if (!raw) return "gone";
    let me = mine;
    if (!me) {
      const b = new LocalBackend(id, "B");
      const ok = await b.change((r) => { if (r.names.B) return false; r.names.B = name; return true; });
      if (!ok) return "full";
      sessionStorage.setItem(`${key(id)}:me`, (me = "B"));
    }
    const b = new LocalBackend(id, me);
    b.connect();
    return b;
  }
  protected connect() {
    this.bc = new BroadcastChannel(key(this.id));
    this.bc.onmessage = (e) => {
      const m = msgSchema.safeParse(e.data);
      this.seen = Date.now();
      if (!this.here) this.onPresence((this.here = true));
      if (m.success) this.onMsg(m.data);
    };
    this.timer = window.setInterval(() => { if (this.here && Date.now() - this.seen > 3500) this.onPresence((this.here = false)); }, 500);
    this.send({ t: "sync" });
  }
  protected read(): Room { const raw = this.store.getItem(key(this.id)); if (!raw) throw new Error("not_in_session"); return JSON.parse(raw); }
  /** One change at a time across windows, like the row lock on the server. */
  protected async change<T>(f: (r: Room) => T): Promise<T> {
    const run = () => { const r = this.read(), out = f(r); this.store.setItem(key(this.id), JSON.stringify(r)); return out; };
    const out = this.mode === "local" && navigator.locks ? await navigator.locks.request(key(this.id), async () => run()) : run();
    this.send({ t: "sync" });
    return out as T;
  }
  async state(): Promise<State> {
    const r = this.read(), room = roomOf(r.step);
    return { step: r.step, me: this.me, names: r.names, ready: r.ready, words: r.words, motion: r.step >= 11 ? r.motion : null,
      submitted: room ? (Object.keys(r.answers[room] ?? {}) as Slot[]) : [], keepsake: null };
  }
  setWord(w: string) { return this.as(this.me).word(w); }
  ready(step: number) { return this.as(this.me).ready(step); }
  async submit(room: number, a: Answer, audio?: Blob) {
    const full = audio ? { ...a, audio: await toDataUrl(audio) } : a;
    await this.as(this.me).submit(room, answerSchema.parse(full));
  }
  protected as(who: Slot) {
    return {
      word: (w: string) => this.change((r) => { if (r.step === 0) r.words[who] = w; }),
      submit: (room: number, a: Answer) => this.change((r) => { if (r.step === room * 2) (r.answers[room] ??= {})[who] ??= a; }),
      ready: (step: number) => this.change((r) => {
        const room = roomOf(r.step);
        if (r.step !== step || step >= 13 || (step === 0 && !r.words[who]) || (room && Object.keys(r.answers[room] ?? {}).length < 2)) return;
        if (!r.ready.includes(who)) r.ready.push(who);
        if (r.ready.length === 2) { r.step++; r.ready = []; }
      }),
    };
  }
  saveMotion(m: Motion) { return this.change((r) => { r.motion ??= m; }); }
  async answers(room: number) { const a = this.read().answers[room]; return a?.A && a.B ? (a as Pair<Answer>) : null; }
  async audioUrl(a: Answer) { return a.audio ?? null; }
  async approve() {}
  async remove() { this.store.removeItem(key(this.id)); this.send({ t: "sync" }); }
  send(m: Msg) { this.bc?.postMessage(m); }
  now() { return Date.now(); }
  close() { clearInterval(this.timer); this.bc?.close(); this.bc = null; }
}

// one person and a simulated partner ----------------------------------------------

const BOT = {
  name: "Mira", word: "wait",
  text: { 1: "Rain on a tin roof", 5: "I still have the note you left in my book." } as Record<number, string>,
  name4: "The Paper Kite", star: "0123456789".split("").map((_, i) => ({ x: 0.18 + ((i * 0.37) % 0.66), y: 0.16 + ((i * 0.23) % 0.62) })),
};
const legs = (): [number, number][][] => {
  // the lower half of a creature: a round belly, four legs, a tail
  const arc = (cx: number, cy: number, rx: number, ry: number, a: number, b: number) =>
    Array.from({ length: 24 }, (_, i) => { const t = a + ((b - a) * i) / 23; return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry] as [number, number]; });
  return [arc(0.5, 0.5, 0.24, 0.2, 0, Math.PI), ...[0.34, 0.44, 0.56, 0.66].map((x, i): [number, number][] => [[x, 0.64], [x - 0.02, 0.8], [x + (i % 2 ? 0.01 : -0.02), 0.92], [x + 0.05, 0.93]]),
    arc(0.84, 0.52, 0.12, 0.13, Math.PI * 0.9, Math.PI * -0.5)];
};

export class SoloBackend extends LocalBackend {
  mode = "solo" as const;
  private bot = 0;
  private p = 0;
  private you = 0;
  private pauseUntil = 0;
  private since = Date.now();
  private step = -1;
  private tapped = false;
  private busy = false;
  static start(name: string) {
    const id = "solo";
    const r = fresh(name); r.names.B = BOT.name;
    sessionStorage.setItem(key(id), JSON.stringify(r));
  }
  constructor() { super("solo", "A"); this.store = sessionStorage; }
  static resume(): SoloBackend | null {
    if (!sessionStorage.getItem(key("solo"))) return null;
    const b = new SoloBackend();
    b.bot = window.setInterval(() => void b.tick(), 70);
    setTimeout(() => b.onPresence((b.here = true)), 2200); // Mira arrives a moment after you
    return b;
  }
  send(m: Msg) {
    if (m.t === "p") this.you = m.p;
    if (m.t === "tap") this.tapped = true;
    if (m.t === "sync") queueMicrotask(() => this.onMsg({ t: "sync" }));
    if (m.t === "stars" && m.stars.length % 2 === 1)
      setTimeout(() => this.onMsg({ t: "stars", stars: [...m.stars, { s: "B", ...BOT.star[(m.stars.length - 1) / 2] }] }), 900);
    if (m.t === "hold") setTimeout(() => this.onMsg({ t: "hold", on: m.on }), m.on ? 500 : 100);
  }
  private async tick() {
    if (this.busy || document.hidden) return;
    this.busy = true;
    try {
      const r = this.read(), t = Date.now(), mira = this.as("B");
      if (r.step !== this.step) { this.step = r.step; this.since = t; this.p = 0; this.you = 0; this.tapped = false; }
      const age = t - this.since, room = roomOf(r.step);
      if (isDoor(r.step)) {
        if (this.you > 0.01 || this.p > 0) {
          // Follows, overtakes a little, and sometimes just stops to look.
          if (t > this.pauseUntil && Math.random() < 0.012) this.pauseUntil = t + 500 + Math.random() * 900;
          if (t > this.pauseUntil) this.p = Math.min(1, this.p + (this.p < this.you + 0.09 ? 0.014 : 0));
        }
        if (this.p >= 1 && this.you >= 0.999) await mira.ready(r.step);
      } else if (r.step === 0) {
        if (r.words.A) { if (!r.words.B) await mira.word(BOT.word); await mira.ready(0); }
      } else if (room) {
        const done = r.answers[room]?.B;
        if (!done && (room === 4 ? r.answers[4]?.A : age > 5000 + room * 700)) await mira.submit(room, this.answer(room, r));
        else if (done && r.answers[room]?.A && r.ready.includes("A")) await mira.ready(r.step);
      } else if (r.step === 12 && this.tapped) { this.onMsg({ t: "tap" }); await mira.ready(12); }
      const s = t / 1000;
      this.onMsg({ t: "p", p: this.p, x: 0.42 + Math.sin(s * 0.7) * 0.16, y: Math.sin(s * 1.1) * 0.35 });
    } catch { /* the room was deleted */ } finally { this.busy = false; }
  }
  private answer(room: number, r: Room): Answer {
    if (room === 2) return { strokes: legs() };
    if (room === 3) return { text: "A hum, because I have no voice.", peaks: Array.from({ length: 48 }, (_, i) => Math.abs(Math.sin(i / 3.1) * Math.sin(i / 11)) * 0.9 + 0.08) };
    if (room === 4) return { stars: r.answers[4]?.A?.stars ?? [], name: BOT.name4 };
    return { text: BOT.text[room] };
  }
  close() { clearInterval(this.bot); super.close(); }
}

// two phones, through Supabase ------------------------------------------------------

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const hasServer = Boolean(url && anon);
/** The hosted preview: one person only, no downloads or microphone. */
export const preview = process.env.NEXT_PUBLIC_PREVIEW === "1";
let client: SupabaseClient | null = null;
async function supabase() {
  client ??= createClient(url!, anon!);
  const { data } = await client.auth.getSession();
  if (!data.session) { const { error } = await client.auth.signInAnonymously(); if (error) throw error; }
  return client;
}

export class LiveBackend implements Backend {
  mode = "live" as const;
  onMsg = (_: Msg) => {};
  onPresence = (_: boolean) => {};
  here = false;
  private offset = 0;
  private open = false;
  private constructor(private db: SupabaseClient, readonly id: string, private uid: string, private ch: RealtimeChannel) {}

  static async create(name: string): Promise<string> {
    const { data, error } = await (await supabase()).rpc("create_session", { p_nickname: name });
    if (error) throw new Error(error.message);
    return data.token;
  }
  static async open(token: string, name: string): Promise<LiveBackend | "full" | "gone"> {
    const db = await supabase();
    const { data: id, error } = await db.rpc("join_session", { p_token: token, p_nickname: name });
    if (error) { if (error.message.includes("room_full")) return "full"; throw new Error(error.message); }
    if (!id) return "gone";
    const { data } = await db.auth.getSession();
    await db.realtime.setAuth();
    const uid = data.session!.user.id;
    const ch = db.channel(`session:${id}`, { config: { private: true, broadcast: { self: false }, presence: { key: uid } } });
    const b = new LiveBackend(db, id, uid, ch);
    ch.on("broadcast", { event: "m" }, ({ payload }) => { const m = msgSchema.safeParse(payload); if (m.success) b.onMsg(m.data); });
    ch.on("presence", { event: "sync" }, () => b.onPresence((b.here = Object.keys(ch.presenceState()).some((k) => k !== uid))));
    ch.subscribe((s) => {
      b.open = s === "SUBSCRIBED";
      if (b.open) { void ch.track({ on: 1 }); b.onMsg({ t: "sync" }); b.send({ t: "sync" }); } else b.onPresence((b.here = false));
    });
    await b.syncClock();
    return b;
  }
  /** Best of five round trips, so both phones agree on the time to a few milliseconds. */
  private async syncClock() {
    let best = Infinity;
    for (let i = 0; i < 5; i++) {
      const a = Date.now(), { data } = await this.db.rpc("server_now"), z = Date.now();
      if (typeof data === "number" && z - a < best) { best = z - a; this.offset = data - (a + z) / 2; }
    }
  }
  private async rpc(fn: string, args: object = {}) {
    const { data, error } = await this.db.rpc(fn, { sid: this.id, ...args });
    if (error) throw new Error(error.message);
    return data;
  }
  private async write(fn: string, args: object) { await this.rpc(fn, args); this.send({ t: "sync" }); this.onMsg({ t: "sync" }); }
  async state() { return stateSchema.parse(await this.rpc("get_state")); }
  setWord(w: string) { return this.write("set_word", { p_word: w }); }
  saveMotion(m: Motion) { return this.write("save_motion", { p_motion: m }); }
  ready(step: number) { return this.write("mark_ready", { p_step: step }); }
  async submit(room: number, a: Answer, audio?: Blob) {
    let path: string | null = null;
    if (audio) {
      path = `${this.id}/${this.uid}`;
      const { error } = await this.db.storage.from("echoes").upload(path, audio, { contentType: audio.type.split(";")[0] });
      if (error && !/exists/i.test(error.message)) throw new Error(error.message);
    }
    await this.write("submit_response", { p_room: room, p_payload: answerSchema.parse(a), p_path: path });
  }
  async answers(room: number) {
    const d = await this.rpc("get_responses", { p_room: room });
    return d ? { A: answerSchema.parse(d.A), B: answerSchema.parse(d.B) } : null;
  }
  async audioUrl(a: Answer) {
    if (!a.path) return null;
    const { data } = await this.db.storage.from("echoes").createSignedUrl(a.path, 120);
    return data?.signedUrl ?? null;
  }
  approve(d: Design, words: boolean) { return this.write("approve_keepsake", { p_design: d, p_words: words }); }
  async remove() {
    const { data } = await this.db.storage.from("echoes").list(this.id);
    if (data?.length) await this.db.storage.from("echoes").remove(data.map((f) => `${this.id}/${f.name}`));
    await this.write("delete_session", {});
  }
  send(m: Msg) { if (this.open) void this.ch.send({ type: "broadcast", event: "m", payload: m }); }
  now() { return Date.now() + this.offset; }
  close() { void this.db.removeChannel(this.ch); }
}
export const slotName = (s: State, who: Slot) => s.names[who] ?? (who === s.me ? "You" : "Someone");
export { other };

import EmbeddedPostgres from "embedded-postgres";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";

const port = 54999;
const server = new EmbeddedPostgres({
  databaseDir: mkdtempSync(join(tmpdir(), "dono-pg-")), port, user: "postgres", password: "test", persistent: false,
  onLog: () => {}, onError: () => {}, createPostgresUser: process.getuid?.() === 0,
});
const [A, B, C] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`) as [string, string, string];
let pool: pg.Pool;

/** Runs a query the way Supabase would for a signed-in user. */
async function as<T = any>(user: string | null, sql: string, args: unknown[] = [], topic = ""): Promise<T[]> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${user ? "authenticated" : "anon"}`);
    await c.query("select set_config('test.uid', $1, true)", [user ?? ""]);
    await c.query("select set_config('test.topic', $1, true)", [topic]);
    const r = await c.query(sql, args);
    await c.query("commit");
    return r.rows;
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
}
const call = async (u: string | null, fn: string, ...args: unknown[]) =>
  (await as(u, `select public.${fn}(${args.map((_, i) => `$${i + 1}`)}) as r`, args))[0].r;

async function pair() {
  const { id, token } = await call(A, "create_session", "Asha");
  await call(B, "join_session", token, "Bo");
  return { id: id as string, token: token as string };
}
const payload = (room: number) => JSON.stringify([
  { text: "rain" }, { strokes: [] }, { peaks: [1], text: "hello" }, { stars: [], name: "Kite" }, { text: "I kept it" }][room - 1]);
async function advanceTo(id: string, target: number) {
  for (let s = await stepOf(id); s < target; s = await stepOf(id)) for (const u of [A, B]) {
    if (s === 0) { await call(A, "set_word", id, "hello"); await call(B, "set_word", id, "wait"); }
    if (s % 2 === 0 && s >= 2 && s <= 10) for (const v of [A, B]) await call(v, "submit_response", id, s / 2, payload(s / 2));
    await call(u, "mark_ready", id, s);
  }
}
const stepOf = async (id: string) => (await call(A, "get_state", id)).step as number;

beforeAll(async () => {
  await server.initialise(); await server.start();
  pool = new pg.Pool({ host: "localhost", port, user: "postgres", password: "test", database: "postgres", max: 20 });
  // The small part of Supabase these migrations rely on.
  await pool.query(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema realtime; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table realtime.messages (id int); alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as $$ select current_setting('test.topic', true) $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security;
    grant usage on schema auth, realtime, storage, public to anon, authenticated;
    grant all on realtime.messages, storage.objects to authenticated;`);
  for (const f of ["0001_dono", "0002_realtime_storage"]) await pool.query(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
}, 120_000);
afterAll(async () => { await pool?.end(); await server.stop(); });
// Each test starts fresh, so the rate limits do not leak between tests.
async function clean() { await pool.query("truncate sessions, join_attempts cascade"); }

test("the invite token is only stored as a hash", async () => {
  await clean();
  const { token } = await pair();
  const { rows } = await pool.query("select s::text as t from sessions s");
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  expect(rows[0].t).not.toContain(token);
});

test("a third person cannot join, and reads nothing", async () => {
  await clean();
  const { id, token } = await pair();
  await expect(call(C, "join_session", token, "Cy")).rejects.toThrow("room_full");
  await expect(call(C, "get_state", id)).rejects.toThrow("not_in_session");
  await expect(call(null, "get_state", id)).rejects.toThrow(/permission denied/);
  await call(A, "set_word", id, "hello");
  for (const t of ["participants", "loop_logs", "door_ready", "responses", "keepsakes"])
    expect(await as(C, `select * from public.${t}`)).toEqual([]);
  expect(await as(C, "select id from public.sessions")).toEqual([]);
});

test("many people racing for the second place: exactly one gets it", async () => {
  await clean();
  const { id, token } = await call(A, "create_session", "Asha");
  const people = Array.from({ length: 12 }, (_, i) => `00000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`);
  const r = await Promise.allSettled(people.map((p) => call(p, "join_session", token, "x")));
  expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect((await pool.query("select * from participants where session_id=$1", [id])).rowCount).toBe(2);
});

test("simultaneous unlocks advance exactly one step", async () => {
  await clean();
  const { id } = await pair();
  await advanceTo(id, 1);
  await Promise.all(Array.from({ length: 16 }, (_, i) => call(i % 2 ? A : B, "mark_ready", id, 1)));
  expect(await stepOf(id)).toBe(2);
});

test("one person alone cannot open a door", async () => {
  await clean();
  const { id } = await pair();
  await advanceTo(id, 1);
  for (let i = 0; i < 3; i++) await call(A, "mark_ready", id, 1);
  expect(await stepOf(id)).toBe(1);
});

test("answers stay hidden until both are in, even with a direct query", async () => {
  await clean();
  const { id } = await pair();
  await advanceTo(id, 2);
  await call(A, "submit_response", id, 1, payload(1));
  expect(await call(B, "get_responses", id, 1)).toBeNull();
  expect(await as(B, "select * from public.responses")).toEqual([]);
  await expect(call(A, "mark_ready", id, 2)).rejects.toThrow("answer_first");
  await call(B, "submit_response", id, 1, JSON.stringify({ text: "sea" }));
  const both = await call(B, "get_responses", id, 1);
  expect([both.A.text, both.B.text]).toEqual(["rain", "sea"]);
});

test("bad input is refused", async () => {
  await clean();
  const { id } = await pair();
  await expect(call(A, "set_word", id, "two words")).rejects.toThrow("bad_word");
  await expect(call(A, "set_word", id, "x".repeat(21))).rejects.toThrow("bad_word");
  await advanceTo(id, 2);
  await expect(call(A, "submit_response", id, 1, JSON.stringify({ text: "x".repeat(81) }))).rejects.toThrow("bad_payload");
  await expect(call(A, "submit_response", id, 1, JSON.stringify({}))).rejects.toThrow("bad_payload");
  await expect(call(A, "submit_response", id, 5, payload(5))).rejects.toThrow("wrong_room");
  await expect(as(A, "insert into public.responses(session_id,room,user_id,payload) values ($1,1,$2,'{}')", [id, A])).rejects.toThrow(/permission denied/);
  await expect(as(A, "update public.sessions set step = 13")).rejects.toThrow(/permission denied/);
});

test("the whole journey works, and the keepsake needs both people", async () => {
  await clean();
  const { id } = await pair();
  await advanceTo(id, 1);
  await call(A, "save_motion", id, JSON.stringify({ v: 1 }));
  await call(B, "save_motion", id, JSON.stringify({ v: 2 }));
  await advanceTo(id, 13);
  const s = await call(A, "get_state", id);
  expect(s.motion).toEqual({ v: 1 });
  await call(A, "approve_keepsake", id, JSON.stringify({ arch: 1 }), true);
  const { slug } = (await call(B, "get_state", id)).keepsake;
  expect(await call(null, "get_keepsake", slug)).toBeNull();
  await call(B, "approve_keepsake", id, JSON.stringify({ arch: 2 }), false);
  expect(await call(null, "get_keepsake", slug)).toEqual({ design: { arch: 1 }, words: null });
  await call(B, "approve_keepsake", id, JSON.stringify({}), true);
  expect((await call(null, "get_keepsake", slug)).words).toEqual(["hello", "wait"]);
  await call(B, "delete_session", id);
  expect((await pool.query("select * from loop_logs")).rowCount).toBe(0);
});

test("expired rooms close", async () => {
  await clean();
  const { id, token } = await pair();
  await pool.query("update sessions set expires_at = now() - interval '1 second'");
  await expect(call(A, "get_state", id)).rejects.toThrow("not_in_session");
  expect(await call(C, "join_session", token, "x")).toBeNull();
});

test("creating rooms is rate limited", async () => {
  await clean();
  for (let i = 0; i < 10; i++) await call(A, "create_session", "Asha");
  await expect(call(A, "create_session", "Asha")).rejects.toThrow("slow_down");
});

test("the live channel and voice notes are private", async () => {
  await clean();
  const { id } = await pair();
  await pool.query("delete from realtime.messages; insert into realtime.messages values (1); delete from storage.objects");
  const hears = async (u: string) => (await as(u, "select * from realtime.messages", [], `session:${id}`)).length;
  expect([await hears(A), await hears(B), await hears(C)]).toEqual([1, 1, 0]);
  await expect(as(C, "insert into realtime.messages values (2)", [], `session:${id}`)).rejects.toThrow(/row-level security/);
  await as(A, "insert into storage.objects values ('echoes', $1)", [`${id}/${A}`]);
  await expect(as(C, "insert into storage.objects values ('echoes', $1)", [`${id}/${C}`])).rejects.toThrow(/row-level security/);
  expect(await as(B, "select * from storage.objects")).toEqual([]);
  expect(await as(A, "select * from storage.objects")).toHaveLength(1);
});

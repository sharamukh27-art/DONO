import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

/** Daily job: removes expired rooms and their voice notes. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET, url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || !url || !key) return new Response("Not configured", { status: 503 });
  const got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${secret}`);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return new Response("No", { status: 401 });

  const db = createClient(url, key, { auth: { persistSession: false } });
  const now = new Date().toISOString();
  const { data, error } = await db.from("sessions").select("id").lt("expires_at", now).limit(500);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  let rooms = 0;
  for (const { id } of data) {
    const { data: files } = await db.storage.from("echoes").list(id);
    if (files?.length) {
      const { error: e } = await db.storage.from("echoes").remove(files.map((f) => `${id}/${f.name}`));
      if (e) continue; // keep the row so the files are retried tomorrow
    }
    if (!(await db.from("sessions").delete().eq("id", id)).error) rooms++;
  }
  await db.from("join_attempts").delete().lt("at", new Date(Date.now() - 864e5).toISOString());
  return Response.json({ rooms });
}

import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { z } from "zod";
import KeepsakeArt from "@/components/KeepsakeArt";
import { designSchema } from "@/lib/schema";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "A door two people opened. DONO", robots: { index: false } };
const shape = z.object({ design: designSchema, words: z.array(z.string()).length(2).nullable() });

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !/^[0-9a-f]{20}$/.test(slug)) notFound();
  const { data } = await createClient(url, key).rpc("get_keepsake", { p_slug: slug });
  const k = shape.safeParse(data);
  if (!k.success) notFound();
  return (
    <main className="stage" style={{ background: "#262e6e", ["--fg" as string]: "#fbf4e8" }}>
      <div className="panel">
        <KeepsakeArt design={k.data.design} words={k.data.words} />
        <p className="line">Don&apos;t tell them how it ends.</p>
        <a className="btn light" style={{ display: "grid", placeItems: "center" }} href="/">Open one with someone</a>
      </div>
    </main>
  );
}

// npm run frames   Turns raw/door-1.mp4 ... raw/door-6.mp4 into the frames the site scrubs.
// Optional portrait versions for phones: raw/door-1.mobile.mp4
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";

const manifest = {};
for (let d = 1; d <= 6; d++) {
  const wide = `raw/door-${d}.mp4`, tall = `raw/door-${d}.mobile.mp4`;
  if (!existsSync(wide)) continue;
  const entry = {};
  for (const [kind, file, frames, scale] of [["desktop", wide, 90, "1600:-2"], ["mobile", existsSync(tall) ? tall : wide, 48, existsSync(tall) ? "720:-2" : "-2:1080"]]) {
    const out = `public/sequences/door-${d}/${kind}`;
    rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
    const secs = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]));
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-vf", `fps=${frames / secs},scale=${scale}`, "-frames:v", String(frames), "-c:v", "libwebp", "-quality", "72", `${out}/%04d.webp`]);
    entry[kind] = readdirSync(out).length;
  }
  manifest[`door-${d}`] = entry;
  console.log(`door-${d}`, entry);
}
writeFileSync("public/sequences/manifest.json", JSON.stringify(manifest, null, 2));
if (!Object.keys(manifest).length) console.log("No clips found. Put them in raw/ as door-1.mp4, door-2.mp4 ...");

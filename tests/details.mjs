// node tests/details.mjs [url]   Voice recording, blocked microphone, reduced motion, refresh during the ending, the last screens.
import { chromium } from "playwright-core";
const url = process.argv[2] ?? "http://localhost:3000", out = process.env.SHOTS ?? ".";
const base = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-fake-device-for-media-stream"];
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: base });
const problems = [];
async function at(step, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 700 }, ...opts }), p = await ctx.newPage();
  p.on("pageerror", (e) => problems.push(String(e))); p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await p.goto(url);
  await p.evaluate((step) => { sessionStorage.setItem("dono:name:solo", "Asha"); sessionStorage.setItem("dono:solo", JSON.stringify({ step, names: { A: "Asha", B: "Mira" }, words: { A: "hello", B: "wait" }, motion: null, ready: [], answers: {} })); }, step);
  await p.goto(`${url}/r#solo`); return p;
}
const ok = (n) => console.log("ok  " + n);

let p = await at(6, { permissions: ["microphone"] });
await p.getByRole("button", { name: "Record" }).click(); await p.waitForTimeout(1500); await p.getByRole("button", { name: "Stop" }).click();
await p.getByRole("button", { name: "Hear it" }).waitFor(); await p.getByRole("button", { name: "Leave it" }).click();
await p.getByRole("button", { name: "Play Mira's echo" }).waitFor({ timeout: 20000 }); await p.getByRole("button", { name: "Play Mira's echo" }).click();
if (!(await p.evaluate(() => JSON.parse(sessionStorage.getItem("dono:solo")).answers[3].A.audio.startsWith("data:audio/")))) throw new Error("no audio");
ok("records a voice note, plays an echo"); await p.context().close();

p = await at(6, { permissions: [] });
await p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError")); });
await p.getByRole("button", { name: "Record" }).click(); await p.getByText("microphone is blocked").waitFor(); await p.getByLabel("Your echo").waitFor();
ok("blocked microphone offers writing"); await p.context().close();

p = await at(3, { reducedMotion: "reduce" });
await p.getByText("Scroll together").waitFor();
let peak = 0; for (let i = 0; i < 400 && (await p.evaluate(() => window.__dono.wall)) === 2; i++) { await p.keyboard.press("ArrowDown"); await p.waitForTimeout(50); }
await p.getByText("Draw its head").waitFor({ timeout: 20000 }); ok("reduced motion, keyboard only: door opens"); await p.context().close();

p = await at(12);
await p.getByRole("button", { name: "Knock", exact: true }).waitFor({ timeout: 40000 }); await p.reload();
await p.getByRole("button", { name: "Knock", exact: true }).waitFor({ timeout: 40000 }); await p.getByRole("button", { name: "Knock", exact: true }).click();
await p.getByText("It was always you two").waitFor({ timeout: 30000 }); await p.reload(); await p.getByText("It was always you two").waitFor({ timeout: 30000 });
ok("refresh during the ending resumes the same step");
await p.getByText("Save the picture").waitFor({ timeout: 60000 });
if (!(await p.getByText("A door to keep.").count())) throw new Error("claimed a stand-in recording was theirs"); ok("missing recording is not claimed as theirs");
const [d] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Save the picture" }).click()]); ok("saves " + d.suggestedFilename());
await p.getByRole("button", { name: "One last thing" }).click(); const b = p.locator("button.solid"); await b.waitFor();
await p.mouse.move(195, 300); await p.mouse.down(); await p.getByText("There you are.").waitFor({ timeout: 15000 }); await p.mouse.up(); ok("holding together turns white");
await p.getByRole("button", { name: "Back to our door" }).click(); await p.getByRole("button", { name: "Delete our room" }).click(); await p.getByRole("button", { name: "Delete it" }).click(); await p.getByText("This room is closed").waitFor(); ok("room deletes");
await browser.close();
if (problems.length) { console.error([...new Set(problems)].join("\n")); process.exit(1); }

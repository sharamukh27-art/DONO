// node tests/journey.mjs [url]   Plays the whole thing alone, then with two windows. Needs `npm start` running.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const url = process.argv[2] ?? "http://localhost:3000", out = process.env.SHOTS, only = process.env.ONLY;
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
const problems = [];
const watch = (p, n) => { p.on("console", (m) => m.type() === "error" && problems.push(`${n}: ${m.text()}`)); p.on("pageerror", (e) => problems.push(`${n}: ${e}`)); };
const shot = (p, n) => (out ? p.screenshot({ path: `${out}/${n}.png` }) : null);
const step = (p) => p.evaluate(() => window.__dono.wall);
const say = (p, t, ms = 60000) => p.getByText(t).first().waitFor({ timeout: ms });

async function landing(p, button, name, tag) {
  await p.goto(url); await p.waitForTimeout(1500); await shot(p, `${tag}-01-landing`);
  for (let i = 0; i < 40 && !(await p.getByRole("button", { name: button }).isVisible()); i++) { await p.mouse.wheel(0, 130); await p.waitForTimeout(60); }
  await p.waitForTimeout(500); await shot(p, `${tag}-02-stuck`);
  await p.getByRole("button", { name: button }).click();
  await p.getByLabel("Your first name").fill(name);
  await p.locator("form button").first().click();
}
async function room(p, n, tag) {
  await p.waitForTimeout(900); await shot(p, `${tag}-room${n}`);
  if (n === 1) { await p.getByLabel("What sound").fill("Pressure cooker whistle"); await p.getByRole("button", { name: "Answer" }).click(); }
  if (n === 2) {
    const b = await p.locator("canvas.pad").boundingBox(), y = (await p.getByText("Draw its head").count()) ? 0.28 : 0.72;
    await p.mouse.move(b.x + b.width * 0.26, b.y + b.height * 0.5); await p.mouse.down();
    for (let i = 0; i <= 20; i++) await p.mouse.move(b.x + b.width * (0.26 + 0.024 * i), b.y + b.height * (0.5 + (y - 0.5) * Math.sin((i / 20) * Math.PI)));
    await p.mouse.up(); await p.getByRole("button", { name: "It's done" }).click();
  }
  if (n === 3) { await p.getByRole("button", { name: "Write instead" }).click(); await p.getByLabel("Your echo").fill("The fan in my old room"); await p.getByRole("button", { name: "Leave it" }).click(); }
  if (n === 5) { await p.getByLabel("One line").fill("Thank you for staying on the phone."); await p.getByRole("button", { name: "Leave it here" }).click(); }
}
async function stars(ps) {
  for (let i = 0; i < 12; i++) for (const p of ps) if (await p.getByText("Your turn").isVisible().catch(() => false)) {
    const b = await p.locator("svg.sky").boundingBox(); await p.mouse.click(b.x + b.width * (0.15 + 0.06 * i), b.y + b.height * (0.3 + 0.3 * ((i * 7) % 5) / 5)); await p.waitForTimeout(ps.length > 1 ? 250 : 1300);
  }
  for (const p of ps) { await p.getByLabel("Name this").fill("The Long Way Home"); await p.locator("form button").click(); }
}
async function door(ps, wall, tag) {
  let mid = false;
  for (let i = 0; i < 900 && (await step(ps[0])) === wall; i++) {
    for (const p of ps) await p.mouse.wheel(0, ps.length > 1 ? 60 : 34);
    await ps[0].waitForTimeout(ps.length > 1 ? 60 : 40);
    const l = await ps[0].evaluate(() => ({ d: window.__dono.door, t: window.__dono.through }));
    if (!mid && l.d > 0.55) { mid = true; await shot(ps[0], `${tag}-door${wall}-a`); }
    if (l.t > 0) break;
  }
  for (const [at, n] of [[0.3, "b"], [0.62, "c"]]) { await ps[0].waitForFunction((a) => window.__dono.through > a || window.__dono.through === 0, at, { timeout: 30000 }); await shot(ps[0], `${tag}-door${wall}-${n}`); }
  await ps[0].waitForFunction((w) => window.__dono.wall !== w, wall, { timeout: 60000 });
  console.log(`  door ${wall} opened`);
}
async function journey(ps, tag, words) {
  for (const [i, p] of ps.entries()) { await say(p, "Say one word"); if (!i) await shot(p, `${tag}-03-lobby`); }
  for (const [i, p] of ps.entries()) { await p.getByLabel("One word").fill(words[i]); await p.getByRole("button", { name: "Say it" }).click(); }
  await say(ps[0], "Scroll together");
  for (let n = 1; n <= 5; n++) {
    await door(ps, n, tag);
    for (const p of ps) await p.locator("h2").first().waitFor();
    if (n === 2 && ps.length > 1) { await ps[1].reload(); await ps[1].locator("h2").first().waitFor(); console.log("  refresh mid-room resumed"); }
    if (n === 4) await stars(ps); else for (const p of ps) await room(p, n, tag);
    for (const p of ps) await p.getByRole("button", { name: "Go to the next door" }).waitFor({ timeout: 40000 });
    await ps[0].waitForTimeout(1300); await shot(ps[0], `${tag}-room${n}-both`);
    for (const p of ps) await p.getByRole("button", { name: "Go to the next door" }).click();
    await ps[0].waitForTimeout(500);
  }
  await door(ps, 6, tag);
  await ps[0].waitForTimeout(5600); await shot(ps[0], `${tag}-end1-words`);
  for (const p of ps) { await p.getByRole("button", { name: "Knock", exact: true }).waitFor({ timeout: 40000 }); }
  await shot(ps[0], `${tag}-end2-knock`);
  for (const p of ps) await p.getByRole("button", { name: "Knock", exact: true }).click();
  await say(ps[0], "It was always you two"); await ps[0].waitForTimeout(900); await shot(ps[0], `${tag}-end3-said`);
  await ps[0].waitForFunction(() => window.__dono.ring > 0.55, null, { timeout: 60000 }); await shot(ps[0], `${tag}-end4-ring`);
  await say(ps[0], "Save the picture"); await ps[0].waitForTimeout(700); await shot(ps[0], `${tag}-end5-keepsake`);
}

if (only !== "pair") {
  console.log("Alone, on a phone");
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(); watch(p, "solo");
  await landing(p, "Try it alone", "Sharanya", "solo"); await journey([p], "solo", ["hello"]);
  console.log("  finished"); await p.context().close();
}
if (only !== "solo") {
  console.log("Two windows");
  const c = await browser.newContext({ viewport: { width: 960, height: 560 } }), a = await c.newPage(); watch(a, "A");
  await landing(a, "Bring someone", "Asha", "pair");
  const link = await a.getByLabel("Your private link").inputValue(); await shot(a, "pair-invite");
  const z = await c.newPage(); watch(z, "B"); await z.setViewportSize({ width: 390, height: 640 }); await z.goto(link); await z.getByLabel("Your first name").fill("Bo"); await z.locator("form button").click();
  await say(z, "Say one word");
  const third = await c.newPage(); await third.goto(link); await third.getByLabel("Your first name").fill("Cy"); await third.locator("form button").click(); await say(third, "Two is enough"); console.log("  third person refused"); await third.close();
  await journey([a, z], "pair", ["hello", "wait"]);
  console.log("  finished");
}
await browser.close();
if (problems.length) { console.error([...new Set(problems)].join("\n")); process.exit(1); }
console.log("No console errors");

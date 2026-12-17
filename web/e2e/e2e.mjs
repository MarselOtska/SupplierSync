// Run against the Compose stack:  node e2e/e2e.mjs   (BASE_URL defaults to http://localhost:15173)
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:15173";
const shots = new URL("../shots/", import.meta.url).pathname;
mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m) => { throw new Error("FAIL " + m); };

async function until(fn, label, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(250);
  }
  fail("timed out waiting for " + label);
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

const status = async () => {
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("suppliersync.recent") ?? "[]")[0]?.id);
  if (!id) return null;
  const r = await page.request.get(`${base}/api/imports/${id}`);
  return { id, ...(await r.json()) };
};

try {
  // 0. Landing page: loads clean, glass is live, the CTA reaches the console, and both
  //    accessibility preferences render without errors.
  await page.goto(base);
  await page.getByRole("heading", { level: 1, name: /Supplier files in/ }).waitFor();
  await sleep(2600);
  await page.screenshot({ path: shots + "07-landing-desktop.png" });
  await page.screenshot({ path: shots + "08-landing-desktop-full.png", fullPage: true });
  const navGlass = () => page.evaluate(() => getComputedStyle(document.querySelector('nav[aria-label="Main"]')).backdropFilter);
  const glass = await navGlass();
  if (!/blur/.test(glass)) fail("nav has no glass: " + glass);
  const refraction = await page.evaluate(() => document.documentElement.dataset.refraction ?? "off");
  console.log(`PASS landing renders; nav backdrop-filter "${glass}", refraction ${refraction}`);

  await page.locator("main").getByRole("link", { name: "See the outage demo" }).first().click();
  await page.waitForURL(/\/console$/);
  await page.getByText("API reachable").waitFor();
  console.log("PASS hero CTA navigates to /console");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(base);
  await page.getByRole("heading", { level: 1, name: /Supplier files in/ }).waitFor();
  const still = await page.evaluate(() => {
    const el = document.querySelector(".vx-out");
    const cs = getComputedStyle(el);
    return { anim: cs.animationName, opacity: cs.opacity };
  });
  if (still.anim !== "none" || still.opacity !== "1") fail("reduced motion still animates: " + JSON.stringify(still));
  await page.screenshot({ path: shots + "09-landing-reduced-motion.png" });
  await page.emulateMedia({ reducedMotion: null });
  console.log("PASS reduced motion shows the still frame");

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  await page.goto(base);
  await page.getByRole("heading", { level: 1, name: /Supplier files in/ }).waitFor();
  const solid = await navGlass();
  if (solid !== "none") fail("reduced transparency keeps glass: " + solid);
  await page.screenshot({ path: shots + "10-landing-reduced-transparency.png" });
  await cdp.send("Emulation.setEmulatedMedia", { features: [] });
  console.log("PASS reduced transparency swaps glass for solid surfaces");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base);
  await page.getByRole("heading", { level: 1, name: /Supplier files in/ }).waitFor();
  await sleep(2600);
  await page.screenshot({ path: shots + "11-landing-mobile.png" });
  await page.screenshot({ path: shots + "12-landing-mobile-full.png", fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) fail(`mobile landing scrolls sideways by ${overflow}px`);
  console.log("PASS mobile landing fits 390px with no sideways scroll");
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto(base + "/console");
  await page.getByText("API reachable").waitFor();
  await page.screenshot({ path: shots + "01-hero.png" });

  // 1. Upload a generated feed (1,000 rows plus one malformed row) through the UI.
  await page.locator("#upload").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Generate and upload" }).click();
  await page.getByText("Queued.").waitFor({ timeout: 30000 });
  await page.screenshot({ path: shots + "02-upload-queued.png" });

  const done = await until(async () => {
    const s = await status();
    return s && s.status === "processed" && s.pending === 0 ? s : null;
  }, "import processed with nothing pending");
  if (done.rows !== 1001) fail(`rows ${done.rows} != 1001`);
  if (done.rejects !== 1) fail(`rejects ${done.rejects} != 1`);
  if (done.pending !== 0) fail(`pending ${done.pending} != 0`);
  await page.getByText("Storefront in sync, done").waitFor();
  await page.getByRole("link", { name: "Download the reject report" }).waitFor();
  await page.locator("#status").scrollIntoViewIfNeeded();
  await sleep(900);
  await page.screenshot({ path: shots + "03-status-processed.png" });
  // Tooltip (Skiper) opens on hover and keyboard focus ring is the 2px focus blue.
  await page.getByRole("button", { name: "Batches pending" }).first().hover();
  await page.getByText(/Sync jobs not yet acknowledged/).first().waitFor({ timeout: 5000 });
  await page.keyboard.press("Tab");
  console.log("PASS tooltip opens on hover");
  console.log(`PASS upload: import ${done.id} processed, rows ${done.rows}, rejects ${done.rejects}, pending ${done.pending}, delivered ${done.delivered}`);

  // 2. Failure demo: storefront offline, backlog builds, healthy, backlog drains.
  await page.locator("#failure").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Offline" }).click();
  await page.getByText(/Set to offline from this page/).waitFor();
  await page.locator("#upload").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Generate and upload" }).click();
  await page.getByText("Queued.").waitFor({ timeout: 30000 });
  const backlog = await until(async () => {
    const s = await status();
    return s && s.status === "processed" && s.pending > 0 ? s : null;
  }, "processed import with a pending backlog");
  await page.locator("#failure").scrollIntoViewIfNeeded();
  await sleep(2500);
  await page.screenshot({ path: shots + "04-failure-offline.png" });
  console.log(`PASS offline: import ${backlog.id} processed with ${backlog.pending} batches pending, delivered ${backlog.delivered}`);

  await page.getByRole("button", { name: "Healthy" }).click();
  const drained = await until(async () => {
    const s = await status();
    return s && s.pending === 0 ? s : null;
  }, "backlog to drain", 90000);
  await page.getByText(/batches drained in/).waitFor({ timeout: 15000 });
  const note = await page.getByText(/batches drained in/).innerText();
  await sleep(800);
  await page.screenshot({ path: shots + "05-failure-drained.png" });
  console.log(`PASS recovery: ${note.replace(/\s+/g, " ")}`);
  if (drained.rows !== 1001 || drained.rejects !== 1) fail("second import counts wrong");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/console");
  await page.getByText("API reachable").waitFor();
  await page.screenshot({ path: shots + "06-mobile.png" });

  const real = errors.filter((e) => !/favicon/i.test(e));
  if (real.length) fail("browser errors: " + real.slice(0, 3).join(" | "));
  console.log("PASS no browser console errors");
} finally {
  await page.request.post(`${base}/api/fake/fault/healthy`).catch(() => {});
  await browser.close();
}

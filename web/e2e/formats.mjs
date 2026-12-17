// Browser check: an Excel and a JSON feed uploaded through the console reach "processed".
import { chromium } from "playwright";
const base = process.env.BASE_URL ?? "http://localhost:15173";
const [xlsx, json] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const latest = () => page.evaluate(() => JSON.parse(localStorage.getItem("suppliersync.recent") ?? "[]")[0]?.id);
let failed = false;
try {
  await page.goto(base + "/console");
  for (const [label, file] of [["xlsx", xlsx], ["json", json]]) {
    const before = await latest();
    await page.locator('input[type="file"]').setInputFiles(file);
    await page.getByRole("button", { name: "Upload this file" }).click();
    let s = null;
    for (let i = 0; i < 120 && !s; i++) {
      await sleep(1000);
      const id = await latest();
      if (!id || id === before) continue;
      const r = await (await page.request.get(`${base}/api/imports/${id}`)).json();
      if (r.status === "processed" && r.pending === 0) s = { id, ...r };
      if (r.status === "failed") throw new Error(`${label} failed: ${JSON.stringify(r)}`);
    }
    if (!s || s.rejects !== 1) throw new Error(`${label}: ${JSON.stringify(s)}`);
    console.log(`PASS ${label} via browser: rows ${s.rows}, rejects ${s.rejects}, pending ${s.pending}, delivered ${s.delivered} (${s.id})`);
  }
  if (errors.length) throw new Error("console errors: " + errors.join(" | "));
  console.log("PASS no browser console errors");
} catch (e) { console.log("FAIL " + e.message); failed = true; }
await browser.close();
process.exit(failed ? 1 : 0);

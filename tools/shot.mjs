// Screenshot a page via system Chrome. Usage:
//   node tools/shot.mjs [path] [outfile] [width]
// Defaults: /kit shots/kit.png 420 (phone-ish; this is a phones-first app).
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const [path = "/kit", out = "shots/kit.png", width = "420"] =
  process.argv.slice(2);

mkdirSync("shots", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  viewport: { width: Number(width), height: 900 },
  deviceScaleFactor: 2,
});
await page.goto(`http://localhost:3000${path}`, { waitUntil: "networkidle" });
await page.waitForTimeout(1200); // let fonts + pop-ins settle
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log(`wrote ${out}`);

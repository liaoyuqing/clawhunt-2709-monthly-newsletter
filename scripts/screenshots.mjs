import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { pngSize } from "./lib/rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "evidence");
const WIDTH = 600;

const targets = [
  { name: "issue-light", file: "src/templates/issue-light.html" },
  { name: "issue-full", file: "src/templates/issue-full.html" },
  { name: "issue-full-minus-podcast", file: "artifacts/variants/issue-full-minus-podcast.html" },
];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
let failed = false;

for (const target of targets) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.join(ROOT, target.file)).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const png = path.join(OUT, target.name + ".png");
  await page.screenshot({ path: png, fullPage: true });
  await page.close();
  const size = pngSize(await readFile(png));
  const ok = size.width === WIDTH && size.height >= 900;
  if (!ok) failed = true;
  console.log("[shots] evidence/" + target.name + ".png width=" + size.width + " height=" + size.height + " " + (ok ? "PASS" : "FAIL"));
}

await browser.close();
if (failed) throw new Error("screenshot dimensions are out of range");
console.log("[shots] PASS: three 600px-wide screenshots written to evidence/");

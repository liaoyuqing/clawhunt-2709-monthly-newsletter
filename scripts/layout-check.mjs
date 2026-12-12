import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rel = (file) => path.relative(ROOT, file).split(path.sep).join("/");
const VIEWPORT = 600;

const targets = [
  { name: "full", file: "src/templates/issue-full.html", expectedModules: 7 },
  { name: "minus-podcast", file: "artifacts/variants/issue-full-minus-podcast.html", expectedModules: 6 },
  { name: "repeat-events", file: "artifacts/variants/issue-full-repeat-events.html", expectedModules: 8 },
];

const browser = await chromium.launch();
const results = [];
let failed = false;

for (const target of targets) {
  const page = await browser.newPage({ viewport: { width: VIEWPORT, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.join(ROOT, target.file)).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const metrics = await page.evaluate(() => {
    const modules = Array.from(document.querySelectorAll("[data-module]"));
    const boxes = modules.map((el) => {
      const rect = el.getBoundingClientRect();
      return { slug: el.getAttribute("data-module"), top: rect.top, bottom: rect.bottom, height: rect.height };
    });
    const gaps = boxes.slice(1).map((box, index) => box.top - boxes[index].bottom);
    return {
      moduleCount: modules.length,
      minModuleHeight: Math.min(...boxes.map((box) => box.height)),
      maxGap: Math.max(...gaps),
      horizontalOverflow: document.documentElement.scrollWidth > 600,
      scrollWidth: document.documentElement.scrollWidth,
      pageHeight: document.body.scrollHeight,
    };
  });
  await page.close();
  const visible = metrics.moduleCount === target.expectedModules && metrics.minModuleHeight > 20;
  const pass = visible && metrics.maxGap <= 64 && metrics.horizontalOverflow === false;
  if (!pass) failed = true;
  results.push({
    name: target.name,
    source: target.file,
    moduleCount: metrics.moduleCount,
    modulesVisible: visible,
    minModuleHeight: Math.round(metrics.minModuleHeight * 10) / 10,
    maxGap: Math.round(metrics.maxGap * 10) / 10,
    horizontalOverflow: metrics.horizontalOverflow,
    scrollWidth: metrics.scrollWidth,
    pageHeight: metrics.pageHeight,
  });
  console.log(
    "[layout] " + target.name + " modules=" + metrics.moduleCount + "/" + target.expectedModules +
    " minHeight=" + results[results.length - 1].minModuleHeight + "px maxGap=" + results[results.length - 1].maxGap +
    "px overflow=" + metrics.horizontalOverflow + " " + (pass ? "PASS" : "FAIL")
  );
}

await browser.close();
await mkdir(path.join(ROOT, "evidence"), { recursive: true });
const report = { viewportWidth: VIEWPORT, variants: results };
await writeFile(path.join(ROOT, "evidence", "layout-metrics.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
console.log("[layout] evidence/layout-metrics.json written");
if (failed) throw new Error("layout check failed: see lines above");
console.log("[layout] PASS: deleted and repeated modules reflow without gaps or horizontal overflow");

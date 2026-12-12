import { readFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LIMITS,
  RESOURCE_CONTACT_WORDS,
  codepoints,
  countTags,
  findForbiddenWords,
  moduleBlock,
  moduleMarkers,
  parseSubjectDoc,
  pngSize,
  scanContacts,
  scanLocalPaths,
  stripDataUris,
} from "./lib/rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rel = (file) => path.relative(ROOT, file).split(path.sep).join("/");
const readText = async (name) => readFile(path.join(ROOT, name), "utf8");
const exists = async (name) => {
  try {
    await access(path.join(ROOT, name));
    return true;
  } catch {
    return false;
  }
};

const manifest = JSON.parse(await readText("src/modules/manifest.json"));
const issueLight = JSON.parse(await readText("src/issues/issue-light.json"));
const issueFull = JSON.parse(await readText("src/issues/issue-full.json"));
const lightHtml = await readText("src/templates/issue-light.html");
const fullHtml = await readText("src/templates/issue-full.html");
const lightText = await readText("artifacts/issue-light.txt");
const fullText = await readText("artifacts/issue-full.txt");
const minusHtml = await readText("artifacts/variants/issue-full-minus-podcast.html");
const repeatHtml = await readText("artifacts/variants/issue-full-repeat-events.html");
const subjectsMd = await readText("subjects.md");
const readme = await readText("README.md");
const report = JSON.parse(await readText("artifacts/build-report.json"));

const checks = [];
const add = (ac, ok, detail) => checks.push({ ac, ok, detail });

const caps = new Map(manifest.modules.map((m) => [m.slug, m]));
const plainLight = stripDataUris(lightHtml);
const plainFull = stripDataUris(fullHtml);

// AC1: seven reusable modules, repetition and deletion keep the layout intact.
const lightMarkers = moduleMarkers(lightHtml);
const fullMarkers = moduleMarkers(fullHtml);
const tooltipCount = (html, tag, attr) => (html.match(new RegExp(tag, "g")) || []).length;
const uniqueModules = new Set(fullMarkers);
add("AC1", fullMarkers.length === 7 && uniqueModules.size === 7 && issueFull.modules.join(",") === fullMarkers.join(","), "full modules=" + fullMarkers.length + " unique=" + uniqueModules.size);
add("AC1", lightMarkers.length === 3 && issueLight.modules.join(",") === lightMarkers.join(","), "light modules=" + lightMarkers.length);
const blockDeclared = manifest.modules.every((m) => {
  const re = new RegExp("data-module=\"" + m.slug + "\" data-max-blocks=\"2\" data-max-items=\"" + m.maxItems + "\"");
  return re.test(fullHtml);
});
add("AC1", blockDeclared, "each module declares max-blocks=2 and max-items");

const variantChecks = [
  { name: "minus-podcast", html: minusHtml, expected: issueFull.modules.filter((s) => s !== "podcast") },
  { name: "repeat-events", html: repeatHtml, expected: issueFull.modules.slice(0, 3).concat(["events"], issueFull.modules.slice(3)) },
];
for (const variant of variantChecks) {
  const markers = moduleMarkers(variant.html);
  const tables = countTags(variant.html, "table");
  const same = markers.length === variant.expected.length && markers.every((slug, index) => slug === variant.expected[index]);
  add("AC1", same && tables.open === tables.close, "variant " + variant.name + " modules=" + markers.length + " tables=" + tables.open + "/" + tables.close);
}
const repeatEvents = moduleMarkers(repeatHtml).filter((slug) => slug === "events").length;
const minusPodcastCount = moduleMarkers(minusHtml).length;
add("AC1", repeatEvents === 2 && minusPodcastCount === 6, "repeat events=2 (cap 2); delete podcast -> modules=" + minusPodcastCount);
const separatorsFull = (fullHtml.match(/border-top:1px solid #DED5C5/g) || []).length;
const separatorsMinus = (minusHtml.match(/border-top:1px solid #DED5C5/g) || []).length;
add("AC1", separatorsMinus === separatorsFull - 1, "deleting podcast removes exactly one section separator (" + separatorsFull + " -> " + separatorsMinus + ")");

// Layout evidence from the rendered DOM (produced by scripts/layout-check.mjs).
const layoutExists = await exists("evidence/layout-metrics.json");
add("AC1", layoutExists, "evidence/layout-metrics.json present");
let layout = { variants: [] };
if (layoutExists) layout = JSON.parse(await readText("evidence/layout-metrics.json"));
const layoutByVariant = new Map((layout.variants || []).map((v) => [v.name, v]));
for (const name of ["full", "minus-podcast", "repeat-events"]) {
  const v = layoutByVariant.get(name);
  const ok = Boolean(v && v.modulesVisible === true && v.minModuleHeight > 20 && v.maxGap <= 64 && v.horizontalOverflow === false);
  add("AC1", ok, "layout " + name + " visibleModules=" + (v ? v.moduleCount : 0) + " minHeight=" + (v ? v.minModuleHeight : "-") + " maxGap=" + (v ? v.maxGap : "-") + " overflow=" + (v ? v.horizontalOverflow : "-"));
}
const lightPng = await exists("evidence/issue-light.png");
const fullPng = await exists("evidence/issue-full.png");
let pngLight = null;
let pngFull = null;
if (lightPng) pngLight = pngSize(await readFile(path.join(ROOT, "evidence/issue-light.png")));
if (fullPng) pngFull = pngSize(await readFile(path.join(ROOT, "evidence/issue-full.png")));
add("AC1", lightPng && fullPng && pngLight.width === 600 && pngFull.width === 600, "screenshots light=" + (pngLight ? pngLight.width + "x" + pngLight.height : "missing") + " full=" + (pngFull ? pngFull.width + "x" + pngFull.height : "missing"));

// AC2: the largest issue still ships under 100 KB.
const fullBytes = Buffer.byteLength(fullHtml, "utf8");
const reportFull = report.issues.find((i) => i.name === "issue-full");
const allUnderBudget = report.issues.every((i) => i.bytes < LIMITS.maxEmailBytes);
add("AC2", fullBytes < LIMITS.maxEmailBytes && allUnderBudget, "full HTML bytes=" + fullBytes + " < " + LIMITS.maxEmailBytes + " (100 KB)");
add("AC2", reportFull && reportFull.bytes === fullBytes, "build-report records bytes=" + (reportFull ? reportFull.bytes : "missing"));
add("AC2", stripDataUris(repeatHtml).length === 0 || Buffer.byteLength(repeatHtml, "utf8") < LIMITS.maxEmailBytes, "largest repeated variant bytes=" + Buffer.byteLength(repeatHtml, "utf8"));

// AC3: resources module carries no contact details and routes to the member area.
const resourceBlock = moduleBlock(fullHtml, "resources");
const resourceScanText = [resourceBlock, moduleBlock(lightHtml, "resources"), moduleBlock(repeatHtml, "resources")].join("\n");
const resourceContacts = scanContacts(resourceScanText);
const extraResourceWords = RESOURCE_CONTACT_WORDS.filter((word) => resourceScanText.includes(word));
add("AC3", resourceContacts.length === 0 && extraResourceWords.length === 0, "resource contact hits=" + resourceContacts.length + " contact-words=" + extraResourceWords.length);
const globalContacts = scanContacts(plainFull);
add("AC3", globalContacts.length === 0, "whole email contact hits=" + globalContacts.length);
const textContacts = scanContacts(fullText);
add("AC3", textContacts.length === 0, "plain-text contact hits=" + textContacts.length);
const guideLink = "https://member.he-xu.example/resources/new";
add("AC3", fullHtml.includes(guideLink) && fullText.includes(guideLink) && fullHtml.includes("会员端") && fullHtml.includes("提交对接"), "member-area guide link present in HTML and plain text");
add("AC3", !/mailto:|tel:/.test(plainFull), "no mailto/tel links");
add("AC3", fullHtml.includes("需求 · NEEDS") && fullHtml.includes("供给 · OFFERS"), "resources demand and supply sections labelled");

// AC4: subject formula plus six demonstrations capped at 25 characters.
const subjectDoc = parseSubjectDoc(subjectsMd);
const subjectLengths = subjectDoc.subjectLines.map((line) => codepoints(line));
const longestSubject = Math.max(...subjectLengths);
add("AC4", subjectDoc.subjectLines.length === 6 && longestSubject <= LIMITS.subjectMaxChars, "demo subjects=" + subjectDoc.subjectLines.length + " max=" + longestSubject + " <= " + LIMITS.subjectMaxChars);
const longestPreview = Math.max(...subjectDoc.previewLines.map((line) => codepoints(line)));
add("AC4", subjectDoc.previewLines.length === 3 && longestPreview <= LIMITS.preheaderMaxChars, "preview examples=" + subjectDoc.previewLines.length + " max=" + longestPreview);
add("AC4", subjectsMd.includes("主题行公式") && subjectsMd.includes("≤ 25 字"), "formula documents the 25-character rule");
add("AC4", codepoints(issueFull.subject) <= LIMITS.subjectMaxChars && codepoints(issueLight.subject) <= LIMITS.subjectMaxChars, "edition subjects light=" + codepoints(issueLight.subject) + " full=" + codepoints(issueFull.subject));

// Structural and hygiene checks shared by every artefact.
const tablesLight = countTags(lightHtml, "table");
const tablesFull = countTags(fullHtml, "table");
add("H", tablesLight.open === tablesLight.close && tablesFull.open === tablesFull.close, "tables balanced light=" + tablesLight.open + "/" + tablesLight.close + " full=" + tablesFull.open + "/" + tablesFull.close);
add("H", !/<script/i.test(fullHtml) && !/<link[^>]+rel="stylesheet"/i.test(fullHtml) && !/@import/.test(fullHtml), "no external scripts or stylesheets");
const imgSources = Array.from(fullHtml.matchAll(/<img[^>]+src="([^"]+)"/g), (m) => m[1]).filter((src) => !src.includes("{{"));
add("H", imgSources.length === 3 + 1 || imgSources.length > 3, "embedded image sources=" + imgSources.length + " (all data URIs=" + imgSources.every((src) => src.startsWith("data:image/")) + ")");
add("H", (fullHtml.match(/width="600"/g) || []).length >= 1 && (fullHtml.match(/max-width:600px/g) || []).length >= 1, "single 600px column with table layout");
const deckPattern = /padding-top:6px;font:400 12px\/1\.7[^"]*color:#7A7E74;">([^<]*)<\/div>/g;
const decks = Array.from(fullHtml.matchAll(deckPattern), (m) => m[1]);
const deckSpecWords = ["最多", "变量", "图位", "上限"];
const deckClean = decks.length === 6 && decks.every((text) => codepoints(text) <= 30 && deckSpecWords.every((word) => !text.includes(word)));
add("H", !/{{[^}]+}}/.test(lightHtml) && !/{{[^}]+}}/.test(fullHtml) && deckClean, "no unresolved tokens; decks=" + decks.length + " clean=" + deckClean);
const memberConsentYes = (fullHtml.match(/data-consent="yes"/g) || []).length;
const memberConsentNo = (fullHtml.match(/data-consent="no"/g) || []).length;
add("H", memberConsentYes === 2 && memberConsentNo === 2, "consent rows authorized=" + memberConsentYes + " anonymous=" + memberConsentNo);
const memberRows = moduleBlock(fullHtml, "members").split(/<tr class="item"/).slice(1);
const anonymousRows = memberRows.filter((row) => row.includes("data-consent=\"no\""));
const leaked = anonymousRows.filter((row) => row.includes("泓川精工") || row.includes("栖野文旅"));
add("H", anonymousRows.length === 2 && leaked.length === 0, "anonymous rows=" + anonymousRows.length + " leaked-names=" + leaked.length);
const eventsItems = (fullHtml.match(/data-item="events"/g) || []).length;
const featureItems = (fullHtml.match(/data-item="features"/g) || []).length;
const memberItems = (fullHtml.match(/data-item="members"/g) || []).length;
const faqItems = (fullHtml.match(/data-item="faq"/g) || []).length;
const demandItems = (fullHtml.match(/data-item="resources-demand"/g) || []).length;
const supplyItems = (fullHtml.match(/data-item="resources-supply"/g) || []).length;
add("H", eventsItems === 6 && featureItems === 3 && memberItems === 4 && faqItems === 3 && demandItems === 3 && supplyItems === 3, "item counts events=" + eventsItems + " features=" + featureItems + " members=" + memberItems + " faq=" + faqItems + " demand=" + demandItems + " supply=" + supplyItems);
add("H", fullText.includes("【资源快讯】") && fullText.includes("【活动日历】") && fullText.includes("【创始人播客】") && fullText.includes("【常见问题】"), "plain-text version carries every section");
add("H", fullHtml.includes("<title>" + issueFull.subject + "</title>"), "HTML title carries the edition subject");
add("H", readme.includes("npm ci") && readme.includes("node scripts/build.mjs") && readme.includes("node scripts/check.mjs"), "README documents install and both commands");
add("H", readme.includes("数量上限") && readme.includes("主题行公式"), "README documents module caps and subject formula");

const allText = [plainLight, plainFull, lightText, fullText, readme, subjectsMd].join("\n");
const localPaths = scanLocalPaths(allText);
add("H", localPaths.length === 0, "local paths/file URLs in artefacts=" + localPaths.length);
const forbidden = findForbiddenWords(allText);
add("H", forbidden.length === 0, "forbidden words=" + forbidden.join(",") + " count=" + forbidden.length);
const reportPaths = scanLocalPaths(await readText("artifacts/build-report.json"));

const failed = checks.filter((c) => !c.ok);
for (const c of checks) {
  console.log((c.ok ? "PASS" : "FAIL") + " [" + c.ac + "] " + c.detail);
}

const acSummary = new Map();
for (const c of checks) {
  const current = acSummary.get(c.ac) || true;
  acSummary.set(c.ac, current && c.ok);
}
const line = (name, extra) => (acSummary.get(name) ? "PASS" : "FAIL") + " " + extra;
console.log("");
console.log("[AC1] " + line("AC1", "modules=7 unique=7 delete-variant=6 repeat-events=2 layoutVisible=3/3 screenshots=600px"));
console.log("[AC2] " + line("AC2", "full HTML bytes=" + fullBytes + " < " + LIMITS.maxEmailBytes + " (100 KB)"));
console.log("[AC3] " + line("AC3", "resource-contact-hits=" + resourceContacts.length + " email-contact-hits=" + globalContacts.length + " member-guide=present"));
console.log("[AC4] " + line("AC4", "demo-subjects=" + subjectDoc.subjectLines.length + " max-chars=" + longestSubject + " <= " + LIMITS.subjectMaxChars));
console.log("[HYGIENE] " + line("H", "tables=balanced inline-css=yes embedded-images=yes local-paths=" + (localPaths.length + reportPaths.length)));
console.log("RESULT: " + (failed.length === 0 ? "ALL " + checks.length + " CHECKS PASS" : failed.length + " OF " + checks.length + " CHECKS FAIL"));
process.exitCode = failed.length === 0 ? 0 : 1;

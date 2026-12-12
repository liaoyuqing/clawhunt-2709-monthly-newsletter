import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { codepoints, LIMITS } from "./lib/rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODULES_DIR = path.join(ROOT, "src", "modules");
const ISSUES_DIR = path.join(ROOT, "src", "issues");
const TEMPLATES_DIR = path.join(ROOT, "src", "templates");
const DIST_DIR = path.join(ROOT, "artifacts");
const VARIANTS_DIR = path.join(DIST_DIR, "variants");

const manifest = JSON.parse(await readFile(path.join(MODULES_DIR, "manifest.json"), "utf8"));
const assets = JSON.parse(await readFile(path.join(ISSUES_DIR, "assets.json"), "utf8")).assets;
const shellSource = await readFile(path.join(ROOT, "src", "partials", "shell.html"), "utf8");
const moduleMeta = new Map(manifest.modules.map((m) => [m.slug, m]));
const moduleSource = new Map();
for (const meta of manifest.modules) {
  moduleSource.set(meta.slug, await readFile(path.join(MODULES_DIR, meta.file), "utf8"));
}

const TOKEN_RE = /{{(\w+)}}/g;
const EACH_RE = /{{#each (\w+)}}([\s\S]*?){{\/each}}/g;

function resolveValue(name, scopes) {
  for (const scope of scopes) {
    if (scope && Object.prototype.hasOwnProperty.call(scope, name)) return scope[name];
  }
  return undefined;
}

function substitute(text, scopes, where) {
  return text.replace(TOKEN_RE, (raw, name) => {
    const value = resolveValue(name, scopes);
    if (value === undefined || value === null) {
      throw new Error("unresolved token " + raw + " in " + where);
    }
    return String(value);
  });
}

function render(text, data, globals, where) {
  const expanded = text.replace(EACH_RE, (raw, key, inner) => {
    const list = resolveValue(key, [data, globals]);
    if (!Array.isArray(list)) {
      throw new Error("{{#each " + key + "}} is not an array in " + where);
    }
    return list
      .map((item) => substitute(inner, [item, data, globals], where))
      .join("");
  });
  const output = substitute(expanded, [data, globals], where);
  if (/{{[^}]+}}/.test(output)) {
    const left = output.match(/{{[^}]+}}/g);
    throw new Error("unresolved token(s) " + left.join(", ") + " in " + where);
  }
  return output;
}

function relative(file) {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

function prepareIssue(issue, label) {
  if (!moduleMeta.has(issue.modules[0])) throw new Error(label + ": empty or unknown module list");
  const data = JSON.parse(JSON.stringify(issue.data || {}));
  const blocks = new Map();
  for (const slug of issue.modules) {
    const meta = moduleMeta.get(slug);
    if (!meta) throw new Error(label + ": unknown module " + slug);
    if (!data[slug]) throw new Error(label + ": missing data for module " + slug);
    blocks.set(slug, (blocks.get(slug) || 0) + 1);
    if (blocks.get(slug) > meta.maxBlocks) {
      throw new Error(label + ": module " + slug + " repeated more than " + meta.maxBlocks + " times");
    }
  }
  if (issue.subject.length && codepoints(issue.subject) > LIMITS.subjectMaxChars) {
    throw new Error(label + ": subject longer than " + LIMITS.subjectMaxChars + " characters");
  }
  if (issue.preheader && codepoints(issue.preheader) > LIMITS.preheaderMaxChars) {
    throw new Error(label + ": preheader longer than " + LIMITS.preheaderMaxChars + " characters");
  }
  if (!/^https:\/\//.test(issue.site_base || "")) throw new Error(label + ": site_base must be https");

  if (data.digest) {
    const length = codepoints(data.digest.digest_text || "");
    if (length > LIMITS.digestMaxChars) throw new Error(label + ": digest over " + LIMITS.digestMaxChars + " characters");
  }
  if (data.features) {
    const items = requireItems(data.features.items, label, "features");
    if (items.length > moduleMeta.get("features").maxItems) throw new Error(label + ": features over item cap");
    for (const item of items) {
      item.asset = assets[item.thumb];
      if (!item.asset) throw new Error(label + ": features item " + item.id + " references missing asset " + item.thumb);
    }
  }
  if (data.events) {
    const items = requireItems(data.events.items, label, "events");
    if (items.length > moduleMeta.get("events").maxItems) throw new Error(label + ": events over item cap");
  }
  if (data.members) {
    const items = requireItems(data.members.items, label, "members");
    if (items.length > moduleMeta.get("members").maxItems) throw new Error(label + ": members over item cap");
    for (const item of items) {
      const authorized = item.authorized === true;
      item.consent = authorized ? "yes" : "no";
      item.display = authorized ? item.name : item.anon_label;
      if (!item.display) throw new Error(label + ": members item " + item.id + " has no display name");
      if (!authorized && item.name) throw new Error(label + ": members item " + item.id + " is unauthorized but carries a company name");
    }
  }
  if (data.resources) {
    const demand = requireItems(data.resources.demand, label, "resources.demand");
    const supply = requireItems(data.resources.supply, label, "resources.supply");
    if (demand.length > 3 || supply.length > 3) throw new Error(label + ": resources demand or supply over 3 items");
    if (demand.length + supply.length > moduleMeta.get("resources").maxItems) throw new Error(label + ": resources over item cap");
  }
  if (data.podcast) {
    const items = requireItems(data.podcast.items, label, "podcast");
    if (items.length > moduleMeta.get("podcast").maxItems) throw new Error(label + ": podcast over item cap");
    for (const item of items) {
      item.cover_asset = assets[item.cover];
      if (!item.cover_asset) throw new Error(label + ": podcast item " + item.id + " references missing asset " + item.cover);
    }
  }
  if (data.faq) {
    const items = requireItems(data.faq.items, label, "faq");
    if (items.length > moduleMeta.get("faq").maxItems) throw new Error(label + ": faq over item cap");
  }
  return data;
}

function requireItems(value, label, name) {
  if (!Array.isArray(value)) throw new Error(label + ": " + name + " must be an array");
  return value;
}

function buildIssue(issue, label) {
  const data = prepareIssue(issue, label);
  const globals = {
    subject: issue.subject,
    preheader: issue.preheader || "",
    issue_label: issue.issue_label,
    site_base: issue.site_base,
    modules: "",
  };
  const parts = issue.modules.map((slug, index) => {
    const meta = moduleMeta.get(slug);
    const scoped = Object.assign({}, globals, { module_index: String(index + 1).padStart(2, "0") });
    const inner = render(moduleSource.get(slug), data[slug], scoped, meta.file).trim();
    return "<!-- module:" + slug + " start -->\n" + inner + "\n<!-- module:" + slug + " end -->";
  });
  const html = render(shellSource, {}, Object.assign({}, globals, { modules: parts.join("\n") }), "src/partials/shell.html");
  const bytes = Buffer.byteLength(html, "utf8");
  if (bytes >= LIMITS.maxEmailBytes) {
    throw new Error(label + ": email is " + bytes + " bytes, over the 100 KB budget");
  }
  const text = plainText(issue, data);
  const markers = issue.modules.slice();
  return { issue, html, text, bytes, textBytes: Buffer.byteLength(text, "utf8"), markers };
}

function plainText(issue, data) {
  const base = issue.site_base;
  const lines = [];
  lines.push("合序会员空间 · 会员通讯");
  lines.push(issue.issue_label);
  lines.push("主题：" + issue.subject);
  lines.push("");
  for (const slug of issue.modules) {
    if (slug === "digest") {
      lines.push("【本月导读】");
      lines.push(data.digest.digest_text);
      lines.push("");
    } else if (slug === "features") {
      lines.push("【平台新功能】");
      data.features.items.forEach((item, index) => {
        lines.push((index + 1) + ". " + item.title);
        lines.push("   " + item.body);
        lines.push("   详情： " + base + "/features/" + item.id);
      });
      lines.push("");
    } else if (slug === "events") {
      lines.push("【活动日历】");
      data.events.items.forEach((item) => {
        lines.push("· " + item.date_label + " " + item.name + "（" + item.type + "）");
        lines.push("  报名： " + base + "/events/" + item.id + "/signup");
      });
      lines.push("");
    } else if (slug === "members") {
      lines.push("【会员动态】");
      data.members.items.forEach((item) => {
        lines.push("· " + item.display + " · " + item.title);
        lines.push("  " + item.body);
      });
      lines.push("");
    } else if (slug === "resources") {
      lines.push("【资源快讯】");
      lines.push("需求：");
      data.resources.demand.forEach((item) => {
        lines.push("· " + item.title + "（" + item.tag + "）");
        lines.push("  " + item.body);
      });
      lines.push("供给：");
      data.resources.supply.forEach((item) => {
        lines.push("· " + item.title + "（" + item.tag + "）");
        lines.push("  " + item.body);
      });
      lines.push("对接请走会员端，不在邮件里留任何联系方式： " + base + "/resources/new");
      lines.push("");
    } else if (slug === "podcast") {
      lines.push("【创始人播客】");
      data.podcast.items.forEach((item) => {
        lines.push(item.ep + " · " + item.duration);
        lines.push(item.title);
        lines.push(item.desc);
        lines.push("收听： " + item.listen_url);
      });
      lines.push("");
    } else if (slug === "faq") {
      lines.push("【常见问题】");
      data.faq.items.forEach((item) => {
        lines.push("· " + item.q);
        lines.push("  " + base + "/help/faq#" + item.id);
      });
      lines.push("");
    }
  }
  lines.push("——");
  lines.push("本期为示例内容，所涉企业与人物均为虚构。");
  lines.push("会员端： " + base + "/settings");
  return lines.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}

function variantOf(baseIssue, name, moduleList) {
  const issue = JSON.parse(JSON.stringify(baseIssue));
  issue.slug = name;
  issue.modules = moduleList;
  return issue;
}

async function writeOutput(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content, "utf8");
}

await mkdir(TEMPLATES_DIR, { recursive: true });
await mkdir(VARIANTS_DIR, { recursive: true });

const light = JSON.parse(await readFile(path.join(ISSUES_DIR, "issue-light.json"), "utf8"));
const full = JSON.parse(await readFile(path.join(ISSUES_DIR, "issue-full.json"), "utf8"));
const outcomes = [];

for (const [issue, label] of [[light, "issue-light"], [full, "issue-full"]]) {
  const built = buildIssue(issue, label);
  await writeOutput(path.join(TEMPLATES_DIR, label + ".html"), built.html);
  await writeOutput(path.join(DIST_DIR, label + ".txt"), built.text);
  outcomes.push({
    name: label,
    html: relative(path.join(TEMPLATES_DIR, label + ".html")),
    text: relative(path.join(DIST_DIR, label + ".txt")),
    bytes: built.bytes,
    textBytes: built.textBytes,
    modules: built.markers.length,
  });
  console.log("[build] " + label + ".html bytes=" + built.bytes + " modules=" + built.markers.length + " text-bytes=" + built.textBytes);
}

const minusPodcast = variantOf(full, "issue-full-minus-podcast", full.modules.filter((slug) => slug !== "podcast"));
const repeatedEvents = variantOf(
  full,
  "issue-full-repeat-events",
  full.modules.slice(0, 3).concat(["events"], full.modules.slice(3)),
);
for (const [issue, label] of [[minusPodcast, "issue-full-minus-podcast"], [repeatedEvents, "issue-full-repeat-events"]]) {
  const built = buildIssue(issue, label);
  await writeOutput(path.join(VARIANTS_DIR, label + ".html"), built.html);
  outcomes.push({
    name: label,
    html: relative(path.join(VARIANTS_DIR, label + ".html")),
    bytes: built.bytes,
    modules: built.markers.length,
    variantOf: "issue-full",
  });
  console.log("[build] variant " + label + ".html bytes=" + built.bytes + " modules=" + built.markers.length);
}

const report = {
  budgetBytes: LIMITS.maxEmailBytes,
  limitBytes: LIMITS.maxEmailBytes,
  issues: outcomes,
  moduleCaps: manifest.modules.map((m) => ({
    slug: m.slug,
    label: m.label,
    maxBlocks: m.maxBlocks,
    maxItems: m.maxItems,
  })),
};
await writeOutput(path.join(DIST_DIR, "build-report.json"), JSON.stringify(report, null, 2) + "\n");

const fullBytes = outcomes.find((item) => item.name === "issue-full").bytes;
if (fullBytes >= LIMITS.maxEmailBytes) throw new Error("full issue exceeds the 100 KB budget");
console.log("[build] budget=" + LIMITS.maxEmailBytes + " bytes; largest issue=" + fullBytes + " bytes; remaining=" + (LIMITS.maxEmailBytes - fullBytes) + " bytes");
console.log("[build] PASS: no unresolved tokens, every module within its declared block and item cap");

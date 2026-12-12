// 共享规则：构建、检查与反向对照脚本都用这一份，避免判定口径漂移。

export const LIMITS = {
  maxEmailBytes: 100 * 1024,
  subjectMaxChars: 25,
  preheaderMaxChars: 40,
  digestMaxChars: 80,
};

export const CONTACT_PATTERNS = [
  { name: "mobile-phone", re: /(?:\+?86[-\s]?)?1[3-9]\d{9}/g },
  { name: "landline-phone", re: /0\d{2,3}[-\s]?\d{7,8}/g },
  { name: "email-address", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { name: "mailto-link", re: /mailto:/gi },
  { name: "tel-link", re: /tel:/gi },
  { name: "im-handle", re: /微信|WeChat|WhatsApp|whatsapp|QQ|私聊|扫码|加我/g },
];

// 资源快讯模块额外禁止的“联系动作”词，避免用文字暗示私下联系。
export const RESOURCE_CONTACT_WORDS = ["电话", "手机", "邮箱", "微信", "QQ", "私聊", "扫码", "加我", "联系号码"];

export const LOCAL_PATH_PATTERNS = [
  { name: "windows-drive-path", re: /[A-Za-z]:\\/g },
  { name: "file-url", re: /file:\/\//gi },
  { name: "loopback-ip", re: /127\.0\.0\.1/g },
  { name: "localhost", re: /localhost/gi },
];

export const FORBIDDEN_WORDS = ["TODO", "placeholder", "占位", "xxx"];

export const codepoints = (text) => Array.from(text).length;

export function scanPatterns(text, patterns) {
  const hits = [];
  for (const { name, re } of patterns) {
    const copy = new RegExp(re.source, re.flags);
    let m;
    while ((m = copy.exec(text)) !== null) {
      hits.push({ name, match: m[0] });
      if (m[0].length === 0) copy.lastIndex += 1;
    }
  }
  return hits;
}

export function scanContacts(text) {
  return scanPatterns(text, CONTACT_PATTERNS);
}

export function scanLocalPaths(text) {
  return scanPatterns(text, LOCAL_PATH_PATTERNS);
}

export function findForbiddenWords(text) {
  return FORBIDDEN_WORDS.filter((word) => text.includes(word));
}

export function stripTags(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
}

export function moduleMarkers(html) {
  const slugs = [];
  const re = /<!-- module:(\w+) start -->/g;
  let m;
  while ((m = re.exec(html)) !== null) slugs.push(m[1]);
  return slugs;
}

export function moduleBlock(html, slug) {
  const re = new RegExp(`<!-- module:${slug} start -->([\\s\\S]*?)<!-- module:${slug} end -->`, "g");
  const parts = [];
  let m;
  while ((m = re.exec(html)) !== null) parts.push(m[1]);
  return parts.join("\n");
}

export function countTags(html, tag) {
  const open = (html.match(new RegExp(`<${tag}\\b`, "gi")) || []).length;
  const close = (html.match(new RegExp(`</${tag}>`, "gi")) || []).length;
  return { open, close };
}

export function pngSize(buffer) {
  const signature = buffer.readUInt32BE(0);
  if (signature !== 0x89504e47) throw new Error("not a png file");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

export function parseSubjectDoc(markdown) {
  const normalized = String(markdown).replace(/\r\n?/g, "\n");
  const subjectSection = normalized.split("## 6 个示范")[1] || "";
  const subjectPart = subjectSection.split("## 预览文本")[0] || "";
  const subjectLines = subjectPart.split("\n").map((line) => line.match(/^\d+\.\s+(.*)$/)).filter(Boolean).map((m) => m[1].trim());
  const previewPart = normalized.split("## 预览文本")[1] || "";
  const previewLines = previewPart.split("\n").map((line) => line.match(/^\d+\.\s+(.*)$/)).filter(Boolean).map((m) => m[1].trim());
  return { subjectLines, previewLines };
}

export function stripDataUris(html) {
  return html.replace(/data:[\s\S]*?;base64,[A-Za-z0-9+/=]+/g, "data:asset");
}

export function relative(root, file) {
  return file.replace(root, "").replace(/\\/g, "/").replace(/^\//, "");
}

// 反向对照：故意违规的样本必须被规则命中；若这里失败，说明 check 的正向通过不可信。
import {
  RESOURCE_CONTACT_WORDS,
  codepoints,
  findForbiddenWords,
  parseSubjectDoc,
  scanContacts,
  scanLocalPaths,
  stripDataUris,
} from "./lib/rules.mjs";

const tests = [];
const probe = (name, actual, expected) => tests.push({ name, ok: actual === expected, actual, expected });

probe("mobile phone is detected", scanContacts("联系 13800138000 即可").length, 1);
probe("landline phone is detected", scanContacts("电话 010-12345678").length, 1);
probe("email address is detected", scanContacts("mail: member@he-xu.example").length, 1);
probe("mailto link is detected", scanContacts('<a href="mailto:member@he-xu.example">write</a>').length, 2);
probe("instant-messaging word is detected", scanContacts("请加微信沟通").length, 1);
probe("resource wording catches private contact words", RESOURCE_CONTACT_WORDS.filter((word) => "请电话联系供应方".includes(word)).length > 0, true);

probe("drive path is detected", scanLocalPaths("Q:\\demo\\case").length, 1);
probe("file URL is detected", scanLocalPaths("file:///tmp/case.html").length, 1);
probe("loopback IP is detected", scanLocalPaths("http://127.0.0.1:8080/preview").length, 1);
probe("loopback host name is detected", scanLocalPaths("https://localhost/preview").length, 1);
probe("clean text has no local path", scanLocalPaths("https://member.he-xu.example/resources/new").length, 0);

probe("TODO is detected", findForbiddenWords("TODO: finish").length, 1);
probe("placeholder is detected", findForbiddenWords("a placeholder string").length, 1);

const base64Sample = 'data:image/svg+xml;base64,QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVowMTIzNDU2Nzg5QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo=';
probe("base64 payload is stripped before contact scan", scanContacts(stripDataUris(base64Sample)).length, 0);
probe("raw base64 can contain IM letters", /QQ|微信/.test(base64Sample), false);

probe("codepoints counts full-width characters", codepoints("通讯·会员"), 5);

const fakeDoc = [
  "## 6 个示范",
  "1. 12月通讯 · 一个亮点｜去做一件事",
  "2. 12月通讯 · 两个亮点｜去做两件事",
  "3. 12月通讯 · 三个亮点｜去做三件事",
  "4. 12月通讯 · 四个亮点｜去做四件事",
  "5. 12月通讯 · 五个亮点｜去做五件事",
  "6. 12月通讯 · 六个亮点｜去做六件事",
  "## 预览文本",
  "1. 一段预览。",
].join("\n");
const parsed = parseSubjectDoc(fakeDoc);
probe("subject doc parser finds six demos", parsed.subjectLines.length, 6);
probe("subject doc parser finds previews", parsed.previewLines.length, 1);
const lengths = parsed.subjectLines.map((line) => codepoints(line));
probe("all demo subjects stay within 25 characters", Math.max(...lengths) <= 25, true);

let failed = 0;
for (const t of tests) {
  if (!t.ok) failed += 1;
  console.log((t.ok ? "PASS" : "FAIL") + " " + t.name + " (actual=" + t.actual + " expected=" + t.expected + ")");
}
console.log("");
console.log("RESULT: " + (failed === 0 ? "NEGATIVE CONTROLS PASS (" + tests.length + "/" + tests.length + ")" : failed + " NEGATIVE CONTROLS FAIL"));
process.exitCode = failed === 0 ? 0 : 1;

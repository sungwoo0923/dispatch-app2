// 🤖 2026-12-05 홈페이지 편집기 AI(functions/homepageAi.js) 검사 — 실제 AI는 부르지 않고 가짜 답으로
//  · 모든 작업이 질문을 만드는지 · AI 답에 섞인 HTML · 모르는 칸 · 잘못된 색을 걸러내는지 · 모르는 작업은 거절하는지
//  실행: node scripts/homepageAi.test.mjs
import { createRequire } from "module";
import assert from "assert/strict";
const require = createRequire(import.meta.url);
const H = require("../functions/homepageAi.js");

const fake = (obj) => ({ messages: { create: async (req) => { fake.last = req; return { content: [{ type: "text", text: "```json\n" + JSON.stringify(obj) + "\n```" }], usage: { input_tokens: 10, output_tokens: 5 }, model: "m" }; } } });
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log("ok", name); };

await t("모든 작업이 질문을 만든다", () => {
  for (const task of ["rewrite", "translate", "variants", "write", "section", "seo", "palette", "review", "emoji", "alt"]) {
    const p = H.buildPrompt(task, { text: "안녕", kind: "section-cards", prompt: "요금", src: "img/a.jpg" });
    assert.ok(p && p.user && p.want, task);
  }
  assert.equal(H.buildPrompt("hack", {}), null);
});
await t("글 고치기 — HTML 태그를 걷어 낸다", async () => {
  const r = await H.runHomepageAi({ anthropic: fake({ text: "<script>x</script><b>좋은 제목</b>" }), data: { task: "rewrite", text: "제목", style: "polish" } });
  assert.ok(!/[<>]/.test(r.text), r.text);
  assert.match(r.text, /좋은 제목/);
});
await t("섹션 — 틀에 없는 칸은 버린다", async () => {
  const r = await H.runHomepageAi({ anthropic: fake({ kind: "section-cards", slots: { t: "제목", c1t: "카드", zz: "나쁜 칸", "a.b": "x" } }), data: { task: "section", kind: "section-cards", prompt: "p" } });
  assert.equal(r.kind, "section-cards");
  assert.equal(r.slots.t, "제목");
  assert.ok(!("zz" in r.slots) && !("a.b" in r.slots));
});
await t("색 — #RRGGBB 와 정해진 이름만", async () => {
  const r = await H.runHomepageAi({ anthropic: fake({ vars: { "--btn1": "#112233", "--accent": "#223344", "--glow": "#334455", "--navy": "#445566", "--btn2": "red; background:url(x)", "--evil": "#000000" }, note: "n" }), data: { task: "palette" } });
  assert.equal(r.vars["--btn1"], "#112233");
  assert.ok(!("--btn2" in r.vars) && !("--evil" in r.vars));
});
await t("검색 설정 — 제목 40자 · 설명 80자", async () => {
  const r = await H.runHomepageAi({ anthropic: fake({ title: "가".repeat(60), description: "나".repeat(200), keywords: "a, b" }), data: { task: "seo", text: "x" } });
  assert.ok(r.title.length <= 40 && r.description.length <= 80);
});
await t("JSON 이 아니면 다시 눌러 달라고", async () => {
  const bad = { messages: { create: async () => ({ content: [{ type: "text", text: "몰라요" }] }) } };
  await assert.rejects(() => H.runHomepageAi({ anthropic: bad, data: { task: "rewrite", text: "a" } }), /다시/);
});
await t("키가 없으면 거절", async () => {
  await assert.rejects(() => H.runHomepageAi({ anthropic: null, data: { task: "rewrite", text: "a" } }), /키/);
});
console.log(`\n${n}개 통과`);

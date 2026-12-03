// 🎤 2026-12-03 관리자센터 › 영업 · 계약 › 발표자료 — 목록 합치기 · 검색 · 안전 처리 · 영상 · 기본 자료 검사
//  실행: node scripts/salesDecks.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DECK_SEEDS } from "../src/salesDeckSeeds.js";
import { mergeDecks, filterDecks, sanitizeSlide, withVideos, deckHtml, slideTitle, newSlideId, setSectionId, moveItem, blankDeck, deckForSave, deckBytes, DECK_MAX_BYTES, DECK_KINDS, SLIDE_TEMPLATES, hasVideo } from "../src/salesDecks.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let n = 0;
const t = (name, fn) => { fn(); n += 1; console.log(`  ✓ ${name}`); };

t("기본 자료: 회사 소개 · 요금 안내가 있고, 장마다 id · section · 발표 메모", () => {
  assert.ok(DECK_SEEDS.length >= 2);
  const ids = new Set();
  for (const d of DECK_SEEDS) {
    assert.ok(!ids.has(d.id), `id 겹침 ${d.id}`); ids.add(d.id);
    assert.ok(DECK_KINDS.some((k) => k.id === d.kind), d.kind);
    assert.ok(d.css.length > 100 && d.slides.length > 3);
    assert.ok(deckBytes(d) < DECK_MAX_BYTES, `${d.id} 너무 큼`);
    const sids = new Set();
    for (const s of d.slides) {
      assert.match(s.html, /^<section\b[\s\S]*<\/section>$/);
      assert.ok(!sids.has(s.id)); sids.add(s.id);
      assert.ok(!/<aside>/.test(s.html), "메모는 notes 로");
      assert.ok(!/\/_blob\//.test(s.html), "Claude 슬라이드 그림 주소가 남음");
      assert.ok(s.notes.length > 10, `${d.id}/${s.id} 발표 메모 없음`);
      assert.equal(sanitizeSlide(s.html), s.html, `${d.id}/${s.id} 안전 처리로 바뀌면 안 됨`);
    }
  }
});
t("기본 자료가 쓰는 그림 · 영상이 public/decks 에 다 있다(영상은 20MB 이하)", () => {
  const files = new Set(DECK_SEEDS.flatMap((d) => d.slides.flatMap((s) => [...s.html.matchAll(/(?:src|data-video)="(\/decks\/[^"]+)"/g)].map((m) => m[1]))));
  assert.ok(files.size > 5);
  for (const f of files) {
    const p = path.join(root, "public", f);
    assert.ok(fs.existsSync(p), `없음: ${f}`);
    if (f.endsWith(".mp4")) assert.ok(fs.statSync(p).size < 20 * 1024 * 1024, `큼: ${f}`);
  }
  const extra = fs.readdirSync(path.join(root, "public/decks")).filter((f) => !files.has(`/decks/${f}`));
  assert.deepEqual(extra, [], "목록에 없는 파일");
});
t("대표영상으로 시작 · 마지막은 실제 화면 영상(소리 켬)", () => {
  const intro = DECK_SEEDS.find((d) => d.kind === "intro");
  assert.ok(hasVideo(intro.slides[0].html) && /data-video-sound="on"/.test(intro.slides[0].html));
  assert.ok(hasVideo(intro.slides.at(-1).html));
});
t("목록 합치기: 저장본이 기본 자료를 덮고, 지운 것은 빠지고, 새 자료가 붙는다", () => {
  const seeds = [{ id: "a", title: "A", date: "2026-12-01", slides: [] }, { id: "b", title: "B", date: "2026-12-02", slides: [] }];
  const m = mergeDecks(seeds, [{ id: "a", title: "A2" }, { id: "b", deleted: true }, { id: "x", title: "X", date: "2026-12-05", slides: [] }]);
  assert.deepEqual(m.map((d) => d.id), ["x", "a"]);
  assert.equal(m[1].title, "A2"); assert.equal(m[1].seed, true); assert.equal(m[1].edited, true);
  assert.equal(m[0].seed, false);
  assert.equal(mergeDecks(seeds, [])[0].edited, false);
});
t("검색: 제목 · 대상 · 슬라이드 글 · 종류 이름", () => {
  const all = mergeDecks(DECK_SEEDS, []);
  assert.ok(filterDecks(all, { q: "409,000원" }).some((d) => d.kind === "pricing"));
  assert.equal(filterDecks(all, { kind: "pricing" }).every((d) => d.kind === "pricing"), true);
  assert.equal(filterDecks(all, { q: "요금 안내" }).length >= 1, true);
  assert.equal(filterDecks(all, { q: "없는말없는말" }).length, 0);
});
t("안전 처리: script · iframe · on… · javascript: · 편집 표시를 뺀다", () => {
  const bad = `<section contenteditable="true" spellcheck="false"><script>alert(1)</script><iframe src="x"></iframe><img src="a.jpg" onerror="alert(1)"><a href="javascript:alert(1)">x</a><p onclick='y()'>글</p></section>`;
  const s = sanitizeSlide(bad);
  assert.ok(!/script|iframe|onerror|onclick|javascript:|contenteditable|spellcheck/i.test(s), s);
  assert.ok(s.includes("<p>글</p>") && s.includes('<img src="a.jpg">'));
});
t("영상: 발표 때는 <video> (그림은 포스터) · 그 외는 그림 그대로", () => {
  const h = `<section><img class="vid" src="/decks/a.jpg" data-video="/decks/a.mp4" data-video-sound="on" alt="x"></section>`;
  const v = withVideos(h);
  assert.match(v, /<video class="vid" src="\/decks\/a.mp4" poster="\/decks\/a.jpg" controls playsinline autoplay><\/video>/);
  assert.ok(!/<img/.test(v));
  assert.match(deckHtml("", h, { print: true }), /<img class="vid"/);
  assert.match(deckHtml("", h, { print: true }), /@page\{size:1920px 1080px/);
  assert.match(deckHtml("", h, { pageNo: 5 }), /counter-reset:page 4/);
});
t("슬라이드 제목 · 새 id · section id · 순서 바꾸기", () => {
  assert.equal(slideTitle('<section><h2 class="t">거래처마다 <b>정산</b></h2></section>'), "거래처마다 정산");
  assert.equal(slideTitle('<section><img src="a"></section>'), "(영상 · 그림)");
  assert.equal(newSlideId([{ id: "s1" }, { id: "s2" }, { id: "s3" }]), "s4");
  assert.equal(newSlideId([{ id: "s2" }]), "s3");
  assert.equal(setSectionId('<section id="a" class="dark">', "b"), '<section id="b" class="dark">');
  assert.equal(setSectionId('<section class="dark">', "b"), '<section id="b" class="dark">');
  assert.deepEqual(moveItem([1, 2, 3], 0, 2), [2, 3, 1]);
  assert.deepEqual(moveItem([1, 2, 3], 0, 5), [1, 2, 3]);
});
t("새 자료 · 저장 정리: 표지 + 핵심 3가지, https 주소만, 위험한 것 뺌", () => {
  const b = blankDeck("section{}", { title: "2027 사업계획", date: "2026-12-03" });
  assert.equal(b.slides.length, 2); assert.match(b.slides[0].html, /2027 사업계획/);
  const s = deckForSave({ ...b, link: "javascript:alert(1)", slides: [{ id: 1, html: "<section><script>x</script>글</section>" }] });
  assert.equal(s.link, ""); assert.equal(s.slides[0].html, "<section>글</section>"); assert.equal(s.slides[0].id, "1");
  for (const tp of SLIDE_TEMPLATES) assert.match(tp.html, /^<section\b[\s\S]*<\/section>$/);
});
console.log(`salesDecks: ${n}개 통과`);

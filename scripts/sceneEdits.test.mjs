// 장면 영상 고치기(관리자센터 › 홍보 영상 › 영상 고치기) 검사: node scripts/sceneEdits.test.mjs
//  · public/videos/scene/index.json 의 영상마다 index.html · meta.json · 소리 · 썸네일이 다 있는지
//  · 글 · 시간 · 자막 key 가 겹치지 않는지 · 소리 목록(audioPlan) · 교육 영상 소리(eduAudioPlan) · 저장 모양(cleanEdits)
import fs from "fs";
import assert from "assert/strict";
import { audioPlan, eduAudioPlan, audioChanged, setItem, editCount, editRows, cleanEdits, rowActive } from "../src/sceneEdits.js";

const PUB = new URL("../public/", import.meta.url);
const at = (p) => new URL(p.replace(/^\//, ""), PUB);
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("✓", name); };

const list = JSON.parse(fs.readFileSync(at("videos/scene/index.json"), "utf8"));
ok("영상이 1편 이상 있다", () => assert.ok(list.length > 0));
for (const v of list) {
  const dir = `videos/scene/${v.id}/`;
  const meta = JSON.parse(fs.readFileSync(at(dir + "meta.json"), "utf8"));
  ok(`${v.id} 파일이 다 있다`, () => {
    assert.ok(fs.existsSync(at(dir + "index.html")), "index.html");
    assert.ok(fs.readFileSync(at(dir + "index.html"), "utf8").includes("_lib/bridge.js"), "bridge.js 연결");
    assert.ok(fs.existsSync(at(meta.mp4)), "원래 mp4 " + meta.mp4);
    assert.ok(!meta.thumb || fs.existsSync(at(meta.thumb)), "썸네일 " + meta.thumb);
    for (const s of audioPlan(meta, null)) assert.ok(fs.existsSync(at(s.url)), "소리 " + s.url);
    assert.ok(meta.duration > 0 && meta.w > 0 && meta.h > 0);
  });
  ok(`${v.id} key 가 겹치지 않고 시간이 영상 안에 있다`, () => {
    const keys = [...meta.texts, ...meta.nodes, ...meta.caps].map((x) => x.key);
    assert.equal(new Set(keys).size, keys.length);
    for (const c of meta.caps) assert.ok(c.t0 >= 0 && c.t1 > c.t0 && c.t0 <= meta.duration + 1, c.key);
    for (const x of meta.texts) assert.ok(x.text.trim(), x.key);
  });
  ok(`${v.id} 소리를 끄거나 바꿔도 목소리 · 효과음은 남는다`, () => {
    const none = audioPlan(meta, { audio: { music: "none" } });
    assert.ok(!none.some((s) => s.role === "music" || s.role === "orig"));
    if (meta.audio.voice) assert.ok(none.some((s) => s.role === "voice"));
    if (meta.audio.sfx) assert.ok(none.some((s) => s.role === "sfx"));
    const nw = audioPlan(meta, { audio: { music: "https://x/y.mp3", musicVol: 0.3 } });
    assert.deepEqual(nw.find((s) => s.role === "music"), { role: "music", url: "https://x/y.mp3", vol: 0.3, loop: true });
  });
}

ok("원래 음악 + 효과음이 섞인 영상은 효과음을 두 번 틀지 않는다", () => {
  const m = { id: "a", audio: { orig: "orig.m4a", sfx: "sfx.m4a", sfxGain: 0.5 } };
  assert.deepEqual(audioPlan(m, null).map((s) => s.role), ["orig"]);
  assert.deepEqual(audioPlan(m, { audio: { music: "none", sfxVol: 2 } }), [{ role: "sfx", url: "/videos/scene/a/sfx.m4a", vol: 1, loop: false }]);
});
ok("교육 영상: 안 바꾸면 원래 mp4 소리 · 바꾸면 목소리 + 음악", () => {
  assert.deepEqual(eduAudioPlan("ep03", {}), [{ role: "orig", url: "/videos/ep03.mp4", vol: 1, loop: false }]);
  assert.deepEqual(eduAudioPlan("ep03", { audio: { music: "none" } }).map((s) => s.url), ["/videos/edit/ep03/voice.m4a"]);
  assert.deepEqual(eduAudioPlan("ep03", { audio: { musicVol: 0.5 } }).map((s) => [s.role, s.vol]), [["voice", 1], ["music", 0.5]]);
  assert.ok(!audioChanged({ audio: { music: "original", musicVol: 1, sfxVol: 1, voiceVol: 1 } }));
});
ok("교육 영상 1~14편 목소리 · 음악 파일이 있다", () => {
  for (let i = 1; i <= 14; i++) { const ep = `ep${String(i).padStart(2, "0")}`; for (const f of ["voice.m4a", "music.m4a"]) assert.ok(fs.existsSync(at(`videos/edit/${ep}/${f}`)), `${ep}/${f}`); }
});
ok("고치기: 원래와 같은 값은 지우고, 시각은 0.01초 단위", () => {
  const orig = { text: "안녕", t0: 1, t1: 2 };
  let ed = setItem(null, "t1", { text: "안녕" }, orig);
  assert.equal(editCount(ed), 0);
  ed = setItem(ed, "t1", { text: "반가워", t0: 1.234 }, orig);
  assert.deepEqual(ed.items.t1, { text: "반가워", t0: 1.23 });
  ed = setItem(ed, "t1", { text: null, t0: null }, orig);
  assert.equal(editCount(ed), 0);
});
ok("저장 모양: 모르는 key 는 버리고 크기는 0~2", () => {
  const meta = { texts: [{ key: "t0", text: "a", timeKey: null }], nodes: [], caps: [{ key: "c0", text: "b", t0: 0, t1: 1 }] };
  const c = cleanEdits(meta, { items: { t0: { text: "x" }, zz: { text: "y" }, c0: { off: true } }, audio: { musicVol: 9 } });
  assert.deepEqual(c.items, { t0: { text: "x" }, c0: { off: true } });
  assert.equal(c.audio.musicVol, 2);
  const rows = editRows(meta, c);
  assert.equal(rows.length, 2); assert.ok(!rowActive(rows.find((r) => r.key === "c0"), 0.5));
});
console.log(`\n${n}개 통과`);

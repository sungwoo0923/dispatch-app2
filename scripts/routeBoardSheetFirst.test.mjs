// 🛠 2026-12-03 [기간 가져오기]는 시트 값 우선 — 옆 줄 차량 · 업체가 잘못 붙은 오더도 시트대로 고쳐진다(태진 11/16 대양 4건) — node scripts/routeBoardSheetFirst.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const RB = require("../functions/routeBoardSync.js");
const form = { id: "RB1", name: "삼다수", companyName: "태진", client: "삼다수", sheetUrl: "x", dropOffset: 1, groups: [{ name: "대양" }],
  columns: [{ id: "n", label: "도착지", kind: "field", field: "하차지명" }, { id: "q", label: "2.0L", kind: "qty" }, { id: "p", label: "차량번호", kind: "field", field: "차량번호" }, { id: "k", label: "운송업체", kind: "extra" }, { id: "a", label: "시군구", kind: "field", field: "하차지주소" }] };
const HEAD = ["도착지", "2.0L", "차량번호", "운송업체", "시군구"];
const tabs = { "11.16": [["2026년 11월 13일", "", "2026년 11월 16일"], HEAD, ["CJ여주", "18", "5102", "한미", "대전 대덕구"], ["CJ여주", "18", "8602", "나연", "대전 대덕구"], ["CJ여주", "18", "1198", "나연", "대전 대덕구"]] };
const store = new Map(); const writes = [];
const db = {
  collection: (name) => {
    const q = { filters: [], where(f, op, v) { return { ...this, filters: [...this.filters, [f, v]] }; }, async get() { const docs = name === "orders" ? [...store.values()].filter((d) => this.filters.every(([f, v]) => d.data[f] === v)).map((d) => ({ ref: d.ref, data: () => d.data })) : []; return { docs, exists: false }; } };
    return { ...q, add: async () => {}, doc: (id) => ({ id, path: `${name}/${id}`, get: async () => ({ exists: false }), set: async () => {}, update: async () => {} }) };
  },
  batch: () => { const ops = []; return { set: (ref, d) => ops.push(["set", ref, d]), update: (ref, p) => ops.push(["upd", ref, p]), delete: (ref) => ops.push(["del", ref]), commit: async () => { for (const [k, ref, d] of ops) { if (!String(ref.path).startsWith("orders/")) continue; if (k === "set") store.set(ref.path, { ref, data: { ...d } }); else if (k === "del") store.delete(ref.path); else { const cur = store.get(ref.path); if (cur) Object.entries(d).forEach(([kk, vv]) => { if (kk.includes(".")) { const [a, b] = kk.split("."); cur.data[a] = { ...(cur.data[a] || {}), [b]: vv }; } else cur.data[kk] = vv; }); } } } }; },
};
const run = (range) => RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range, readTabs: async () => Object.keys(tabs), readTab: async (t) => tabs[t], writeCells: async (t, cells) => { writes.push(...cells); }, insertRows: async () => {} });
const R = { from: "2026-11-10", to: "2026-11-20" };
await run(R);
const plates = () => [...store.values()].map((d) => d.data).sort((a, b) => (a.시트줄 || 0) - (b.시트줄 || 0)).map((o) => `${o.차량번호}/${o.추가정보?.운송업체 || ""}`);
assert.deepEqual(plates(), ["5102/한미", "8602/나연", "1198/나연"], "처음 가져오기");
// 예전 탭 겹침 문제로 2 · 3번째 오더에 옆 줄 값이 붙어 있고, 기준값은 시트와 같다고 기억된 상태
const os = [...store.values()].sort((a, b) => (a.data.시트줄 || 0) - (b.data.시트줄 || 0));
os.forEach((x) => { x.data.하차지주소 = "대전광역시 대덕구 대화로 1"; });
os[1].data.차량번호 = "5102"; os[1].data.추가정보 = { 운송업체: "한미" };
os[2].data.차량번호 = "6121"; os[2].data.추가정보 = { 운송업체: "주성" };
writes.length = 0;
const pv = await RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: R, dryRun: true, readTabs: async () => Object.keys(tabs), readTab: async (t) => tabs[t], writeCells: async () => {}, insertRows: async () => {} });
const ch = pv.plan.updated.flatMap((x) => x.변경 || []).map((c) => `${c.k}:${c.a}>${c.b}`).sort();
assert.deepEqual(ch, ["운송업체:주성>나연", "운송업체:한미>나연", "차량번호:5102>8602", "차량번호:6121>1198"], "미리보기에 이전 → 이후 값");
assert.equal(plates()[1], "5102/한미", "미리보기는 바꾸지 않음");
const t0 = Date.now(); os[1].data._lastModified = 1; os[2].data._lastModified = 1;
const s = await run(R);
assert.deepEqual(plates(), ["5102/한미", "8602/나연", "1198/나연"], "기간 가져오기 = 시트 값으로 고쳐짐");
assert.equal(writes.length, 0, "잘못 붙은 프로그램 값을 시트에 쓰지 않음");
assert.ok(os[1].data._lastModified >= t0 && os[2].data._lastModified >= t0, "서버가 고친 오더는 수정 시각(_lastModified)을 남긴다(화면 보관함이 다시 받게)");
assert.ok([...store.values()].every((d) => d.data.하차지주소 === "대전광역시 대덕구 대화로 1"), "하차지 풀주소는 시트 시군구로 덮지 않음");
void s;
// 어느 탭에도 안 맞는 오더(상차일이 다른 날로 바뀐 11/16 입고 오더) — 미리보기에 '지워질 오더'로 · 적용하면 지움 · 기간 밖 오더는 그대로
const any = [...store.values()][0].data;
const mk = (id, 입고일) => store.set(`orders/${id}`, { ref: { id, path: `orders/${id}` }, data: { ...any, _id: id, 상차일: "2026-11-16", 발주일: "2026-11-13", 입고일, 하차일: 입고일, 차량번호: "5102", 추가정보: { 운송업체: "한미" }, 시트기준값: null } });
mk("orphan1", "2026-11-16"); mk("other", "2026-12-20");
const pv2 = await RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: R, dryRun: true, readTabs: async () => Object.keys(tabs), readTab: async (t) => tabs[t], writeCells: async () => {}, insertRows: async () => {} });
assert.deepEqual(pv2.plan.deleted.map((x) => x.id), ["orphan1"], "탭에 없는 오더는 지워질 오더로");
assert.ok(store.has("orders/orphan1"), "미리보기는 지우지 않음");
await run(R);
assert.ok(!store.has("orders/orphan1"), "적용하면 지움");
assert.ok(store.has("orders/other"), "기간 밖 오더는 그대로");
assert.equal([...store.values()].filter((d) => d.data.입고일 === "2026-11-16").length, 3, "11/16 = 시트 3줄");
console.log("routeBoardSheetFirst: 모두 통과");

// 🔍 [기간 가져오기] 미리보기(dryRun) · 🗂 지운 오더 기록(routeSyncLog) — node scripts/routeBoardPreview.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const RB = require("../functions/routeBoardSync.js");
const form = { id: "RB1", name: "삼다수", companyName: "태진", client: "삼다수", sheetUrl: "x", dropOffset: 1, groups: [{ name: "기본" }],
  columns: [{ id: "n", label: "하차지", kind: "field", field: "하차지명" }, { id: "q", label: "2.0L", kind: "qty" }, { id: "p", label: "차량번호", kind: "field", field: "차량번호" }] };
const HEAD = ["하차지", "2.0L", "차량번호"];
const dates = (a, b) => [["2026년 " + a, "", "2026년 " + b]]; // 제목 위 날짜 줄(왼쪽 발주일 · 오른쪽 입고일)
// 12.02 탭(오늘 9줄) · 12.03 탭(오늘 탭을 복사 — 위쪽 날짜 칸이 그대로 12/1 · 12/2 · 줄은 3개만 바꿔 둠)
const today = ["A", "B", "C", "D", "E", "F", "G", "H", "I"].map((x) => [`센터${x}`, "18", ""]);
const tabs = { "12.02": [...dates("12월 1일", "12월 2일"), HEAD, ...today], "12.03": [...dates("12월 1일", "12월 2일"), HEAD, ["센터A", "18", ""], ["센터B", "18", ""], ["센터C", "18", ""]] };
const store = new Map(); const logs = []; let n = 0;
const db = {
  collection: (name) => {
    const q = { filters: [], where(f, op, v) { return { ...this, filters: [...this.filters, [f, v]] }; }, async get() { const docs = name === "orders" ? [...store.values()].filter((d) => this.filters.every(([f, v]) => d.data[f] === v)).map((d) => ({ ref: d.ref, data: () => d.data })) : []; return { docs, exists: false }; } };
    return { ...q, add: async (d) => { logs.push({ name, d }); }, doc: (id) => ({ id, path: `${name}/${id}`, get: async () => ({ exists: false }), set: async () => {}, update: async () => {} }) };
  },
  batch: () => { const ops = []; return { set: (ref, d) => ops.push(["set", ref, d]), update: (ref, p) => ops.push(["upd", ref, p]), delete: (ref) => ops.push(["del", ref]), commit: async () => { for (const [k, ref, d] of ops) { if (!String(ref.path).startsWith("orders/")) continue; if (k === "set") store.set(ref.path, { ref, data: { ...d } }); else if (k === "del") store.delete(ref.path); else { const cur = store.get(ref.path); if (cur) Object.entries(d).forEach(([kk, vv]) => { cur.data[kk] = vv; }); } } } }; },
};
const run = (dryRun = false) => RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: { from: "2026-11-25", to: "2026-12-10" }, dryRun, by: "staff@example.com", readTabs: async () => Object.keys(tabs), readTab: async (t) => tabs[t], writeCells: async () => { throw new Error("미리보기는 시트에 쓰면 안 됨"); }, insertRows: async () => {} });
void n;
// 1) 미리보기: 저장 없이 새로 생길 오더만
const p1 = await run(true);
assert.equal(store.size, 0, "미리보기는 저장하지 않음");
assert.equal(p1.preview, true);
assert.equal(p1.plan.created.length, 12, "12/2 탭 9 + 12/3 탭 3");
assert.equal(p1.plan.created[0].하차지명, "센터A");
// 2) 실제 가져오기
tabs["12.02"].length; const realTabs = JSON.parse(JSON.stringify(tabs));
await RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: { from: "2026-11-25", to: "2026-12-10" }, readTabs: async () => Object.keys(realTabs), readTab: async (t) => realTabs[t], writeCells: async () => {}, insertRows: async () => {} });
assert.equal(store.size, 12);
// 3) 시트에서 2줄 지움 → 미리보기에 '지워질 오더' 2건 · 저장된 오더는 그대로
tabs["12.02"] = tabs["12.02"].filter((r) => !["센터H", "센터I"].includes(r[0]));
[...store.values()].forEach((d) => { d.data.청구운임 = "412110"; });
const p2 = await run(true);
assert.deepEqual(p2.plan.deleted.map((x) => [x.하차지명, x.청구운임]).sort(), [["센터H", 412110], ["센터I", 412110]]);
assert.equal(store.size, 12, "미리보기 뒤에도 오더 그대로");
assert.equal(logs.length, 0, "미리보기는 기록도 안 남김");
// 4) 적용 → 지우고, 지운 오더를 기록
const real = await RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: { from: "2026-11-25", to: "2026-12-10" }, by: "staff@example.com", readTabs: async () => Object.keys(tabs), readTab: async (t) => tabs[t], writeCells: async () => {}, insertRows: async () => {} });
void real;
assert.equal(store.size, 10, "2건 지움");
const lg = logs.find((l) => l.name === "routeSyncLog");
assert.ok(lg, "지운 오더 기록");
assert.deepEqual([lg.d.count, lg.d.sale, lg.d.kind, lg.d.by, lg.d.boardId], [2, 824220, "range", "staff@example.com", "RB1"]);
console.log("routeBoardPreview: 모두 통과");

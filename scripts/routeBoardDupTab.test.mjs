// 🛠 고정노선 시트 — 복사한 탭의 위쪽 날짜 칸이 옛 값이면(두 탭이 같은 날짜) 오더가 번갈아 사라지던 문제 — node scripts/routeBoardDupTab.test.mjs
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
const store = new Map(); let n = 0;
const db = {
  collection: (name) => {
    const q = { filters: [], where(f, op, v) { return { ...this, filters: [...this.filters, [f, v]] }; }, async get() { const docs = name === "orders" ? [...store.values()].filter((d) => this.filters.every(([f, v]) => d.data[f] === v)).map((d) => ({ ref: d.ref, data: () => d.data })) : []; return { docs, exists: false }; } };
    return { ...q, doc: (id) => ({ id, path: `${name}/${id}`, get: async () => ({ exists: false }), set: async () => {}, update: async () => {} }) };
  },
  batch: () => { const ops = []; return { set: (ref, d) => ops.push(["set", ref, d]), update: (ref, p) => ops.push(["upd", ref, p]), delete: (ref) => ops.push(["del", ref]), commit: async () => { for (const [k, ref, d] of ops) { if (!String(ref.path).startsWith("orders/")) continue; if (k === "set") store.set(ref.path, { ref, data: { ...d } }); else if (k === "del") store.delete(ref.path); else { const cur = store.get(ref.path); if (cur) Object.entries(d).forEach(([kk, vv]) => { cur.data[kk] = vv; }); } } } }; },
};
const run = () => RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: { from: "2026-11-25", to: "2026-12-10" }, readTabs: async () => Object.keys(tabs), readTab: async (t) => tabs[t], writeCells: async () => {}, insertRows: async () => {} });
void n;
const live = () => [...store.values()].map((d) => d.data).filter((o) => o.입고일 === "2026-12-02" && !o.시트삭제됨).length;
const s1 = await run(); if (process.env.DBG) console.log(JSON.stringify(s1), [...store.values()].map((d) => [d.data.상차일, d.data.입고일, d.data.하차지명, d.data.시트삭제됨]));
assert.equal(live(), 9, "처음: 12/2 입고 9건");
const s2 = await run(); assert.equal(live(), 9, "다시 맞춰도 9건 그대로(번갈아 사라지지 않음)");
assert.ok((s2.staleDates || []).includes("12.03"), "복사 탭의 옛 날짜 칸은 탭 이름으로");
const tomorrow = [...store.values()].map((d) => d.data).filter((o) => o.입고일 === "2026-12-03");
assert.deepEqual(tomorrow.map((o) => o.상차일), ["2026-12-02", "2026-12-02", "2026-12-02"], "12.03 탭 줄은 발주 12/2 · 입고 12/3 으로 따로");
// 같은 날짜를 맡는 탭이 둘이면(예: "12.02" · "12-02") 먼저 맞춘 탭만 — 서로 오더를 지우지 않음
tabs["12-02"] = [...dates("12월 1일", "12월 2일"), HEAD, ["센터A", "18", ""]];
const s3 = await run();
assert.equal(live(), 9, "이름만 다른 같은 날짜 탭이 있어도 9건 그대로");
assert.ok((s3.dupTabs || []).length === 1, "겹친 탭은 건너뛰고 알려 줌");
// 🛠 2026-12-03 금요일 발주가 토요일 탭 · 월요일 탭 두 곳(발주일 같음 · 입고일 다름) — 둘 다 들어오고 서로 지우지 않음
delete tabs["12-02"];
tabs["12.05"] = [...dates("12월 4일", "12월 5일"), HEAD, ["토A", "18", ""], ["토B", "18", ""]];
tabs["12.07"] = [...dates("12월 4일", "12월 7일"), HEAD, ["월A", "18", ""], ["월B", "18", ""], ["월C", "18", ""], ["토A", "18", ""]];
const day = (d) => [...store.values()].map((x) => x.data).filter((o) => o.입고일 === d && !o.시트삭제됨).map((o) => o.하차지명).sort();
const s4 = await run(); await run();
assert.deepEqual(day("2026-12-05"), ["토A", "토B"], "토요일 탭 2건");
assert.deepEqual(day("2026-12-07"), ["월A", "월B", "월C", "토A"], "월요일 탭 4건(같은 이름 줄도 따로)");
assert.equal((s4.dupTabs || []).length, 0, "발주일만 같은 탭은 겹친 탭이 아님");
assert.equal([...store.values()].filter((x) => x.data.시트삭제됨).length, 0, "'시트에서 삭제됨' 표시 없음");
console.log("routeBoardDupTab: 모두 통과");

// 🛠 2026-12-04 정밀점검 — node scripts/routeBoardMoveLock.test.mjs
//  ① 시트에서 정산 시작된 줄을 다른 날짜 탭으로 옮기면(앞 · 뒤 · 새 탭) 오더를 옮긴다(두 건이 되지 않음)
//  ② 매일 같은 하차지 — 한 날짜에서 지운 정산 오더가 다른 날짜의 같은 하차지 오더와 합쳐지지 않음
//  ③ 지급완료 오더의 기사운임 · 확정 오더의 운송업체는 시트에서 바뀌어도 따라가지 않음(시트반영보류 표시)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const RB = require("../functions/routeBoardSync.js");

const CO = "점검운송";
const form = { id: "RBM", name: "삼다수", companyName: CO, client: "삼다수", sheetUrl: "x", dropOffset: 1, groups: [{ name: "제주" }],
  columns: [{ id: "n", label: "도착지", kind: "field", field: "하차지명" }, { id: "q", label: "2.0L", kind: "qty" }, { id: "p", label: "차량번호", kind: "field", field: "차량번호" }, { id: "k", label: "운송업체", kind: "extra" }, { id: "s", label: "청구운임", kind: "field", field: "청구운임" }, { id: "d", label: "기사님요금", kind: "field", field: "기사운임" }] };
const H = ["도착지", "2.0L", "차량번호", "운송업체", "청구운임", "기사님요금"];
const settings = { [CO]: { companyName: CO, carriers: [{ name: "대양", on: true, rate: 5 }, { name: "나연", on: true }] } };
const store = new Map();
const db = {
  collection: (name) => {
    const q = { filters: [], where(f, op, v) { return { ...this, filters: [...this.filters, [f, v]] }; }, async get() { const docs = name === "orders" ? [...store.values()].filter((d) => this.filters.every(([f, v]) => d.data[f] === v)).map((d) => ({ ref: d.ref, data: () => d.data })) : []; return { docs, exists: false }; } };
    return { ...q, add: async () => {}, doc: (id) => ({ id, path: `${name}/${id}`, get: async () => (name === "routeCarrierSettings" && settings[id] ? { exists: true, data: () => settings[id] } : { exists: false }), set: async () => {}, update: async () => {} }) };
  },
  batch: () => { const ops = []; return { set: (ref, d) => ops.push(["set", ref, d]), update: (ref, p) => ops.push(["upd", ref, p]), delete: (ref) => ops.push(["del", ref]), commit: async () => { for (const [k, ref, d] of ops) { if (!String(ref.path).startsWith("orders/")) continue; if (k === "set") store.set(ref.path, { ref, data: { ...d } }); else if (k === "del") store.delete(ref.path); else { const cur = store.get(ref.path); if (cur) Object.entries(d).forEach(([kk, vv]) => { if (kk.includes(".")) { const [a, b] = kk.split("."); cur.data[a] = { ...(cur.data[a] || {}), [b]: vv }; } else cur.data[kk] = vv; }); } } } }; },
};
const colNo = (a1) => a1.match(/^[A-Z]+/)[0].split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
let tabs = {};
const run = () => RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: { from: "2026-12-01", to: "2026-12-20" }, readTabs: async () => Object.keys(tabs), readTab: async (t) => tabs[t].map((r) => [...r]),
  writeCells: async (t, cells) => { cells.forEach((c) => { const ri = +c.a1.replace(/^[A-Z]+/, "") - 1; const row = tabs[t][ri] || (tabs[t][ri] = []); row[colNo(c.a1)] = c.value; }); return true; },
  insertRows: async (t, at, n) => { tabs[t].splice(at, 0, ...Array.from({ length: n }, () => [])); } });
const all = () => [...store.values()].map((d) => d.data);
const one = (n, d) => all().find((o) => o.하차지명 === n && o.상차일 === d);
const list = () => all().map((o) => `${o.상차일}:${o.하차지명}${o.시트삭제됨 ? "[삭제됨]" : ""}`).sort().join(",");

tabs = {
  "26-12-05": [["2026년 12월 04일", "", "2026년 12월 05일"], H, ["CJ여주", "18", "5102", "대양", "400,000", ""], ["GS평택", "18", "4444", "대양", "390,000", "370,000"]],
  "26-12-06": [["2026년 12월 05일", "", "2026년 12월 06일"], H, ["CJ여주", "18", "5102", "대양", "400,000", ""], ["롯데이천", "18", "7777", "대양", "300,000", ""]],
};
await run();
assert.equal(all().length, 4);

// ① 앞으로 옮김(이미 맞춘 탭)
one("GS평택", "2026-12-04").운송사넘김 = { ym: "2026-12", carrier: "대양", at: 1 };
const gsId = one("GS평택", "2026-12-04")._id;
tabs["26-12-06"].push(tabs["26-12-05"].splice(3, 1)[0]);
await run(); await run();
assert.equal(list(), "2026-12-04:CJ여주,2026-12-05:CJ여주,2026-12-05:GS평택,2026-12-05:롯데이천", "앞으로 옮김: " + list());
assert.equal(one("GS평택", "2026-12-05")._id, gsId, "같은 오더(정산 기록 유지)");
assert.ok(one("GS평택", "2026-12-05").운송사넘김);
// ① 뒤로 옮김(뒤 탭을 나중에 읽어도)
one("롯데이천", "2026-12-05").운송사넘김 = { ym: "2026-12", carrier: "대양", at: 1 };
tabs["26-12-05"].push(tabs["26-12-06"].splice(3, 1)[0]);
await run();
assert.equal(list(), "2026-12-04:CJ여주,2026-12-04:롯데이천,2026-12-05:CJ여주,2026-12-05:GS평택", "뒤로 옮김: " + list());
assert.ok(one("롯데이천", "2026-12-04").운송사넘김);
// ① 새 날짜 탭(처음 맞춤)으로 옮김
tabs["26-12-07"] = [["2026년 12월 06일", "", "2026년 12월 07일"], H, tabs["26-12-06"].splice(3, 1)[0]];
await run();
assert.equal(all().filter((o) => o.하차지명 === "GS평택").length, 1, "새 탭으로 옮겨도 한 건: " + list());
assert.equal(one("GS평택", "2026-12-06")?._id, gsId);
// ② 매일 같은 하차지 — 정산한 CJ여주(12-04)를 시트에서 지워도 12-05 CJ여주와 합쳐지지 않음
one("CJ여주", "2026-12-04").운송사넘김 = { ym: "2026-12", carrier: "대양", at: 1 };
tabs["26-12-05"].splice(2, 1);
await run();
assert.ok(one("CJ여주", "2026-12-04")?.시트삭제됨, "지운 정산 오더는 표시만");
assert.ok(one("CJ여주", "2026-12-05") && !one("CJ여주", "2026-12-05").시트삭제됨, "다른 날짜 오더는 그대로");

// ③ 지급완료 오더 — 시트 청구운임이 바뀌어도 기사운임(자동)은 그대로
const ld = one("롯데이천", "2026-12-04");
assert.equal(ld.기사운임, "285000");
ld.지급상태 = "지급완료";
const rowL = tabs["26-12-05"].findIndex((r) => r[0] === "롯데이천");
tabs["26-12-05"][rowL][4] = "320,000";
await run();
assert.equal(one("롯데이천", "2026-12-04").청구운임, "320000");
assert.equal(one("롯데이천", "2026-12-04").기사운임, "285000", "지급완료 기사운임 그대로");
// ③ 정산 확정 오더 — 시트 운송업체를 바꿔도 따라가지 않고 표시
tabs["26-12-05"][rowL][3] = "나연";
await run(); await run();
assert.equal(one("롯데이천", "2026-12-04").추가정보.운송업체, "대양");
assert.deepEqual(one("롯데이천", "2026-12-04").시트반영보류?.keys, ["운송업체"]);
assert.equal(tabs["26-12-05"][rowL][3], "나연", "시트 값을 되돌려 쓰지 않음");
console.log("routeBoardMoveLock: 모두 통과");

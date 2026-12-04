// 🛠 2026-12-04 시트 연동 안전장치 — node scripts/routeBoardSettledKeep.test.mjs
//  ① 정산이 시작된 오더(지급 · 정산 요청 · 계산서 등)는 시트에서 줄이 사라져도 지우지 않고 '시트에서 삭제됨' 표시만
//  ② 프로그램에서 추가한 줄을 시트에 못 쓰면(false) 추가 대기 그대로(다음에 다시 · 지우지 않음)
//  ③ [기간 가져오기](시트 우선)도 사람이 지운 금액 · 운송사 확정 금액은 시트 값으로 덮지 않음
//  ④ 연도 없는 탭 이름("1.2" · "12.30")은 오늘(기간)에 가장 가까운 해
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const RB = require("../functions/routeBoardSync.js");

const form = { id: "RB1", name: "삼다수", companyName: "태진", client: "삼다수", sheetUrl: "x", dropOffset: 1, groups: [{ name: "대양" }],
  columns: [{ id: "n", label: "도착지", kind: "field", field: "하차지명" }, { id: "q", label: "2.0L", kind: "qty" }, { id: "p", label: "차량번호", kind: "field", field: "차량번호" }, { id: "k", label: "운송업체", kind: "extra" }, { id: "d", label: "기사님요금", kind: "field", field: "기사운임" }] };
const HEAD = ["도착지", "2.0L", "차량번호", "운송업체", "기사님요금"];
const store = new Map();
const db = {
  collection: (name) => {
    const q = { filters: [], where(f, op, v) { return { ...this, filters: [...this.filters, [f, v]] }; }, async get() { const docs = name === "orders" ? [...store.values()].filter((d) => this.filters.every(([f, v]) => d.data[f] === v)).map((d) => ({ ref: d.ref, data: () => d.data })) : []; return { docs, exists: false }; } };
    return { ...q, add: async () => {}, doc: (id) => ({ id, path: `${name}/${id}`, get: async () => ({ exists: false }), set: async () => {}, update: async () => {} }) };
  },
  batch: () => { const ops = []; return { set: (ref, d) => ops.push(["set", ref, d]), update: (ref, p) => ops.push(["upd", ref, p]), delete: (ref) => ops.push(["del", ref]), commit: async () => { for (const [k, ref, d] of ops) { if (!String(ref.path).startsWith("orders/")) continue; if (k === "set") store.set(ref.path, { ref, data: { ...d } }); else if (k === "del") store.delete(ref.path); else { const cur = store.get(ref.path); if (cur) Object.entries(d).forEach(([kk, vv]) => { if (kk.includes(".")) { const [a, b] = kk.split("."); cur.data[a] = { ...(cur.data[a] || {}), [b]: vv }; } else cur.data[kk] = vv; }); } } } }; },
};
let tabs = {}; let canWrite = true;
const colNo = (a1) => a1.match(/^[A-Z]+/)[0].split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const run = (range) => RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range, readTabs: async () => Object.keys(tabs), readTab: async (t) => tabs[t].map((r) => [...r]),
  writeCells: async (t, cells) => { if (!canWrite) return false; cells.forEach((c) => { const ri = +c.a1.replace(/^[A-Z]+/, "") - 1; const row = tabs[t][ri] || (tabs[t][ri] = []); row[colNo(c.a1)] = c.value; }); return true; },
  insertRows: async (t, at, n) => { tabs[t].splice(at, 0, ...Array.from({ length: n }, () => [])); } });
const byName = (n) => [...store.values()].map((d) => d.data).find((o) => o.하차지명 === n);
const R = { from: "2026-11-10", to: "2026-11-20" };

// ── ① 정산이 시작된 오더는 지우지 않음 ──
tabs = { "11.16": [["2026년 11월 15일", "", "2026년 11월 16일"], HEAD, ["CJ여주", "18", "5102", "대양", "420,000"], ["농협서산", "18", "8602", "대양", "400,000"], ["이마트", "18", "1198", "대양", "410,000"], ["롯데", "18", "6121", "대양", "390,000"], ["홈플", "18", "7777", "대양", "380,000"]] };
await run(R);
assert.equal(store.size, 5, "처음 가져오기 5건");
byName("농협서산").지급상태 = "지급완료"; byName("농협서산").지급일 = "2026-11-30";
byName("이마트").운송사넘김 = { ym: "2026-11", carrier: "대양", at: 1 };
byName("롯데").계산서일 = "2026-11-30";
tabs["11.16"] = tabs["11.16"].slice(0, 3); // CJ여주만 남김
await run(R);
assert.ok(!byName("홈플"), "정산 기록 없는 오더는 지움(예전 동작)");
for (const n of ["농협서산", "이마트", "롯데"]) { assert.ok(byName(n), `${n}: 정산이 시작된 오더는 지우지 않음`); assert.equal(byName(n).시트삭제됨, true, `${n}: 시트에서 삭제됨 표시`); }
assert.ok(!RB.settledOf({ 하차지명: "x" }) && RB.settledOf({ 정산상태: { "2026-11": "정산완료" } }) && RB.settledOf({ 지급명세서ID: "s1" }) && RB.settledOf({ 입금상태: "입금완료" }));
// 어느 탭에도 없는 오더(입고일은 11/16 · 상차일이 다른 날) — 지급명세서가 있으면 표시만
const any = byName("CJ여주");
const mk = (id, extra) => store.set(`orders/${id}`, { ref: { id, path: `orders/${id}` }, data: { ...any, _id: id, 하차지명: id, 상차일: "2026-11-01", 발주일: "2026-11-01", 시트기준값: null, ...extra } });
mk("orphanPaid", { 지급명세서ID: "stmt1" }); mk("orphanPlain", {});
await run(R);
assert.ok(!store.has("orders/orphanPlain"), "탭에 없는 오더는 지움(예전 동작)");
assert.ok(store.has("orders/orphanPaid") && store.get("orders/orphanPaid").data.시트삭제됨 === true, "지급명세서가 있는 탭 밖 오더는 표시만");
store.delete("orders/orphanPaid"); ["농협서산", "이마트", "롯데"].forEach((n) => store.delete(`orders/${byName(n)._id}`));

// ── ② 프로그램에서 추가한 줄 — 시트에 못 쓰면 추가 대기 그대로 ──
store.set("orders/added1", { ref: { id: "added1", path: "orders/added1" }, data: { ...any, _id: "added1", 하차지명: "GS평택", 차량번호: "9999", 기사운임: "300000", 추가정보: { 운송업체: "대양" }, 시트추가대기: true, 시트기준값: null, 시트줄: null } });
canWrite = false;
const s1 = await run({ ...R, soft: true });
assert.ok(s1.appendFail, "시트 쓰기 실패를 알림");
assert.equal(store.get("orders/added1").data.시트추가대기, true, "못 쓰면 추가 대기 그대로");
canWrite = false; await run({ ...R, soft: true });
assert.ok(store.has("orders/added1"), "다음 맞춤에도 지우지 않음");
canWrite = true;
await run({ ...R, soft: true });
assert.equal(store.get("orders/added1").data.시트추가대기, false, "쓸 수 있게 되면 시트에 넣음");
assert.ok(tabs["11.16"].some((r) => r[0] === "GS평택"), "시트에 새 줄");
await run({ ...R, soft: true });
assert.ok(store.has("orders/added1") && !store.get("orders/added1").data.시트삭제됨, "넣은 뒤 맞춤 = 그대로");

// ── ③ 시트 우선([기간 가져오기])도 지운 금액 · 확정 금액은 지킨다 ──
Object.assign(byName("CJ여주"), { 기사운임: "", 기사운임비움: true });
await run(R);
assert.equal(byName("CJ여주").기사운임, "", "사람이 지운 기사운임은 시트 우선에서도 다시 가져오지 않음");
Object.assign(byName("CJ여주"), { 기사운임: "405000", 기사운임비움: false, 운송사확정: { ym: "2026-11", carrier: "대양", amt: 405000 } });
tabs["11.16"][2][4] = "420,000";
await run(R);
assert.equal(byName("CJ여주").기사운임, "405000", "운송사 확정 금액은 시트 값으로 덮지 않음");

// ── ④ 연도 없는 탭 이름의 해 ──
assert.equal(RB.tabDateNear("1.2", "2026-12-30"), "2027-01-02", "12/30에 1.2 탭 = 다음 해");
assert.equal(RB.tabDateNear("12.30", "2027-01-03"), "2026-12-30", "1/3에 12.30 탭 = 지난해");
assert.equal(RB.tabDateNear("11.20", "2026-12-04"), "2026-11-20", "평소엔 올해");
assert.equal(RB.tabDateNear("12월 5일", "2026-12-04"), "2026-12-05");
assert.equal(RB.tabDateNear("26-11-03", "2027-06-01"), "2026-11-03", "연도가 있는 탭은 그대로");
assert.equal(RB.tabDateNear("메모", "2026-12-04"), "");
{ // 실제 맞춤: 오늘 12/30 · "1.2" 탭이 자동 연동에 들어온다
  const now0 = Date.now; Date.now = () => Date.parse("2026-12-29T20:00:00Z"); // KST 12/30 05:00
  try {
    store.clear(); tabs = { "1.2": [["2027년 1월 1일", "", "2027년 1월 2일"], HEAD, ["CJ여주", "18", "5102", "대양", "420,000"]] };
    const s = await run(null);
    assert.equal(s.tabs, 1, "1.2 탭을 읽음");
    assert.equal([...store.values()][0]?.data.입고일, "2027-01-02", "입고일 = 다음 해 1/2");
  } finally { Date.now = now0; }
}
console.log("routeBoardSettledKeep: 모두 통과");

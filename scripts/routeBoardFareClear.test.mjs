// 🛠 2026-12-04 배차현황에서 지운 고정노선 금액이 다시 살아나지 않는지 — node scripts/routeBoardFareClear.test.mjs
//  태진: 10월에 정산 끝난 오더 금액을 지움 → 운송사정산에는 빈 칸 → [정산 요청](시트 맞춤) 뒤 금액이 다시 들어옴
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fareClearFlags, carrierFarePatch } from "../functions/carrierFareCore.mjs";
const require = createRequire(import.meta.url);
const RB = require("../functions/routeBoardSync.js");

// ── 표시 규칙 ──
const prev = { 배차표Id: "RB1", 청구운임: "420660", 기사운임: "420000" };
assert.deepEqual(fareClearFlags(prev, { 기사운임: "" }), { 기사운임비움: true, 기사운임자동: false }, "값이 있던 기사운임을 비우면 표시");
assert.deepEqual(fareClearFlags(prev, { 청구운임: "" }), { 청구운임비움: true });
assert.deepEqual(fareClearFlags({ ...prev, 기사운임: "", 기사운임비움: true }, { 기사운임: "400000" }), { 기사운임비움: false }, "다시 넣으면 표시 해제");
assert.deepEqual(fareClearFlags({ ...prev, 기사운임: "", 기사운임비움: true }, { 기사운임: "" }, { resume: true }), { 기사운임비움: false }, "고정노선현황에서 비우기 = 자동으로 다시");
assert.deepEqual(fareClearFlags({ 청구운임: "1" }, { 청구운임: "" }), {}, "일반 오더는 그대로");
assert.deepEqual(fareClearFlags(prev, { 메모: "x" }), {}, "금액 칸이 아니면 그대로");
// 수수료율 자동 계산이 지운 칸을 다시 채우지 않음
const set = { carriers: [{ name: "대양", rate: 5 }] };
const o = { 배차표Id: "RB1", 청구운임: "400000", 기사운임: "", 추가정보: { 운송업체: "대양" } };
assert.ok(carrierFarePatch(o, set), "표시 없으면 비어 있는 기사운임 자동 계산(예전 동작)");
assert.equal(carrierFarePatch({ ...o, 기사운임비움: true }, set), null, "일부러 지운 기사운임은 자동 계산하지 않음");

// ── 시트 맞춤 ──
const form = { id: "RB1", name: "삼다수", companyName: "태진", client: "삼다수", sheetUrl: "x", dropOffset: 1, groups: [{ name: "대양" }],
  columns: [{ id: "n", label: "도착지", kind: "field", field: "하차지명" }, { id: "q", label: "2.0L", kind: "qty" }, { id: "p", label: "차량번호", kind: "field", field: "차량번호" }, { id: "k", label: "운송업체", kind: "extra" }, { id: "d", label: "기사님요금", kind: "field", field: "기사운임" }] };
const HEAD = ["도착지", "2.0L", "차량번호", "운송업체", "기사님요금"];
const tabs = { "10.31": [["2026년 10월 30일", "", "2026년 10월 31일"], HEAD, ["CJ여주", "18", "5102", "대양", "420,000"]] };
const store = new Map(); const writes = []; let canWrite = false;
const db = {
  collection: (name) => {
    const q = { filters: [], where(f, op, v) { return { ...this, filters: [...this.filters, [f, v]] }; }, async get() { const docs = name === "orders" ? [...store.values()].filter((d) => this.filters.every(([f, v]) => d.data[f] === v)).map((d) => ({ ref: d.ref, data: () => d.data })) : []; return { docs, exists: false }; } };
    return { ...q, add: async () => {}, doc: (id) => ({ id, path: `${name}/${id}`, get: async () => ({ exists: false }), set: async () => {}, update: async () => {} }) };
  },
  batch: () => { const ops = []; return { set: (ref, d) => ops.push(["set", ref, d]), update: (ref, p) => ops.push(["upd", ref, p]), delete: (ref) => ops.push(["del", ref]), commit: async () => { for (const [k, ref, d] of ops) { if (!String(ref.path).startsWith("orders/")) continue; if (k === "set") store.set(ref.path, { ref, data: { ...d } }); else if (k === "del") store.delete(ref.path); else { const cur = store.get(ref.path); if (cur) Object.entries(d).forEach(([kk, vv]) => { if (kk.includes(".")) { const [a, b] = kk.split("."); cur.data[a] = { ...(cur.data[a] || {}), [b]: vv }; } else cur.data[kk] = vv; }); } } } }; },
};
const R = { from: "2026-10-28", to: "2026-11-03", soft: true };
const run = () => RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: R, readTabs: async () => Object.keys(tabs), readTab: async (t) => tabs[t],
  writeCells: async (t, cells) => { if (!canWrite) return false; writes.push(...cells); cells.forEach((c) => { const row = +c.a1.slice(1) - 1; const col = c.a1.charCodeAt(0) - 65; tabs[t][row][col] = c.value; }); return true; }, insertRows: async () => {} });
await run();
const ord = () => [...store.values()][0].data;
assert.equal(ord().기사운임, "420000", "처음 가져오기");

// 1) 시트 쓰기 불가(뷰어 공유) — 배차현황에서 지움 → 맞춤 → 정산 요청(다시 맞춤)
const clear = () => Object.assign(ord(), { 기사운임: "", 수수료: "420660", ...fareClearFlags({ ...ord() }, { 기사운임: "" }) });
clear();
await run(); assert.equal(ord().기사운임, "", "지운 뒤 첫 맞춤: 빈 칸 유지");
await run(); assert.equal(ord().기사운임, "", "정산 요청 뒤 맞춤: 그대로 빈 칸(예전엔 420000으로 되살아남)");
await run(); assert.equal(ord().기사운임, "", "몇 번을 맞춰도 빈 칸");

// 2) 표시 없이(예전 데이터) 지워도 — 시트 쓰기 실패 때 기준값을 되돌려 시트 값을 다시 가져오지 않음
Object.assign(ord(), { 기사운임: "380000", 기사운임비움: false }); await run(); // 시트 쓰기 실패 → 시트 420,000 그대로 · 프로그램 380,000 유지
assert.equal(ord().기사운임, "380000", "시트에 못 써도 프로그램 값 유지");
await run(); assert.equal(ord().기사운임, "380000", "다음 맞춤에도 시트 예전 값으로 덮지 않음");

// 3) 시트를 쓸 수 있으면 → 시트도 비워짐
canWrite = true; Object.assign(ord(), { 기사운임: "", ...fareClearFlags({ ...ord() }, { 기사운임: "" }) });
await run(); await run();
assert.equal(ord().기사운임, "", "쓰기 가능: 빈 칸 유지");
// 4) 화주가 시트 금액을 새로 고치면 그 값은 받아온다
tabs["10.31"][2][4] = "450,000";
await run(); assert.equal(ord().기사운임, "450000", "시트가 실제로 바뀌면 시트 값");
console.log("routeBoardFareClear: 모두 통과");

// 📦 2026-12-02 태진 요청 — 고정노선 시트에서 리터 칸(2.0L · 1.0L …)이 비고 "총계" 칸에만 파레트 수가 있으면
//   총계를 파레트 수로 보고 단가표 청구운임 · 수수료율 기사운임을 계산하는지 — node scripts/routeBoardTotal.test.mjs
//   (시트 · DB는 흉내(메모리) — 실제 시트에는 아무것도 쓰지 않는다)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const RB = require("../functions/routeBoardSync.js");

const form = {
  id: "RB1", name: "삼다수", companyName: "태진", client: "삼다수", sheetUrl: "https://docs.google.com/spreadsheets/d/X/edit", dropOffset: 0, groups: [{ name: "기본" }],
  columns: [
    { id: "n", label: "하차지", kind: "field", field: "하차지명" }, { id: "a", label: "주소", kind: "field", field: "하차지주소" },
    { id: "q2", label: "2.0L", kind: "qty" }, { id: "q1", label: "1.0L", kind: "qty" }, { id: "t", label: "총계", kind: "sum" },
    { id: "p", label: "차량번호", kind: "field", field: "차량번호" }, { id: "k", label: "운송업체", kind: "extra" },
  ],
  rateTable: [{ region: "경기 여주시", r12: 24000, r18: 23370 }],
};
const HEAD = ["하차지", "주소", "2.0L", "1.0L", "총계", "차량번호", "운송업체"];
const run = async (rows, existing = []) => {
  const made = []; const upd = []; const writes = [];
  const q = (name) => { const o = { where: () => o, get: async () => ({ docs: name === "orders" ? existing.map((d) => ({ ref: { path: `orders/${d._id}`, id: d._id }, data: () => d })) : [] }) }; return o; };
  const db = {
    collection: (name) => ({ ...q(name), doc: (id) => ({ id, path: `${name}/${id}`, get: async () => (name === "routeCarrierSettings" ? { exists: true, data: () => ({ carriers: [{ name: "태진", on: true, rate: 2.1 }] }) } : { exists: false }), set: async () => {}, update: async () => {} }) }),
    batch: () => ({ set: (ref, data) => { if (String(ref.path).startsWith("orders/")) made.push(data); }, update: (ref, p) => upd.push(p), delete: () => {}, commit: async () => {} }),
  };
  await RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: { from: "2026-11-01", to: "2026-11-30" },
    readTabs: async () => ["2026-11-20"], readTab: async () => [HEAD, ...rows], writeCells: async (t, u) => writes.push(...u), insertRows: async () => {} });
  return { made, upd, writes };
};

// 1) 새 줄 — 리터 칸 비고 총계 18 → 23,370 × 18 = 420,660 · 기사운임 = × (1 − 2.1%)
{
  const { made, writes } = await run([["(6기)CJ여주센터", "경기도 여주시 천송동 598", "", "", "18", "인천85아5765", "태진"]]);
  assert.equal(made.length, 1);
  assert.equal(made[0].청구운임, "420660", "총계만 있어도 단가표 청구운임");
  assert.equal(made[0].기사운임, "411826", "수수료율 기사운임도 같이");
  assert.equal(made[0].시트총계, 18); assert.equal(made[0].화물수량, "18"); assert.equal(made[0].화물내용, "총 18");
  assert.ok(!writes.some((w) => /^E\d/.test(w.a1)), "총계 칸은 시트에 쓰지 않음");
}
// 2) 리터 칸이 있으면 리터 칸 합계가 우선(예전과 같음)
{
  const { made } = await run([["(6기)CJ여주센터", "경기도 여주시 천송동 598", "16", "2", "18", "", "태진"]]);
  assert.equal(made[0].청구운임, "420660"); assert.equal(made[0].화물내용, "2.0L 16 · 1.0L 2 (총 18)");
}
// 3) 이미 있던 오더(운임 0원 · 리터 칸 비어 있음) → 다음 맞춤 때 총계로 운임이 채워짐
{
  const o = { _id: "o1", 배차표Id: "RB1", companyName: "태진", 상차일: "2026-11-20", 하차지명: "(6기)CJ여주센터", 하차지주소: "경기도 여주시 천송동 598", 품목수량: {}, 청구운임: "", 기사운임: "", 추가정보: { 운송업체: "태진" }, 배차상태: "배차중" };
  const { upd, made } = await run([["(6기)CJ여주센터", "경기도 여주시 천송동 598", "", "", "18", "", "태진"]], [o]);
  assert.equal(made.length, 0, "새로 만들지 않음");
  const p = Object.assign({}, ...upd);
  assert.equal(p.시트총계, 18); assert.equal(p.청구운임, "420660"); assert.equal(p.기사운임, "411826"); assert.equal(p.화물내용, "총 18");
}
// 4) 총계도 비면 운임 없음(예전과 같음)
{
  const { made } = await run([["(6기)CJ여주센터", "경기도 여주시 천송동 598", "", "", "", "인천85아5765", "태진"]]);
  assert.equal(made[0].청구운임 || "", ""); assert.equal(made[0].화물내용, "");
}
// 5) 🚚 운송사정산에서 확정한 매입(기사운임)은 시트에 쓰지도, 시트 값으로 덮지도 않는다
{
  const f2 = { ...form, columns: [...form.columns, { id: "d", label: "기사운임", kind: "field", field: "기사운임" }] };
  const save = form.columns; form.columns = f2.columns;
  const HEAD2 = [...HEAD, "기사운임"];
  const o = { _id: "o2", 배차표Id: "RB1", companyName: "태진", 상차일: "2026-11-20", 하차지명: "(6기)CJ여주센터", 하차지주소: "경기도 여주시 천송동 598", 품목수량: { "2.0L": 18 }, 청구운임: "420660", 기사운임: "420000", 기사운임자동: false, 추가정보: { 운송업체: "태진" }, 운송사확정: { ym: "2026-11", carrier: "태진", amt: 420000 }, 시트기준값: { n: "(6기)CJ여주센터", a: "경기도 여주시 천송동 598", q2: "18", q1: "", p: "", k: "태진", d: "411804" } };
  const runH = async (rows, existing) => { const upd = []; const writes = [];
    const q = (name) => { const x = { where: () => x, get: async () => ({ docs: name === "orders" ? existing.map((d) => ({ ref: { path: `orders/${d._id}` }, data: () => d })) : [] }) }; return x; };
    const db = { collection: (name) => ({ ...q(name), doc: (id) => ({ id, path: `${name}/${id}`, get: async () => ({ exists: false }), set: async () => {}, update: async () => {} }) }), batch: () => ({ set: () => {}, update: (r, p) => upd.push(p), delete: () => {}, commit: async () => {} }) };
    await RB.syncBoard({ db, FieldValue: { serverTimestamp: () => 0 }, form, range: { from: "2026-11-01", to: "2026-11-30" }, readTabs: async () => ["2026-11-20"], readTab: async () => [HEAD2, ...rows], writeCells: async (t, u) => writes.push(...u), insertRows: async () => {} });
    return { upd: Object.assign({}, ...upd), writes }; };
  const a = await runH([["(6기)CJ여주센터", "경기도 여주시 천송동 598", "18", "", "18", "", "태진", "411804"]], [o]);
  assert.ok(!a.writes.some((w) => /^H/.test(w.a1)), "확정 금액을 시트 기사운임 칸에 쓰지 않음");
  const b = await runH([["(6기)CJ여주센터", "경기도 여주시 천송동 598", "18", "", "18", "", "태진", "400000"]], [o]);
  assert.ok(!("기사운임" in b.upd), "시트 기사운임이 바뀌어도 확정 금액을 덮지 않음");
  form.columns = save;
}
console.log("routeBoardTotal: 모두 통과");
